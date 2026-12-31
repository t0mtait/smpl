/** JSON export -> restore. Runs against the throwaway database. */
import * as db from "../lib/db.ts";
import { buildJsonExport } from "../lib/export-json.ts";
import { MAX_RESTORE_BYTES, parseBackup, readLimitedText, type RestoreData } from "../lib/restore.ts";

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
  check(label, actual === expected, `got ${String(actual)}, expected ${String(expected)}`);
}

const parse = (json: unknown): RestoreData => {
  const result = parseBackup(json);
  if ("error" in result) throw new Error(result.error);
  return result.data;
};

/** Everything except ids, owners and photos, in a stable order. */
function comparable(userId: number): string {
  const strip = (rows: object[], drop: string[]) =>
    rows
      .map((row) => JSON.stringify(Object.entries(row).filter(([k]) => !drop.includes(k))))
      .sort();
  const names = new Map(db.listItems(userId).map((i) => [i.id, i.name]));
  return JSON.stringify({
    items: strip(db.listItems(userId), ["id", "ownerId", "photoPath", "photoSource", "photoCredit", "photoCreditUrl"]),
    wishlist: strip(db.listWishlist(userId), ["id", "ownerId"]),
    disposals: strip(
      db.listDisposals(userId).map((d) => ({ ...d, item: names.get(d.itemId) })),
      ["id", "itemId"]
    ),
    decisions: strip(
      db.listDecisions(userId).map((d) => ({ ...d, item: d.itemId === null ? null : names.get(d.itemId) })),
      ["id", "itemId"]
    ),
    categories: db.listUserCategories(userId),
    avoided: db.getAvoidedTotals(userId),
  });
}

const item = (name: string, extra: Partial<db.ItemInput> = {}): db.ItemInput => ({
  name,
  category: "home",
  description: "",
  location: "",
  purchaseDate: null,
  purchasePrice: null,
  currentValue: null,
  status: "owned",
  lastUsedAt: null,
  useFrequency: "unknown",
  photoPath: null,
  priority: "auto",
  ...extra,
});

