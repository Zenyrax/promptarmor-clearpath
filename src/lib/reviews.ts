import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  max,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  OPEN_REVIEW_STATUSES,
  notifications,
  products,
  type Channel,
  type ReviewDecision,
  reviewAssets,
  reviewFiles,
  reviewRequests,
  users,
} from "@/db/schema";
import { getAiCheckFor, linkAiCheck } from "./ai-check";
import type { CurrentUser } from "./auth";
import { createNotification } from "./notifications";

// Data model: a review asset (a piece of marketing material, with a title and
// product) has one or more review requests. Each request is one
// submission of it (copy, notes, files) and carries its own claim and
// decision. A rejected asset is revised by adding the next request.
//
// Callers must authenticate first (requireUser / authenticateRequest).
//
// Who can read what:
// - Compliance reviewers can read every submitted request.
// - A marketer can read only requests for assets they created. Other
//   marketers' requests are left out of their lists and search, and
//   getReview returns null for them, exactly as if they did not exist.
// - A draft is visible only to the marketer who wrote it. Lists never
//   include other people's drafts, and getReview hides them.
//
// Only marketers create and resubmit; only reviewers claim and decide.

/** The extra condition that limits a marketer to their own assets. */
function visibleTo(viewer: CurrentUser): SQL | undefined {
  return viewer.role === "marketer"
    ? eq(reviewAssets.createdBy, viewer.id)
    : undefined;
}

const submitter = alias(users, "submitter");
const reviewer = alias(users, "reviewer");

/** An uploaded object whose size and type were read back from storage. */
export type VerifiedFile = {
  r2Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export const REVIEW_VIEWS = ["open", "approved", "rejected"] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];

function selectReviews(where: SQL | undefined, ...orderBy: SQL[]) {
  return db
    .select({
      id: reviewRequests.id,
      assetId: reviewRequests.assetId,
      version: reviewRequests.version,
      title: reviewAssets.title,
      productId: reviewAssets.productId,
      productName: products.name,
      channel: reviewAssets.channel,
      affiliateName: reviewAssets.affiliateName,
      neededBy: reviewAssets.neededBy,
      status: reviewRequests.status,
      withRequiredEdits: reviewRequests.withRequiredEdits,
      createdAt: reviewRequests.createdAt,
      updatedAt: reviewRequests.updatedAt,
      claimedAt: reviewRequests.claimedAt,
      decidedAt: reviewRequests.decidedAt,
      submittedBy: submitter.name,
      reviewer: reviewer.name,
    })
    .from(reviewRequests)
    .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
    .innerJoin(products, eq(products.id, reviewAssets.productId))
    .innerJoin(submitter, eq(submitter.id, reviewRequests.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, reviewRequests.claimedBy))
    .where(where)
    .orderBy(...orderBy);
}

export const REVIEW_SORTS = [
  "title",
  "product",
  "submittedBy",
  "status",
  "reviewer",
  "neededBy",
  "date",
] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const SORT_DIRECTIONS = ["asc", "desc"] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const MAX_SEARCH_LENGTH = 100;

export type ReviewListOptions = {
  /**
   * Matches anywhere in the title, the product's name or the submitter's
   * name, ignoring case.
   */
  q?: string;
  sort: ReviewSort;
  dir: SortDirection;
  /** Open view only: just the requests no reviewer has claimed yet. */
  unclaimed?: boolean;
};

/**
 * Open requests start with the soonest launch date first, which is the order
 * to review them in. Decided ones start with the most recent decision.
 */
export function defaultListOptions(view: ReviewView): ReviewListOptions {
  return view === "open"
    ? { sort: "neededBy", dir: "asc" }
    : { sort: "date", dir: "desc" };
}

/** The direction a column starts in when it is first chosen. */
export function defaultDirection(sort: ReviewSort): SortDirection {
  return sort === "date" ? "desc" : "asc";
}

/**
 * Reads `q`, `sort`, `dir` and `unclaimed` (the open view's filter, "1" to
 * turn it on) from URL parameters. Anything missing or unrecognised falls
 * back to the view's default rather than failing.
 */
export function parseListOptions(
  get: (name: string) => string | null | undefined,
  view: ReviewView,
): ReviewListOptions {
  const sort =
    REVIEW_SORTS.find((candidate) => candidate === get("sort")) ??
    defaultListOptions(view).sort;
  const dir =
    SORT_DIRECTIONS.find((candidate) => candidate === get("dir")) ??
    defaultDirection(sort);
  const q = get("q")?.trim().slice(0, MAX_SEARCH_LENGTH);
  const unclaimed = view === "open" && get("unclaimed") === "1";
  return { q: q || undefined, sort, dir, unclaimed };
}

