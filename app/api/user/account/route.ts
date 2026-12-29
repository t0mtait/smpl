import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { LEGACY_SESSION_COOKIE, SESSION_COOKIE, apiUser, verifyPassword } from "@/lib/auth";
import {
  CANCEL_FIRST,
  DELETE_CONFIRMATION,
  confirmationMatches,
  settleBillingBeforeDelete,
} from "@/lib/account-privacy";
import {
  deleteUserAccount,
  getUserByEmail,
  getUserById,
  insertPhotoTrash,
  isPhotoReferenced,
} from "@/lib/db";
import { deleteFile } from "@/lib/storage";
import { isStripeConfigured, stripe } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Delete the signed-in account. Stripe subscriptions are cancelled first.
 * If billing cannot be cancelled, the row stays and the person is told to
 * cancel before trying again.
 */
export async function DELETE(req: Request) {
  const sessionUser = await apiUser();
  if (!sessionUser) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { confirmation?: unknown; password?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text) as { confirmation?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!confirmationMatches(body.confirmation)) {
    return NextResponse.json(
      { error: `Type “${DELETE_CONFIRMATION}” to confirm.` },
      { status: 400 }
    );
  }

  const user = getUserById(sessionUser.id);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const fullUser = getUserByEmail(user.email);
  if (typeof body.password === "string" && fullUser?.passwordHash) {
    if (!verifyPassword(body.password, fullUser.passwordHash)) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 });
    }
  }

  const billing = isStripeConfigured()
    ? {
        async cancelSubscription(id: string) {
          await stripe.subscriptions.cancel(id);
        },
        async listSubscriptionIds(customerId: string) {
          const listed = await stripe.subscriptions.list({
            customer: customerId,
            status: "all",
            limit: 20,
          });
          return listed.data
            .filter((s) => s.status === "active" || s.status === "trialing" || s.status === "past_due")
            .map((s) => s.id);
        },
      }
    : null;

  const settled = await settleBillingBeforeDelete(
    {
      plan: user.plan,
      stripeCustomerId: user.stripeCustomerId ?? null,
      stripeSubscriptionId: user.stripeSubscriptionId ?? null,
    },
    billing
  );
  if (!settled.ok) {
    return NextResponse.json({ error: settled.error || CANCEL_FIRST }, { status: 409 });
  }

  const deleted = deleteUserAccount(user.id);
  if (!deleted) return NextResponse.json({ error: "User not found" }, { status: 404 });

  for (const photoPath of deleted.photoPaths) {
    if (isPhotoReferenced(photoPath)) continue;
    // The account is already gone. trashed_at 0 makes the next purge retry.
    if (!(await deleteFile(photoPath))) insertPhotoTrash(photoPath, user.id, 0);
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  jar.set(LEGACY_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return NextResponse.json({ ok: true });
}
