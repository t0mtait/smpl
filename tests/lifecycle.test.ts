/**
 * Comprehensive QA & User Lifecycle Test Suite.
 *
 * Verifies end-to-end:
 * 1. User registration & validation (free plan by default, default categories seeded)
 * 2. User authentication & session management (correct password, wrong password, session resolution)
 * 3. Item creation & field persistence (name, category, subcategory, price, value, usage)
 * 4. Item management (update fields, stage to purgatory, restore, offload with return, delete)
 * 5. Free plan: JSON download stays open, spreadsheet and zip export stay closed, category caps match Account
 * 6. Subscription upgrade to Pro (trial, monthly, yearly plan transitions)
 * 7. Pro plan: spreadsheet and zip export open, wishlist still works, categories are uncapped
 * 8. Downgrade / cancellation back to Free tier
 *
 * Runs automatically via `npm test` as part of QA before every release.
 */

import { hashPassword, verifyPassword } from "../lib/password.ts";
import * as db from "../lib/db.ts";
import { canDownloadExport } from "../lib/account-privacy.ts";
import {
  FREE_CATEGORY_LIMIT,
  FREE_SUBCATEGORY_LIMIT,
  categoryAddBlocked,
  subcategoryAddBlocked,
} from "../lib/plan-limits.ts";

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

/* -------------------------------------------------------------------------- */
/* 1. USER REGISTRATION                                                       */
/* -------------------------------------------------------------------------- */
console.log("\n── 1. User Registration ──");

const email = "qa.tester@example.com";
const passwordPlain = "SuperSecret123!";
const passwordHash = hashPassword(passwordPlain);

const user = db.createUser(email, "QA Tester", passwordHash);
check("user successfully registered in database", Boolean(user && user.id > 0));
check("user email matches registration", user.email === email);
check("user name matches registration", user.name === "QA Tester");
check("new user defaults to 'free' plan", user.plan === "free");
check("new user has no active subscription interval", user.subscriptionInterval === null);

const userByEmail = db.getUserByEmail(email);
check("lookup by email finds registered user", userByEmail?.id === user.id);

const userCaseInsensitive = db.getUserByEmail("QA.TESTER@EXAMPLE.COM");
check("email lookup is case-insensitive", userCaseInsensitive?.id === user.id);

const defaultCategories = db.listUserCategories(user.id);
check("default categories seeded on registration", defaultCategories.length >= 5);

/* -------------------------------------------------------------------------- */
/* 2. USER AUTHENTICATION & LOGIN                                             */
/* -------------------------------------------------------------------------- */
console.log("\n── 2. User Authentication & Login ──");

const userRecord = db.getUserByEmail(email)!;
check("login verifies with correct password", verifyPassword(passwordPlain, userRecord.passwordHash));
check("login rejects incorrect password", !verifyPassword("WrongPassword999", userRecord.passwordHash));
check("login rejects empty password", !verifyPassword("", userRecord.passwordHash));

const sessionTokenHash = "session-token-hash-qa-12345";
const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
db.createSession(user.id, sessionTokenHash, expiresAt);

const sessionUser = db.findSessionUser(sessionTokenHash);
check("active session resolves to authenticated user", sessionUser?.id === user.id);

const invalidSessionUser = db.findSessionUser("non-existent-session-hash");
check("invalid session token returns null", invalidSessionUser === null);

/* -------------------------------------------------------------------------- */
/* 3. ITEM CREATION                                                           */
/* -------------------------------------------------------------------------- */
console.log("\n── 3. Item Creation ──");

const item1 = db.createItem(user.id, {
  name: "Sony WH-1000XM5 Headphones",
  category: "electronics",
  subcategory: "Audio",
  brand: "Sony",
  description: "Noise cancelling wireless headphones",
  location: "Desk drawer",
  purchaseDate: "2024-03-15",
  purchasePrice: 399.99,
  currentValue: 280.0,
  status: "owned",
  lastUsedAt: "2026-11-01",
  useFrequency: "weekly",
  photoPath: null,
  priority: "auto",
});

