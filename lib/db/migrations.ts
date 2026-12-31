import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const SCHEMA_PATH = path.join(process.cwd(), "lib", "schema.sql");

export function readSchema(): string {
  return fs.readFileSync(SCHEMA_PATH, "utf8");
}

function warn(context: string, err: unknown): void {
  console.warn(`[migrations] ${context} failed:`, err instanceof Error ? err.message : err);
}

function tableExists(d: DatabaseSync, table: string): boolean {
  return !!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
}

/**
 * SQLite has no "ADD COLUMN IF NOT EXISTS". Older databases were created
 * before accounts existed, so the owner columns have to be added on open.
 */
function ensureColumn(d: DatabaseSync, table: string, column: string, ddl: string): void {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    d.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

/**
 * Data that predates accounts has no owner. It is parked on a bootstrap
 * account — a user row with no password that nobody can log into — and the
 * first real registration claims it. This keeps existing inventories intact
 * instead of orphaning them behind a migration that needs manual repair.
 */
const BOOTSTRAP_EMAIL = "bootstrap@smpl.invalid";

/**
 * Money columns have to be nullable: NULL means "never recorded", 0 means
 * "genuinely free". Databases created before that distinction existed store
 * the money columns as NOT NULL DEFAULT 0, and SQLite cannot relax a NOT NULL
 * constraint with ALTER TABLE — the table has to be rebuilt.
 *
 * The rebuild renames the old table aside, recreates it from lib/schema.sql
 * (the canonical definition), copies the rows across and drops the leftover.
 * `legacy_alter_table` keeps SQLite from rewriting the REFERENCES clauses in
 * other tables while the table is renamed.
 */
function isNotNull(d: DatabaseSync, table: string, column: string): boolean {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
    notnull: number;
  }[];
  const col = cols.find((c) => c.name === column);
  return !!col && col.notnull === 1;
}