/**
 * "open": everything still awaiting a decision, or with `unclaimed` only
 * what nobody has claimed yet.
 * "approved" / "rejected": requests with that decision. A rejected request
 * stays in the rejected list after its asset has been resubmitted.
 * The "date" sort means submitted date for open requests and decision date
 * for the others. See defaultListOptions for the order without options.
 *
 * A reviewer gets every request in the view; a marketer only their own.
 */
export async function listReviews(
  viewer: CurrentUser,
  view: ReviewView,
  options: ReviewListOptions = defaultListOptions(view),
) {
  const inView =
    view !== "open"
      ? eq(reviewRequests.status, view)
      : options.unclaimed
        ? eq(reviewRequests.status, "pending")
        : inArray(reviewRequests.status, [...OPEN_REVIEW_STATUSES]);

  let matches: SQL | undefined;
  if (options.q) {
    // Escape LIKE wildcards so the search text is matched literally.
    const pattern = `%${options.q.replace(/[\\%_]/g, "\\$&")}%`;
    matches = or(
      ilike(reviewAssets.title, pattern),
      ilike(products.name, pattern),
      ilike(submitter.name, pattern),
    );
  }

  const sortColumns: Record<ReviewSort, SQL> = {
    title: sql`lower(${reviewAssets.title})`,
    product: sql`lower(${products.name})`,
    submittedBy: sql`lower(${submitter.name})`,
    // Enum order, which is the order of the workflow.
    status: sql`${reviewRequests.status}`,
    reviewer: sql`lower(${reviewer.name})`,
    neededBy: sql`${reviewAssets.neededBy}`,
    date:
      view === "open"
        ? sql`${reviewRequests.createdAt}`
        : sql`${reviewRequests.decidedAt}`,
  };
  const column = sortColumns[options.sort];

  return selectReviews(
    and(inView, matches, visibleTo(viewer)),
    // Rows without a value (an unclaimed request has no reviewer) go last
    // in both directions.
    options.dir === "asc"
      ? sql`${column} asc nulls last`
      : sql`${column} desc nulls last`,
    // Stable order among ties.
    desc(reviewRequests.createdAt),
    asc(reviewRequests.id),
  );
}

/**
 * The requests this reviewer has claimed and not yet decided: soonest launch
 * date first, then longest-held.
 */
export async function listClaimedBy(user: CurrentUser) {
  return selectReviews(
    and(
      eq(reviewRequests.status, "in_review"),
      eq(reviewRequests.claimedBy, user.id),
    ),
    sql`${reviewAssets.neededBy} asc nulls last`,
    asc(reviewRequests.claimedAt),
  );
}

/** This marketer's unsent drafts, most recently saved first. */
export async function listDrafts(user: CurrentUser) {
  return selectReviews(
    and(
      eq(reviewRequests.status, "draft"),
      eq(reviewRequests.createdBy, user.id),
    ),
    desc(reviewRequests.updatedAt),
  );
}

export type ReviewListItem = Awaited<ReturnType<typeof listReviews>>[number];

/**
 * One request with its files, plus `history`: every request made for the same
 * asset, oldest first, so a reader can follow earlier submissions and why
 * they were rejected.
 *
 * Returns null for a draft unless `viewer` wrote it, and for any request of
 * another marketer's asset when `viewer` is a marketer. Other people's drafts
 * are left out of the history.
 */
