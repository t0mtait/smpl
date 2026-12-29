/**
 * Account privacy: password reset tokens, account deletion isolation,
 * export rules, and billing.
 *
 * Runs against the throwaway database from scripts/run-tests.mjs.
 */
import { hashPassword, verifyPassword } from "../lib/password.ts";
import * as db from "../lib/db.ts";
import {
  canDownloadExport,
  confirmationMatches,
  exportKindFromQuery,
  needsBillingCancel,
  planPasswordReset,
  settleBillingBeforeDelete,
  verifyDeletePassword,
} from "../lib/account-privacy.ts";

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

const d = db.getDb();
const future = new Date(Date.now() + 86400000).toISOString();

/* ------------------------------------------- reset of an unverified account */
{
  const planted = db.createUser("planted-reset@example.com", "Planted", hashPassword("attacker-pass"));
  const link = () =>
    db.getDb()
      .prepare("INSERT INTO oauth_accounts (provider, provider_id, email, user_id) VALUES ('google', 'planted-reset', 'a@example.com', ?)")
      .run(planted.id);
  const reset = (password: string) =>
    db.consumePasswordResetToken(db.createPasswordResetToken(planted.id).token, hashPassword(password));
  link();
  db.getOrCreateShareToken(planted.id);
  reset("victim-pass-1");
  check("reset of an unverified account removes linked sign-ins", db.listOAuthProviders(planted.id).length === 0);
  check("and its share link", !db.getUserById(planted.id)!.shareToken);
  link();
  db.getOrCreateShareToken(planted.id);
  reset("victim-pass-2");
  check("reset of a verified account keeps linked sign-ins", db.listOAuthProviders(planted.id).length === 1);
  check("and its share link stays", !!db.getUserById(planted.id)!.shareToken);
}

/* ------------------------------------------------------- password reset */

{
  eq("missing account sends nothing", planPasswordReset(null, []).kind, "absent");
  eq(
    "bootstrap account sends nothing",
    planPasswordReset({ passwordHash: "x", isBootstrap: true }, []).kind,
    "absent"
  );
  const oauth = planPasswordReset({ passwordHash: "" }, ["google"]);
  eq("oauth-only account gets a sign-in note", oauth.kind, "oauth");
  check(
    "oauth note names the provider",
    oauth.kind === "oauth" && oauth.providers[0] === "google"
  );
  eq("password account gets a link", planPasswordReset({ passwordHash: "scrypt$x" }, ["google"]).kind, "link");

  const owner = db.createUser("reset-owner@example.com", "Reset", hashPassword("old-password"));
  db.createSession(owner.id, "session-before-reset", future);
  const first = db.createPasswordResetToken(owner.id);
  const second = db.createPasswordResetToken(owner.id);
  const stale = db.consumePasswordResetToken(first.token, hashPassword("should-not-stick"));
  eq("older reset token is invalid", stale.ok, false);

  const consumed = db.consumePasswordResetToken(second.token, hashPassword("new-password-1"));
  check("reset token sets the password", consumed.ok);
  const reloaded = db.getUserByEmail("reset-owner@example.com");
  check("new password verifies", reloaded !== null && verifyPassword("new-password-1", reloaded.passwordHash));
  check("old password no longer verifies", reloaded !== null && !verifyPassword("old-password", reloaded.passwordHash));
  check("reset drops existing sessions", db.findSessionUser("session-before-reset") === null);
  const replay = db.consumePasswordResetToken(second.token, hashPassword("another-password"));
  eq("used token cannot be reused", replay.ok, false);

  const expiring = db.createPasswordResetToken(owner.id);
  d.prepare("UPDATE password_resets SET expires_at = ? WHERE user_id = ? AND used_at IS NULL").run(
    "2000-01-01T00:00:00.000Z",
    owner.id
  );
  const expired = db.consumePasswordResetToken(expiring.token, hashPassword("too-late-pass"));
  eq("expired token is rejected", expired.ok, false);
  check("empty token is rejected", !db.consumePasswordResetToken("", hashPassword("whatever-1")).ok);
}

