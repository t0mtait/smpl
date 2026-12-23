/**
 * Billing rules with no Stripe SDK import, so tests (and lib/db) can use them.
 */
import { toDateOnly } from "./dates.ts";

/** The parts of a Stripe subscription the plan is decided from. */
export interface SubscriptionLike {
  id: string;
  status: string;
  created: number;
  trial_start?: number | null;
  trial_end?: number | null;
  current_period_end?: number | null;
  items: {
    data: Array<{
      id?: string;
      current_period_end?: number | null;
      price?: { id?: string; recurring?: { interval?: string } | null } | null;
    }>;
  };
}

export type SubscriptionInterval = "monthly" | "yearly" | "trial";

export interface SubscriptionState {
  plan: "free" | "premium";
  interval: SubscriptionInterval | null;
  renewsAt: string | null;
}

/** False on a self-hosted install with no Stripe key. Read at call time. */
export function isBillingEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/** A subscription in one of these still exists and can still charge. */
export const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "paused"];

export function liveSubscriptions<T extends SubscriptionLike>(subs: T[]): T[] {
  return subs.filter((s) => LIVE_STATUSES.includes(s.status));
}

/** The subscription that decides the plan, or null. */
export function pickSubscription<T extends SubscriptionLike>(subs: T[]): T | null {
  const newest = (statuses: string[]) =>
    subs.filter((s) => statuses.includes(s.status)).sort((a, b) => b.created - a.created)[0];
  return newest(["active", "trialing"]) ?? newest(["past_due"]) ?? null;
}

export function hasUsedTrial(subs: SubscriptionLike[], legacyTrialPriceId: string): boolean {
  return subs.some(
    (s) => Boolean(s.trial_start) || s.items.data.some((i) => i.price?.id === legacyTrialPriceId)
  );
}

/**
 * Turn a Stripe subscription into the plan state we store on the user.
 * A failed payment (past_due) keeps Pro while Stripe retries it.
 */
export function parseStripeSubscriptionState(sub: SubscriptionLike): SubscriptionState {
  if (sub.status !== "active" && sub.status !== "trialing" && sub.status !== "past_due") {
    return { plan: "free", interval: null, renewsAt: null };
  }
  const trialing = sub.status === "trialing";
  const recurring = sub.items?.data?.[0]?.price?.recurring?.interval;
  // Legacy trials were a weekly price rather than a trial period.
  const interval: SubscriptionInterval =
    trialing || recurring === "week" ? "trial" : recurring === "year" ? "yearly" : "monthly";
  const periodEnd = sub.current_period_end || sub.items?.data?.[0]?.current_period_end || sub.trial_end;
  const endSeconds = trialing ? sub.trial_end || periodEnd : periodEnd;
  const end = endSeconds ? new Date(endSeconds * 1000) : new Date(Date.now() + 14 * 86400000);
  return { plan: "premium", interval, renewsAt: toDateOnly(end) };
}
