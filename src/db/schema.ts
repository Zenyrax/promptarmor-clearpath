import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const USER_ROLES = ["marketer", "compliance"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const REVIEW_STATUSES = [
  // Saved by the marketer but not sent: only its author can see it.
  "draft",
  "pending",
  // Claimed by one compliance reviewer; only they can decide it.
  "in_review",
  "changes_requested",
  "approved",
  "rejected",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Where the material will be published. */
export const CHANNELS = [
  "email",
  "social",
  "display",
  "search",
  "affiliate",
  "website",
  "direct_mail",
  "other",
] as const;
export type Channel = (typeof CHANNELS)[number];

/** Statuses that still need attention and so appear in the shared table. */
export const OPEN_REVIEW_STATUSES = [
  "pending",
  "in_review",
  "changes_requested",
] as const satisfies readonly ReviewStatus[];

/** Statuses where compliance has made its decision. */
export const CLOSED_REVIEW_STATUSES = [
  "approved",
  "rejected",
] as const satisfies readonly ReviewStatus[];
export type ReviewDecision = (typeof CLOSED_REVIEW_STATUSES)[number];

export const userRole = pgEnum("user_role", USER_ROLES);
export const reviewStatus = pgEnum("review_status", REVIEW_STATUSES);
export const channel = pgEnum("channel", CHANNELS);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Always stored lowercase.
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * A financial product ClearPath markets, such as a credit card. Compliance
 * creates them and attaches guidelines and templates; every request is for
 * one. A product is archived rather than deleted, since requests refer to it:
 * an archived product can no longer be chosen for new requests.
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    // A sentence on what the product is, shown on the products page.
    description: text("description").notNull().default(""),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    // Null for the products that existed before products could be created.
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Two products cannot share a name, whatever its capitalisation.
    uniqueIndex("products_name_idx").on(sql`lower(${table.name})`),
  ],
);

/**
 * A piece of marketing material. It is reviewed through one or more review
 * requests: the first submission, then a new request each time the marketer
 * revises it after a rejection.
 */
export const reviewAssets = pgTable("review_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  // The financial product the material promotes.
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  // Where it will be published. Affiliate material is published by a third
  // party on ClearPath's behalf, which reviewers treat with extra care.
  channel: channel("channel").notNull(),
  // The partner publishing it, when the channel is "affiliate". Null otherwise.
  affiliateName: text("affiliate_name"),
  // The campaign's launch date, which tells reviewers what to work on first.
  // A calendar date with no time or zone, as "YYYY-MM-DD". Required to submit;
  // null only on drafts that have not set it and on assets created before it
  // existed.
  neededBy: date("needed_by", { mode: "string" }),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** One submission of an asset for review: its copy, notes, files and outcome. */
export const reviewRequests = pgTable(
  "review_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => reviewAssets.id, { onDelete: "cascade" }),
    // 1 for the first submission, 2 for the first resubmission, and so on.
    version: integer("version").notNull().default(1),
    copy: text("copy").notNull().default(""),
    notes: text("notes").notNull().default(""),
    status: reviewStatus("status").notNull().default("pending"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    // The compliance reviewer who claimed the request. Set while it is in
    // review and kept after the decision, so it also records who decided.
    claimedBy: uuid("claimed_by").references(() => users.id),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNotes: text("decision_notes").notNull().default(""),
    // An approval on condition that the marketer makes the edits listed in
    // the decision notes before publishing. No new version is reviewed.
    withRequiredEdits: boolean("with_required_edits").notNull().default(false),
    // The claiming reviewer's unfinished notes, saved while they are still
    // reviewing. Private to them; cleared when they decide or release.
    draftNotes: text("draft_notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("review_requests_status_created_at_idx").on(
      table.status,
      table.createdAt,
    ),
    uniqueIndex("review_requests_asset_version_idx").on(
      table.assetId,
      table.version,
    ),
    // An asset can have at most one request that has not been decided (a
    // draft counts), so two resubmissions sent at the same moment cannot
    // both be created.
    uniqueIndex("review_requests_one_undecided_per_asset_idx")
      .on(table.assetId)
      .where(sql`${table.status} not in ('approved', 'rejected')`),
  ],
);

/** A file uploaded to R2 and attached to one review request. */
export const reviewFiles = pgTable(
  "review_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reviewRequestId: uuid("review_request_id")
      .notNull()
      .references(() => reviewRequests.id, { onDelete: "cascade" }),
    // The same stored object can appear on several requests for one asset,
    // when a resubmission keeps a file from the previous version.
    r2Key: text("r2_key").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    // Order the marketer chose the files in, starting at 0.
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("review_files_review_request_id_idx").on(table.reviewRequestId),
    uniqueIndex("review_files_request_key_idx").on(
      table.reviewRequestId,
      table.r2Key,
    ),
  ],
);