/* ---------------------------------------------------- delete isolation */

{
  const alice = db.createUser("delete-alice@example.com", "Alice", hashPassword("alice-password"));
  const bob = db.createUser("delete-bob@example.com", "Bob", hashPassword("bob-password-1"));
  db.addUserCategory(alice.id, "secret-shelf");
  db.addUserCategory(bob.id, "bob-shelf");
  const aliceItem = db.createItem(alice.id, {
    name: "Alice camera",
    category: "electronics",
    description: "",
    location: "desk",
    purchaseDate: "2024-01-01",
    purchasePrice: 400,
    currentValue: 300,
    status: "owned",
    lastUsedAt: null,
    useFrequency: "weekly",
    photoPath: "u-alice-camera.jpg",
    priority: "auto",
  });
  db.createItem(bob.id, {
    name: "Bob camera",
    category: "electronics",
    description: "",
    location: "shelf",
    purchaseDate: "2024-02-01",
    purchasePrice: 200,
    currentValue: 150,
    status: "owned",
    lastUsedAt: null,
    useFrequency: "weekly",
    photoPath: "u-bob-camera.jpg",
    priority: "auto",
  });
  d.prepare(
    "INSERT INTO disposals (item_id, disposition, disposed_at, amount, channel, notes) VALUES (?, 'sold', '2024-06-01', 10, '', '')"
  ).run(aliceItem.id);
  const aliceWish = db.createWishlistItem(alice.id, { name: "Alice wish", price: 40 });
  const bobWish = db.createWishlistItem(bob.id, { name: "Bob wish", price: 20 });
  db.updateWishlistItem(alice.id, aliceWish.id, { photoPath: "u-alice-wish.jpg" });
  db.updateWishlistItem(bob.id, bobWish.id, { photoPath: "u-bob-wish.jpg" });
  db.recordAvoidedWishlistItem(alice.id, "Skipped thing", 15);
  db.recordAvoidedWishlistItem(bob.id, "Bob skipped", 8);
  db.createSession(alice.id, "alice-session", future);
  db.createSession(bob.id, "bob-session", future);
  db.createPasswordResetToken(alice.id);
  db.updateUserProfile(alice.id, { avatarPath: "u-alice-avatar.jpg" });
  db.insertPhotoTrash("u-alice-trashed.jpg", alice.id, Date.now());
  db.insertPhotoTrash("u-bob-trashed.jpg", bob.id, Date.now());
  const aliceCode = db.createMobileAuthCode(alice.id);
  const bobCode = db.createMobileAuthCode(bob.id);

  const removed = db.deleteUserAccount(alice.id);
  check("delete returns the account", removed !== null);
  eq("deleted account mobile auth codes are gone", db.consumeMobileAuthCode(aliceCode), null);
  eq("other account keeps its mobile auth code", db.consumeMobileAuthCode(bobCode), bob.id);
  check("delete lists the item photo", removed?.photoPaths.includes("u-alice-camera.jpg") === true);
  check("delete lists the wish photo", removed?.photoPaths.includes("u-alice-wish.jpg") === true);
  check("delete leaves other users' wish photos out", removed?.photoPaths.includes("u-bob-wish.jpg") === false);
  check("delete lists the avatar", removed?.photoPaths.includes("u-alice-avatar.jpg") === true);
  check("delete lists the trashed photo", removed?.photoPaths.includes("u-alice-trashed.jpg") === true);
  check("delete leaves other users' trash out", removed?.photoPaths.includes("u-bob-trashed.jpg") === false);
  check("deleted account trash rows are gone", !db.hasPhotoTrash("u-alice-trashed.jpg"));
  check("other account keeps its trash row", db.hasPhotoTrash("u-bob-trashed.jpg"));
  check("deleted account is gone", db.getUserById(alice.id) === null);
  eq("deleted account items are gone", db.listItems(alice.id).length, 0);
  eq("deleted wishlist is gone", db.listWishlist(alice.id).length, 0);
  eq("deleted avoided rows are gone", db.listAvoidedWishlistItems(alice.id).length, 0);
  const leftoverCategories = d
    .prepare("SELECT COUNT(*) AS c FROM user_categories WHERE user_id = ?")
    .get(alice.id) as { c: number };
  eq("deleted categories are gone", Number(leftoverCategories.c), 0);
  check("deleted sessions are gone", db.findSessionUser("alice-session") === null);

  check("other account still exists", db.getUserById(bob.id) !== null);
  eq("other account keeps its item", db.listItems(bob.id).length, 1);
  eq("other account keeps the item name", db.listItems(bob.id)[0]?.name, "Bob camera");
  eq("other account keeps its photo file name", db.listItems(bob.id)[0]?.photoPath, "u-bob-camera.jpg");
  eq("other account keeps its wishlist", db.listWishlist(bob.id).length, 1);
  eq("other account keeps avoided money", db.getAvoidedTotals(bob.id).total, 8);
  check(
    "other account keeps its category",
    db.listUserCategories(bob.id).some((c) => c.category === "bob-shelf")
  );
  check("other account keeps its session", db.findSessionUser("bob-session") !== null);
  check("missing account delete is a no-op", db.deleteUserAccount(alice.id) === null);
}