check("item created with generated id", Boolean(item1 && item1.id > 0));
check("item name persisted correctly", item1.name === "Sony WH-1000XM5 Headphones");
check("item subcategory persisted correctly", item1.subcategory === "Audio");
check("item purchase price persisted", item1.purchasePrice === 399.99);
check("item current value persisted", item1.currentValue === 280.0);
check("item status defaults to owned", item1.status === "owned");

const fetchedItem = db.getItem(user.id, item1.id);
check("getItem returns item scoped to user", fetchedItem?.name === item1.name);

const userItems = db.listItems(user.id);
check("listItems includes newly created item", userItems.some((i) => i.id === item1.id));

/* -------------------------------------------------------------------------- */
/* 4. ITEM MANAGEMENT (UPDATE, PURGATORY, RESTORE, OFFLOAD, DELETE)          */
/* -------------------------------------------------------------------------- */
console.log("\n── 4. Item Management & Lifecycle ──");

// Update item
const updatedItem = db.updateItem(user.id, item1.id, {
  name: "Sony WH-1000XM5 (Silver)",
  currentValue: 290.0,
  brand: "Sony Electronics",
});
check("updateItem changes name", updatedItem?.name === "Sony WH-1000XM5 (Silver)");
check("updateItem changes currentValue", updatedItem?.currentValue === 290.0);
check("updateItem changes brand", updatedItem?.brand === "Sony Electronics");

// Stage item to Purgatory
const inPurgatory = db.moveItemToPurgatory(user.id, item1.id);
check("item staged to purgatory has purgatory status", inPurgatory?.status === "purgatory");
check("item has purgatoryDate recorded", Boolean(inPurgatory?.purgatoryDate));

// Editing an item in purgatory should NOT reset its age / purgatoryDate
const editedPurgatory = db.updateItem(user.id, item1.id, {
  name: "Sony WH-1000XM5 (Staged in Purgatory)",
  currentValue: 275.0,
});
check("editing item in purgatory keeps name update", editedPurgatory?.name === "Sony WH-1000XM5 (Staged in Purgatory)");
check("editing item in purgatory does not reset purgatoryDate", editedPurgatory?.purgatoryDate === inPurgatory?.purgatoryDate);

// Overriding 'added to purgatory' (purgatoryDate) field
const overriddenPurgatory = db.updateItem(user.id, item1.id, {
  purgatoryDate: "2026-11-01",
});
check("override added to purgatory field saves custom date", overriddenPurgatory?.purgatoryDate === "2026-11-01");

// Subsequent edit does not reset the overridden purgatoryDate
const editedAgain = db.updateItem(user.id, item1.id, {
  brand: "Sony Corp",
});
check("subsequent edit retains overridden purgatoryDate", editedAgain?.purgatoryDate === "2026-11-01");

// Restore back to inventory
const restored = db.restoreItem(user.id, item1.id);
check("item restored from purgatory returns to owned", restored?.status === "owned");
check("item cleared purgatoryDate on restore", restored?.purgatoryDate === null);

// Offload item with return amount ($)
const soldItem = db.offloadItem(user.id, item1.id, 275.0, "2026-11-24", "Sold to buyer");
check("item status transitions to sold", soldItem?.status === "sold");
const disposals = db.listDisposals(user.id);
const disposal = disposals.find((d) => d.itemId === item1.id);
check("disposal record created with return proceeds", disposal?.amount === 275.0);
check("disposal record disposition is sold", disposal?.disposition === "sold");

// Create secondary item and test duplicate and delete
const tempItem = db.createItem(user.id, {
  name: "Cardboard Box",
  category: "home",
  subcategory: "Storage",
  description: "Moving box",
  location: "Closet",
  purchaseDate: "2026-01-01",
  purchasePrice: 5,
  currentValue: 2,
  status: "owned",
  lastUsedAt: null,
  useFrequency: "rare",
  photoPath: null,
  priority: "auto",
});
check("secondary item created", Boolean(tempItem));

