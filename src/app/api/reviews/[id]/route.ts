import { z } from "zod";
import { checkNeededBy, neededBySchema } from "@/lib/needed-by-validation";
import { CHANNELS } from "@/db/schema";
import { MAX_AFFILIATE_NAME_LENGTH } from "@/lib/affiliate";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { StorageNotConfiguredError, presignDownload } from "@/lib/r2";
import {
  FileAlreadyAttachedError,
  ProductNotAvailableError,
  getReview,
  updateDraft,
} from "@/lib/reviews";
import {
  TOO_MANY_FILES_MESSAGE,
  resolveSubmittedFiles,
  submittedFileSchema,
} from "@/lib/upload-verification";
import { MAX_FILES_PER_REQUEST } from "@/lib/uploads";
import { readReviewId } from "@/lib/workflow-http";

type Context = { params: Promise<{ id: string }> };

/** One request with file links and version history. Drafts: author only. */
export async function GET(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest();
  if (error) return error;

  const id = await readReviewId(params);
  const review = id ? await getReview(id, user) : null;
  if (!review) return jsonError(404, "Review request not found.");

  try {
    const files = await Promise.all(
      review.files.map(async ({ r2Key, ...file }) => ({
        ...file,
        // Short-lived link; the bucket itself is private.
        url: await presignDownload(r2Key, file.filename),
      })),
    );
    return Response.json({ review: { ...review, files } });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) {
      console.error(err.message);
      return jsonError(503, "File storage is not configured yet.");
    }
    throw err;
  }
}

const updateDraftSchema = z
  .object({
    // Only used on a first version; later versions keep the asset's.
    title: z
      .string()
      .trim()
      .min(1, "Title is required.")
      .max(200, "Title can be at most 200 characters.")
      .optional(),
    productId: z.uuid("Choose a product.").optional(),
    channel: z
      .enum(CHANNELS, "Choose where this will be published.")
      .optional(),
    affiliateName: z
      .string()
      .trim()
      .max(
        MAX_AFFILIATE_NAME_LENGTH,
        `The affiliate name can be at most ${MAX_AFFILIATE_NAME_LENGTH} characters.`,
      )
      .optional(),
    // Can change on any version.
    neededBy: neededBySchema,
    copy: z.string().trim().max(50_000, "Copy is too long.").default(""),
    notes: z.string().trim().max(10_000, "Notes are too long.").default(""),
    // In display order: fresh uploads, or ids of files already on the draft.
    files: z
      .array(submittedFileSchema)
      .max(MAX_FILES_PER_REQUEST, TOO_MANY_FILES_MESSAGE)
      .default([]),
    // true sends the draft for review; false just saves it.
    submit: z.boolean().default(false),
    // The AI pre-check the marketer was shown for this content, if any.
    aiCheckId: z.uuid().optional(),
  })
  .refine(
    (value) => value.channel !== "affiliate" || Boolean(value.affiliateName),
    { message: "Name the affiliate partner.", path: ["affiliateName"] },
  )
  .refine(
    (value) => !value.submit || value.copy.length > 0 || value.files.length > 0,
    { message: "Add copy or at least one file to review.", path: ["copy"] },
  )
  .superRefine((value, ctx) => checkNeededBy(value, value.submit, ctx));

/** Saves a draft, and with `submit: true` sends it for review. Author only. */
export async function PATCH(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "marketer",
  });
  if (authError) return authError;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  const { data, error } = await parseJsonBody(request, updateDraftSchema);
  if (error) return error;

  try {
    const resolved = await resolveSubmittedFiles(user, data.files);
    if ("error" in resolved) return resolved.error;

    const result = await updateDraft(user, id, {
      title: data.title,
      productId: data.productId,
      channel: data.channel,
      affiliateName: data.affiliateName,
      neededBy: data.neededBy,
      copy: data.copy,
      notes: data.notes,
      files: resolved.files,
      submit: data.submit,
      aiCheckId: data.aiCheckId,
    });
    if (!result.ok) {
      const status = { not_found: 404, conflict: 409, invalid: 400 }[
        result.reason
      ];
      return jsonError(status, result.message);
    }
    return Response.json({ id: result.id });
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
