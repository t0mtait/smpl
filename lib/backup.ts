import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, getDb } from "./db/connection.ts";
import {
  isS3Configured,
  saveFile,
  getFile,
  getStorageConfig,
  listFiles,
  deleteFile,
  backupBucket,
  saveBackupFile,
  listBackupFiles,
  deleteBackupFile,
  syncPhotoBackup,
  type PhotoSyncResult,
} from "./storage.ts";

export interface BackupCounts {
  users: number;
  items: number;
  disposals: number;
  wishlist: number;
  categories?: number;
}

export interface BackupStatus {
  configured: boolean;
  bucket: string | null;
  lastBackupTime: string | null;
  lastStatus: "idle" | "success" | "error";
  lastError: string | null;
  sqliteSize?: number;
  jsonSize?: number;
  counts?: BackupCounts;
  /** The second bucket, when one is configured. */
  backupBucket?: string | null;
  lastPhotoSync?: PhotoSyncResult & { time: string };
  /** UTC date of the newest database copy in the backup bucket. */
  dailyCopyDate?: string;
  dailyCopyError?: string | null;
}

export interface BackupResult {
  ok: boolean;
  timestamp?: string;
  sqliteKeys?: string[];
  jsonKeys?: string[];
  counts?: BackupCounts;
  sqliteSize?: number;
  jsonSize?: number;
  uploadedToCloud?: boolean;
  error?: string;
}

function getStatusFilePath(): string {
  const dir = DATA_DIR || path.join(process.cwd(), "data");
  return path.join(dir, "backup-status.json");
}

let cachedStatus: BackupStatus | null = null;

function readSavedStatus(): BackupStatus {
  // Read the file each time: the startup job and the API routes may not share
  // this module's memory. The cache is the fallback when it cannot be read.
  const config = getStorageConfig();
  const defaultStatus: BackupStatus = {
    configured: config.isConfigured,
    bucket: config.bucket,
    lastBackupTime: null,
    lastStatus: "idle",
    lastError: null,
  };

  const statusFile = getStatusFilePath();
  if (fs.existsSync(statusFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(statusFile, "utf8"));
      cachedStatus = {
        ...defaultStatus,
        ...parsed,
        configured: config.isConfigured,
        bucket: config.bucket,
      };
      return cachedStatus!;
    } catch {
      // ignore
    }
  }

  return cachedStatus ?? defaultStatus;
}

function saveBackupStatus(status: BackupStatus): void {
  cachedStatus = status;
  try {
    const statusFile = getStatusFilePath();
    fs.mkdirSync(path.dirname(statusFile), { recursive: true });
    fs.writeFileSync(statusFile, JSON.stringify(status, null, 2), "utf8");
  } catch (err) {
    console.warn("[Backup] Failed to persist backup status:", err);
  }
}

export function getBackupStatus(): BackupStatus {
  const current = readSavedStatus();
  const config = getStorageConfig();
  return {
    ...current,
    configured: config.isConfigured,
    bucket: config.bucket,
    backupBucket,
  };
}

/** Copy missing photos to the backup bucket and record the outcome. */
export async function runPhotoSync(): Promise<PhotoSyncResult | null> {
  if (!backupBucket) return null;
  let result: PhotoSyncResult;
  try {
    result = await syncPhotoBackup();
  } catch (err) {
    console.error("[Backup] Photo backup failed:", err);
    result = { copied: 0, missing: 0, errors: 1 };
  }
  saveBackupStatus({ ...readSavedStatus(), lastPhotoSync: { ...result, time: new Date().toISOString() } });
  return result;
}

const DAILY_COPY = /^backups\/smpl-daily-(\d{4}-\d{2}-\d{2})\.sqlite$/;

