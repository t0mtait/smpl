import { requireUser } from "@/lib/auth";
import { getUserById, isTrialUsed, listDeletedItems, listUserCategories } from "@/lib/db";
import { isStripeConfigured, stripe } from "@/lib/stripe";
import { syncCustomerSubscriptions } from "@/lib/stripe-sync";
import { autoPhotoConfig } from "@/lib/auto-photo";
import { buildShareSnapshot } from "@/lib/share";
import { instantToDateIn } from "@/lib/dates";
import AccountClient from "./AccountClient";

export const dynamic = "force-dynamic";

export default async function AccountPage({
  searchParams,
}: {
  searchParams?: Promise<{ session_id?: string; success?: string; notice?: string }>;
}) {
  const user = await requireUser("/account");
  let freshUser = getUserById(user.id) ?? user;

  const { session_id, notice } = (await searchParams) ?? {};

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
        const customerId = (session.customer as string) || freshUser.stripeCustomerId;
        if (customerId) {
          const updated = await syncCustomerSubscriptions(freshUser, customerId);
          if (updated) freshUser = updated;
        }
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
      deletedItems={listDeletedItems(freshUser.id).map((item) => ({
        id: item.id,
        name: item.name,
        deletedOn: instantToDateIn(new Date(item.deletedAt).toISOString(), freshUser.timezone),
      }))}
      initialUser={freshUser}
      googleLinkedNotice={notice === "google-linked"}
      showMembership={Boolean(session_id)}
      initialCategories={initialCategories}
      stripeEnabled={isStripeConfigured()}
      trialAvailable={!isTrialUsed(freshUser.id) && !freshUser.stripeSubscriptionId}
      autoPhotosAvailable={autoPhotoConfig() !== null}
    />
  );
}
