/**
 * Server only: bring a user's stored plan in line with what Stripe says now.
 * Reading current state (not the event payload) makes late or out-of-order
 * webhooks harmless.
 */
import { getUserById, markTrialUsed, updateUserSubscription } from "./db.ts";
import type { User } from "./db.ts";
import {
  hasUsedTrial,
  liveSubscriptions,
  parseStripeSubscriptionState,
  pickSubscription,
  type SubscriptionLike,
} from "./billing.ts";
import { LEGACY_TRIAL_PRICE, stripe } from "./stripe.ts";

export interface SubscriptionLister {
  subscriptions: {
    list(params: {
      customer: string;
      status: "all";
      limit: number;
    }): PromiseLike<{ data: SubscriptionLike[] }>;
  };
}

/** Every subscription the customer has ever had (up to 100). Errors propagate. */
export async function listCustomerSubscriptions(
  customerId: string,
  client: SubscriptionLister = stripe as unknown as SubscriptionLister
): Promise<SubscriptionLike[]> {
  const res = await client.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  return res.data;
}

export async function syncCustomerSubscriptions(
  user: User,
  customerId: string,
  client?: SubscriptionLister
): Promise<User | null> {
  const subs = await listCustomerSubscriptions(customerId, client);

  if (liveSubscriptions(subs).length > 1) {
    console.warn(`[stripe] Customer ${customerId} has more than one live subscription`);
  }

  // Re-read after the await: another event may have written in the meantime.
  const current = getUserById(user.id);
  if (!current) return null;
  if (hasUsedTrial(subs, LEGACY_TRIAL_PRICE)) markTrialUsed(current.id);

  const picked = pickSubscription(subs);
  if (picked) {
    const state = parseStripeSubscriptionState(picked);
    return updateUserSubscription(
      current.id,
      state.plan,
      state.interval,
      state.renewsAt,
      customerId,
      picked.id
    );
  }

  // With no stored subscription there is nothing to take away, which protects
  // Pro accounts granted by hand. The same goes for an event about some other
  // customer that was matched to this account by email.
  const ownCustomer = !current.stripeCustomerId || current.stripeCustomerId === customerId;
  if (current.stripeSubscriptionId && ownCustomer) {
    return updateUserSubscription(current.id, "free", null, null, customerId, null);
  }
  return current;
}
