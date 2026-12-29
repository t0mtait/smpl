/**
 * Account privacy rules that the routes and the tests share:
 * who may download which export, the typed delete confirmation, and
 * cancelling Stripe before a row is removed.
 */

export const DELETE_CONFIRMATION = "delete my account";

export const FORGOT_CONFIRMATION =
  "If an account exists for that email, we sent a message. It contains a reset link, or it explains how to sign in if that account has no password.";

export function confirmationMatches(input: unknown): boolean {
  return typeof input === "string" && input.trim().toLowerCase() === DELETE_CONFIRMATION;
}

/**
 * Verify a submitted password when deleting an account that has a password.
 * Omitting `password` (e.g. from older clients or passwordless OAuth accounts)
 * is allowed; providing a wrong string password is rejected.
 */
export function verifyDeletePassword(
  password: unknown,
  passwordHash: string | null | undefined,
  verify: (pw: string, hash: string) => boolean
): boolean {
  if (typeof password === "string" && passwordHash) {
    return verify(password, passwordHash);
  }
  return true;
}

export type ExportKind = "json" | "zip" | "csv";

const CSV_TYPES = new Set(["inventory", "purgatory", "wishlist", "offloaded", "all-items"]);

export function exportKindFromQuery(type: string | null, format: string | null): ExportKind {
  if (type === "json" || format === "json") return "json";
  if (type && CSV_TYPES.has(type)) return "csv";
  return "zip";
}

/** JSON belongs to every plan. Spreadsheets and the zip archive stay on Pro. */
export function canDownloadExport(plan: "free" | "premium", kind: ExportKind): boolean {
  if (kind === "json") return true;
  return plan === "premium";
}

export type ResetPlan =
  | { kind: "absent" }
  | { kind: "oauth"; providers: string[] }
  | { kind: "link" };

/**
 * What a forgot-password request should do. Missing accounts and bootstrap
 * rows get no email. An account with no password is told how it signs in,
 * instead of being sent a link that cannot set a password.
 */
export function planPasswordReset(
  user: { passwordHash: string; isBootstrap?: boolean } | null,
  providers: string[]
): ResetPlan {
  if (!user || user.isBootstrap) return { kind: "absent" };
  if (!user.passwordHash) return { kind: "oauth", providers };
  return { kind: "link" };
}

export interface BillingUser {
  plan: "free" | "premium";
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export interface BillingClient {
  cancelSubscription: (subscriptionId: string) => Promise<void>;
  listSubscriptionIds: (customerId: string) => Promise<string[]>;
}

export const CANCEL_FIRST =
  "Cancel your Pro subscription before deleting your account, so you are not billed again.";

export function needsBillingCancel(user: BillingUser): boolean {
  return Boolean(user.stripeSubscriptionId || user.stripeCustomerId);
}

/**
 * Cancel active Stripe subscriptions before the account row is removed.
 * `billing` is null when Stripe is not configured. A stored customer or
 * subscription then blocks deletion, because we cannot be sure billing stopped.
 */
export async function settleBillingBeforeDelete(
  user: BillingUser,
  billing: BillingClient | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!needsBillingCancel(user)) return { ok: true };
  if (!billing) return { ok: false, error: CANCEL_FIRST };
  try {
    const ids = new Set<string>();
    if (user.stripeSubscriptionId) ids.add(user.stripeSubscriptionId);
    if (user.stripeCustomerId) {
      for (const id of await billing.listSubscriptionIds(user.stripeCustomerId)) {
        if (id) ids.add(id);
      }
    }
    for (const id of ids) await billing.cancelSubscription(id);
    return { ok: true };
  } catch {
    return { ok: false, error: CANCEL_FIRST };
  }
}
