/** Delete and restore. Runs against the throwaway database. */
import * as db from "../lib/db.ts";
import { computeStats } from "../lib/stats.ts";
import { getFile, saveFile, purgeExpiredPhotos, trashPhoto } from "../lib/storage.ts";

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

const DAY = 86_400_000;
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

/** Everything stored about an account's items, to compare before and after. */
function snapshot(userId: number): string {
  const all = (sql: string) => db.getDb().prepare(sql).all(userId);
  return JSON.stringify({
    items: all("SELECT * FROM items WHERE owner_id = ? ORDER BY id"),
    disposals: all("SELECT d.* FROM disposals d JOIN items i ON i.id = d.item_id WHERE i.owner_id = ? ORDER BY d.id"),
    decisions: all("SELECT * FROM wishlist_decisions WHERE owner_id = ? ORDER BY id"),
    stats: computeStats(db.listItems(userId), db.listDisposals(userId)),
  });
}

/** What the delete route does: delete, then trash the photo. */
async function remove(userId: number, id: number): Promise<void> {
  const photo = db.getItem(userId, id)?.photoPath;
  db.deleteItem(userId, id);
  await trashPhoto(photo, userId);
}

const inTrash = (path: string) => db.hasPhotoTrash(path);
const savedRows = (userId: number) =>
  Number((db.getDb().prepare("SELECT COUNT(*) c FROM deleted_items WHERE owner_id = ?").get(userId) as { c: number }).c);

async function run(): Promise<void> {
  const owner = db.createUser("owner@example.com", "Owner", "x");
  const other = db.createUser("other@example.com", "Other", "x");

  const photo = `u${owner.id}-item-1-1.jpg`;
  await saveFile({ filename: photo, buffer: Buffer.from("photo"), contentType: "image/jpeg" });
  const wish = db.createWishlistItem(owner.id, { name: "Bike", price: 500, category: "sport" });
  const bought = db.convertWishlistItemToInventory(owner.id, wish.id)!;
  const bike = bought.id;
  db.updateItem(owner.id, bike, { photoPath: photo, purchasePrice: 500 });
  db.disposeItem(owner.id, bike, "sold", "2026-05-06", 120, "eBay", "gone");

  const before = snapshot(owner.id);
  await remove(owner.id, bike);
  eq("a deleted item is gone", db.getItem(owner.id, bike), null);
  eq("its disposals are gone", db.listDisposals(owner.id).length, 0);
  check("its photo waits in the trash", inTrash(photo));
  eq("it is listed as recently deleted", db.listDeletedItems(owner.id)[0]?.id, bike);
  eq("another user lists nothing", db.listDeletedItems(other.id).length, 0);
  eq("another user restores nothing", db.restoreDeletedItems(other.id, [bike]).length, 0);
  eq("restore returns the original ID", db.restoreDeletedItems(owner.id, [bike])[0], bike);
  eq("item, disposal, decision link and stats all match", snapshot(owner.id), before);
  check("the photo is out of the trash", !inTrash(photo));
  await purgeExpiredPhotos({ now: Date.now() + 31 * DAY });
  check("the photo still loads", (await getFile(photo)) !== null);
  eq("nothing is left to restore", savedRows(owner.id), 0);

  // Several at once, as the bulk route does.
  const lamp = db.createItem(owner.id, item("Lamp", { purchasePrice: 0 }));
  const all = snapshot(owner.id);
  db.withTransaction(() => {
    for (const id of [bike, lamp.id]) db.deleteItem(owner.id, id);
  });
  await trashPhoto(photo, owner.id);
  eq("bulk: both are listed", db.listDeletedItems(owner.id).length, 2);
  eq("bulk: both are restored", db.restoreDeletedItems(owner.id, [bike, lamp.id]).length, 2);
  eq("bulk: everything matches", snapshot(owner.id), all);

  // A photo shared with a duplicate.
  const copy = db.duplicateItem(owner.id, bike)!;
  await remove(owner.id, bike);
  check("a shared photo is not trashed", !inTrash(photo));
  db.restoreDeletedItems(owner.id, [bike]);
  eq("the duplicate keeps the photo", db.getItem(owner.id, copy.id)?.photoPath, photo);
  eq("the original gets it back", db.getItem(owner.id, bike)?.photoPath, photo);

  // Expiry.
  await remove(owner.id, lamp.id);
  const later = Date.now() + 31 * DAY;
  eq("an expired item is not listed", db.listDeletedItems(owner.id, later).length, 0);
  eq("an expired item cannot be restored", db.restoreDeletedItems(owner.id, [lamp.id], later).length, 0);
  eq("purge removes expired rows", db.purgeDeletedItems(later), 1);
  eq("purged rows are gone", savedRows(owner.id), 0);

  // Account deletion.
  await remove(owner.id, bike);
  await remove(owner.id, copy.id);
  const account = db.deleteUserAccount(owner.id)!;
  check("account deletion collects deleted items' photos", account.photoPaths.includes(photo));
  eq("account deletion removes saved items", savedRows(owner.id), 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void run();
