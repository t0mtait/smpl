/**
 * Check that the newest snapshot in a bucket can be restored. Changes nothing
 * and never opens the live database.
 *   node scripts/restore-drill.mjs [--from=main|backup]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { PHOTO_KEY, backupBucketConfig, mainBucketConfig } from "../lib/bucket-config.ts";

const SNAPSHOT = {
  main: /^backups\/smpl-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.sqlite$/,
  backup: /^backups\/smpl-daily-(\d{4}-\d{2}-\d{2})\.sqlite$/,
};

/** When the snapshot was taken, from its name. */
function takenAt(stamp) {
  return new Date(stamp.length === 10 ? `${stamp}T00:00:00Z` : stamp.replace(/T(\d\d)-(\d\d)-(\d\d)-/, "T$1:$2:$3."));
}

/** Integrity, row counts and referenced photos of one database file. */
export function checkSnapshot(file) {
  const report = { counts: {}, photos: [], problems: [] };
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const integrity = db.prepare("PRAGMA integrity_check").all().map((r) => r.integrity_check);
    if (integrity.join() !== "ok") report.problems.push(`integrity_check: ${integrity.join("; ")}`);
    const broken = db.prepare("PRAGMA foreign_key_check").all();
    if (broken.length > 0) report.problems.push(`foreign_key_check: ${broken.length} broken references`);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((r) => r.name);
    for (const table of tables) report.counts[table] = db.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get().c;
    for (const required of ["users", "items"]) {
      if (!tables.includes(required)) report.problems.push(`no ${required} table`);
    }
    const referenced = new Set();
    for (const [table, column] of [["items", "photo_path"], ["wishlist_items", "photo_path"], ["category_icons", "photo_path"], ["users", "avatar_path"]]) {
      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
      if (!columns.includes(column)) continue;
      for (const row of db.prepare(`SELECT ${column} AS p FROM ${table} WHERE ${column} IS NOT NULL`).all()) {
        const name = path.basename(String(row.p));
        if (PHOTO_KEY.test(name)) referenced.add(name);
      }
    }
    report.photos = [...referenced].sort();
  } catch (err) {
    report.problems.push(`cannot read the database: ${err.message}`);
  } finally {
    db?.close();
  }
  return report;
}

/** Run the drill against `store` ({ list, get }). `from` is "main" or "backup". */
export async function drill(store, from, now = new Date()) {
  const snapshots = (await store.list("backups/"))
    .map((o) => ({ key: o.key, stamp: SNAPSHOT[from].exec(o.key)?.[1], lastModified: o.lastModified }))
    .filter((o) => o.stamp)
    .sort((a, b) => a.stamp.localeCompare(b.stamp));
  const newest = snapshots.at(-1);
  if (!newest) return { key: null, counts: {}, missing: [], problems: ["no snapshot found"] };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-drill-"));
  try {
    const file = path.join(dir, "snapshot.sqlite");
    fs.writeFileSync(file, (await store.get(newest.key)).buffer);
    const report = checkSnapshot(file);
    const stored = new Set((await store.list("u")).map((o) => o.key));
    const missing = report.photos.filter((name) => !stored.has(name));
    if (missing.length > 0) report.problems.push(`${missing.length} referenced photos are missing`);
    const ageHours = Math.round((now.getTime() - (newest.lastModified ?? takenAt(newest.stamp)).getTime()) / 3_600_000);
    return { key: newest.key, ageHours, counts: report.counts, missing, problems: report.problems };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const from = process.argv.find((a) => a.startsWith("--from="))?.slice("--from=".length) ?? "main";
  if (from !== "main" && from !== "backup") throw new Error("Use --from=main or --from=backup");
  const config = from === "main" ? mainBucketConfig(process.env) : backupBucketConfig(process.env).config;
  if (!config) throw new Error(`The ${from} bucket is not configured.`);

  const { bucketStore } = await import("./bucket-store.mjs");
  const report = await drill(bucketStore(config), from);
  console.log(`Bucket: ${config.bucket} (${from})`);
  if (report.key) console.log(`Snapshot: ${report.key}, about ${report.ageHours} hours old`);
  for (const [table, count] of Object.entries(report.counts)) console.log(`  ${table}: ${count}`);
  for (const name of report.missing) console.log(`Missing photo: ${name}`);
  for (const problem of report.problems) console.error(`PROBLEM: ${problem}`);
  if (report.problems.length > 0) process.exitCode = 1;
  else console.log("The snapshot is good.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
