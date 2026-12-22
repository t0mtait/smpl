import { requireUser } from "@/lib/auth";
import { getUserById, listUserCategories, updateUserSubscription } from "@/lib/db";
import { isStripeConfigured, parseStripeSubscriptionState, stripe } from "@/lib/stripe";
import { autoPhotoConfig } from "@/lib/auto-photo";
import { buildShareSnapshot } from "@/lib/share";
import AccountClient from "./AccountClient";

export const dynamic = "force-dynamic";

export default async function AccountPage({
  searchParams,
}: {
  searchParams?: Promise<{ session_id?: string; success?: string }>;
}) {
  const user = await requireUser("/account");
  let freshUser = getUserById(user.id) ?? user;

  const { session_id } = (await searchParams) ?? {};

  // Direct return from Stripe checkout. The session id is only honoured when
  // the session belongs to this user; webhooks handle every other upgrade.
  if (session_id && isStripeConfigured()) {
    try {
      const session = await stripe.checkout.sessions.retrieve(session_id);
      const matchesUserId =
        session.client_reference_id === String(freshUser.id) ||
        session.metadata?.userId === String(freshUser.id);
      const matchesCustomer =
        Boolean(freshUser.stripeCustomerId) && session.customer === freshUser.stripeCustomerId;

      if (
        (matchesUserId || matchesCustomer) &&
        (session.status === "complete" || session.payment_status === "paid") &&
        session.subscription
      ) {
        const sub = await stripe.subscriptions.retrieve(session.subscription as string);
        const state = parseStripeSubscriptionState(sub);
        const updated = updateUserSubscription(
          freshUser.id,
          state.plan,
          state.interval,
          state.renewsAt,
          (session.customer as string) || freshUser.stripeCustomerId,
          sub.id
        );
        if (updated) freshUser = updated;
      }
    } catch (err) {
      console.error("Failed to verify checkout session on account page:", err);
    }
  }

  const initialCategories = listUserCategories(freshUser.id);

  const snapshot = buildShareSnapshot(freshUser.id);
  const shareStats = {
    ownedCount: snapshot.itemsOwned,
    totalOffloaded: snapshot.itemsOffloaded,
    totalRecovered: snapshot.lifetimeRecovered,
    soldCount: snapshot.itemsSold,
    donatedCount: snapshot.itemsDonated,
    userName: freshUser.name?.trim() || freshUser.email.split("@")[0],
    currency: snapshot.currency,
  };

  return (
    <AccountClient
      shareStats={shareStats}
      initialUser={freshUser}
      initialCategories={initialCategories}
      stripeEnabled={isStripeConfigured()}
      autoPhotosAvailable={autoPhotoConfig() !== null}
    />
  );
}
