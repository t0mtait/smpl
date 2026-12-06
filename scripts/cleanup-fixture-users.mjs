/**
 * Delete known test-fixture accounts and everything they own.
 *
 * The import suite creates `owner@example.com` and `other@example.com`,
 * and the share-flow scratch test creates `test@mail.com`. They are test
 * scaffolding, not real accounts. Running the import suite directly
 * (outside scripts/run-tests.mjs, which sets SMPL_DATA_DIR) used to
 * create them in the live database, so they are still there.
 *
 * This script removes them and their rows. It is deliberately narrow: it
 * only touches the three listed addresses, and it refuses to run against
 * anything it cannot verify.
 *
 *   node scripts/cleanup-fixture-users.mjs
 *
 * Safe to run repeatedly -- accounts that are already gone are skipped.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "../lib/db.ts";

/** The accounts created by the test suites. Do not widen this list. */
const FIXTURE_EMAILS = ["owner@example.com", "other@example.com", "test@mail.com"];

function dbPath() {
  const declutter = path.join(DATA_DIR, "declutter.db");
  return fs.existsSync(declutter) ? declutter : path.join(DATA_DIR, "smpl.db");
}

const target = dbPath();
console.log(`database: ${target}`);

const db = new DatabaseSync(target);

// Refuse to run if the database does not look like the app's.
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((r) => r.name);
for (const required of ["users", "items"]) {
  if (!tables.includes(required)) {
    console.error(`Refusing to run: "${required}" table is missing.`);
    process.exit(1);
  }
}

const rows = db
  .prepare("SELECT id, email FROM users WHERE email IN (?, ?, ?)")
  .all(...FIXTURE_EMAILS);

if (rows.length === 0) {
  console.log("No fixture accounts present. Nothing to do.");
  process.exit(0);
}

const ids = rows.map((r) => r.id);
console.log(`fixture accounts found: ${rows.map((r) => `${r.email} (id ${r.id})`).join(", ")}`);

// The tables below carry an owner column. `sessions` and `oauth_accounts`
// cascade from users, but the rest do not, so their rows go first.
//
// disposals comes FIRST: it references items by item_id, so the items it
// points at have to still exist when it is matched. Deleting the items
// first would leave those disposals orphaned, because the subquery that
// finds them would then match nothing.
const placeholders = ids.map(() => "?").join(",");

if (tables.includes("disposals")) {
  const cols = db.prepare("PRAGMA table_info(disposals)").all().map((c) => c.name);
  if (cols.includes("item_id")) {
    const n = db
      .prepare(
        `SELECT COUNT(*) AS c FROM disposals
         WHERE item_id IN (SELECT id FROM items WHERE owner_id IN (${placeholders}))`
      )
      .get(...ids).c;
    if (n) {
      db
        .prepare(
          `DELETE FROM disposals
           WHERE item_id IN (SELECT id FROM items WHERE owner_id IN (${placeholders}))`
        )
        .run(...ids);
      console.log(`  deleted ${n} row(s) from disposals`);
    }
  }
}

const OWNED = [
  ["items", "owner_id"],
  ["wishlist_items", "owner_id"],
  ["alerts", "owner_id"],
];

for (const [table, column] of OWNED) {
  if (!tables.includes(table)) continue;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) continue;
  const n = db
    .prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${column} IN (${placeholders})`)
    .get(...ids).c;
  if (n) {
    db.prepare(`DELETE FROM ${table} WHERE ${column} IN (${placeholders})`).run(...ids);
    console.log(`  deleted ${n} row(s) from ${table}`);
  }
}

// Anything else that references a user id directly.
for (const table of ["sessions", "oauth_accounts", "user_categories"]) {
  if (!tables.includes(table)) continue;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  const col = cols.find((c) => /^(user_id|owner_id)$/.test(c));
  if (!col) continue;
  const n = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${col} IN (${placeholders})`).get(...ids).c;
  if (n) {
    db.prepare(`DELETE FROM ${table} WHERE ${col} IN (${placeholders})`).run(...ids);
    console.log(`  deleted ${n} row(s) from ${table}`);
  }
}

const deleted = db.prepare("DELETE FROM users WHERE id IN (?, ?, ?)").run(...ids);
console.log(`  deleted ${deleted.changes} user row(s)`);

const remaining = db.prepare("SELECT COUNT(*) AS c FROM users WHERE email IN (?, ?, ?)").get(...FIXTURE_EMAILS).c;
const total = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
console.log(`remaining fixture accounts: ${remaining}`);
console.log(`total accounts now: ${total}`);
console.log(remaining === 0 ? "CLEANUP_OK" : "CLEANUP_INCOMPLETE");