/** Pull the canonical CREATE TABLE statement for one table out of the schema. */
function createTableStatement(schema: string, table: string): string {
  const match = new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\s*\\([\\s\\S]*?\\n\\);`).exec(
    schema
  );
  if (!match) throw new Error(`lib/schema.sql has no CREATE TABLE for ${table}`);
  return match[0];
}

/** Rebuild one table so it matches the current schema, keeping every row. */
function rebuildTable(d: DatabaseSync, schema: string, table: string): void {
  const legacy = `${table}_pre_nullable`;
  const existing = (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
    (c) => c.name
  );
  d.exec(`ALTER TABLE ${table} RENAME TO ${legacy}`);
  d.exec(createTableStatement(schema, table));
  const target = (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
    (c) => c.name
  );
  const shared = target.filter((c) => existing.includes(c));
  if (shared.length > 0) {
    const list = shared.join(", ");
    d.exec(`INSERT INTO ${table} (${list}) SELECT ${list} FROM ${legacy}`);
  }
  d.exec(`DROP TABLE ${legacy}`);
}

/**
 * Idempotent migration: make the money columns nullable if they are not
 * already. Safe to run on every open — it does nothing once the columns
 * allow NULL.
 */
function migrateMoneyColumns(d: DatabaseSync): void {
  const schema = readSchema();
  const itemsNeedRebuild =
    isNotNull(d, "items", "purchase_price") || isNotNull(d, "items", "current_value");
  const disposalsNeedRebuild = isNotNull(d, "disposals", "amount");
  if (!itemsNeedRebuild && !disposalsNeedRebuild) return;

  d.exec("PRAGMA foreign_keys = OFF;");
  d.exec("PRAGMA legacy_alter_table = ON;");
  try {
    d.exec("BEGIN;");
    // Items first: disposals reference items(id), and the legacy rename must
    // not rewrite those references.
    if (itemsNeedRebuild) rebuildTable(d, schema, "items");
    if (disposalsNeedRebuild) rebuildTable(d, schema, "disposals");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* the transaction was never opened */
    }
    throw err;
  } finally {
    d.exec("PRAGMA legacy_alter_table = OFF;");
    d.exec("PRAGMA foreign_keys = ON;");
  }
  // The old tables took their indexes with them — recreate them.
  d.exec(schema);
}

function ensureBootstrapUser(d: DatabaseSync): number {
  const existing = d.prepare("SELECT id FROM users WHERE is_bootstrap = 1 LIMIT 1").get() as
    | { id: number }
    | undefined;
  if (existing) return existing.id;
  const res = d
    .prepare(
      "INSERT INTO users (email, name, password_hash, is_bootstrap) VALUES (?, ?, '', 1)"
    )
    .run(BOOTSTRAP_EMAIL, "Previous owner");
  return Number(res.lastInsertRowid);
}

/** Adopt any ownerless rows onto the bootstrap account. */
function adoptOrphans(d: DatabaseSync): void {
  const orphanItems = d.prepare("SELECT COUNT(*) c FROM items WHERE owner_id IS NULL").get() as {
    c: number;
  };
  const orphanWishlist = d.prepare("SELECT COUNT(*) c FROM wishlist_items WHERE owner_id IS NULL").get() as {
    c: number;
  };
  if (orphanItems.c === 0 && orphanWishlist.c === 0) return;
  const id = ensureBootstrapUser(d);
  if (orphanItems.c > 0) d.prepare("UPDATE items SET owner_id = ? WHERE owner_id IS NULL").run(id);
  if (orphanWishlist.c > 0) d.prepare("UPDATE wishlist_items SET owner_id = ? WHERE owner_id IS NULL").run(id);
}

export function extractTag(desc: string, tag: string): string {
  const m = new RegExp(`(?:^|·\\s*)${tag}:\\s*([^·]+)`).exec(desc);
  return m ? m[1].trim() : "";
}

function backfillBrandAndQuality(d: DatabaseSync): void {
  try {
    const rows = d
      .prepare(
        "SELECT id, description FROM items WHERE (brand IS NULL OR brand = '') AND description LIKE '%Brand:%'"
      )
      .all() as { id: number; description: string }[];
    for (const r of rows) {
      const b = extractTag(r.description, "Brand");
      if (b) d.prepare("UPDATE items SET brand = ? WHERE id = ?").run(b, r.id);
    }
    const qRows = d
      .prepare(
        "SELECT id, description FROM items WHERE (quality IS NULL OR quality = '') AND description LIKE '%Quality:%'"
      )
      .all() as { id: number; description: string }[];
    for (const r of qRows) {
      const q = extractTag(r.description, "Quality");
      if (q) d.prepare("UPDATE items SET quality = ? WHERE id = ?").run(q, r.id);
    }
    const sRows = d
      .prepare(
        "SELECT id, description FROM items WHERE (subcategory IS NULL OR subcategory = '') AND (description LIKE '%Type:%' OR description LIKE '%Subcategory:%')"
      )
      .all() as { id: number; description: string }[];
    for (const r of sRows) {
      const s = extractTag(r.description, "Subcategory") || extractTag(r.description, "Type");
      if (s) d.prepare("UPDATE items SET subcategory = ? WHERE id = ?").run(s, r.id);
    }
  } catch (err) {
    warn("backfillBrandAndQuality", err);
  }
}

function backfillPurgatoryDates(d: DatabaseSync): void {
  d.exec(`
    UPDATE items
    SET purgatory_date = substr(COALESCE(updated_at, created_at), 1, 10)
    WHERE status = 'purgatory' AND (purgatory_date IS NULL OR purgatory_date = '');
    UPDATE items
    SET purgatory_date = NULL
    WHERE status != 'purgatory' AND purgatory_date IS NOT NULL;
  `);
}

function initUserCategoriesTable(d: DatabaseSync): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS user_categories (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category    TEXT    NOT NULL,
      subcategory TEXT    NOT NULL DEFAULT '',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, category, subcategory)
    );
    CREATE INDEX IF NOT EXISTS idx_user_categories_user ON user_categories(user_id);
  `);
}