/* ----------------------------------------------- joining a Google identity */

{
  const squatted = db.createUser("victim@example.com", "Squatter", hashPassword("attacker-password"));
  const theirs = db.createItem(squatted.id, {
    name: "Kept lamp",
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
  });
  db.createSession(squatted.id, "attacker-session", future);
  db.getOrCreateShareToken(squatted.id);
  d.prepare("INSERT INTO oauth_accounts (user_id, provider, provider_id) VALUES (?, 'google', 'attacker')").run(squatted.id);

  const linked = db.linkVerifiedOAuthAccount(squatted.id, "google", "victim", "victim@example.com");
  eq("access is reported as reset", linked.accessReset, true);
  eq("the password is gone", db.getUserByEmail("victim@example.com")?.passwordHash, "");
  eq("sessions are gone", db.findSessionUser("attacker-session"), null);
  eq("the other Google link is gone", db.findOAuthAccount("google", "attacker"), null);
  eq("the new link exists", db.findOAuthAccount("google", "victim")?.userId, squatted.id);
  eq("the share link is gone", db.getUserById(squatted.id)?.shareToken, null);
  eq("items remain", db.getItem(squatted.id, theirs.id)?.name, "Kept lamp");

  // Verified by using a reset link: a later Google link keeps the password.
  const owner = db.createUser("verified@example.com", "Owner", hashPassword("owner-password"));
  db.consumePasswordResetToken(db.createPasswordResetToken(owner.id).token, hashPassword("new-password"));
  const kept = db.linkVerifiedOAuthAccount(owner.id, "google", "owner", "verified@example.com");
  eq("nothing is reset for a verified account", kept.accessReset, false);
  check(
    "its password still works",
    verifyPassword("new-password", db.getUserByEmail("verified@example.com")!.passwordHash)
  );

  const pending = db.createPasswordResetToken(owner.id);
  db.updateUserProfile(owner.id, { email: "moved@example.com" });
  const row = d.prepare("SELECT email_verified_at FROM users WHERE id = ?").get(owner.id) as {
    email_verified_at: string | null;
  };
  eq("a new email is unverified", row.email_verified_at, null);
  eq(
    "old reset links stop working",
    db.consumePasswordResetToken(pending.token, hashPassword("irrelevant-pass")).ok,
    false
  );
}

/* -------------------------------------------- signing out other devices */

