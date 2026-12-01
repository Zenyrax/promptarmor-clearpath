import "server-only";
import { z } from "zod";
import type { CurrentUser } from "./auth";
import { jsonError } from "./http";
import { deleteObject, getObjectInfo } from "./r2";
import type { ResubmittedFile, VerifiedFile } from "./reviews";
import {
  MAX_FILES_PER_REQUEST,
  MAX_UPLOAD_BYTES,
  formatBytes,
  isAllowedContentType,
  uploadKeyPrefix,
} from "./uploads";

/** A file the browser says it uploaded: the storage key and a display name. */
export const uploadedFileSchema = z.object({
  key: z.string().min(1).max(200),
  filename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    // Display name only, but keep path separators and control characters
    // out of it.
    .transform((name) => name.replace(/[\\/\u0000-\u001f]/g, "_")),
});

export type UploadedFile = z.infer<typeof uploadedFileSchema>;

/** A fresh upload, or the id of a file already on the request being revised. */
export const submittedFileSchema = z.union([
  uploadedFileSchema,
  z.object({ fileId: z.uuid() }),
]);

export const TOO_MANY_FILES_MESSAGE = `A request can have at most ${MAX_FILES_PER_REQUEST} files.`;

const UUID_SUFFIX = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Confirms each claimed upload really exists in storage, belongs to this
 * user, and is within the size and type rules. Sizes and types come from
 * storage, not from the client.
 */
export async function verifyUploadedFiles(
  user: CurrentUser,
  uploads: UploadedFile[],
): Promise<{ files: VerifiedFile[] } | { error: Response }> {
  const prefix = uploadKeyPrefix(user.id);
  if (new Set(uploads.map((upload) => upload.key)).size !== uploads.length) {
    return { error: jsonError(400, "The same file was listed twice.") };
  }

  const files: VerifiedFile[] = [];
  for (const upload of uploads) {
    if (
      !upload.key.startsWith(prefix) ||
      !UUID_SUFFIX.test(upload.key.slice(prefix.length))
    ) {
      return {
        error: jsonError(400, `"${upload.filename}" is not your upload.`),
      };
    }

    const info = await getObjectInfo(upload.key);
    if (!info) {
      return {
        error: jsonError(400, `"${upload.filename}" did not finish uploading.`),
      };
    }
    if (
      info.sizeBytes > MAX_UPLOAD_BYTES ||
      !isAllowedContentType(info.contentType)
    ) {
      await deleteObject(upload.key).catch(() => {});
      return {
        error: jsonError(
          400,
          `"${upload.filename}" is over ${formatBytes(MAX_UPLOAD_BYTES)} or not an allowed file type.`,
        ),
      };
    }

    files.push({ r2Key: upload.key, filename: upload.filename, ...info });
  }
  return { files };
}

/**
 * Verifies the fresh uploads in a mixed list and returns it in the shape the
 * data layer takes, keeping the order.
 */
export async function resolveSubmittedFiles(
  user: CurrentUser,
  submitted: z.infer<typeof submittedFileSchema>[],
): Promise<{ files: ResubmittedFile[] } | { error: Response }> {
  const keptIds = submitted.flatMap((file) =>
    "fileId" in file ? [file.fileId] : [],
  );
  if (new Set(keptIds).size !== keptIds.length) {
    return { error: jsonError(400, "The same file was listed twice.") };
  }
  const uploads = submitted.flatMap((file) => ("key" in file ? [file] : []));
  const verified = await verifyUploadedFiles(user, uploads);
  if ("error" in verified) return verified;
  const byKey = new Map(verified.files.map((file) => [file.r2Key, file]));

  return {
    files: submitted.map((file) =>
      "key" in file
        ? { kind: "new", file: byKey.get(file.key)! }
        : { kind: "kept", fileId: file.fileId },
    ),
  };
}
