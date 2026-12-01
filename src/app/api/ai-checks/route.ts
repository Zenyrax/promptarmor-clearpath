import { z } from "zod";
import { CHANNELS } from "@/db/schema";
import { AiCheckUnavailableError, runAiCheck } from "@/lib/ai-check";
import { MAX_AFFILIATE_NAME_LENGTH } from "@/lib/affiliate";
import { authenticateRequest } from "@/lib/auth";
import { listGuidelinesFor } from "@/lib/guidelines";
import { jsonError, parseJsonBody } from "@/lib/http";
import { getProduct } from "@/lib/products";
import { StorageNotConfiguredError } from "@/lib/r2";
import { getOwnFiles, type VerifiedFile } from "@/lib/reviews";
import {
  TOO_MANY_FILES_MESSAGE,
  submittedFileSchema,
  verifyUploadedFiles,
} from "@/lib/upload-verification";
import { MAX_FILES_PER_REQUEST } from "@/lib/uploads";

const checkSchema = z
  .object({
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
    copy: z.string().trim().max(50_000, "Copy is too long.").default(""),
    notes: z.string().trim().max(10_000, "Notes are too long.").default(""),
    // The same list the submission will send: fresh uploads, and ids of
    // files kept from `sourceRequestId` (the draft or the rejected version).
    files: z
      .array(submittedFileSchema)
      .max(MAX_FILES_PER_REQUEST, TOO_MANY_FILES_MESSAGE)
      .default([]),
    sourceRequestId: z.uuid().optional(),
  })
  .refine(
    (value) => value.channel !== "affiliate" || Boolean(value.affiliateName),
    { message: "Name the affiliate partner.", path: ["affiliateName"] },
  )
  .refine((value) => value.copy.length > 0 || value.files.length > 0, {
    message: "Add copy or at least one file to check.",
    path: ["copy"],
  });

/**
 * Runs the AI pre-check on material a marketer is about to submit, and
 * returns its verdict and feedback. Marketers only.
 *
 * Answers 503 when the check cannot run (no API key, the model is
 * unreachable or declines). The form treats that as "unavailable" and lets
 * the submission go ahead, so an outage never blocks marketing.
 */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "marketer",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, checkSchema);
  if (error) return error;

  // An archived product is fine here: a draft may still be for one.
  const product = await getProduct(data.productId);
  if (!product) return jsonError(400, "Choose a product.");

  try {
    const uploads = data.files.flatMap((file) => ("key" in file ? [file] : []));
    const verified = await verifyUploadedFiles(user, uploads);
    if ("error" in verified) return verified.error;
    const uploadByKey = new Map(verified.files.map((f) => [f.r2Key, f]));

    const keptIds = data.files.flatMap((file) =>
      "fileId" in file ? [file.fileId] : [],
    );
    const kept = await getOwnFiles(user, data.sourceRequestId, keptIds);
    if (kept.size !== keptIds.length) {
      return jsonError(400, "A file to keep is not part of this request.");
    }

    // Same order as the form, which is the order they will be stored in.
    const files: VerifiedFile[] = data.files.map((file) =>
      "key" in file ? uploadByKey.get(file.key)! : kept.get(file.fileId)!,
    );

    const result = await runAiCheck(user, {
      productId: product.id,
      productName: product.name,
      channel: data.channel,
      affiliateName: data.affiliateName,
      copy: data.copy,
      notes: data.notes,
      guidelines: (await listGuidelinesFor(product.id)).map(
        (guideline) => guideline.text,
      ),
      files,
    });
    return Response.json(result);
  } catch (err) {
    if (err instanceof AiCheckUnavailableError) {
      console.error(`AI check unavailable: ${err.message}`);
      return jsonError(503, "The AI check is unavailable right now.");
    }
    if (err instanceof StorageNotConfiguredError) {
      console.error(err.message);
      return jsonError(503, "File storage is not configured yet.");
    }
    throw err;
  }
}
