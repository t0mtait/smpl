import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type Stripe from "stripe";
import { parseStripeSubscriptionState, stripe } from "@/lib/stripe";
import {
  getUserById,
  getUserByEmail,
  getUserByStripeCustomer,
  updateUserSubscription,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.text();
  const headersList = await headers();
  const sig = headersList.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error("STRIPE_WEBHOOK_SECRET is not configured; rejecting webhook");
    return NextResponse.json({ error: "Stripe webhook secret not configured" }, { status: 500 });
  }
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: unknown) {
    console.error("Webhook signature verification failed:", err);
    return NextResponse.json(
      { error: `Webhook Error: ${err instanceof Error ? err.message : "Invalid signature"}` },
      { status: 400 }
    );
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const customerId = session.customer as string;
        const subscriptionId = session.subscription as string;
        const userIdStr = session.client_reference_id || session.metadata?.userId;

        let userId = userIdStr ? Number(userIdStr) : null;
        if (!userId && session.customer_details?.email) {
          const userByEmail = getUserByEmail(session.customer_details.email);
          if (userByEmail) userId = userByEmail.id;
        }

        if (userId && subscriptionId) {
          const sub = await stripe.subscriptions.retrieve(subscriptionId);
          const state = parseStripeSubscriptionState(sub);
          updateUserSubscription(userId, state.plan, state.interval, state.renewsAt, customerId, subscriptionId);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as any;
        const customerId = sub.customer as string;
        const subscriptionId = sub.id as string;
        const status = sub.status as string;

        let user = getUserByStripeCustomer(customerId);
        if (!user && sub.metadata?.userId) {
          user = getUserById(Number(sub.metadata.userId));
        }
        if (!user) {
          try {
            const customer = (await stripe.customers.retrieve(customerId)) as any;
            if (customer && !customer.deleted && customer.email) {
              user = getUserByEmail(customer.email);
            }
          } catch {}
        }

        if (user) {
          if (status === "active" || status === "trialing") {
            const state = parseStripeSubscriptionState(sub);
            updateUserSubscription(user.id, state.plan, state.interval, state.renewsAt, customerId, subscriptionId);
          } else if (status === "canceled" || status === "unpaid") {
            updateUserSubscription(user.id, "free", null, null, customerId, null);
          }
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as any;
        const customerId = sub.customer as string;
        let user = getUserByStripeCustomer(customerId);
        if (!user && sub.metadata?.userId) {
          user = getUserById(Number(sub.metadata.userId));
        }
        if (!user) {
          try {
            const customer = (await stripe.customers.retrieve(customerId)) as any;
            if (customer && !customer.deleted && customer.email) {
              user = getUserByEmail(customer.email);
            }
          } catch {}
        }

        if (user) {
          const state = parseStripeSubscriptionState(sub);
          updateUserSubscription(user.id, state.plan, state.interval, state.renewsAt, customerId, null);
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    console.error("Error processing Stripe webhook:", err);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}
