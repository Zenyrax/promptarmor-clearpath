import { randomUUID } from "node:crypto";
import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import {
  StorageNotConfiguredError,
  UPLOAD_URL_TTL_SECONDS,
  presignUpload,
} from "@/lib/r2";
import {
  ALLOWED_CONTENT_TYPES,
  MAX_UPLOAD_BYTES,
  formatBytes,
  uploadKeyPrefix,
} from "@/lib/uploads";

const presignSchema = z.object({
  contentType: z.enum(ALLOWED_CONTENT_TYPES, "This file type is not allowed."),
  size: z
    .number("File size is required.")
    .int()
    .positive("The file is empty.")
    .max(MAX_UPLOAD_BYTES, `Files can be at most ${formatBytes(MAX_UPLOAD_BYTES)}.`),
});

/**
 * Issues a short-lived URL the browser can PUT one file to. Marketers only.
 * The declared size is only a first check; the stored object's real size is
 * verified when the review request is submitted.
 */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "marketer",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, presignSchema);
  if (error) return error;

  // The key is chosen here, never by the client.
  const key = `${uploadKeyPrefix(user.id)}${randomUUID()}`;

  try {
    const url = await presignUpload(key, data.contentType);
    return Response.json({ key, url, expiresIn: UPLOAD_URL_TTL_SECONDS });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) {
      console.error(err.message);
      return jsonError(503, "File storage is not configured yet.");
    }
    throw err;
  }
}