// Test item duplication
const duplicatedItem = db.duplicateItem(user.id, tempItem.id);
check("duplicateItem creates new item", Boolean(duplicatedItem && duplicatedItem.id !== tempItem.id));
check("duplicated item has '(Copy)' suffix in name", duplicatedItem?.name === "Cardboard Box (Copy)");
check("duplicated item preserves category", duplicatedItem?.category === "home");
check("duplicated item preserves subcategory", duplicatedItem?.subcategory === "Storage");
check("duplicated item preserves purchasePrice", duplicatedItem?.purchasePrice === 5);
check("duplicated item preserves currentValue", duplicatedItem?.currentValue === 2);
check("duplicated item status is owned", duplicatedItem?.status === "owned");

// Delete duplicated item
const deletedDup = db.deleteItem(user.id, duplicatedItem!.id);
check("deleted duplicated item", deletedDup === true);

const deleted = db.deleteItem(user.id, tempItem.id);
check("deleteItem returns true", deleted === true);
check("deleted item cannot be found", db.getItem(user.id, tempItem.id) === null);

/* -------------------------------------------------------------------------- */
/* 5. FREE PLAN: JSON STAYS OPEN, SPREADSHEETS DO NOT, CATEGORY CAPS          */
/* -------------------------------------------------------------------------- */
console.log("\n── 5. Free plan export and category limits ──");

const currentUserFree = db.getUserByEmail(email)!;
check("user is verified on free plan", currentUserFree.plan === "free");

check("free user can download their JSON", canDownloadExport(currentUserFree.plan, "json"));
check("free user is blocked from the zip export", !canDownloadExport(currentUserFree.plan, "zip"));
check("free user is blocked from a spreadsheet export", !canDownloadExport(currentUserFree.plan, "csv"));

const freeCategories = db.listUserCategories(user.id);
check("free tier starts within the account category cap", freeCategories.length <= FREE_CATEGORY_LIMIT);
check(
  "a category past the account cap is refused",
  categoryAddBlocked("free", FREE_CATEGORY_LIMIT)
);
check(
  "a subcategory past the account cap is refused",
  subcategoryAddBlocked("free", FREE_SUBCATEGORY_LIMIT)
);
check("pro has no category cap", !categoryAddBlocked("premium", FREE_CATEGORY_LIMIT + 20));
check("pro has no subcategory cap", !subcategoryAddBlocked("premium", FREE_SUBCATEGORY_LIMIT + 20));

/* -------------------------------------------------------------------------- */
/* 6. TOGGLE USER TO PRO USER (SUBSCRIPTION UPGRADE)                          */
/* -------------------------------------------------------------------------- */
console.log("\n── 6. Toggle User to Pro (Upgrade & Intervals) ──");

// Upgrade to 14-day Free Trial
const renewsAtTrial = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
const proTrialUser = db.updateUserSubscription(user.id, "premium", "trial", renewsAtTrial);
check("user plan updated to 'premium'", proTrialUser?.plan === "premium");
check("user interval is 'trial'", proTrialUser?.subscriptionInterval === "trial");
check("user renewsAt set for 14-day trial", proTrialUser?.subscriptionRenewsAt === renewsAtTrial);

// Switch interval to monthly ($4.29)
const proMonthlyUser = db.updateUserSubscription(user.id, "premium", "monthly", "2026-12-24");
check("switched interval to monthly", proMonthlyUser?.subscriptionInterval === "monthly");
check("user remains on premium plan", proMonthlyUser?.plan === "premium");

// Switch interval to yearly ($34.99)
const proYearlyUser = db.updateUserSubscription(user.id, "premium", "yearly", "2027-11-24");
check("switched interval to yearly", proYearlyUser?.subscriptionInterval === "yearly");
check("user remains on premium plan", proYearlyUser?.plan === "premium");

/* -------------------------------------------------------------------------- */
/* 7. PRO EXPORT, AND THE WISHLIST THAT EVERY PLAN ALREADY HAS                */
/* -------------------------------------------------------------------------- */
console.log("\n── 7. Pro export and wishlist ──");

