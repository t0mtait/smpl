/** Wishlist decision history: the v9 migration, the writes and the insights. */
import { DatabaseSync } from "node:sqlite";
import * as db from "../lib/db.ts";

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail !== "" ? ` — ${String(detail)}` : ""}`);
  }
}
function eq(label: string, actual: unknown, expected: unknown): void {
  check(label, actual === expected, `got ${String(actual)}`);
}

const AVOIDED_DDL = `CREATE TABLE wishlist_avoided (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, price REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`;

/* ------------------------------------------------------- migration to v9 */
for (const from of [8, 0]) {
  const old = new DatabaseSync(":memory:");
  old.exec("PRAGMA foreign_keys = ON;");
  old.exec(db.readSchema());
  old.exec("DROP TABLE wishlist_decisions;");
  old.exec(AVOIDED_DDL);
  old.exec("INSERT INTO users (id, email) VALUES (1, 'o@example.com');");
  old.exec(
    "INSERT INTO wishlist_avoided VALUES (7, 1, 'Watch', 200, '2026-01-01 10:00:00'), (9, 1, 'Unpriced', NULL, '2026-01-02 10:00:00');"
  );
  old.exec(`PRAGMA user_version = ${from};`);
  db.runMigrations(old);
  const rows = old.prepare("SELECT * FROM wishlist_decisions ORDER BY id").all() as Record<string, unknown>[];
  eq(`from v${from}: rows are kept`, rows.length, 2);
  eq(`from v${from}: ids are kept`, rows.map((r) => r.id).join(), "7,9");
  eq(`from v${from}: the total is unchanged`, rows.reduce((n, r) => n + Number(r.price ?? 0), 0), 200);
  eq(`from v${from}: an unknown price stays unknown`, rows[1].price, null);
  eq(`from v${from}: the date is kept`, rows[0].decided_at, "2026-01-01 10:00:00");
  eq(
    `from v${from}: the old table is gone`,
    old.prepare("SELECT 1 FROM sqlite_master WHERE name = 'wishlist_avoided'").get(),
    undefined
  );
  old.close();
}

/* ------------------------------------------- a fresh database, and writes */
{
  const user = db.createUser("decide@example.com", "Decide", "x");
  eq("fresh database has no decisions", db.listDecisions(user.id).length, 0);

  const wish = db.createWishlistItem(user.id, { name: "Chair", price: 80, category: "home", cooldownDays: 14 });
  const skipped = db.removeWishlistItem(user.id, wish.id, { avoided: true })!;
  const [row] = db.listDecisions(user.id);
  eq("a skip is recorded", row.outcome, "skipped");
  eq("with its category", row.category, "home");
  eq("its cooldown", row.cooldownDays, 14);
  eq("and the days waited", row.daysWaited, 0);
  db.restoreWishlistItem(user.id, skipped.item, skipped.avoidedId);
  eq("undoing a skip removes the row", db.listDecisions(user.id).length, 0);

  const buy = db.createWishlistItem(user.id, { name: "Desk", price: 300 });
  const item = db.convertWishlistItemToInventory(user.id, buy.id, 250)!;
  const [bought] = db.listDecisions(user.id);
  eq("a purchase is recorded", bought.outcome, "bought");
  eq("with the listed price", bought.price, 300);
  eq("and the paid price", bought.paidPrice, 250);
  eq("linked to the item", bought.itemId, item.id);
  eq("a purchase is not money not spent", db.getAvoidedTotals(user.id).count, 0);

  db.deleteItem(user.id, item.id);
  eq("deleting the item keeps the decision", db.listDecisions(user.id).length, 1);
  eq("without the link", db.listDecisions(user.id)[0].itemId, null);
}

console.log(`\nDecision tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
