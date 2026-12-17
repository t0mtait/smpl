import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { runMigrations } from "./migrations.ts";

export const DATA_DIR = (process.env.SMPL_DATA_DIR || process.env.DECLUTTER_DATA_DIR)
  ? path.resolve(process.env.SMPL_DATA_DIR || process.env.DECLUTTER_DATA_DIR!)
  : path.join(process.cwd(), "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

export function getDbPath(): string {
  if (fs.existsSync(path.join(DATA_DIR, "declutter.db"))) {
    return path.join(DATA_DIR, "declutter.db");
  }
  return path.join(DATA_DIR, "smpl.db");
}

let db: DatabaseSync | null = null;
let txDepth = 0;
let spCounter = 0;

export function getDb(): DatabaseSync {
  if (db) return db;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  } catch (err) {
    throw new Error(
      `Cannot create the data directory at ${DATA_DIR}: ${(err as Error).message}. ` +
        `If this is a bind mount, make sure the container user can write to it ` +
        `(the image runs as uid 1000 — chown the host directory to match).`
    );
  }
  const opened = new DatabaseSync(getDbPath());
  opened.exec("PRAGMA journal_mode = WAL;");
  opened.exec("PRAGMA foreign_keys = ON;");
  opened.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(opened);
  db = opened;
  return db;
}

/** Close the shared connection (tests, scripts). The next getDb() reopens it. */
export function closeDb(): void {
  if (db) {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  }
  db = null;
  txDepth = 0;
}

/**
 * Run `fn` atomically. The outermost call opens a BEGIN IMMEDIATE
 * transaction; nested calls use SAVEPOINTs so an inner failure rolls back
 * only the inner work while an outer caller can still decide what to do.
 */
export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const d = getDb();
  // `isTransaction` also covers callers that opened their own BEGIN.
  if (txDepth === 0 && !d.isTransaction) {
    d.exec("BEGIN IMMEDIATE");
    txDepth++;
    try {
      const result = fn(d);
      d.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        d.exec("ROLLBACK");
      } catch {
        /* transaction already gone */
      }
      throw err;
    } finally {
      txDepth--;
    }
  }
  const name = `sp_${txDepth}_${spCounter++}`;
  d.exec(`SAVEPOINT ${name}`);
  txDepth++;
  try {
    const result = fn(d);
    d.exec(`RELEASE ${name}`);
    return result;
  } catch (err) {
    try {
      d.exec(`ROLLBACK TO ${name}`);
      d.exec(`RELEASE ${name}`);
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    txDepth--;
  }
}