const currentUserPro = db.getUserByEmail(email)!;
check("user is verified on premium plan", currentUserPro.plan === "premium");

check("pro user can download the zip", canDownloadExport(currentUserPro.plan, "zip"));
check("pro user can download a spreadsheet", canDownloadExport(currentUserPro.plan, "csv"));
const exportedItems = db.listItems(user.id);
check("pro user can export complete items archive", exportedItems.length > 0);

const wishItem = db.createWishlistItem(user.id, {
  name: "Breville Barista Espresso Machine",
  priority: 85,
  category: "kitchen",
  subcategory: "Appliances",
  price: 999.0,
  url: "https://example.com/espresso",
  notes: "30-day cooldown test",
});
check("wishlist item created successfully", Boolean(wishItem && wishItem.id > 0));
check("wishlist item priority score set", wishItem.priority === 85);
check("wishlist item subcategory saved", wishItem.subcategory === "Appliances");
const wishlistItems = db.listWishlist(user.id);
check("listWishlist returns active wishlist items", wishlistItems.some((w) => w.id === wishItem.id));

// Convert wishlist item into inventory
const convertedItem = db.convertWishlistItemToInventory(user.id, wishItem.id, 949.0);
check("wishlist item converted into active inventory", convertedItem?.status === "owned");
check("converted item preserves subcategory", convertedItem?.subcategory === "Appliances");
check("converted item removed from wishlist", !db.listWishlist(user.id).some((w) => w.id === wishItem.id));

// Add a persistent wishlist item while on Pro to test downgrade preservation
const savedWishItem = db.createWishlistItem(user.id, {
  name: "Sony A7 IV Camera",
  priority: 95,
  category: "photography",
  subcategory: "Mirrorless",
  price: 2499.0,
  url: "https://example.com/sony-a7iv",
  notes: "Waiting for seasonal sale",
});
check("saved wishlist item created for downgrade test", Boolean(savedWishItem && savedWishItem.id > 0));

// Categories are uncapped on Pro. The database keeps them; the cap lives in the account handler.
db.addUserCategory(user.id, "photography");
db.addUserSubcategory(user.id, "photography", "Lenses");
db.addUserSubcategory(user.id, "photography", "Lighting");
db.addUserSubcategory(user.id, "photography", "Tripods"); // 3rd subcategory (allowed on Pro!)
const proCategories = db.listUserCategories(user.id);
const photoCat = proCategories.find((c) => c.category === "photography");
check("pro user can add unlimited subcategories (3+)", (photoCat?.subcategories.length ?? 0) >= 3);

/* -------------------------------------------------------------------------- */
/* 8. DOWNGRADE / CANCELLATION BACK TO FREE                                    */
/* -------------------------------------------------------------------------- */
console.log("\n── 8. Subscription Downgrade / Cancellation ──");

const downgradedUser = db.updateUserSubscription(user.id, "free", null, null);
check("user successfully downgraded to 'free'", downgradedUser?.plan === "free");
check("downgraded user subscriptionInterval is null", downgradedUser?.subscriptionInterval === null);

const userAfterCancel = db.getUserByEmail(email)!;
check("cancelled user returns to free tier restrictions", userAfterCancel.plan === "free");
check("zip export closes again after cancellation", !canDownloadExport(userAfterCancel.plan, "zip"));
check("json download stays open after cancellation", canDownloadExport(userAfterCancel.plan, "json"));

// Data preservation verification: ensure no user data is lost on downgrade
const wishlistAfterDowngrade = db.listWishlist(user.id);
check("wishlist data is preserved in database after downgrade", wishlistAfterDowngrade.length > 0);
check("preserved wishlist item name matches", wishlistAfterDowngrade.some((w) => w.name === "Sony A7 IV Camera"));
check("preserved wishlist item priority intact", wishlistAfterDowngrade.some((w) => w.priority === 95));
check("preserved wishlist item subcategory intact", wishlistAfterDowngrade.some((w) => w.subcategory === "Mirrorless"));

