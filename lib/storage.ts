import fs from "node:fs";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { UPLOAD_DIR, getDb } from "./db/connection.ts";
import {
  deletePhotoTrash,
  hasPhotoTrash,
  insertPhotoTrash,
  isPhotoReferenced,
  listExpiredPhotoTrash,
} from "./db/items.ts";
import { PHOTO_TRASH_DAYS } from "./domain.ts";

// Cloudflare R2 / S3 Configuration from environment
const S3_ENDPOINT = process.env.R2_ENDPOINT || process.env.S3_ENDPOINT;
const S3_REGION = process.env.R2_REGION || process.env.S3_REGION || "auto";
const S3_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY_ID;
const S3_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || process.env.S3_SECRET_ACCESS_KEY;
const S3_BUCKET = process.env.R2_BUCKET || process.env.S3_BUCKET;
const S3_PUBLIC_URL = process.env.R2_PUBLIC_URL || process.env.S3_PUBLIC_URL; // Optional CDN or public URL

export const isS3Configured = Boolean(
  S3_ENDPOINT && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY && S3_BUCKET
);

export function getStorageConfig() {
  return {
    isConfigured: isS3Configured,
    bucket: S3_BUCKET || null,
    endpoint: S3_ENDPOINT || null,
    region: S3_REGION || null,
    hasPublicUrl: Boolean(S3_PUBLIC_URL),
  };
}

let s3Client: S3Client | null = null;
function getS3Client(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
      credentials: {
        accessKeyId: S3_ACCESS_KEY_ID!,
        secretAccessKey: S3_SECRET_ACCESS_KEY!,
      },
    });
  }
  return s3Client;
}

/** Tests only: swap in an in-memory client. */
export function setS3ClientForTesting(client: Pick<S3Client, "send"> | null): void {
  s3Client = client as S3Client | null;
}

/** Storage could not be read, so whether the object exists is unknown. */
export class StorageUnavailableError extends Error {
  constructor(key: string, cause: unknown) {
    super(`Storage is unavailable; could not read ${key}`, { cause });
    this.name = "StorageUnavailableError";
  }
}

function normalizeKey(filename: string): string {
  return filename.replace(/\\/g, "/").replace(/^\/+/, "");
}

function resolveLocalPath(filename: string): string {
  const clean = normalizeKey(filename);
  const safeRelPath = path.normalize(clean).replace(/^(\.\.[\/\\])+/, "");
  return path.join(UPLOAD_DIR, safeRelPath);
}

export interface PutFileOptions {
  filename: string;
  buffer: Buffer | Uint8Array;
  contentType: string;
}

/**
 * Saves a file to object storage (Cloudflare R2 / S3) if configured,
 * otherwise persists it to the local UPLOAD_DIR on disk.
 */
export async function saveFile({ filename, buffer, contentType }: PutFileOptions): Promise<string> {
  const key = normalizeKey(filename);

  if (isS3Configured) {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return key;
  }

  // Fallback to local filesystem
  const localPath = resolveLocalPath(filename);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buffer);
  return key;
}

/**
 * Retrieves a file's binary data and content type from object storage or local
 * filesystem. null means the object does not exist; an R2 failure with no local
 * copy throws StorageUnavailableError.
 */
export async function getFile(filename: string): Promise<{ buffer: Buffer; contentType?: string } | null> {
  const key = normalizeKey(filename);

  if (isS3Configured) {
    try {
      const client = getS3Client();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: S3_BUCKET,
          Key: key,
        })
      );
      if (!res.Body) throw new Error("Response had no body");
      const byteArray = await res.Body.transformToByteArray();
      return {
        buffer: Buffer.from(byteArray),
        contentType: res.ContentType,
      };
    } catch (err: unknown) {
      if ((err as { name?: string }).name === "NoSuchKey") {
        return null;
      }
      // If S3 fetch fails, also attempt local fallback in case file was stored before migration
      const localPath = resolveLocalPath(filename);
      if (fs.existsSync(localPath)) {
        return { buffer: fs.readFileSync(localPath) };
      }
      throw new StorageUnavailableError(key, err);
    }
  }

  // Local filesystem
  const localPath = resolveLocalPath(filename);
  if (!fs.existsSync(localPath)) {
    return null;
  }
  return { buffer: fs.readFileSync(localPath) };
}

/**
 * Deletes a file from storage. Never throws: returns true when the file is gone
 * or was already missing, false when the R2 or local deletion failed.
 */