{
  const me = db.createUser("devices@example.com", "Devices", hashPassword("device-password"));
  const them = db.createUser("bystander@example.com", "Them", hashPassword("their-password"));
  db.createSession(me.id, "this-device", future);
  db.createSession(me.id, "other-device", future);
  db.createSession(them.id, "their-device", future);
  db.deleteOtherSessions(me.id, "this-device");
  eq("the current session still resolves", db.findSessionUser("this-device")?.id, me.id);
  eq("the other one does not", db.findSessionUser("other-device"), null);
  eq("another user is untouched", db.findSessionUser("their-device")?.id, them.id);
  db.deleteOtherSessions(me.id, null);
  eq("with nothing to keep, all go", db.findSessionUser("this-device"), null);
}

/* -------------------------------------------------------------- timezone */

{
  const who = db.createUser("tz@example.com", "TZ", hashPassword("tz-password-1"));
  eq("timezone starts unknown", who.timezone, "");
  eq("and is saved", db.updateUserProfile(who.id, { timezone: "Pacific/Auckland" })?.timezone, "Pacific/Auckland");
  const now = new Date();
  const inZone = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(now);
  eq("today is the account's today", db.todayFor(who.id), inZone);
}

/* ---------------------------------------------------------- export rules */

{
  eq("json query is the free download", exportKindFromQuery("json", null), "json");
  eq("format=json is the free download", exportKindFromQuery(null, "json"), "json");
  eq("inventory query is a spreadsheet", exportKindFromQuery("inventory", null), "csv");
  eq("bare export is the zip", exportKindFromQuery(null, null), "zip");
  check("free plan can download json", canDownloadExport("free", "json"));
  check("free plan cannot download the zip", !canDownloadExport("free", "zip"));
  check("free plan cannot download a spreadsheet", !canDownloadExport("free", "csv"));
  check("pro plan can download the zip", canDownloadExport("premium", "zip"));
  check("confirmation accepts the typed phrase", confirmationMatches("  Delete My Account  "));
  check("confirmation rejects a partial phrase", !confirmationMatches("delete"));

  const hash = hashPassword("correct-password");
  check(
    "deleteAccount rejects wrong password when provided and allows omission",
    !verifyDeletePassword("wrong-password", hash, verifyPassword) &&
      verifyDeletePassword("correct-password", hash, verifyPassword) &&
      verifyDeletePassword(undefined, hash, verifyPassword) &&
      verifyDeletePassword("anything", "", verifyPassword)
  );
}

/* --------------------------------------------------------------- billing */

async function billingChecks(): Promise<void> {
  const plain = { plan: "free" as const, stripeCustomerId: null, stripeSubscriptionId: null };
  check("an account with no Stripe id can be deleted", !needsBillingCancel(plain));
  const stored = { plan: "premium" as const, stripeCustomerId: "cus_123", stripeSubscriptionId: "sub_123" };
  check("a Stripe customer must be settled first", needsBillingCancel(stored));

  const blocked = await settleBillingBeforeDelete(stored, null);
  eq("missing Stripe config blocks deletion", blocked.ok, false);

  const cancelled: string[] = [];
  const settled = await settleBillingBeforeDelete(stored, {
    async cancelSubscription(id: string) {
      cancelled.push(id);
    },
    async listSubscriptionIds() {
      return ["sub_123", "sub_extra"];
    },
  });
  eq("billing cancel succeeds", settled.ok, true);
  check("known subscription is cancelled", cancelled.includes("sub_123"));
  check("listed subscription is cancelled", cancelled.includes("sub_extra"));

  const failedBill = await settleBillingBeforeDelete(stored, {
    async cancelSubscription() {
      throw new Error("stripe down");
    },
    async listSubscriptionIds() {
      return [];
    },
  });
  eq("a failed cancel blocks deletion", failedBill.ok, false);
}

billingChecks()
  .then(() => {
    console.log(`\nAccount tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