export const NOTIFICATION_STATUSES = [
  // New: shown at the top of the recipient's screen.
  "open",
  // Dismissed from the top, still listed on the notifications page.
  "acknowledged",
  // Removed by the recipient. Kept as a row, never shown again.
  "deleted",
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const notificationStatus = pgEnum(
  "notification_status",
  NOTIFICATION_STATUSES,
);

/** A message for one user, such as "your request was approved". */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Who it is for.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    heading: text("heading").notNull(),
    body: text("body").notNull(),
    status: notificationStatus("status").notNull().default("open"),
    // The request it is about, if any, so the message can link to it.
    reviewRequestId: uuid("review_request_id").references(
      () => reviewRequests.id,
      { onDelete: "cascade" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notifications_user_status_created_at_idx").on(
      table.userId,
      table.status,
      table.createdAt,
    ),
  ],
);

export const AI_VERDICTS = ["likely_to_pass", "unlikely_to_pass"] as const;
export type AiVerdict = (typeof AI_VERDICTS)[number];

export const aiVerdict = pgEnum("ai_verdict", AI_VERDICTS);

/** One problem the AI pre-check found. Stored as JSON on the check. */
export type AiCheckIssue = {
  severity: "blocking" | "minor";
  /** "copy", or the name of the file the problem is in. */
  source: string;
  /** The words at fault, quoted from the material. May be empty. */
  quote: string;
  problem: string;
  suggestion: string;
};

/**
 * The result of an AI pre-check a marketer ran before submitting. It is
 * advisory: it decides whether they see a warning, never the outcome. It is
 * linked to a review request once that exact content is submitted, so the
 * reviewer can see what the AI said.
 */
export const aiChecks = pgTable(
  "ai_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Who ran it.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Set when the checked content is submitted. Null for checks whose
    // content was edited again or never sent.
    reviewRequestId: uuid("review_request_id").references(
      () => reviewRequests.id,
      { onDelete: "cascade" },
    ),
    verdict: aiVerdict("verdict").notNull(),
    summary: text("summary").notNull(),
    issues: jsonb("issues").$type<AiCheckIssue[]>().notNull(),
    // Files that could not be included, each with the reason.
    skippedFiles: jsonb("skipped_files")
      .$type<{ filename: string; reason: string }[]>()
      .notNull(),
    // Fingerprint of the copy and files that were checked, so a check is only
    // attached to a request with exactly that content.
    contentHash: text("content_hash").notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_checks_review_request_id_idx").on(table.reviewRequestId),
  ],
);

/**
 * A piece of guidance compliance has written for one product, such as
 * "Any rate must be quoted as an APR". Guidelines are soft: they are shown to
 * marketers while they write, and given to the AI pre-check as the company's
 * own guidance. Nothing is matched word for word.
 */
export const guidelines = pgTable(
  "guidelines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    text: text("text").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("guidelines_product_created_at_idx").on(
      table.productId,
      table.createdAt,
    ),
  ],
);

/**
 * Pre-written copy that compliance provides for one product. A marketer
 * can start a request from a template instead of a blank page, so the first
 * draft already has the disclosures compliance expects.
 */
export const templates = pgTable(
  "templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    name: text("name").notNull(),
    body: text("body").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("templates_product_created_at_idx").on(
      table.productId,
      table.createdAt,
    ),
  ],
);