export async function deleteFile(filename: string): Promise<boolean> {
  const key = normalizeKey(filename);
  let ok = true;

  if (isS3Configured) {
    try {
      const client = getS3Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: S3_BUCKET,
          Key: key,
        })
      );
    } catch (err) {
      console.warn(`[storage] Failed to delete ${key} from the bucket:`, err);
      ok = false;
    }
  }

  // Check and delete local file as well if present
  const localPath = resolveLocalPath(filename);
  try {
    fs.unlinkSync(localPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn(`[storage] Failed to delete local file ${localPath}:`, err);
      ok = false;
    }
  }
  return ok;
}

/** Deleted photos are kept this long, so an older database still finds them. */
export { PHOTO_TRASH_DAYS };

/**
 * Mark a photo for deletion once nothing references it. Call AFTER the DB row
 * has been deleted/updated so the reference check is current.
 */
export async function trashPhoto(photoPath: string | null | undefined, ownerId: number): Promise<void> {
  if (!photoPath) return;
  if (isPhotoReferenced(photoPath)) return;
  insertPhotoTrash(photoPath, ownerId, Date.now());
  try {
    await purgeExpiredPhotos({ limit: 10 });
  } catch (err) {
    console.warn("[storage] Failed to purge expired photos:", err);
  }
}

/** Delete trashed photos older than PHOTO_TRASH_DAYS, oldest first. */
export async function purgeExpiredPhotos({
  now = Date.now(),
  limit,
}: { now?: number; limit?: number } = {}): Promise<{ deleted: number; errors: number }> {
  const cutoff = now - PHOTO_TRASH_DAYS * 24 * 60 * 60 * 1000;
  let deleted = 0;
  let errors = 0;
  for (const photoPath of listExpiredPhotoTrash(cutoff, limit)) {
    if (isPhotoReferenced(photoPath)) {
      deletePhotoTrash(photoPath);
    } else if (await deleteFile(photoPath)) {
      deletePhotoTrash(photoPath);
      deleted++;
    } else {
      errors++;
    }
  }
  return { deleted, errors };
}

/**
 * Lists object keys under a prefix (cloud storage only; local mode returns []).
 */
export async function listFiles(prefix: string): Promise<{ key: string; lastModified: Date | null }[]> {
  if (!isS3Configured) return [];
  const client = getS3Client();
  const out: { key: string; lastModified: Date | null }[] = [];
  let token: string | undefined;
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: normalizeKey(prefix), ContinuationToken: token })
    );
    for (const o of res.Contents ?? []) {
      if (o.Key) out.push({ key: o.Key, lastModified: o.LastModified ?? null });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/**
 * Returns a public CDN or serving URL if configured, otherwise null.
 */
export function getPublicUrl(filename: string): string | null {
  if (S3_PUBLIC_URL) {
    const base = S3_PUBLIC_URL.replace(/\/$/, "");
    const key = normalizeKey(filename);
    return `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
  return null;
}

export interface CleanupResult {
  scanned: number;
  trashed: number;
  deleted: number;
  errors: number;
}

/** The only bucket keys cleanup may touch: uploaded item photos and avatars. */
const PHOTO_KEY = /^u\d+-(item|avatar)-[^/]+$/;

/**
 * Scans local disk and the bucket for photos that no item or user avatar
 * references, and moves them to the trash. Then purges expired trash. Trashing
 * first also protects an upload whose database row is not written yet.
 */
export async function cleanupOrphanedPhotos(): Promise<CleanupResult> {
  const d = getDb();
  const referenced = d
    .prepare(
      `SELECT photo_path AS p FROM items WHERE photo_path IS NOT NULL
       UNION SELECT avatar_path FROM users WHERE avatar_path IS NOT NULL`
    )
    .all() as { p: string }[];
  const activeBasenames = new Set(referenced.map((row) => path.basename(row.p)));

  const found = new Set<string>();
  let errors = 0;

  if (fs.existsSync(UPLOAD_DIR)) {
    for (const f of fs.readdirSync(UPLOAD_DIR)) {
      if (f.startsWith(".")) continue;
      try {
        if (fs.statSync(path.join(UPLOAD_DIR, f)).isFile()) found.add(f);
      } catch {
        errors++;
      }
    }
  }

  if (isS3Configured) {
    for (const { key } of await listFiles("u")) {
      if (PHOTO_KEY.test(key)) found.add(key);
    }
  }

  let trashed = 0;
  const now = Date.now();
  for (const name of found) {
    if (activeBasenames.has(name) || hasPhotoTrash(name)) continue;
    const owner = /^u(\d+)-/.exec(name);
    insertPhotoTrash(name, owner ? Number(owner[1]) : 0, now);
    trashed++;
  }

  const purged = await purgeExpiredPhotos();
  return { scanned: found.size, trashed, deleted: purged.deleted, errors: errors + purged.errors };
}
