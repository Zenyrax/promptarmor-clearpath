import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const UPLOAD_URL_TTL_SECONDS = 5 * 60;
export const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

export class StorageNotConfiguredError extends Error {
  constructor(missing: string[]) {
    super(`File storage is not configured. Missing: ${missing.join(", ")}.`);
    this.name = "StorageNotConfiguredError";
  }
}

let cached: { client: S3Client; bucket: string; fingerprint: string } | undefined;

function getStorage() {
  const env = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET: process.env.R2_BUCKET,
  };
  const missing = Object.entries(env)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) throw new StorageNotConfiguredError(missing);

  // Rebuild the client if the settings change, so editing .env.local takes
  // effect without restarting the dev server.
  const fingerprint = Object.values(env).join("\n");
  if (cached?.fingerprint === fingerprint) return cached;

  cached = {
    fingerprint,
    bucket: env.R2_BUCKET!,
    client: new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
      // Otherwise the SDK adds checksum parameters to presigned URLs that a
      // plain browser PUT cannot satisfy.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
  return cached;
}

/**
 * A URL that allows one PUT to exactly `key` with exactly `contentType`.
 * Anyone holding the URL can use it until it expires, so only hand it to an
 * authorised user.
 */
export async function presignUpload(key: string, contentType: string) {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
    {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(["content-type"]),
    },
  );
}

export async function presignDownload(key: string, filename: string) {
  const { client, bucket } = getStorage();
  const asciiName = filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
  );
}

/** Size and type of a stored object, or null if nothing was uploaded there. */
export async function getObjectInfo(key: string) {
  const { client, bucket } = getStorage();
  try {
    const head = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
    return {
      sizeBytes: head.ContentLength ?? 0,
      contentType: head.ContentType ?? "application/octet-stream",
    };
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404) return null;
    throw error;
  }
}

/** The whole object in memory. Check its size first; this does not limit it. */
export async function getObjectBytes(key: string) {
  const { client, bucket } = getStorage();
  const object = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  if (!object.Body) throw new Error(`Stored object ${key} has no body.`);
  return Buffer.from(await object.Body.transformToByteArray());
}

export async function deleteObject(key: string) {
  const { client, bucket } = getStorage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
