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
import { PHOTO_KEY, backupBucketConfig } from "./bucket-config.ts";
import { PHOTO_TRASH_DAYS } from "./domain.ts";
import { itemPhotoName, photoOf, thumbName } from "./photo-names.ts";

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

const backup = backupBucketConfig(process.env);
if (backup.error) console.error(`[storage] Photo backup is off: ${backup.error}`);
export const backupBucket = backup.config?.bucket ?? null;

let backupClient: S3Client | null = null;
function sendToBackup(): { client: S3Client; bucket: string } | null {
  if (!backup.config) return null;
  const { bucket, endpoint, region, accessKeyId, secretAccessKey } = backup.config;
  backupClient ??= new S3Client({ region, endpoint, credentials: { accessKeyId, secretAccessKey } });
  return { client: backupClient, bucket };
}

/** Tests only: swap in an in-memory client. */
export function setBackupS3ClientForTesting(client: Pick<S3Client, "send"> | null): void {
  backupClient = client as S3Client | null;
}

export async function saveBackupFile({ filename, buffer, contentType }: PutFileOptions): Promise<void> {
  const target = sendToBackup();
  if (!target) return;
  await target.client.send(
    new PutObjectCommand({ Bucket: target.bucket, Key: normalizeKey(filename), Body: buffer, ContentType: contentType })
  );
}

export async function listBackupFiles(prefix: string): Promise<StoredObject[]> {
  const target = sendToBackup();
  return target ? listBucket(target.client, target.bucket, prefix) : [];
}

export async function deleteBackupFile(filename: string): Promise<void> {
  const target = sendToBackup();
  if (!target) return;
  await target.client.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: normalizeKey(filename) }));
}

async function readObject(client: S3Client, bucket: string, key: string) {
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!res.Body) throw new Error("Response had no body");
  return { buffer: Buffer.from(await res.Body.transformToByteArray()), contentType: res.ContentType };
}

/** The backup copy of a photo, or null. Never used for database snapshots. */
async function readFromBackup(key: string): Promise<{ buffer: Buffer; contentType?: string } | null> {
  const target = PHOTO_KEY.test(key) ? sendToBackup() : null;
  if (!target) return null;
  try {
    return await readObject(target.client, target.bucket, key);
  } catch (err) {
    if ((err as { name?: string }).name !== "NoSuchKey") {
      console.warn(`[storage] Failed to read ${key} from the backup bucket:`, err);
    }
    return null;
  }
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
    // Not awaited: the upload succeeded, and the daily sync covers a failed copy.
    if (PHOTO_KEY.test(key)) {
      void saveBackupFile({ filename: key, buffer, contentType }).catch((err) =>
        console.warn(`[storage] Failed to copy ${key} to the backup bucket:`, err)
      );
    }
    return key;
  }

  // Fallback to local filesystem
  const localPath = resolveLocalPath(filename);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, buffer);
  return key;
}

export interface ItemPhoto {
  ownerId: number;
  itemId: number;
  ext: string;
  buffer: Buffer | Uint8Array;
  contentType: string;
  /** The small copy, already checked. */
  thumb: Buffer | Uint8Array | null;
}