const categoriesAfterDowngrade = db.listUserCategories(user.id);
const preservedPhotoCat = categoriesAfterDowngrade.find((c) => c.category === "photography");
check("custom categories preserved after downgrade", Boolean(preservedPhotoCat));
check("custom subcategories (3+) preserved after downgrade", (preservedPhotoCat?.subcategories.length ?? 0) >= 3);

const itemsAfterDowngrade = db.listItems(user.id);
check("inventory items with custom subcategories preserved", itemsAfterDowngrade.some((i) => i.subcategory === "Appliances"));

// Re-upgrade to Pro: verify seamless restoration of access without any data loss
const restoredUser = db.updateUserSubscription(user.id, "premium", "monthly");
check("user successfully re-upgraded to 'premium'", restoredUser?.plan === "premium");
check("re-upgraded user sees all saved wishlist items", db.listWishlist(user.id).length === wishlistAfterDowngrade.length);
check("re-upgraded user sees all custom categories", db.listUserCategories(user.id).length === categoriesAfterDowngrade.length);

/* -------------------------------------------------------------------------- */
/* 9. DISPOSAL / OFFLOAD / WISHLIST UNDO SEMANTICS                            */
/* -------------------------------------------------------------------------- */
console.log("\n── 9. Disposal, offload, wishlist undo ──");
{
  const mk = (name: string) => db.createItem(user.id, {
      name, category: "misc", description: "", location: "", purchaseDate: "2026-01-01",
      purchasePrice: 50, currentValue: 40, status: "owned", lastUsedAt: null,
      useFrequency: "monthly", photoPath: null, priority: "auto",
    });
  const a = mk("Offload sold");
  const sold = db.offloadItem(user.id, a.id, 40, "2026-05-01", "", undefined);
  check("offload with amount>0 defaults to sold", sold?.status === "sold");
  check("offloaded_date stored", sold?.offloadedDate === "2026-05-01");
  const restoredSold = db.restoreItem(user.id, a.id);
  check("restore clears offloaded date", restoredSold?.offloadedDate == null);

  const b = mk("Offload donated");
  const don = db.offloadItem(user.id, b.id, 25, "2026-05-02", "", "donated");
  check("donated offload keeps donated status", don?.status === "donated");
  const dispList = db.listDisposals(user.id).filter((x) => x.itemId === b.id);
  check("donation stores no amount", dispList.length === 1 && dispList[0].amount == null, JSON.stringify(dispList));

  const w = db.createWishlistItem(user.id, { name: "Gadget", price: 80 } as Parameters<typeof db.createWishlistItem>[1]);
  const before = db.getAvoidedTotals(user.id);
  const removed = db.removeWishlistItem(user.id, w.id, { avoided: true });
  const after = db.getAvoidedTotals(user.id);
  check("skip counts as avoided", after.total === before.total + 80 && removed?.avoidedId != null);
  const back = db.restoreWishlistItem(user.id, { ...w }, removed?.avoidedId ?? null);
  check("restore keeps created_at", back.createdAt === w.createdAt, `${back.createdAt} vs ${w.createdAt}`);
  check("restore drops avoided row", db.getAvoidedTotals(user.id).total === before.total);

  const w2 = db.createWishlistItem(user.id, { name: "Gadget2", price: 10 } as Parameters<typeof db.createWishlistItem>[1]);
  const t0 = db.getAvoidedTotals(user.id).total;
  db.deleteWishlistItem(user.id, w2.id, { avoided: false });
  check("avoided:false does not count", db.getAvoidedTotals(user.id).total === t0);

  // A disposal records the outcome and clears the purgatory date in one go.
  const c = mk("Dispose item");
  db.moveItemToPurgatory(user.id, c.id);
  const disposed = db.disposeItem(user.id, c.id, "disposed", "2026-06-01", null, "Curbside", "gone");
  check("dispose sets the status", disposed?.status === "disposed", disposed?.status);
  check("dispose sets the offloaded date", disposed?.offloadedDate === "2026-06-01", String(disposed?.offloadedDate));
  check("dispose clears the purgatory date", disposed?.purgatoryDate == null, String(disposed?.purgatoryDate));
  const disposeRows = db.listDisposals(user.id).filter((x) => x.itemId === c.id);
  check("dispose records one disposal row", disposeRows.length === 1, String(disposeRows.length));
  check("a disposal with no amount stores null, not 0", disposeRows[0].amount == null, String(disposeRows[0].amount));
  const restoredDispose = db.restoreItem(user.id, c.id);
  check("restore clears the purgatory date", restoredDispose?.purgatoryDate == null, String(restoredDispose?.purgatoryDate));
  check("restore clears the offloaded date", restoredDispose?.offloadedDate == null, String(restoredDispose?.offloadedDate));
}