export async function getReview(id: string, viewer: CurrentUser) {
  const [review] = await db
    .select({
      id: reviewRequests.id,
      assetId: reviewRequests.assetId,
      version: reviewRequests.version,
      title: reviewAssets.title,
      productId: reviewAssets.productId,
      productName: products.name,
      channel: reviewAssets.channel,
      affiliateName: reviewAssets.affiliateName,
      neededBy: reviewAssets.neededBy,
      copy: reviewRequests.copy,
      notes: reviewRequests.notes,
      status: reviewRequests.status,
      createdAt: reviewRequests.createdAt,
      updatedAt: reviewRequests.updatedAt,
      createdById: reviewRequests.createdBy,
      assetOwnerId: reviewAssets.createdBy,
      submittedBy: submitter.name,
      reviewerId: reviewRequests.claimedBy,
      reviewer: reviewer.name,
      claimedAt: reviewRequests.claimedAt,
      decidedAt: reviewRequests.decidedAt,
      decisionNotes: reviewRequests.decisionNotes,
      withRequiredEdits: reviewRequests.withRequiredEdits,
      draftNotes: reviewRequests.draftNotes,
    })
    .from(reviewRequests)
    .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
    .innerJoin(products, eq(products.id, reviewAssets.productId))
    .innerJoin(submitter, eq(submitter.id, reviewRequests.createdBy))
    .leftJoin(reviewer, eq(reviewer.id, reviewRequests.claimedBy))
    .where(eq(reviewRequests.id, id))
    .limit(1);

  if (!review) return null;
  const isAuthor = review.createdById === viewer.id;
  if (review.status === "draft" && !isAuthor) return null;
  // Another marketer's request is treated as if it were not there.
  if (viewer.role === "marketer" && review.assetOwnerId !== viewer.id) {
    return null;
  }

  const [aiCheck, files, fullHistory] = await Promise.all([
    getAiCheckFor(id),
    db
      .select({
        id: reviewFiles.id,
        r2Key: reviewFiles.r2Key,
        filename: reviewFiles.filename,
        contentType: reviewFiles.contentType,
        sizeBytes: reviewFiles.sizeBytes,
      })
      .from(reviewFiles)
      .where(eq(reviewFiles.reviewRequestId, id))
      .orderBy(
        asc(reviewFiles.position),
        asc(reviewFiles.createdAt),
        asc(reviewFiles.id),
      ),
    db
      .select({
        id: reviewRequests.id,
        version: reviewRequests.version,
        status: reviewRequests.status,
        createdAt: reviewRequests.createdAt,
        createdById: reviewRequests.createdBy,
        submittedBy: submitter.name,
        reviewer: reviewer.name,
        decidedAt: reviewRequests.decidedAt,
        decisionNotes: reviewRequests.decisionNotes,
        withRequiredEdits: reviewRequests.withRequiredEdits,
      })
      .from(reviewRequests)
      .innerJoin(submitter, eq(submitter.id, reviewRequests.createdBy))
      .leftJoin(reviewer, eq(reviewer.id, reviewRequests.claimedBy))
      .where(eq(reviewRequests.assetId, review.assetId))
      .orderBy(asc(reviewRequests.version)),
  ]);

  const history = fullHistory.filter(
    (entry) => entry.status !== "draft" || entry.createdById === viewer.id,
  );
  const latest = history[history.length - 1];
  const latestOfAll = fullHistory[fullHistory.length - 1];
  return {
    ...review,
    // A reviewer's unfinished notes go only to that reviewer, and only while
    // they still hold the claim.
    draftNotes:
      review.status === "in_review" && review.reviewerId === viewer.id
        ? review.draftNotes
        : "",
    files,
    history,
    // What the AI pre-check said when this version was submitted, or null.
    aiCheck,
    isAuthor,
    isLatestVersion: latest.id === review.id,
    latestVersionId: latest.id,
    // A rejected request can be revised once, by whichever request follows
    // it. Someone's draft of the next version counts as that request.
    canResubmit: review.status === "rejected" && latestOfAll.id === review.id,
    // The viewer's own unsent draft of a later version, if there is one.
    laterDraftId:
      history.find(
        (entry) => entry.status === "draft" && entry.version > review.version,
      )?.id ?? null,
    // Until a reviewer claims it, the author can take a request back.
    canReturnToDraft:
      review.status === "pending" && isAuthor && viewer.role === "marketer",
  };
}

export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof getReview>>>;

/**
 * An earlier version of the same asset to compare `review` against: the one
 * chosen by `baseId`, or by default the version just before it. Only versions
 * in `review.history` qualify, so the viewer's visibility rules carry over
 * (nobody can compare against someone else's draft). A `baseId` that is not
 * one of them falls back to the default. Returns null when there is no
 * earlier version to compare with.
 */
export async function getComparisonBase(review: ReviewDetail, baseId?: string) {
  const earlier = review.history.filter(
    (entry) => entry.version < review.version,
  );
  const entry =
    earlier.find((candidate) => candidate.id === baseId) ??
    earlier[earlier.length - 1];
  if (!entry) return null;

  const [[base], files] = await Promise.all([
    db
      .select({ copy: reviewRequests.copy })
      .from(reviewRequests)
      .where(eq(reviewRequests.id, entry.id))
      .limit(1),
    db
      .select({
        r2Key: reviewFiles.r2Key,
        filename: reviewFiles.filename,
        sizeBytes: reviewFiles.sizeBytes,
      })
      .from(reviewFiles)
      .where(eq(reviewFiles.reviewRequestId, entry.id))
      .orderBy(asc(reviewFiles.position), asc(reviewFiles.createdAt)),
  ]);
  return {
    ...entry,
    copy: base.copy,
    files,
    earlier,
    // Whether the viewer picked this version rather than getting the default.
    chosen: entry.id === baseId,
  };
}

export type ComparisonBase = NonNullable<
  Awaited<ReturnType<typeof getComparisonBase>>
>;

/**
 * Files already stored on one of the user's own requests, by id. Used to
 * check kept files before they are resubmitted. Ids that are not on
 * `requestId`, or whose asset belongs to someone else, are simply absent.
 */
