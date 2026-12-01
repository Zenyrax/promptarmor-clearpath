import { z } from "zod";
import { checkNeededBy, neededBySchema } from "@/lib/needed-by-validation";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { StorageNotConfiguredError } from "@/lib/r2";
import { FileAlreadyAttachedError, resubmitReview } from "@/lib/reviews";
import {
  TOO_MANY_FILES_MESSAGE,
  resolveSubmittedFiles,
  submittedFileSchema,
} from "@/lib/upload-verification";
import { MAX_FILES_PER_REQUEST } from "@/lib/uploads";
import { readReviewId } from "@/lib/workflow-http";

const resubmitSchema = z
  .object({
    // The asset's launch date, which the marketer can move when revising.
    neededBy: neededBySchema,
    copy: z.string().trim().max(50_000, "Copy is too long.").default(""),
    notes: z.string().trim().max(10_000, "Notes are too long.").default(""),
    // In display order. Each entry is either a fresh upload or the id of a
    // file on the rejected version that should be kept.
    files: z
      .array(submittedFileSchema)
      .max(MAX_FILES_PER_REQUEST, TOO_MANY_FILES_MESSAGE)
      .default([]),
    // true saves the new version as a draft instead of sending it.
    draft: z.boolean().default(false),
    // The AI pre-check the marketer was shown for this content, if any.
    aiCheckId: z.uuid().optional(),
  })
  .refine(
    (value) => value.draft || value.copy.length > 0 || value.files.length > 0,
    { message: "Add copy or at least one file to review.", path: ["copy"] },
  )
  .superRefine((value, ctx) => checkNeededBy(value, !value.draft, ctx));

/**
 * Submits a revised version of a rejected request as the asset's next review
 * request. Marketers only, and only while the rejected request is the latest.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error: authError } = await authenticateRequest({
    role: "marketer",
  });
  if (authError) return authError;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  const { data, error } = await parseJsonBody(request, resubmitSchema);
  if (error) return error;

  try {
    const resolved = await resolveSubmittedFiles(user, data.files);
    if ("error" in resolved) return resolved.error;

    const result = await resubmitReview(user, id, {
      neededBy: data.neededBy,
      copy: data.copy,
      notes: data.notes,
      files: resolved.files,
      asDraft: data.draft,
      aiCheckId: data.aiCheckId,
    });
    if (!result.ok) {
      const status = { not_found: 404, conflict: 409, invalid: 400 }[
        result.reason
      ];
      return jsonError(status, result.message);
    }
    return Response.json({ id: result.id }, { status: 201 });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) {
      console.error(err.message);
      return jsonError(503, "File storage is not configured yet.");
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