function consolidateCategories(d: DatabaseSync): void {
  d.exec(`
    UPDATE items SET category = 'electronics' WHERE category IN ('computer', 'phone', 'console');
    UPDATE items SET category = 'home' WHERE category IN ('furniture', 'appliance', 'christmas');
    UPDATE items SET category = 'hobbies' WHERE category IN ('hobby', 'toys', 'books', 'entertainment');
    UPDATE items SET category = 'sports' WHERE category IN ('camping');
    UPDATE items SET category = 'tools' WHERE category IN ('vehicle');
    UPDATE items SET category = 'misc' WHERE category IN ('documents', 'jewelry', 'uncategorized');

    UPDATE wishlist_items SET category = 'electronics' WHERE category IN ('computer', 'phone', 'console');
    UPDATE wishlist_items SET category = 'home' WHERE category IN ('furniture', 'appliance', 'christmas');
    UPDATE wishlist_items SET category = 'hobbies' WHERE category IN ('hobby', 'toys', 'books', 'entertainment');
    UPDATE wishlist_items SET category = 'sports' WHERE category IN ('camping', 'health');
    UPDATE wishlist_items SET category = 'tools' WHERE category IN ('vehicle');
    UPDATE wishlist_items SET category = 'misc' WHERE category IN ('documents', 'jewelry', 'uncategorized');
  `);
}

function consolidateTopQuality(d: DatabaseSync): void {
  d.exec("UPDATE items SET quality = 'High' WHERE quality = 'Top' OR quality = 'top';");
}

function migrateWishlistPriority(d: DatabaseSync): void {
  d.exec(`
    UPDATE wishlist_items SET priority = 80 WHERE priority = 'high';
    UPDATE wishlist_items SET priority = 50 WHERE priority = 'medium';
    UPDATE wishlist_items SET priority = 20 WHERE priority = 'low';
  `);
}

/** Run one best-effort data fix: log (never swallow) failures. */
function step(name: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    warn(name, err);
  }
}

/* ------------------------------------------------------------- versions */

