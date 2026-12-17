import Stripe from "stripe";
import { toDateOnly } from "./dates.ts";

let stripeInstance: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY is not defined in the environment");
    }
    stripeInstance = new Stripe(key, {
      apiVersion: "2025-02-24.acacia" as any,
      appInfo: {
        name: "smpl.",
        version: "0.1.0",
      },
    });
  }
  return stripeInstance;
}

export const stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    const instance = getStripe();
    const val = (instance as any)[prop];
    return typeof val === "function" ? val.bind(instance) : val;
  },
});

export const STRIPE_PRICES = {
  trial: process.env.STRIPE_PRICE_TRIAL || "price_1UfNQ72aeP0a2hji4boKsNEc",
  monthly: process.env.STRIPE_PRICE_MONTHLY || "price_1UfNMc2aeP0a2hjiwfmHMJfe",
  yearly: process.env.STRIPE_PRICE_YEARLY || "price_1UfNNE2aeP0a2hjirlZShG8X",
};

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "https://gosmpl.app");

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * Turn a Stripe subscription into the plan state we store on the user.
 * One implementation for the webhook and the checkout-return page.
 */
export function parseStripeSubscriptionState(sub: Stripe.Subscription): {
  plan: "free" | "premium";
  interval: "monthly" | "yearly" | "trial" | null;
  renewsAt: string | null;
} {
  const s = sub as any;
  if (s.status !== "active" && s.status !== "trialing") {
    return { plan: "free", interval: null, renewsAt: null };
  }
  const recurring = s.items?.data?.[0]?.price?.recurring?.interval;
  const interval = recurring === "year" ? "yearly" : recurring === "week" ? "trial" : "monthly";
  const periodEnd = (s.current_period_end ||
    s.items?.data?.[0]?.current_period_end ||
    s.trial_end) as number | undefined;
  const end = periodEnd ? new Date(periodEnd * 1000) : new Date(Date.now() + 14 * 86400000);
  return { plan: "premium", interval, renewsAt: toDateOnly(end) };
}
