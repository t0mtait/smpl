import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { syncCustomerSubscriptions } from "@/lib/stripe-sync";
import {
  getUserById,
  getUserByEmail,
  getUserByStripeCustomer,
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
        const userIdStr = session.client_reference_id || session.metadata?.userId;

        let user = userIdStr ? getUserById(Number(userIdStr)) : null;
        if (!user && session.customer_details?.email) {
          user = getUserByEmail(session.customer_details.email);
        }

        if (user && customerId && session.subscription) {
          await syncCustomerSubscriptions(user, customerId);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = sub.customer as string;

        let user = getUserByStripeCustomer(customerId);
        if (!user && sub.metadata?.userId) {
          user = getUserById(Number(sub.metadata.userId));
        }
        if (!user) {
          const customer = await stripe.customers.retrieve(customerId);
          if (!customer.deleted && customer.email) {
            user = getUserByEmail(customer.email);
          }
        }

        if (user) await syncCustomerSubscriptions(user, customerId);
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
