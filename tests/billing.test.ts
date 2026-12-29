/**
 * Plan rules and the webhook sync, against a fake Stripe client. Nothing
 * here talks to Stripe.
 */
import { DatabaseSync } from "node:sqlite";
import * as db from "../lib/db.ts";
import { canDownloadExport } from "../lib/account-privacy.ts";
import {
  hasUsedTrial,
  liveSubscriptions,
  parseStripeSubscriptionState,
  pickSubscription,
  type SubscriptionLike,
} from "../lib/billing.ts";
import { syncCustomerSubscriptions, type SubscriptionLister } from "../lib/stripe-sync.ts";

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

function sub(id: string, status: string, created: number, extra: Partial<SubscriptionLike> = {}): SubscriptionLike {
  return {
    id,
    status,
    created,
    items: { data: [{ id: `si_${id}`, price: { id: "price_month", recurring: { interval: "month" } } }] },
    ...extra,
  };
}

const fake = (subs: SubscriptionLike[]): SubscriptionLister => ({
  subscriptions: { list: async () => ({ data: subs }) },
});

/* ------------------------------------------------------- picking a plan */
{
  const old = sub("old", "canceled", 100);
  const fresh = sub("new", "active", 200);
  eq("new active beats old cancelled", pickSubscription([old, fresh])?.id, "new");
  eq("in either order", pickSubscription([fresh, old])?.id, "new");
  eq("newest of two active wins", pickSubscription([fresh, sub("newer", "trialing", 300)])?.id, "newer");
  eq("active beats a newer past_due", pickSubscription([sub("late", "past_due", 900), fresh])?.id, "new");
  eq("past_due alone is picked", pickSubscription([sub("late", "past_due", 1)])?.id, "late");
  eq("past_due stays Pro", parseStripeSubscriptionState(sub("late", "past_due", 1)).plan, "premium");
  eq("no live subscription gives null", pickSubscription([old, sub("x", "incomplete", 2)]), null);
  eq("unpaid is live", liveSubscriptions([sub("u", "unpaid", 1), old]).length, 1);
}

/* ------------------------------------------------------------- the trial */
{
  eq("a real trial counts", hasUsedTrial([sub("t", "canceled", 1, { trial_start: 1000 })], "price_old"), true);
  const legacy = sub("l", "canceled", 1);
  legacy.items.data[0].price = { id: "price_old" };
  eq("the legacy trial price counts", hasUsedTrial([legacy], "price_old"), true);
  eq("neither means unused", hasUsedTrial([sub("p", "active", 1)], "price_old"), false);

  const end = Date.UTC(2027, 0, 20, 12) / 1000;
  const trialing = parseStripeSubscriptionState(
    sub("tr", "trialing", 1, { trial_end: end, current_period_end: end + 86400 * 30 })
  );
  eq("trialing is the trial interval", trialing.interval, "trial");
  eq("renewal is the trial end", trialing.renewsAt, "2027-01-20");
}

/* ------------------------------------------------------- migration to v6 */
{
  const old = new DatabaseSync(":memory:");
  old.exec(db.readSchema());
  old.exec("ALTER TABLE users DROP COLUMN trial_used_at; ALTER TABLE users DROP COLUMN email_verified_at;");
  old.exec("INSERT INTO users (email, subscription_interval) VALUES ('t@example.com', 'trial'), ('m@example.com', 'monthly');");
  old.exec("PRAGMA user_version = 5;");
  db.runMigrations(old);
  const rows = old.prepare("SELECT trial_used_at, email_verified_at FROM users ORDER BY id").all() as {
    trial_used_at: string | null;
    email_verified_at: string | null;
  }[];
  check("a past trial is backfilled", Boolean(rows[0].trial_used_at));
  eq("a monthly account is not", rows[1].trial_used_at, null);
  eq("nobody is marked verified", rows[0].email_verified_at, null);
  old.close();
}

/* ------------------------------------------- automatic photos are opt-in */
{
  eq("fresh database: a new user has them off", db.createUser("p1@example.com", "P", "x").autoPhotos, false);

  const old = new DatabaseSync(":memory:");
  // A database from before v7: the column defaults to on.
  old.exec(db.readSchema().replace("auto_photos   INTEGER NOT NULL DEFAULT 0", "auto_photos   INTEGER NOT NULL DEFAULT 1"));
  old.exec("INSERT INTO users (email) VALUES ('on@example.com'); PRAGMA user_version = 6;");
  db.runMigrations(old);
  const on = old.prepare("SELECT auto_photos FROM users").get() as { auto_photos: number };
  eq("the migration turns existing accounts off", on.auto_photos, 0);
  old.close();
}

/* ---------------------------------------------------------- the webhook */
async function syncChecks(): Promise<void> {
  const user = db.createUser("sync@example.com", "Sync", "x");

  // 2. A live subscription is saved, whatever else happened before it.
  const synced = await syncCustomerSubscriptions(
    user,
    "cus_1",
    fake([sub("sub_old", "canceled", 1), sub("sub_new", "active", 2)])
  );
  eq("live subscription makes Pro", synced?.plan, "premium");
  eq("its id is stored", synced?.stripeSubscriptionId, "sub_new");
  eq("the customer is stored", synced?.stripeCustomerId, "cus_1");

  eq("no trial yet", db.isTrialUsed(user.id), false);
  await syncCustomerSubscriptions(user, "cus_1", fake([sub("sub_new", "active", 2, { trial_start: 5 })]));
  eq("a trial seen in Stripe is recorded", db.isTrialUsed(user.id), true);

  // An event about another customer does not end this one.
  const other = await syncCustomerSubscriptions(synced!, "cus_other", fake([]));
  eq("another customer's empty list changes nothing", other?.plan, "premium");

  // 3. None left, and we had one on file: Free.
  const ended = await syncCustomerSubscriptions(synced!, "cus_1", fake([sub("sub_new", "canceled", 2)]));
  eq("a stored subscription that ended makes Free", ended?.plan, "free");
  eq("and clears the id", ended?.stripeSubscriptionId, null);

  // 4. Pro granted by hand has no stored id and is left alone.
  const gift = db.createUser("gift@example.com", "Gift", "x");
  db.updateUserSubscription(gift.id, "premium", null, null, "cus_2", null);
  const kept = await syncCustomerSubscriptions(db.getUserById(gift.id)!, "cus_2", fake([]));
  eq("hand-granted Pro is untouched", kept?.plan, "premium");

  let threw = false;
  await syncCustomerSubscriptions(user, "cus_1", {
    subscriptions: { list: async () => Promise.reject(new Error("stripe down")) },
  }).catch(() => (threw = true));
  check("a Stripe error propagates", threw);
}

/* ------------------------------------------------- unconfigured billing */
async function noBillingBypassChecks(): Promise<void> {
  const user = db.createUser("free-no-stripe@example.com", "FreeUser", "x");
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  const loaded = db.getUserById(user.id)!;
  eq("without Stripe key a Free user stays free", loaded.plan, "free");
  check("and cannot export CSV", !canDownloadExport(loaded.plan, "csv"));
  process.env.STRIPE_SECRET_KEY = key;
  eq("with Stripe key they remain free", db.getUserById(user.id)!.plan, "free");
}

syncChecks()
  .then(noBillingBypassChecks)
  .then(() => {
    console.log(`\nBilling tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