async function run(): Promise<void> {
  const source = db.createUser("source@example.com", "Source", "x");
  db.addUserSubcategory(source.id, "garage", "bikes");
  for (let i = 0; i < 6; i++) db.addUserCategory(source.id, `extra-${i}`);
  db.createItem(source.id, item("Free thing", { purchasePrice: 0, photoPath: "u1-item-1-9.jpg" }));
  db.createItem(source.id, item("Unknown thing", { brand: "Acme", quality: "High", lastUsedAt: "2026-02-03" }));
  db.createItem(source.id, item("Staged", { status: "purgatory", purgatoryDate: "2026-03-04" }));
  const sold = db.createItem(source.id, item("Sold bike", { purchasePrice: 500 }));
  db.disposeItem(source.id, sold.id, "sold", "2026-05-06", 120, "eBay", "gone");
  for (let i = 0; i < 4; i++) db.createItem(source.id, item("Chair"));
  db.getDb().prepare("UPDATE items SET created_at = '2026-01-01 00:00:00', updated_at = '2026-01-02 00:00:00' WHERE owner_id = ?").run(source.id);
  db.createWishlistItem(source.id, { name: "Lens", price: 250, url: "https://example.com/lens", priority: 80, cooldownDays: 12 });
  const skip = db.createWishlistItem(source.id, { name: "Gadget", price: 40, category: "electronics" });
  db.removeWishlistItem(source.id, skip.id, { avoided: true });
  const buy = db.createWishlistItem(source.id, { name: "Kettle", price: 30, category: "kitchen" });
  db.convertWishlistItemToInventory(source.id, buy.id, 25);

  db.setCategoryIcon(source.id, "garage", "bikes", { preset: "bike" });
  db.setCategoryIcon(source.id, "garage", "", { photoPath: "u1-item-c1-1.jpg" });

  const exported = JSON.parse(buildJsonExport(source)) as Record<string, unknown>;
  eq("the export names its format", `${exported.format} ${exported.version}`, "smpl-export 2");

  const target = db.createUser("target@example.com", "Target", "x");
  const first = db.restoreBackup(target.id, parse(exported));
  eq("every item is added", first.items.added, 9);
  eq("four identical rows survive", db.listItems(target.id).filter((i) => i.name === "Chair").length, 4);
  eq("the copy matches the original", comparable(target.id), comparable(source.id));
  check("photo paths are not restored", db.listItems(target.id).every((i) => i.photoPath === null));

  eq("ready-made icons are restored, uploaded ones are not", JSON.stringify(db.listCategoryIcons(target.id)), '[{"category":"garage","subcategory":"bikes","preset":"bike","photoPath":null}]');

  const again = db.restoreBackup(target.id, parse(exported));
  eq(
    "restoring twice adds nothing",
    again.items.added + again.disposals.added + again.wishlist.added + again.decisions.added + again.categories.added,
    0
  );
  eq("and changes nothing", comparable(target.id), comparable(source.id));

  // A hostile file.
  const victim = db.createUser("victim@example.com", "Victim", "x");
  const mine = db.createItem(victim.id, item("Victim's"));
  const attacker = db.createUser("attacker@example.com", "Attacker", "x");
  db.restoreBackup(
    attacker.id,
    parse({
      format: "smpl-export",
      version: 2,
      user: { email: "victim@example.com", plan: "premium" },
      items: [{ id: mine.id, ownerId: victim.id, name: "Injected", photoPath: "u1-item-1-1.jpg", createdAt: "2999-01-01 00:00:00" }],
      wishlist: [{ ownerId: victim.id, name: "Link", url: "javascript:alert(1)" }],
      disposals: [{ itemId: 424242, disposition: "sold", disposedAt: "2026-01-01", amount: 5 }],
    })
  );
  eq("the other account is untouched", db.listItems(victim.id).length, 1);
  const injected = db.listItems(attacker.id)[0];
  check("the row belongs to the importer", injected.ownerId === attacker.id && injected.id !== mine.id);
  eq("with no photo path", injected.photoPath, null);
  check("and no future timestamp", !injected.createdAt.startsWith("2999"));
  eq("a script link is dropped", db.listWishlist(attacker.id)[0].url, "");
  eq("a disposal with no item is skipped", db.listDisposals(attacker.id).length, 0);

  // All or nothing.
  const fresh = db.createUser("rollback@example.com", "Rollback", "x");
  db.getDb().exec("CREATE TRIGGER boom BEFORE INSERT ON wishlist_items WHEN NEW.name = 'Lens' BEGIN SELECT RAISE(ABORT, 'boom'); END;");
  let threw = false;
  try {
    db.restoreBackup(fresh.id, parse(exported));
  } catch {
    threw = true;
  }
  db.getDb().exec("DROP TRIGGER boom;");
  check("a failure midway throws", threw);
  eq("and leaves nothing behind", db.listItems(fresh.id).length + db.listDisposals(fresh.id).length, 0);

  // An export from before the format was named.
  const old = db.createUser("old-format@example.com", "Old", "x");
  const oldCounts = db.restoreBackup(
    old.id,
    parse({
      exportedAt: "2026-06-01T00:00:00.000Z",
      items: [{ id: 3, name: "Old lamp", createdAt: "2026-05-01 10:00:00" }],
      wishlistAvoided: [{ id: 1, name: "Old skip", price: 15, createdAt: "2026-05-02 10:00:00" }],
    })
  );
  eq("an old file restores items", oldCounts.items.added, 1);
  eq("and its skips count", db.getAvoidedTotals(old.id).total, 15);

  eq("another kind of file is refused", parseBackup({ items: [] }).ok, false);
  eq("a newer version is refused", parseBackup({ format: "smpl-export", version: 3, items: [] }).ok, false);
  eq(
    "too many rows are refused",
    parseBackup({ format: "smpl-export", version: 2, items: Array(10_001).fill({ name: "x" }) }).ok,
    false
  );
  const big = new Request("http://x", { method: "POST", body: "x".repeat(MAX_RESTORE_BYTES + 1) });
  eq("an oversized body is refused", await readLimitedText(big, MAX_RESTORE_BYTES), null);
  const small = new Request("http://x", { method: "POST", body: "héllo" });
  eq("a small body is read", await readLimitedText(small, MAX_RESTORE_BYTES), "héllo");
}

run()
  .then(() => {
    console.log(`\nRestore tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