/** v1: everything the old getDb() re-ran on every cold start, now once. */
function migrateV1(d: DatabaseSync): void {
  // Pre-account databases need columns added before anything else.
  if (tableExists(d, "items")) {
    ensureColumn(d, "items", "owner_id", "owner_id INTEGER REFERENCES users(id)");
    ensureColumn(d, "items", "offloaded_date", "offloaded_date TEXT");
    ensureColumn(d, "items", "brand", "brand TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "subcategory", "subcategory TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "quality", "quality TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "purgatory_date", "purgatory_date TEXT");
  }
  d.exec(readSchema());
  ensureColumn(d, "wishlist_items", "subcategory", "subcategory TEXT NOT NULL DEFAULT ''");
  ensureColumn(d, "wishlist_items", "cooldown_days", "cooldown_days INTEGER NOT NULL DEFAULT 30");
  ensureColumn(d, "wishlist_items", "cooldown_reminded_at", "cooldown_reminded_at TEXT");
  ensureColumn(d, "users", "avatar_path", "avatar_path TEXT");
  ensureColumn(d, "users", "email_reminders", "email_reminders INTEGER NOT NULL DEFAULT 1");
  ensureColumn(d, "users", "plan", "plan TEXT NOT NULL DEFAULT 'free'");
  ensureColumn(d, "users", "subscription_interval", "subscription_interval TEXT");
  ensureColumn(d, "users", "subscription_renews_at", "subscription_renews_at TEXT");
  ensureColumn(d, "users", "stripe_customer_id", "stripe_customer_id TEXT");
  ensureColumn(d, "users", "stripe_subscription_id", "stripe_subscription_id TEXT");
  ensureColumn(d, "users", "currency", "currency TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(d, "users", "share_token", "share_token TEXT");
  // Money columns must allow NULL ("never recorded") rather than 0 ("free").
  // This rebuilds tables in its own transaction, so it runs outside ours.
  migrateMoneyColumns(d);

  d.exec("BEGIN;");
  try {
    d.exec("CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_id);");
    d.exec("CREATE INDEX IF NOT EXISTS idx_items_owner_status ON items(owner_id, status);");
    d.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_share_token ON users(share_token) WHERE share_token IS NOT NULL;"
    );
    adoptOrphans(d);
    step("backfillBrandAndQuality", () => backfillBrandAndQuality(d));
    step("migrateWishlistPriority", () => migrateWishlistPriority(d));
    step("consolidateTopQuality", () => consolidateTopQuality(d));
    step("consolidateCategories", () => consolidateCategories(d));
    step("initUserCategoriesTable", () => initUserCategoriesTable(d));
    step("backfillPurgatoryDates", () => backfillPurgatoryDates(d));
    d.exec("PRAGMA user_version = 1;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v2: indexes that support photo reference counting. */
function migrateV2(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(
      "CREATE INDEX IF NOT EXISTS idx_items_photo ON items(photo_path) WHERE photo_path IS NOT NULL;"
    );
    d.exec("PRAGMA user_version = 2;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v3: hashed, single-use password reset tokens. */
function migrateV3(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS password_resets (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT    NOT NULL UNIQUE,
        expires_at TEXT    NOT NULL,
        used_at    TEXT,
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
      );
    `);
    d.exec("CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);");
    d.exec("PRAGMA user_version = 3;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v4: automatic item photos — where a photo came from, and who to credit. */
function migrateV4(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    ensureColumn(d, "items", "photo_source", "photo_source TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "photo_credit", "photo_credit TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "photo_credit_url", "photo_credit_url TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "items", "auto_photo_key", "auto_photo_key TEXT NOT NULL DEFAULT ''");
    ensureColumn(d, "users", "auto_photos", "auto_photos INTEGER NOT NULL DEFAULT 1");
    d.exec("PRAGMA user_version = 4;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v5: photos are deleted after a delay, not at once. */
function migrateV5(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS photo_trash (
        path       TEXT PRIMARY KEY,
        owner_id   INTEGER NOT NULL,
        trashed_at INTEGER NOT NULL  -- Unix milliseconds
      );
      CREATE INDEX IF NOT EXISTS idx_photo_trash_time ON photo_trash(trashed_at);
    `);
    d.exec("PRAGMA user_version = 5;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v6: verified email addresses and one free trial per account. */
function migrateV6(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    // email_verified_at stays NULL: there is no proof for existing accounts.
    ensureColumn(d, "users", "email_verified_at", "email_verified_at TEXT");
    ensureColumn(d, "users", "trial_used_at", "trial_used_at TEXT");
    d.exec(
      "UPDATE users SET trial_used_at = datetime('now') WHERE subscription_interval = 'trial' AND trial_used_at IS NULL;"
    );
    d.exec("PRAGMA user_version = 6;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/**
 * v7: automatic photos become opt-in. Existing "on" values were the default,
 * not a choice, so they are switched off too.
 */
function migrateV7(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec("UPDATE users SET auto_photos = 0;");
    d.exec("PRAGMA user_version = 7;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** v8: each account's timezone. Empty means unknown, and behaves as UTC. */
function migrateV8(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    ensureColumn(d, "users", "timezone", "timezone TEXT NOT NULL DEFAULT ''");
    d.exec("PRAGMA user_version = 8;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/**
 * v9: full wishlist decision history. The old "avoided" rows become skipped
 * decisions with the same ids, and the old table goes, in one transaction.
 */
function migrateV9(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS wishlist_decisions (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        outcome       TEXT    NOT NULL,            -- 'skipped' | 'bought'
        name          TEXT    NOT NULL,
        category      TEXT    NOT NULL DEFAULT '', -- '' = unknown (older rows)
        subcategory   TEXT    NOT NULL DEFAULT '',
        price         REAL,                        -- listed price
        paid_price    REAL,                        -- bought only
        cooldown_days INTEGER,                     -- NULL = unknown
        days_waited   INTEGER,                     -- NULL = unknown
        item_id       INTEGER REFERENCES items(id) ON DELETE SET NULL,
        decided_at    TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_owner ON wishlist_decisions(owner_id, outcome);
      CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_item ON wishlist_decisions(item_id);
    `);
    if (tableExists(d, "wishlist_avoided")) {
      const count = (sql: string) => Number((d.prepare(sql).get() as { c: number }).c);
      const before = count("SELECT COUNT(*) AS c FROM wishlist_decisions");
      d.exec(`
        INSERT INTO wishlist_decisions (id, owner_id, outcome, name, price, decided_at)
        SELECT id, owner_id, 'skipped', name, price, created_at FROM wishlist_avoided;
      `);
      const copied = count("SELECT COUNT(*) AS c FROM wishlist_decisions") - before;
      const expected = count("SELECT COUNT(*) AS c FROM wishlist_avoided");
      if (copied !== expected) throw new Error(`copied ${copied} of ${expected} avoided rows`);
      d.exec("DROP TABLE wishlist_avoided;");
    }
    d.exec("PRAGMA user_version = 9;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** Undo for deleted items. A separate table, so no `items` query skips rows. */
function migrateV10(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS deleted_items (
        item_id    INTEGER PRIMARY KEY,
        owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name       TEXT    NOT NULL,
        payload    TEXT    NOT NULL,  -- JSON: { item, disposals, decisionIds }
        deleted_at INTEGER NOT NULL   -- Unix milliseconds
      );
      CREATE INDEX IF NOT EXISTS idx_deleted_items_owner ON deleted_items(owner_id, deleted_at);
    `);
    d.exec("PRAGMA user_version = 10;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** Photos on wishlist items. */
function migrateV11(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    ensureColumn(d, "wishlist_items", "photo_path", "photo_path TEXT");
    d.exec("CREATE INDEX IF NOT EXISTS idx_wishlist_photo ON wishlist_items(photo_path) WHERE photo_path IS NOT NULL;");
    d.exec("PRAGMA user_version = 11;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** One-time exchange codes for mobile OAuth sign-in. */
function migrateV12(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS mobile_auth_codes (
        token_hash TEXT PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_mobile_auth_codes_user ON mobile_auth_codes(user_id);
    `);
    d.exec("PRAGMA user_version = 12;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

/** Icons for categories and subcategories. */
function migrateV13(d: DatabaseSync): void {
  d.exec("BEGIN;");
  try {
    d.exec(`
      CREATE TABLE IF NOT EXISTS category_icons (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category    TEXT    NOT NULL,
        subcategory TEXT    NOT NULL DEFAULT '',  -- '' = the category itself
        preset      TEXT,                         -- a ready-made icon, or
        photo_path  TEXT,                         -- an uploaded image
        UNIQUE(user_id, category, subcategory)
      );
    `);
    d.exec("PRAGMA user_version = 13;");
    d.exec("COMMIT;");
  } catch (err) {
    try {
      d.exec("ROLLBACK;");
    } catch {
      /* not open */
    }
    throw err;
  }
}

const MIGRATIONS: { version: number; run: (d: DatabaseSync) => void }[] = [
  { version: 1, run: migrateV1 },
  { version: 2, run: migrateV2 },
  { version: 3, run: migrateV3 },
  { version: 4, run: migrateV4 },
  { version: 5, run: migrateV5 },
  { version: 6, run: migrateV6 },
  { version: 7, run: migrateV7 },
  { version: 8, run: migrateV8 },
  { version: 9, run: migrateV9 },
  { version: 10, run: migrateV10 },
  { version: 11, run: migrateV11 },
  { version: 12, run: migrateV12 },
  { version: 13, run: migrateV13 },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export function getSchemaVersion(d: DatabaseSync): number {
  const row = d.prepare("PRAGMA user_version").get() as { user_version: number };
  return Number(row.user_version) || 0;
}

/**
 * Bring a database up to the latest version. Each step runs once and records
 * itself in PRAGMA user_version, so later cold starts do no table scans.
 */
export function runMigrations(d: DatabaseSync): void {
  let version = getSchemaVersion(d);
  for (const m of MIGRATIONS) {
    if (m.version > version) {
      m.run(d);
      version = m.version;
    }
  }
}
