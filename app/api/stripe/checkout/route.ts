import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getUserById, isTrialUsed, setStripeCustomerId } from "@/lib/db";
import { stripe, STRIPE_PRICES, LEGACY_TRIAL_PRICE, APP_URL } from "@/lib/stripe";
import { listCustomerSubscriptions } from "@/lib/stripe-sync";
import { hasUsedTrial, liveSubscriptions, type SubscriptionLike } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const sessionUser = await apiUser();
  if (!sessionUser) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const user = getUserById(sessionUser.id);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  let body: { interval?: "monthly" | "yearly" | "trial" } = {};
  try {
    body = await req.json();
  } catch {}

  const interval = body.interval === "yearly" ? "yearly" : body.interval === "trial" ? "trial" : "monthly";
  // The trial is the monthly price with a trial period in front of it.
  const priceId = STRIPE_PRICES[interval === "trial" ? "monthly" : interval];

  if (!priceId) {
    return NextResponse.json({ error: "Stripe Price ID not configured" }, { status: 500 });
  }

  try {
    // 1. Ensure or create a Stripe Customer
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: { userId: String(user.id) },
      });
      customerId = customer.id;
      setStripeCustomerId(user.id, customerId);
    }

    // 2. A customer who already has a subscription changes it in the billing
    // portal. A second checkout would bill them twice. If the list cannot be
    // read, this throws and no checkout session is created.
    const subs = await listCustomerSubscriptions(customerId);
    const live = liveSubscriptions(subs);
    if (live.length > 0) {
      return NextResponse.json({ url: await portalUrl(customerId, live, priceId) });
    }

    if (interval === "trial" && (isTrialUsed(user.id) || hasUsedTrial(subs, LEGACY_TRIAL_PRICE))) {
      return NextResponse.json(
        { error: "You have already used your free trial. Choose monthly or yearly." },
        { status: 409 }
      );
    }

    // 3. Expire unfinished checkouts, so two tabs cannot both subscribe.
    const open = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 });
    for (const session of open.data) await stripe.checkout.sessions.expire(session.id);

    // 4. Create Stripe Checkout Session
    const checkoutSession = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      client_reference_id: String(user.id),
      metadata: {
        userId: String(user.id),
        interval,
      },
      subscription_data: {
        ...(interval === "trial" ? { trial_period_days: 14 } : {}),
        metadata: {
          userId: String(user.id),
          interval,
        },
      },
      success_url: `${APP_URL}/account?session_id={CHECKOUT_SESSION_ID}&success=true`,
      cancel_url: `${APP_URL}/account#subscription`,
      // Managed Payments is on by default for this account and demands a
      // product tax code. We opt out per session and handle tax ourselves.
      managed_payments: { enabled: false },
    } as Parameters<typeof stripe.checkout.sessions.create>[0]);

    return NextResponse.json({ url: checkoutSession.url });
  } catch (err: unknown) {
    console.error("Stripe Checkout error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create checkout session" },
      { status: 500 }
    );
  }
}

/**
 * A portal link for an existing subscriber: straight to "confirm the new
 * price" when that is unambiguous, otherwise the portal's front page.
 */
async function portalUrl(customerId: string, live: SubscriptionLike[], targetPriceId: string): Promise<string> {
  const base = { customer: customerId, return_url: `${APP_URL}/account` };
  const [sub] = live;
  const items = sub.items.data;
  if (live.length === 1 && items.length === 1 && items[0].id && items[0].price?.id !== targetPriceId) {
    try {
      const session = await stripe.billingPortal.sessions.create({
        ...base,
        flow_data: {
          type: "subscription_update_confirm",
          subscription_update_confirm: {
            subscription: sub.id,
            items: [{ id: items[0].id, price: targetPriceId, quantity: 1 }],
          },
        },
      });
      return session.url;
    } catch (err) {
      console.error("Stripe rejected the plan-change flow:", err);
    }
  }
  return (await stripe.billingPortal.sessions.create(base)).url;
}