export async function getOwnFiles(
  user: CurrentUser,
  requestId: string | undefined,
  fileIds: string[],
): Promise<Map<string, VerifiedFile>> {
  if (!requestId || fileIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: reviewFiles.id,
      r2Key: reviewFiles.r2Key,
      filename: reviewFiles.filename,
      contentType: reviewFiles.contentType,
      sizeBytes: reviewFiles.sizeBytes,
    })
    .from(reviewFiles)
    .innerJoin(
      reviewRequests,
      eq(reviewRequests.id, reviewFiles.reviewRequestId),
    )
    .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
    .where(
      and(
        eq(reviewFiles.reviewRequestId, requestId),
        inArray(reviewFiles.id, fileIds),
        eq(reviewAssets.createdBy, user.id),
      ),
    );
  return new Map(rows.map(({ id, ...file }) => [id, file]));
}

/** A newly uploaded object is already attached to some request. */
export class FileAlreadyAttachedError extends Error {}

/** The chosen product does not exist or has been archived. */
export class ProductNotAvailableError extends Error {}

/** Whether a product exists and can still be chosen for new requests. */
async function isActiveProduct(tx: Transaction, productId: string) {
  const [row] = await tx
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), isNull(products.archivedAt)))
    .limit(1);
  return Boolean(row);
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function assertMarketer(user: CurrentUser) {
  if (user.role !== "marketer") {
    throw new Error("Only marketers can submit review requests.");
  }
}

/**
 * A fresh upload may be attached only once. (Files carried over from an
 * earlier version are copied from that version's rows instead.)
 */
async function assertNotAttached(tx: Transaction, files: VerifiedFile[]) {
  if (files.length === 0) return;
  const [used] = await tx
    .select({ id: reviewFiles.id })
    .from(reviewFiles)
    .where(
      inArray(
        reviewFiles.r2Key,
        files.map((file) => file.r2Key),
      ),
    )
    .limit(1);
  if (used) throw new FileAlreadyAttachedError();
}

async function insertFiles(
  tx: Transaction,
  reviewRequestId: string,
  files: VerifiedFile[],
) {
  if (files.length === 0) return;
  await tx.insert(reviewFiles).values(
    files.map((file, position) => ({
      r2Key: file.r2Key,
      filename: file.filename,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
      position,
      reviewRequestId,
    })),
  );
}

/**
 * Creates a new asset and its first review request: sent for review, or kept
 * as a draft only the author can see.
 */
export async function createReview(
  user: CurrentUser,
  input: {
    title: string;
    /** Must be an active (not archived) product. */
    productId: string;
    channel: Channel;
    /** Required when channel is "affiliate"; ignored otherwise. */
    affiliateName?: string;
    /** The launch date, "YYYY-MM-DD". Only a draft may leave it out. */
    neededBy?: string;
    copy: string;
    notes: string;
    files: VerifiedFile[];
    asDraft?: boolean;
    /** The AI pre-check the marketer saw for this content, if any. */
    aiCheckId?: string;
  },
) {
  assertMarketer(user);

  return db.transaction(async (tx) => {
    if (!(await isActiveProduct(tx, input.productId))) {
      throw new ProductNotAvailableError();
    }
    await assertNotAttached(tx, input.files);

    const [asset] = await tx
      .insert(reviewAssets)
      .values({
        title: input.title,
        productId: input.productId,
        channel: input.channel,
        affiliateName:
          input.channel === "affiliate" ? (input.affiliateName ?? null) : null,
        neededBy: input.neededBy ?? null,
        createdBy: user.id,
      })
      .returning({ id: reviewAssets.id });

    const [review] = await tx
      .insert(reviewRequests)
      .values({
        assetId: asset.id,
        version: 1,
        status: input.asDraft ? "draft" : "pending",
        copy: input.copy,
        notes: input.notes,
        createdBy: user.id,
      })
      .returning({ id: reviewRequests.id });

    await insertFiles(tx, review.id, input.files);
    if (!input.asDraft) {
      await linkAiCheck(tx, {
        checkId: input.aiCheckId,
        userId: user.id,
        reviewRequestId: review.id,
        productId: input.productId,
        channel: input.channel,
        affiliateName: input.affiliateName,
        copy: input.copy,
        notes: input.notes,
        files: input.files,
      });
    }
    return review;
  });
}

/**
 * A file in a resubmission or a draft edit: a fresh upload, or one kept from
 * the request being revised (the rejected version, or the draft itself).
 */
export type ResubmittedFile =
  { kind: "new"; file: VerifiedFile } | { kind: "kept"; fileId: string };

/**
 * Turns the submitted list into the files to store, in order. Kept files must
 * really belong to `sourceRequestId`; returns null if one does not.
 */
