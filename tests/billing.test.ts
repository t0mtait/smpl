/**
 * Plan rules and the webhook sync, against a fake Stripe client. Nothing
 * here talks to Stripe.
 */
import * as db from "../lib/db.ts";
import {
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

syncChecks()
  .then(() => {
    console.log(`\nBilling tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
