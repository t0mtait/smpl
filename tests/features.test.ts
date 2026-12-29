import fs from "node:fs";
import path from "node:path";
import {
  UPLOAD_DIR,
  createUser,
  createItem,
  getItem,
  getDb,
  createWishlistItem,
  recordAvoidedWishlistItem,
  getAvoidedTotals,
  trackEvent,
  getAnalyticsSummary,
  listWishlist,
  removeWishlistItem,
  restoreWishlistItem,
} from "../lib/db.ts";
import { parseGuestAvoided } from "../lib/guest-wishlist.ts";
import { fitTextFontSize } from "../lib/share-types.ts";
import { cleanupOrphanedPhotos, purgeExpiredPhotos } from "../lib/storage.ts";
import { formatFileSize } from "../lib/image-compression.ts";
import { createZip } from "../lib/zip.ts";

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function eq(name: string, actual: unknown, expected: unknown) {
  check(
    name,
    actual === expected,
    `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`
  );
}

async function run() {
  console.log("Starting features & photo cleanup test suite...");

  // 1. Test image compression formatFileSize utility
  eq("formatFileSize 0 bytes", formatFileSize(0), "0 B");
  eq("formatFileSize KB", formatFileSize(1024), "1 KB");
  eq("formatFileSize fractional KB", formatFileSize(1536), "1.5 KB");
  eq("formatFileSize MB", formatFileSize(1024 * 1024 * 2.5), "2.5 MB");

  // 2. Setup user and files in UPLOAD_DIR
  const user = createUser("features-test@example.com", "Feature Tester", "pass123");
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const activePhoto = "u1-item-123-active.jpg";
  const orphanPhoto1 = "u1-item-999-orphan.jpg";
  const orphanPhoto2 = "u1-avatar-orphan.jpg";

  fs.writeFileSync(path.join(UPLOAD_DIR, activePhoto), "active content here");
  fs.writeFileSync(path.join(UPLOAD_DIR, orphanPhoto1), "orphan 1 content");
  fs.writeFileSync(path.join(UPLOAD_DIR, orphanPhoto2), "orphan 2 content");

  // Create item referencing activePhoto
  const item1 = createItem(user.id, {
    name: "Active Camera",
    category: "electronics",
    description: "",
    location: "Studio",
    purchaseDate: "2026-01-01",
    purchasePrice: 500,
    currentValue: 450,
    status: "owned",
    lastUsedAt: "2026-02-01",
    useFrequency: "monthly",
    photoPath: activePhoto,
    priority: "auto",
  });

  check("Item created with photoPath", item1.photoPath === activePhoto);
  check("Active photo file exists", fs.existsSync(path.join(UPLOAD_DIR, activePhoto)));
  check("Orphan photo 1 exists before cleanup", fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto1)));
  check("Orphan photo 2 exists before cleanup", fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto2)));

  // Run cleanupOrphanedPhotos
  const res = await cleanupOrphanedPhotos();
  check("Cleanup completed successfully", res !== null);
  eq("Cleanup trashed 2 orphan files", res.trashed, 2);
  eq("Cleanup deletes nothing at once", res.deleted, 0);
  check("Orphan photo 1 is still on disk", fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto1)));
  check("Orphan photo 2 is still on disk", fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto2)));

  const purged = await purgeExpiredPhotos({ now: Date.now() + 31 * 86400000 });
  eq("Purge 31 days later deletes 2 files", purged.deleted, 2);
  check("Active photo still exists", fs.existsSync(path.join(UPLOAD_DIR, activePhoto)));
  check("Orphan photo 1 was removed", !fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto1)));
  check("Orphan photo 2 was removed", !fs.existsSync(path.join(UPLOAD_DIR, orphanPhoto2)));

  // 3. Test Bulk Operations logic
  const item2 = createItem(user.id, {
    name: "Winter Boots",
    category: "clothing",
    description: "",
    location: "Closet",
    purchaseDate: "2025-11-01",
    purchasePrice: 120,
    currentValue: 80,
    status: "owned",
    lastUsedAt: "2026-01-15",
    useFrequency: "seasonal",
    photoPath: null,
    priority: "auto",
  });

  const item3 = createItem(user.id, {
    name: "Old Toaster",
    category: "appliances",
    description: "",
    location: "Kitchen",
    purchaseDate: "2023-01-01",
    purchasePrice: 40,
    currentValue: 10,
    status: "owned",
    lastUsedAt: "2024-01-01",
    useFrequency: "rare",
    photoPath: null,
    priority: "auto",
  });

  const d = getDb();

  // Test bulk purgatory
  const todayStr = new Date().toISOString().slice(0, 10);
  d.prepare(
    `UPDATE items SET status = 'purgatory', purgatory_date = ? WHERE owner_id = ? AND id IN (?, ?)`
  ).run(todayStr, user.id, item2.id, item3.id);

  const updated2 = getItem(user.id, item2.id);
  const updated3 = getItem(user.id, item3.id);
  eq("Item 2 moved to purgatory", updated2?.status, "purgatory");
  eq("Item 3 moved to purgatory", updated3?.status, "purgatory");
  eq("Item 2 has purgatoryDate", updated2?.purgatoryDate, todayStr);

  // Test bulk category update
  d.prepare(
    `UPDATE items SET category = ?, subcategory = '' WHERE owner_id = ? AND id IN (?, ?)`
  ).run("kitchen", user.id, item1.id, item3.id);

  eq("Item 1 category updated to kitchen", getItem(user.id, item1.id)?.category, "kitchen");
  eq("Item 3 category updated to kitchen", getItem(user.id, item3.id)?.category, "kitchen");

  // Test bulk priority update
  d.prepare(
    `UPDATE items SET priority = ? WHERE owner_id = ? AND id IN (?, ?)`
  ).run("keep", user.id, item1.id, item2.id);

  eq("Item 1 priority updated to keep", getItem(user.id, item1.id)?.priority, "keep");
  eq("Item 2 priority updated to keep", getItem(user.id, item2.id)?.priority, "keep");

  // 4. Test zip archive creation
  const zipBuffer = createZip([
    { name: "smpl-export/inventory.csv", data: "id,name\n1,laptop" },
    { name: "smpl-export/backup.json", data: JSON.stringify({ test: true }) },
  ]);
  check("createZip produces non-empty buffer", zipBuffer.length > 0);
  check("createZip has standard zip header signature", zipBuffer.readUInt32LE(0) === 0x04034b50);

  // 5. Guest avoided parsing & syncing
  const parsedAvoided = parseGuestAvoided(JSON.stringify([{ name: "Watch", price: 199 }, { name: "", price: 10 }]));
  eq("parseGuestAvoided filters empty names", parsedAvoided.length, 1);
  eq("parseGuestAvoided keeps price", parsedAvoided[0]?.price, 199);

  recordAvoidedWishlistItem(user.id, "Watch", 199);
  const avoidedTotals = getAvoidedTotals(user.id);
  eq("avoided count incremented", avoidedTotals.count, 1);
  eq("avoided total matches", avoidedTotals.total, 199);

  // Skipping counts as money not spent; removing does not; undo puts back both.
  const shopper = createUser("shopper@example.com", "Shopper", "x");
  const wishes = [["A", 100], ["B", 50], ["Typo", 999]].map(([name, price]) =>
    createWishlistItem(shopper.id, { name: String(name), price: Number(price) })
  );
  getDb().prepare("UPDATE wishlist_items SET created_at = '2026-01-02 03:04:05' WHERE owner_id = ?").run(shopper.id);
  const skipped = wishes.slice(0, 2).map((w) => removeWishlistItem(shopper.id, w.id, { avoided: true })!);
  const removed = removeWishlistItem(shopper.id, wishes[2].id, { avoided: false })!;
  eq("only the skipped two count", getAvoidedTotals(shopper.id).total, 150);
  for (const r of [...skipped, removed]) restoreWishlistItem(shopper.id, r.item, r.avoidedId);
  eq("undo returns the total to zero", getAvoidedTotals(shopper.id).total, 0);
  eq("all three are back", listWishlist(shopper.id).length, 3);
  check(
    "the original createdAt is kept",
    listWishlist(shopper.id).every((w) => w.createdAt === "2026-01-02 03:04:05")
  );

  // 6. Lightweight analytics
  trackEvent("landing_view", { anonId: "anon-1" });
  trackEvent("guest_cooldown_add", { anonId: "anon-1" });
  trackEvent("signup", { userId: user.id });
  trackEvent("unknown_ignored_event", { userId: user.id });
  const summary = getAnalyticsSummary(30);
  check("analytics counted landing_view", summary.counts.landing_view >= 1);
  check("analytics counted guest_cooldown_add", summary.counts.guest_cooldown_add >= 1);
  check("analytics counted signup", summary.counts.signup >= 1);
  eq("analytics ignored unknown event", summary.counts.unknown_ignored_event, undefined);

  // 7. Share card metric font sizing
  const measure = (text: string) => (px: number) => text.length * px * 0.58;
  eq("fitTextFontSize keeps 44px when text fits", fitTextFontSize(measure("$420"), 194, 44, 20), 44);
  const longSize = fitTextFontSize(measure("$1,250,000"), 194, 44, 20);
  check("fitTextFontSize shrinks long currency to fit 194px", longSize < 44 && measure("$1,250,000")(longSize) <= 194);
  eq("fitTextFontSize clamps at minPx", fitTextFontSize(measure("$123,456,789,012"), 194, 44, 20), 20);

  console.log(`\nFeatures tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