async function resolveFiles(
  tx: Transaction,
  sourceRequestId: string,
  entries: ResubmittedFile[],
): Promise<VerifiedFile[] | null> {
  const keptIds = entries.flatMap((entry) =>
    entry.kind === "kept" ? [entry.fileId] : [],
  );
  const keptRows =
    keptIds.length === 0
      ? []
      : await tx
          .select({
            id: reviewFiles.id,
            r2Key: reviewFiles.r2Key,
            filename: reviewFiles.filename,
            contentType: reviewFiles.contentType,
            sizeBytes: reviewFiles.sizeBytes,
          })
          .from(reviewFiles)
          .where(
            and(
              eq(reviewFiles.reviewRequestId, sourceRequestId),
              inArray(reviewFiles.id, keptIds),
            ),
          );
  const keptById = new Map(keptRows.map((row) => [row.id, row]));

  const files: VerifiedFile[] = [];
  for (const entry of entries) {
    if (entry.kind === "new") {
      files.push(entry.file);
      continue;
    }
    const kept = keptById.get(entry.fileId);
    if (!kept) return null;
    files.push(kept);
  }

  await assertNotAttached(
    tx,
    entries.flatMap((entry) => (entry.kind === "new" ? [entry.file] : [])),
  );
  return files;
}

const NEW_VERSION_HEADING = "A new version is ready for review";

/**
 * Tells the reviewer who rejected the previous version that the next one has
 * been sent and is ready for review. Nothing happens for a first version, or
 * if the previous version was not rejected by anyone (which should not occur).
 */
async function notifyRejectingReviewer(
  tx: Transaction,
  user: CurrentUser,
  sent: { assetId: string; version: number; requestId: string },
) {
  if (sent.version < 2) return;
  const [previous] = await tx
    .select({
      reviewerId: reviewRequests.claimedBy,
      status: reviewRequests.status,
      title: reviewAssets.title,
    })
    .from(reviewRequests)
    .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
    .where(
      and(
        eq(reviewRequests.assetId, sent.assetId),
        eq(reviewRequests.version, sent.version - 1),
      ),
    )
    .limit(1);
  if (!previous?.reviewerId || previous.status !== "rejected") return;

  // Once per version: taking it back to draft and sending it again is not
  // news to the reviewer.
  const [alreadyTold] = await tx
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, previous.reviewerId),
        eq(notifications.reviewRequestId, sent.requestId),
        eq(notifications.heading, NEW_VERSION_HEADING),
      ),
    )
    .limit(1);
  if (alreadyTold) return;

  await createNotification(tx, {
    userId: previous.reviewerId,
    reviewRequestId: sent.requestId,
    heading: NEW_VERSION_HEADING,
    body: `${user.name} submitted version ${sent.version} of \u201c${previous.title}\u201d.`,
  });
}

export type ResubmitResult =
  | { ok: true; id: string }
  | {
      ok: false;
      reason: "not_found" | "conflict" | "invalid";
      message: string;
    };

/**
 * Submits a revised version of a rejected request's asset as the next review
 * request. Allowed only for the marketer who created the asset, and only
 * while the rejected request is the asset's latest.
 */
export async function resubmitReview(
  user: CurrentUser,
  previousId: string,
  input: {
    /**
     * A new launch date for the asset. Required to send (the route checks);
     * a draft may leave it out, keeping the asset's current one.
     */
    neededBy?: string;
    copy: string;
    notes: string;
    files: ResubmittedFile[];
    asDraft?: boolean;
    aiCheckId?: string;
  },
): Promise<ResubmitResult> {
  assertMarketer(user);

  try {
    return await db.transaction(async (tx): Promise<ResubmitResult> => {
      const [previous] = await tx
        .select({
          assetId: reviewRequests.assetId,
          version: reviewRequests.version,
          status: reviewRequests.status,
          assetOwnerId: reviewAssets.createdBy,
          productId: reviewAssets.productId,
          channel: reviewAssets.channel,
          affiliateName: reviewAssets.affiliateName,
        })
        .from(reviewRequests)
        .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
        .where(eq(reviewRequests.id, previousId))
        .limit(1);

      // Someone else's request is reported the same way as a missing one.
      if (!previous || previous.assetOwnerId !== user.id) {
        return {
          ok: false,
          reason: "not_found",
          message: "Review request not found.",
        };
      }
      if (previous.status !== "rejected") {
        return {
          ok: false,
          reason: "conflict",
          message: "Only a rejected request can be revised and resubmitted.",
        };
      }

      const [{ latest }] = await tx
        .select({ latest: max(reviewRequests.version) })
        .from(reviewRequests)
        .where(eq(reviewRequests.assetId, previous.assetId));
      if (latest !== previous.version) {
        return {
          ok: false,
          reason: "conflict",
          message:
            "A newer version of this request has already been submitted.",
        };
      }

      const files = await resolveFiles(tx, previousId, input.files);
      if (!files) {
        return {
          ok: false,
          reason: "invalid",
          message: "A file to keep is not part of the previous version.",
        };
      }

      const [review] = await tx
        .insert(reviewRequests)
        .values({
          assetId: previous.assetId,
          version: previous.version + 1,
          status: input.asDraft ? "draft" : "pending",
          copy: input.copy,
          notes: input.notes,
          createdBy: user.id,
        })
        .returning({ id: reviewRequests.id });

      await insertFiles(tx, review.id, files);
      if (input.neededBy) {
        await tx
          .update(reviewAssets)
          .set({ neededBy: input.neededBy })
          .where(eq(reviewAssets.id, previous.assetId));
      }
      if (!input.asDraft) {
        await linkAiCheck(tx, {
          checkId: input.aiCheckId,
          userId: user.id,
          reviewRequestId: review.id,
          // A later version keeps the asset's product and channel.
          productId: previous.productId,
          channel: previous.channel,
          affiliateName: previous.affiliateName,
          copy: input.copy,
          notes: input.notes,
          files,
        });
        await notifyRejectingReviewer(tx, user, {
          assetId: previous.assetId,
          version: previous.version + 1,
          requestId: review.id,
        });
      }
      return { ok: true, id: review.id };
    });
  } catch (error) {
    // Someone else resubmitted at the same moment: the unique indexes on
    // (asset, version) and on one open request per asset turned ours away.
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        reason: "conflict",
        message: "A newer version of this request has already been submitted.",
      };
    }
    throw error;
  }
}

