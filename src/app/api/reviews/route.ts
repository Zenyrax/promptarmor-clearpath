import { z } from "zod";
import { checkNeededBy, neededBySchema } from "@/lib/needed-by-validation";
import { CHANNELS } from "@/db/schema";
import { MAX_AFFILIATE_NAME_LENGTH } from "@/lib/affiliate";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { StorageNotConfiguredError } from "@/lib/r2";
import {
  FileAlreadyAttachedError,
  ProductNotAvailableError,
  REVIEW_SORTS,
  REVIEW_VIEWS,
  SORT_DIRECTIONS,
  createReview,
  listClaimedBy,
  listDrafts,
  listReviews,
  parseListOptions,
} from "@/lib/reviews";
import {
  TOO_MANY_FILES_MESSAGE,
  uploadedFileSchema,
  verifyUploadedFiles,
} from "@/lib/upload-verification";
import { MAX_FILES_PER_REQUEST } from "@/lib/uploads";

/**
 * `?view=open` (default), `?view=approved` or `?view=rejected`, optionally
 * with `q` (search title and submitter), `sort` and `dir`. A reviewer gets
 * every request in the view; a marketer only their own.
 * `?view=mine` for a compliance reviewer: what they have claimed and not yet
 * decided. `?view=drafts` for a marketer: their own unsent drafts.
 */
export async function GET(request: Request) {
  const { user, error } = await authenticateRequest();
  if (error) return error;

  const params = new URL(request.url).searchParams;
  const requested = params.get("view") ?? "open";
  if (requested === "mine") {
    if (user.role !== "compliance") {
      return jsonError(403, "Your role cannot do this.");
    }
    return Response.json({ reviews: await listClaimedBy(user) });
  }

  if (requested === "drafts") {
    if (user.role !== "marketer") {
      return jsonError(403, "Your role cannot do this.");
    }
    return Response.json({ reviews: await listDrafts(user) });
  }

  const view = z.enum(REVIEW_VIEWS).safeParse(requested);
  if (!view.success) {
    return jsonError(
      400,
      `view must be one of: ${REVIEW_VIEWS.join(", ")}, mine, drafts.`,
    );
  }

  for (const [name, allowed] of [
    ["sort", REVIEW_SORTS],
    ["dir", SORT_DIRECTIONS],
  ] as const) {
    const value = params.get(name);
    if (value !== null && !(allowed as readonly string[]).includes(value)) {
      return jsonError(400, `${name} must be one of: ${allowed.join(", ")}.`);
    }
  }

  const options = parseListOptions((name) => params.get(name), view.data);
  return Response.json({
    reviews: await listReviews(user, view.data, options),
  });
}

const createSchema = z
  .object({
    title: z
      .string("Title is required.")
      .trim()
      .min(1, "Title is required.")
      .max(200, "Title can be at most 200 characters."),
    productId: z.uuid("Choose a product."),
    channel: z.enum(CHANNELS, "Choose where this will be published."),
    affiliateName: z
      .string()
      .trim()
      .max(
        MAX_AFFILIATE_NAME_LENGTH,
        `The affiliate name can be at most ${MAX_AFFILIATE_NAME_LENGTH} characters.`,
      )
      .optional(),
    neededBy: neededBySchema,
    copy: z.string().trim().max(50_000, "Copy is too long.").default(""),
    notes: z.string().trim().max(10_000, "Notes are too long.").default(""),
    files: z
      .array(uploadedFileSchema)
      .max(MAX_FILES_PER_REQUEST, TOO_MANY_FILES_MESSAGE)
      .default([]),
    // true saves it as a draft only the author can see, and lets it be
    // incomplete; false (the default) sends it for review.
    draft: z.boolean().default(false),
    // The AI pre-check the marketer was shown for this content, if any.
    aiCheckId: z.uuid().optional(),
  })
  .refine(
    (value) => value.channel !== "affiliate" || Boolean(value.affiliateName),
    { message: "Name the affiliate partner.", path: ["affiliateName"] },
  )
  .refine(
    (value) => value.draft || value.copy.length > 0 || value.files.length > 0,
    { message: "Add copy or at least one file to review.", path: ["copy"] },
  )
  .superRefine((value, ctx) => checkNeededBy(value, !value.draft, ctx));

/**
 * Creates a new asset and its first review request, either sent for review
 * or saved as a draft. Marketers only.
 */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "marketer",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  try {
    const result = await verifyUploadedFiles(user, data.files);
    if ("error" in result) return result.error;

    const review = await createReview(user, {
      title: data.title,
      productId: data.productId,
      channel: data.channel,
      affiliateName: data.affiliateName,
      neededBy: data.neededBy,
      copy: data.copy,
      notes: data.notes,
      files: result.files,
      asDraft: data.draft,
      aiCheckId: data.aiCheckId,
    });
    return Response.json({ id: review.id }, { status: 201 });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) {
      console.error(err.message);
      return jsonError(503, "File storage is not configured yet.");
    }
    if (err instanceof ProductNotAvailableError) {
      return jsonError(
        400,
        "That product is no longer offered. Choose another.",
      );
    }
    if (err instanceof FileAlreadyAttachedError) {
      return jsonError(
        409,
        "One of these files is already on another request.",
      );
    }
    throw err;
  }
}