/** Saves a photo and its small copy. Returns the photo's name. */
export async function saveItemPhoto({ ownerId, itemId, ext, buffer, contentType, thumb }: ItemPhoto): Promise<string> {
  const now = Date.now();
  let filename = itemPhotoName(ownerId, itemId, ext, false, now);
  // The small copy goes first, so a name with -t is only used once it exists.
  if (thumb) {
    const saved = itemPhotoName(ownerId, itemId, ext, true, now);
    try {
      await saveFile({ filename: thumbName(saved)!, buffer: thumb, contentType: "image/jpeg" });
      filename = saved;
    } catch (err) {
      console.warn("[storage] Failed to save a small photo:", err);
    }
  }
  await saveFile({ filename, buffer, contentType });
  return filename;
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
      return await readObject(getS3Client(), S3_BUCKET!, key);
    } catch (err: unknown) {
      const copy = await readFromBackup(key);
      if (copy) return copy;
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

  if (PHOTO_KEY.test(key)) {
    try {
      await deleteBackupFile(key);
    } catch (err) {
      console.warn(`[storage] Failed to delete ${key} from the backup bucket:`, err);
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

  const thumb = thumbName(key);
  if (thumb && !(await deleteFile(thumb))) ok = false;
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

export interface StoredObject {
  key: string;
  lastModified: Date | null;
}

async function listBucket(client: S3Client, bucket: string, prefix: string): Promise<StoredObject[]> {
  const out: StoredObject[] = [];
  let token: string | undefined;
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: normalizeKey(prefix), ContinuationToken: token })
    );
    for (const o of res.Contents ?? []) {
      if (o.Key) out.push({ key: o.Key, lastModified: o.LastModified ?? null });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/**
 * Lists object keys under a prefix (cloud storage only; local mode returns []).
 */
export async function listFiles(prefix: string): Promise<StoredObject[]> {
  return isS3Configured ? listBucket(getS3Client(), S3_BUCKET!, prefix) : [];
}

export interface PhotoSyncResult {
  copied: number;
  /** Referenced photos the main bucket no longer holds and no copy exists of. */
  missing: number;
  errors: number;
}

// On globalThis so that separate server bundles still share one run.
const running = globalThis as { smplPhotoSync?: Promise<PhotoSyncResult> | null };

/** Copy photos the backup bucket lacks. Overlapping calls share one run. */
export function syncPhotoBackup(): Promise<PhotoSyncResult> {
  running.smplPhotoSync ??= runPhotoBackupSync().finally(() => {
    running.smplPhotoSync = null;
  });
  return running.smplPhotoSync;
}

async function runPhotoBackupSync(): Promise<PhotoSyncResult> {
  const result: PhotoSyncResult = { copied: 0, missing: 0, errors: 0 };
  const target = sendToBackup();
  if (!target) return result;

  const photoKeys = (objects: StoredObject[]) => new Set(objects.map((o) => o.key).filter((k) => PHOTO_KEY.test(k)));
  const main = photoKeys(await listFiles("u"));
  const copies = photoKeys(await listBackupFiles("u"));

  for (const key of main) {
    if (copies.has(key)) continue;
    // Checked just before writing, so a photo deleted meanwhile is not revived.
    const wanted = () => isPhotoReferenced(photoOf(key)) || hasPhotoTrash(photoOf(key));
    if (!wanted()) continue;
    try {
      const file = await readObject(getS3Client(), S3_BUCKET!, key);
      if (!wanted()) continue;
      await saveBackupFile({
        filename: key,
        buffer: file.buffer,
        contentType: file.contentType || "application/octet-stream",
      });
      result.copied++;
    } catch (err) {
      console.warn(`[storage] Failed to back up ${key}:`, err);
      result.errors++;
    }
  }

  const referenced = getDb()
    .prepare(
      `SELECT photo_path AS p FROM items WHERE photo_path IS NOT NULL
       UNION SELECT avatar_path FROM users WHERE avatar_path IS NOT NULL`
    )
    .all() as { p: string }[];
  result.missing = referenced.filter(({ p }) => {
    const key = path.basename(p);
    return PHOTO_KEY.test(key) && !main.has(key) && !copies.has(key);
  }).length;
  return result;
}

export interface CleanupResult {
  scanned: number;
  trashed: number;
  deleted: number;
  errors: number;
}

/**
 * Scans local disk and the bucket for photos that no item or user avatar
 * references, and moves them to the trash. Then purges expired trash. Trashing
 * first also protects an upload whose database row is not written yet.
 *
 * A small copy counts as its photo. A lone one is trashed under the photo's
 * name, which deletes it with the photo after 30 days.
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
        if (fs.statSync(path.join(UPLOAD_DIR, f)).isFile()) found.add(photoOf(f));
      } catch {
        errors++;
      }
    }
  }

  if (isS3Configured) {
    for (const { key } of await listFiles("u")) {
      if (PHOTO_KEY.test(key)) found.add(photoOf(key));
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