/**
 * Saves changes to a draft, and optionally sends it for review. Only its
 * author can, and only while it is still a draft. The title, product and
 * channel can change on a first version; later versions keep the asset's.
 * The launch date can change on any version.
 */
export async function updateDraft(
  user: CurrentUser,
  id: string,
  input: {
    title?: string;
    /** Must be an active product. */
    productId?: string;
    channel?: Channel;
    affiliateName?: string;
    neededBy?: string;
    copy: string;
    notes: string;
    files: ResubmittedFile[];
    submit: boolean;
    aiCheckId?: string;
  },
): Promise<ResubmitResult> {
  assertMarketer(user);

  return db.transaction(async (tx): Promise<ResubmitResult> => {
    const [draft] = await tx
      .select({
        assetId: reviewRequests.assetId,
        version: reviewRequests.version,
        status: reviewRequests.status,
        createdBy: reviewRequests.createdBy,
        productId: reviewAssets.productId,
        channel: reviewAssets.channel,
        affiliateName: reviewAssets.affiliateName,
      })
      .from(reviewRequests)
      .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
      .where(eq(reviewRequests.id, id))
      .limit(1);

    // Someone else's request, draft or not, is reported the same way as one
    // that is not there.
    if (!draft || draft.createdBy !== user.id) {
      return {
        ok: false,
        reason: "not_found",
        message: "Review request not found.",
      };
    }
    if (draft.status !== "draft") {
      return {
        ok: false,
        reason: "conflict",
        message:
          "This request has already been submitted and cannot be edited.",
      };
    }

    // A first version may switch product, but only to one still offered.
    // (Keeping a product that was archived after the draft was saved is
    // fine.)
    if (
      draft.version === 1 &&
      input.productId &&
      input.productId !== draft.productId &&
      !(await isActiveProduct(tx, input.productId))
    ) {
      return {
        ok: false,
        reason: "invalid",
        message: "That product is no longer offered. Choose another.",
      };
    }

    const files = await resolveFiles(tx, id, input.files);
    if (!files) {
      return {
        ok: false,
        reason: "invalid",
        message: "A file to keep is not part of this draft.",
      };
    }

    // The status check is repeated in the UPDATE, and it runs before anything
    // else is changed, so a draft cannot be saved over after it has been
    // submitted from another tab.
    const updated = await tx
      .update(reviewRequests)
      .set({
        copy: input.copy,
        notes: input.notes,
        updatedAt: sql`now()`,
        ...(input.submit
          ? // "Submitted" on the queue means when it was sent, not when the
            // draft was first saved.
            { status: "pending" as const, createdAt: sql`now()` }
          : {}),
      })
      .where(and(eq(reviewRequests.id, id), eq(reviewRequests.status, "draft")))
      .returning({ id: reviewRequests.id });
    if (updated.length === 0) {
      return {
        ok: false,
        reason: "conflict",
        message:
          "This request has already been submitted and cannot be edited.",
      };
    }

    await tx.delete(reviewFiles).where(eq(reviewFiles.reviewRequestId, id));
    await insertFiles(tx, id, files);
    if (input.submit) {
      // A first version may be changing its product and channel in this
      // same save; a later version keeps the asset's.
      // (The same condition as the asset update below.)
      const asset =
        draft.version === 1 && input.title && input.productId && input.channel
          ? {
              productId: input.productId,
              channel: input.channel,
              affiliateName: input.affiliateName,
            }
          : draft;
      await linkAiCheck(tx, {
        checkId: input.aiCheckId,
        userId: user.id,
        reviewRequestId: id,
        productId: asset.productId,
        channel: asset.channel,
        affiliateName: asset.affiliateName,
        copy: input.copy,
        notes: input.notes,
        files,
      });
      // A draft of a later version was saved first and is only now sent.
      await notifyRejectingReviewer(tx, user, {
        assetId: draft.assetId,
        version: draft.version,
        requestId: id,
      });
    }

    if (
      draft.version === 1 &&
      input.title &&
      input.productId &&
      input.channel
    ) {
      await tx
        .update(reviewAssets)
        .set({
          title: input.title,
          productId: input.productId,
          channel: input.channel,
          affiliateName:
            input.channel === "affiliate"
              ? (input.affiliateName ?? null)
              : null,
        })
        .where(eq(reviewAssets.id, draft.assetId));
    }
    if (input.neededBy) {
      await tx
        .update(reviewAssets)
        .set({ neededBy: input.neededBy })
        .where(eq(reviewAssets.id, draft.assetId));
    }

    return { ok: true, id };
  });
}

