// Upload rules shared by the browser form and the server checks.

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_FILES_PER_REQUEST = 10;

export const ALLOWED_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

export function isAllowedContentType(type: string) {
  return (ALLOWED_CONTENT_TYPES as readonly string[]).includes(type);
}

export function formatBytes(bytes: number) {
  const trim = (value: number) => value.toFixed(1).replace(/\.0$/, "");
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${trim(bytes / 1024)} KB`;
  return `${trim(bytes / (1024 * 1024))} MB`;
}

/** Object keys are `uploads/<uploader id>/<random uuid>`. */
export function uploadKeyPrefix(userId: string) {
  return `uploads/${userId}/`;
}
