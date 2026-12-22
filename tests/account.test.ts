/**
 * Account privacy: password reset tokens, account deletion isolation,
 * export rules, and the daily reminder schedule.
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
} from "../lib/account-privacy.ts";
import { msUntilNextReminder, reminderCronConfig, runReminderCall } from "../lib/reminder-cron.ts";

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
  db.createWishlistItem(alice.id, { name: "Alice wish", price: 40 });
  db.createWishlistItem(bob.id, { name: "Bob wish", price: 20 });
  db.recordAvoidedWishlistItem(alice.id, "Skipped thing", 15);
  db.recordAvoidedWishlistItem(bob.id, "Bob skipped", 8);
  db.createSession(alice.id, "alice-session", future);
  db.createSession(bob.id, "bob-session", future);
  db.createPasswordResetToken(alice.id);
  db.updateUserProfile(alice.id, { avatarPath: "u-alice-avatar.jpg" });

  const removed = db.deleteUserAccount(alice.id);
  check("delete returns the account", removed !== null);
  check("delete lists the item photo", removed?.photoPaths.includes("u-alice-camera.jpg") === true);
  check("delete lists the avatar", removed?.photoPaths.includes("u-alice-avatar.jpg") === true);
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

/* ------------------------------------------------- reminder selection */

{
  const optedIn = db.createUser("remind-on@example.com", "On", hashPassword("remind-on-pass"));
  const optedOut = db.createUser("remind-off@example.com", "Off", hashPassword("remind-off-pass"));
  const dueIn = db.createWishlistItem(optedIn.id, { name: "Due lamp", price: 30, cooldownDays: 7 });
  const dueOut = db.createWishlistItem(optedOut.id, { name: "Due chair", price: 50, cooldownDays: 7 });
  d.prepare("UPDATE wishlist_items SET created_at = datetime('now', '-10 days') WHERE id IN (?, ?)").run(
    dueIn.id,
    dueOut.id
  );
  db.updateUserProfile(optedOut.id, { emailReminders: false });
  const due = db.listDueWishlistReminders();
  check(
    "cron list includes the account that wants email",
    due.some((r) => r.itemId === dueIn.id)
  );
  check(
    "cron list skips the account that turned email off",
    !due.some((r) => r.itemId === dueOut.id)
  );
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

/* --------------------------------------------------------- reminder cron */

{
  eq("no secret means no in-process call", reminderCronConfig({}).enabled, false);
  const daily = reminderCronConfig({ CRON_SECRET: "secret" });
  eq("secret arms the daily call", daily.enabled, true);
  eq("default hour is 08 UTC", daily.hourUtc, 8);
  eq("hour override is kept", reminderCronConfig({ CRON_SECRET: "secret", REMINDER_CRON_HOUR_UTC: "14" }).hourUtc, 14);
  eq("bad hour falls back to 08", reminderCronConfig({ CRON_SECRET: "secret", REMINDER_CRON_HOUR_UTC: "99" }).hourUtc, 8);
  eq("external cron can disable the process", reminderCronConfig({ CRON_SECRET: "secret", REMINDER_CRON_DISABLED: "1" }).enabled, false);
  eq(
    "production build does not arm the timer",
    reminderCronConfig({ CRON_SECRET: "secret", NEXT_PHASE: "phase-production-build" }).enabled,
    false
  );
  eq(
    "wait until 08:15 UTC",
    msUntilNextReminder(8, new Date("2026-12-19T07:00:00.000Z")),
    75 * 60 * 1000
  );
  eq(
    "an exact 08:15 waits a full day",
    msUntilNextReminder(8, new Date("2026-12-19T08:15:00.000Z")),
    24 * 60 * 60 * 1000
  );
}

/* ------------------------------------------------------ the call's logging */
async function reminderCallChecks() {
  const secret = "s3cret-value";
  const run = async (fetchImpl: Parameters<typeof runReminderCall>[2]) => {
    const lines: string[] = [];
    const push = (line: unknown) => void lines.push(String(line));
    await runReminderCall("http://127.0.0.1:3000/x", secret, fetchImpl, { log: push, warn: push });
    return lines.join("\n");
  };
  const reply = (status: number, json: () => Promise<unknown>) => async () => ({ ok: status < 300, status, json });

  const ok = await run(reply(200, async () => ({ due: 2, sent: 1, skipped: 0, errors: ["a@b.com bounced"] })));
  eq("a 200 logs only the counts", ok, "[reminders] due=2 sent=1 skipped=0 errors=1");
  const bad = await run(reply(500, async () => ({})));
  eq("a 500 logs the status", bad, "[reminders] daily cooldown call returned 500");
  const rejected = await run(async () => {
    throw new Error(`connect failed for Bearer ${secret}`);
  });
  eq("a rejected fetch is logged without the secret", rejected.includes(secret), false);
  eq("and still says it failed", rejected.includes("daily cooldown call failed"), true);
  const garbled = await run(reply(200, async () => JSON.parse("<html>")));
  eq("a non-JSON body does not throw", garbled.includes("unreadable"), true);
}

billingChecks()
  .then(reminderCallChecks)
  .then(() => {
    console.log(`\nAccount tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