/**
 * Takes a submitted request back to draft, hiding it from reviewers again.
 * Only its author can, and only while nobody has claimed it. Like the review
 * workflow below, this is one guarded UPDATE, so it cannot race a claim: the
 * database lets exactly one of them happen.
 */
export async function returnToDraft(
  user: CurrentUser,
  id: string,
): Promise<WorkflowResult> {
  assertMarketer(user);

  const returned = await db
    .update(reviewRequests)
    .set({ status: "draft", updatedAt: sql`now()` })
    .where(
      and(
        eq(reviewRequests.id, id),
        eq(reviewRequests.status, "pending"),
        eq(reviewRequests.createdBy, user.id),
      ),
    )
    .returning({ id: reviewRequests.id });
  if (returned.length > 0) return { ok: true };

  const [row] = await db
    .select({
      status: reviewRequests.status,
      createdBy: reviewRequests.createdBy,
      reviewer: reviewer.name,
    })
    .from(reviewRequests)
    .leftJoin(reviewer, eq(reviewer.id, reviewRequests.claimedBy))
    .where(eq(reviewRequests.id, id))
    .limit(1);

  // Marketers cannot see each other's requests, so someone else's is
  // reported the same way as one that does not exist.
  if (!row || row.createdBy !== user.id) {
    return {
      ok: false,
      reason: "not_found",
      message: "Review request not found.",
    };
  }

  let message: string;
  if (row.status === "draft") {
    message = "This request is already a draft.";
  } else if (row.status === "in_review") {
    message = `${row.reviewer ?? "A reviewer"} has already claimed this request, so it can no longer be returned to draft.`;
  } else {
    message = `This request has already been ${row.status}.`;
  }
  return { ok: false, reason: "conflict", message };
}

function isUniqueViolation(error: unknown) {
  // Postgres error 23505; the ORM may wrap the driver error in `cause`.
  for (let e = error as { code?: string; cause?: unknown } | undefined; e;) {
    if (e.code === "23505") return true;
    e = e.cause as typeof e;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Review workflow: pending -> in_review (claimed) -> approved | rejected
//
// Every transition is a single UPDATE whose WHERE clause states the condition
// it depends on, so two reviewers acting at the same moment cannot both win:
// the database applies one and the other matches no row.
// ---------------------------------------------------------------------------

export type WorkflowResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "conflict"; message: string };

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can review requests.");
  }
}

/** Explains why a guarded update matched nothing. */
async function explainFailure(
  user: CurrentUser,
  id: string,
): Promise<WorkflowResult> {
  const [row] = await db
    .select({
      status: reviewRequests.status,
      claimedBy: reviewRequests.claimedBy,
      reviewer: reviewer.name,
    })
    .from(reviewRequests)
    .leftJoin(reviewer, eq(reviewer.id, reviewRequests.claimedBy))
    .where(eq(reviewRequests.id, id))
    .limit(1);

  // A draft is reported as missing: reviewers are not told it exists.
  if (!row || row.status === "draft") {
    return {
      ok: false,
      reason: "not_found",
      message: "Review request not found.",
    };
  }

  let message: string;
  if (row.status === "approved" || row.status === "rejected") {
    message = `This request has already been ${row.status}.`;
  } else if (row.status === "in_review" && row.claimedBy !== user.id) {
    message = `${row.reviewer ?? "Another reviewer"} is already reviewing this request.`;
  } else if (row.status === "in_review") {
    message = "You have already claimed this request.";
  } else {
    message = "Claim this request before reviewing it.";
  }
  return { ok: false, reason: "conflict", message };
}

/** Takes an unclaimed request. Fails if anyone has claimed or decided it. */
export async function claimReview(
  user: CurrentUser,
  id: string,
): Promise<WorkflowResult> {
  assertCompliance(user);

  const claimed = await db
    .update(reviewRequests)
    .set({
      status: "in_review",
      claimedBy: user.id,
      claimedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(reviewRequests.id, id), eq(reviewRequests.status, "pending")))
    .returning({ id: reviewRequests.id });

  return claimed.length > 0 ? { ok: true } : explainFailure(user, id);
}