/* -------------------------------------------------------------------------- */
/* AUTOMATIC PHOTOS                                                           */
/* -------------------------------------------------------------------------- */
console.log("\n── Automatic photos ──");
{
  const lamp = db.createItem(user.id, {
    name: "Desk lamp", brand: "Anglepoise", category: "home", description: "", location: "",
    purchaseDate: null, purchasePrice: null, currentValue: null, status: "owned",
    lastUsedAt: null, useFrequency: "unknown", photoPath: null, priority: "auto",
  });
  const searched = { name: lamp.name, brand: lamp.brand };
  const found = (path: string) => ({ path, credit: "Lamp by Ann", creditUrl: "https://a.com", key: "anglepoise|desk lamp" });

  const first = db.saveAutoPhoto(user.id, lamp.id, searched, found("auto-1.jpg"));
  check("saveAutoPhoto works on an item with no photo", first?.item.photoPath === "auto-1.jpg");
  check("saveAutoPhoto sets source and credit", first?.item.photoSource === "auto" && first.item.photoCredit === "Lamp by Ann");
  const second = db.saveAutoPhoto(user.id, lamp.id, searched, found("auto-2.jpg"));
  check("an automatic photo is replaced", second?.item.photoPath === "auto-2.jpg");
  check("and the previous path is reported", second?.previousPath === "auto-1.jpg", String(second?.previousPath));
  check("renamed during the search: not applied", db.saveAutoPhoto(user.id, lamp.id, { name: "Old name", brand: lamp.brand }, found("x.jpg")) === null);
  check("another user's item: not applied", db.saveAutoPhoto(user.id + 999, lamp.id, searched, found("x.jpg")) === null);

  const dup = db.duplicateItem(user.id, lamp.id);
  check("a duplicate keeps source and credit", dup?.photoSource === "auto" && dup.photoCredit === "Lamp by Ann");
  const moved = db.setItemPhotoFile(user.id, dup!.id, "copy.jpg");
  check("giving the copy its own file keeps the credit", moved?.photoSource === "auto" && moved.photoCredit === "Lamp by Ann");

  const mine = db.updateItem(user.id, lamp.id, { photoPath: "mine.jpg" });
  check("an upload is the user's own", mine?.photoSource === "" && mine.photoCredit === "" && mine.photoCreditUrl === "");
  check("saveAutoPhoto refuses the user's photo", db.saveAutoPhoto(user.id, lamp.id, searched, found("x.jpg")) === null);
  check("the user's photo stays", db.getItem(user.id, lamp.id)?.photoPath === "mine.jpg");

  db.updateItem(user.id, lamp.id, { photoPath: null });
  check("removing a photo keeps the search key", db.getAutoPhotoKey(user.id, lamp.id) === "anglepoise|desk lamp");
  check("schema is at the latest version", db.getSchemaVersion(db.getDb()) === db.LATEST_SCHEMA_VERSION);
}

/* -------------------------------------------------------------------------- */
/* SUMMARY                                                                    */
/* -------------------------------------------------------------------------- */
console.log(`\nQA Lifecycle Suite: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