/** Once per UTC day, a database snapshot in the backup bucket. Never throws. */
async function copyDatabaseToBackupBucket(sqlite: Buffer, now: Date): Promise<void> {
  if (!backupBucket) return;
  const today = now.toISOString().slice(0, 10); // stamps are UTC by design
  if (readSavedStatus().dailyCopyDate === today) return;
  try {
    await saveBackupFile({
      filename: `backups/smpl-daily-${today}.sqlite`,
      buffer: sqlite,
      contentType: "application/vnd.sqlite3",
    });
    const oldest = new Date(now.getTime() - DAILY_BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    for (const { key } of await listBackupFiles("backups/smpl-daily-")) {
      const date = DAILY_COPY.exec(key)?.[1];
      if (date && date < oldest) await deleteBackupFile(key);
    }
    saveBackupStatus({ ...readSavedStatus(), dailyCopyDate: today, dailyCopyError: null });
  } catch (err) {
    console.error("[Backup] Failed to copy the database to the backup bucket:", err);
    saveBackupStatus({ ...readSavedStatus(), dailyCopyError: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * Creates an atomic SQLite snapshot using VACUUM INTO and extracts
 * structured JSON data of all tables, uploading both to Cloudflare R2 / S3
 * and keeping a local safety snapshot.
 */
async function runBackup(): Promise<BackupResult> {
  const config = getStorageConfig();
  const db = getDb();
  const dbName = fs.existsSync(path.join(DATA_DIR, "declutter.db")) ? "declutter.db" : "smpl.db";

  const tempSnapshotPath = path.join(
    DATA_DIR,
    `temp-backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.sqlite`
  );

  try {
    if (fs.existsSync(tempSnapshotPath)) {
      try {
        fs.unlinkSync(tempSnapshotPath);
      } catch {
        // ignore
      }
    }

    // 1. Consistent SQLite binary snapshot
    db.exec(`VACUUM INTO '${tempSnapshotPath}'`);
    const sqliteBuffer = fs.readFileSync(tempSnapshotPath);

    // 2. Structured JSON dump
    const users = db
      .prepare(
        `SELECT id, email, name, avatar_path, plan, subscription_interval,
                subscription_renews_at, is_bootstrap, created_at
         FROM users`
      )
      .all();
    const items = db.prepare("SELECT * FROM items").all();
    const disposals = db.prepare("SELECT * FROM disposals").all();
    const wishlist = db.prepare("SELECT * FROM wishlist_items").all();

    let userCategories: unknown[] = [];
    try {
      userCategories = db.prepare("SELECT * FROM user_categories").all();
    } catch {
      // table might not exist in early tests
    }

    let oauthAccounts: unknown[] = [];
    try {
      oauthAccounts = db
        .prepare("SELECT provider, provider_id, email, user_id, created_at FROM oauth_accounts")
        .all();
    } catch {
      // table might not exist in early tests
    }

    const counts: BackupCounts = {
      users: users.length,
      items: items.length,
      disposals: disposals.length,
      wishlist: wishlist.length,
      categories: userCategories.length,
    };

    const jsonExport = {
      version: 1,
      exportedAt: new Date().toISOString(),
      database: dbName,
      counts,
      data: {
        users,
        items,
        disposals,
        wishlist,
        categories: userCategories,
        oauthAccounts,
      },
    };

    const jsonBuffer = Buffer.from(JSON.stringify(jsonExport, null, 2), "utf8");

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const sqliteKeys = [
      "backups/smpl-latest.sqlite",
      ...(dbName === "declutter.db" ? ["backups/declutter-latest.sqlite"] : []),
      `backups/smpl-${timestamp}.sqlite`,
    ];
    const jsonKeys = [
      "backups/smpl-latest.json",
      `backups/smpl-${timestamp}.json`,
    ];

    // Local snapshot copy as fallback / safety net
    try {
      const localBackupDir = path.join(DATA_DIR, "backups");
      fs.mkdirSync(localBackupDir, { recursive: true });
      fs.writeFileSync(path.join(localBackupDir, "smpl-latest.sqlite"), sqliteBuffer);
      fs.writeFileSync(path.join(localBackupDir, "smpl-latest.json"), jsonBuffer);
    } catch (localErr) {
      console.warn("[Backup] Failed to write local backup copy:", localErr);
    }

    let uploadedToCloud = false;
    if (config.isConfigured) {
      for (const key of sqliteKeys) {
        await saveFile({
          filename: key,
          buffer: sqliteBuffer,
          contentType: "application/vnd.sqlite3",
        });
      }
      for (const key of jsonKeys) {
        await saveFile({
          filename: key,
          buffer: jsonBuffer,
          contentType: "application/json",
        });
      }
      uploadedToCloud = true;
      await pruneTimestampedBackups();
      await copyDatabaseToBackupBucket(sqliteBuffer, new Date());
    }

    const newStatus: BackupStatus = {
      ...readSavedStatus(),
      configured: config.isConfigured,
      bucket: config.bucket,
      lastBackupTime: new Date().toISOString(),
      lastStatus: "success",
      lastError: null,
      sqliteSize: sqliteBuffer.length,
      jsonSize: jsonBuffer.length,
      counts,
    };
    saveBackupStatus(newStatus);

    return {
      ok: true,
      timestamp: newStatus.lastBackupTime!,
      sqliteKeys,
      jsonKeys,
      counts,
      sqliteSize: sqliteBuffer.length,
      jsonSize: jsonBuffer.length,
      uploadedToCloud,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[Backup] Database backup error:", errorMsg);

    const errorStatus: BackupStatus = {
      ...readSavedStatus(),
      configured: config.isConfigured,
      bucket: config.bucket,
      lastStatus: "error",
      lastError: errorMsg,
    };
    saveBackupStatus(errorStatus);

    return {
      ok: false,
      error: errorMsg,
    };
  } finally {
    if (fs.existsSync(tempSnapshotPath)) {
      try {
        fs.unlinkSync(tempSnapshotPath);
      } catch {
        // ignore
      }
    }
  }
}

/** The newest N timestamped snapshot pairs are always kept. */
export const BACKUP_RETENTION = 14;
/** Plus the newest snapshot of each UTC day for this many days. */
export const DAILY_BACKUP_RETENTION_DAYS = 30;
export const AUTO_BACKUP_MIN_INTERVAL_MS = 5 * 60 * 1000;

/** Which snapshot stamps (e.g. 2026-12-23T03-00-00-000Z) may be deleted. */
export function selectStaleBackupStamps(stamps: string[], now: Date): string[] {
  const newestFirst = Array.from(new Set(stamps)).sort().reverse();
  const today = now.toISOString().slice(0, 10); // stamps are UTC by design
  const oldest = new Date(now.getTime() - (DAILY_BACKUP_RETENTION_DAYS - 1) * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const seenDates = new Set<string>();
  return newestFirst.filter((stamp, index) => {
    const date = stamp.slice(0, 10);
    const newestOfDay = !seenDates.has(date);
    seenDates.add(date);
    const daily = newestOfDay && date >= oldest && date <= today;
    return index >= BACKUP_RETENTION && !daily;
  });
}

async function pruneTimestampedBackups(): Promise<void> {
  try {
    const objects = await listFiles("backups/smpl-");
    const stamped = objects.filter((o) => /^backups\/smpl-\d{4}-.*\.(sqlite|json)$/.test(o.key));
    const stampOf = (key: string) => key.replace(/^backups\/smpl-/, "").replace(/\.(sqlite|json)$/, "");
    const stale = new Set(selectStaleBackupStamps(stamped.map((o) => stampOf(o.key)), new Date()));
    for (const o of stamped) {
      if (stale.has(stampOf(o.key))) await deleteFile(o.key);
    }
  } catch (err) {
    console.warn("[Backup] Failed to prune old backups:", err);
  }
}

/**
 * Snapshots saved by hand before a risky deploy (backups/predeploy-*). They hold
 * account data, so they expire like any other backup.
 */
export async function pruneManualSnapshots(now: Date = new Date()): Promise<void> {
  const oldest = now.getTime() - DAILY_BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const { key, lastModified } of await listFiles("backups/predeploy-")) {
    if (lastModified && lastModified.getTime() < oldest) await deleteFile(key);
  }
}

/* ---------------------------------------------------------- serialization */

let inFlightBackup: Promise<BackupResult> | null = null;
let rerunRequested = false;

/**
 * Create a backup. Overlapping calls coalesce: while one runs, further calls
 * share its result, and one extra run is queued so late writes are captured.
 */
export function performDatabaseBackup(): Promise<BackupResult> {
  if (inFlightBackup) {
    rerunRequested = true;
    return inFlightBackup;
  }
  const run = (async () => {
    try {
      let result = await runBackup();
      while (rerunRequested) {
        rerunRequested = false;
        result = await runBackup();
      }
      return result;
    } finally {
      inFlightBackup = null;
      rerunRequested = false;
    }
  })();
  inFlightBackup = run;
  return run;
}

let autoBackupTimer: NodeJS.Timeout | null = null;
let lastAutoBackupAt = 0;

function minBackupIntervalMs(): number {
  const n = Number(process.env.SMPL_BACKUP_MIN_INTERVAL_MS);
  return Number.isFinite(n) && n >= 0 && process.env.SMPL_BACKUP_MIN_INTERVAL_MS !== undefined
    ? n
    : AUTO_BACKUP_MIN_INTERVAL_MS;
}

/**
 * Schedules an asynchronous debounced automatic backup.
 * Safe to call frequently upon every mutation: rapid calls will collapse
 * into a single backup once the delay window passes.
 */
export function scheduleAutoBackup(delayMs = 5000): void {
  if (!isS3Configured) {
    return;
  }

  if (autoBackupTimer) {
    clearTimeout(autoBackupTimer);
  }

  // Never hit the bucket more than once per cooldown window.
  const sinceLast = Date.now() - lastAutoBackupAt;
  const wait = Math.max(delayMs, minBackupIntervalMs() - sinceLast);

  autoBackupTimer = setTimeout(async () => {
    autoBackupTimer = null;
    try {
      lastAutoBackupAt = Date.now();
      await performDatabaseBackup();
    } catch (err) {
      console.error("[AutoBackup] Scheduled auto-backup failed:", err);
    }
  }, wait);

  if (typeof autoBackupTimer.unref === "function") {
    autoBackupTimer.unref();
  }
}

/**
 * If the local database file does not exist (e.g. fresh container startup),
 * checks Cloudflare R2 / S3 for a latest SQLite backup and downloads it.
 */
export async function tryRestoreDatabaseFromStorage(): Promise<boolean> {
  const declutterExists = fs.existsSync(path.join(DATA_DIR, "declutter.db"));
  const smplExists = fs.existsSync(path.join(DATA_DIR, "smpl.db"));

  if (declutterExists || smplExists) {
    return false;
  }

  if (!isS3Configured) {
    return false;
  }

  console.log("[Restore] No local SQLite database found. Searching Cloudflare R2 for backups...");
  const candidates = ["backups/smpl-latest.sqlite", "backups/declutter-latest.sqlite"];

  // Only a confirmed-missing object moves on to the next candidate. Anything
  // else throws, so an older backup never silently replaces a newer one.
  for (const key of candidates) {
    const file = await getFile(key);
    if (!file) continue;
    if (file.buffer.length === 0) throw new Error(`Backup ${key} is empty`);

    const targetPath = path.join(DATA_DIR, "smpl.db");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    // Rename into place: a half-written database would skip the next restore.
    const partPath = `${targetPath}.restoring`;
    fs.writeFileSync(partPath, file.buffer);
    fs.renameSync(partPath, targetPath);
    console.log(`[Restore] Restored database from ${key} (${file.buffer.length} bytes) to ${targetPath}`);
    return true;
  }

  console.log("[Restore] No previous backup found in Cloudflare R2. Initializing new database.");
  return false;
}