/**
 * Takes over a request another reviewer has claimed, for when they are away
 * and it would otherwise sit stuck. `fromReviewerId` is who the caller saw
 * holding it: if the claim has changed hands or been decided since, nothing
 * happens. The previous reviewer is told, and their private draft notes,
 * which were only ever theirs, are discarded.
 */
export async function takeOverReview(
  user: CurrentUser,
  id: string,
  fromReviewerId: string,
): Promise<WorkflowResult> {
  assertCompliance(user);

  const taken = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(reviewRequests)
      .set({
        claimedBy: user.id,
        claimedAt: sql`now()`,
        draftNotes: "",
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(reviewRequests.id, id),
          eq(reviewRequests.status, "in_review"),
          eq(reviewRequests.claimedBy, fromReviewerId),
          // Taking over your own claim is meaningless; explainFailure says so.
          ne(reviewRequests.claimedBy, user.id),
        ),
      )
      .returning({
        assetId: reviewRequests.assetId,
        version: reviewRequests.version,
      });
    if (!row) return false;

    const [asset] = await tx
      .select({ title: reviewAssets.title })
      .from(reviewAssets)
      .where(eq(reviewAssets.id, row.assetId));
    await createNotification(tx, {
      userId: fromReviewerId,
      reviewRequestId: id,
      heading: "A review you claimed was taken over",
      body: `${user.name} took over \u201c${asset.title}\u201d (version ${row.version}) from you.`,
    });
    return true;
  });

  return taken ? { ok: true } : explainFailure(user, id);
}

/** Gives a claimed request back to the queue. Only the claimer can. */
export async function releaseReview(
  user: CurrentUser,
  id: string,
): Promise<WorkflowResult> {
  assertCompliance(user);

  const released = await db
    .update(reviewRequests)
    .set({
      status: "pending",
      claimedBy: null,
      claimedAt: null,
      draftNotes: "",
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(reviewRequests.id, id),
        eq(reviewRequests.status, "in_review"),
        eq(reviewRequests.claimedBy, user.id),
      ),
    )
    .returning({ id: reviewRequests.id });

  return released.length > 0 ? { ok: true } : explainFailure(user, id);
}

/** Approves or rejects a request. Only the reviewer who claimed it can. */
export async function decideReview(
  user: CurrentUser,
  id: string,
  decision: ReviewDecision,
  notes: string,
  /**
   * Approve on condition that the edits listed in `notes` are made before
   * publishing, instead of rejecting and reviewing another version.
   */
  withRequiredEdits = false,
): Promise<WorkflowResult> {
  assertCompliance(user);

  // The decision and the submitter's notification are saved together, so
  // there is never one without the other.
  const decided = await db.transaction(async (tx) => {
    const [request] = await tx
      .update(reviewRequests)
      .set({
        status: decision,
        decisionNotes: notes,
        withRequiredEdits: decision === "approved" && withRequiredEdits,
        draftNotes: "",
        decidedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(reviewRequests.id, id),
          eq(reviewRequests.status, "in_review"),
          eq(reviewRequests.claimedBy, user.id),
        ),
      )
      .returning({
        submitterId: reviewRequests.createdBy,
        assetId: reviewRequests.assetId,
        version: reviewRequests.version,
      });
    if (!request) return false;

    const [asset] = await tx
      .select({ title: reviewAssets.title })
      .from(reviewAssets)
      .where(eq(reviewAssets.id, request.assetId));

    const withEdits = decision === "approved" && withRequiredEdits;
    await createNotification(tx, {
      userId: request.submitterId,
      reviewRequestId: id,
      heading: withEdits
        ? "Your request was approved with required edits"
        : decision === "approved"
          ? "Your request was approved"
          : "Your request was rejected",
      body:
        `\u201c${asset.title}\u201d (version ${request.version}) was ${
          withEdits ? "approved with required edits" : decision
        } by ${user.name}.` +
        (withEdits
          ? " Make the edits in their notes before publishing; it does not need another review."
          : decision === "rejected"
            ? " Open it to read their notes and resubmit."
            : ""),
    });
    return true;
  });

  return decided ? { ok: true } : explainFailure(user, id);
}

/**
 * Saves the claiming reviewer's notes without deciding, so they can come back
 * to them. Only the reviewer who holds the claim can, and nobody else can
 * read them (see getReview).
 */
export async function saveDraftNotes(
  user: CurrentUser,
  id: string,
  notes: string,
): Promise<WorkflowResult> {
  assertCompliance(user);

  // updatedAt is left alone: it is shown to the marketer, and a private note
  // should not look like activity on their request.
  const saved = await db
    .update(reviewRequests)
    .set({ draftNotes: notes })
    .where(
      and(
        eq(reviewRequests.id, id),
        eq(reviewRequests.status, "in_review"),
        eq(reviewRequests.claimedBy, user.id),
      ),
    )
    .returning({ id: reviewRequests.id });

  return saved.length > 0 ? { ok: true } : explainFailure(user, id);
}
