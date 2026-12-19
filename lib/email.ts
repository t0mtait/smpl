import { formatMoney } from "@/lib/format";
import type { DueWishlistReminder } from "@/lib/db";

export interface EmailSendResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
}

export function emailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY || process.env.EMAIL_WEBHOOK_URL);
}

interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  meta?: Record<string, unknown>;
}

/**
 * Lightweight, zero-dependency email sender.
 * Supports Resend (RESEND_API_KEY) or a generic JSON webhook (EMAIL_WEBHOOK_URL).
 */
async function sendEmail(message: OutboundEmail): Promise<EmailSendResult> {
  const resendKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "smpl. <reminders@gosmpl.app>";

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return { ok: false, reason: `resend_${res.status}: ${body.slice(0, 120)}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "resend_error" };
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
          ...message.meta,
        }),
      });
      if (!res.ok) return { ok: false, reason: `webhook_${res.status}` };
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "webhook_error" };
    }
  }

  return { ok: false, skipped: true, reason: "no_email_provider_configured" };
}

function appOrigin(appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://gosmpl.app"): string {
  return appUrl.replace(/\/$/, "");
}

/** Password reset link. The token is the only secret in the URL. */
export async function sendPasswordResetEmail(
  to: string,
  token: string,
  appUrl?: string
): Promise<EmailSendResult> {
  const link = `${appOrigin(appUrl)}/auth/reset?token=${encodeURIComponent(token)}`;
  const subject = "Reset your smpl. password";
  const text = [
    "Hi,",
    "",
    "We received a request to reset the password for this smpl. account.",
    "This link works once and expires in one hour:",
    "",
    link,
    "",
    "If you did not ask for this, you can ignore this email.",
    "",
    "— smpl.",
  ].join("\n");
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; color: #1c1917; line-height: 1.6;">
      <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #78716c; margin-bottom: 8px;">smpl. password reset</p>
      <h2 style="font-size: 22px; margin: 0 0 12px;">Reset your password</h2>
      <p style="margin: 0 0 16px; color: #44403c;">This link works once and expires in one hour.</p>
      <a href="${escapeHtml(link)}" style="display: inline-block; background: #1c1917; color: #fafaf9; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px;">
        Choose a new password
      </a>
      <p style="margin: 20px 0 0; color: #78716c; font-size: 13px;">If you did not ask for this, you can ignore this email.</p>
    </div>
  `.trim();
  return sendEmail({ to, subject, text, html });
}

/** An OAuth-only account has nothing to reset. Say so, instead of sending a broken link. */
export async function sendOAuthSignInEmail(
  to: string,
  providers: string[],
  appUrl?: string
): Promise<EmailSendResult> {
  const names = providers.length > 0 ? providers.map(providerLabel).join(" or ") : "Google or Apple";
  const loginUrl = `${appOrigin(appUrl)}/auth/login`;
  const subject = "Your smpl. account has no password";
  const text = [
    "Hi,",
    "",
    `This smpl. account signs in with ${names}. There is no password to reset.`,
    "",
    `Sign in here: ${loginUrl}`,
    "",
    "— smpl.",
  ].join("\n");
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; color: #1c1917; line-height: 1.6;">
      <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #78716c; margin-bottom: 8px;">smpl. sign-in</p>
      <h2 style="font-size: 22px; margin: 0 0 12px;">This account has no password</h2>
      <p style="margin: 0 0 16px; color: #44403c;">
        You sign in with <strong>${escapeHtml(names)}</strong>. There is no password to reset.
      </p>
      <a href="${escapeHtml(loginUrl)}" style="display: inline-block; background: #1c1917; color: #fafaf9; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px;">
        Go to sign in
      </a>
    </div>
  `.trim();
  return sendEmail({ to, subject, text, html });
}

function providerLabel(provider: string): string {
  if (provider === "google") return "Google";
  if (provider === "apple") return "Apple";
  return provider;
}

/**
 * Cooldown-end reminder.
 */
export async function sendCooldownReminderEmail(
  reminder: DueWishlistReminder,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://gosmpl.app"
): Promise<EmailSendResult> {
  const days = reminder.cooldownDays;
  const priceText = reminder.price !== null ? ` (${formatMoney(reminder.price, reminder.currency)})` : "";
  const subject = `${days} days passed — still want ${reminder.itemName}?`;
  const wishlistUrl = `${appUrl.replace(/\/$/, "")}/wishlist`;

  const text = [
    `Hi${reminder.userName ? ` ${reminder.userName}` : ""},`,
    "",
    `Your ${days}-day cooldown for "${reminder.itemName}"${priceText} just ended.`,
    "",
    "Still want it? Buy it on purpose and move it to your inventory.",
    reminder.price !== null
      ? `Not anymore? Skip it and add ${formatMoney(reminder.price, reminder.currency)} to your money-not-spent total.`
      : "Not anymore? Skip it and clear it from your list.",
    "",
    `Review your wishlist: ${wishlistUrl}`,
    "",
    "— smpl.",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; color: #1c1917; line-height: 1.6;">
      <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #78716c; margin-bottom: 8px;">smpl. cooldown complete</p>
      <h2 style="font-size: 22px; margin: 0 0 12px;">${days} days passed — still want ${escapeHtml(reminder.itemName)}?</h2>
      <p style="margin: 0 0 16px; color: #44403c;">
        You put <strong>${escapeHtml(reminder.itemName)}</strong>${escapeHtml(priceText)} on a ${days}-day cooldown timer.
        The wait is over.
      </p>
      <p style="margin: 0 0 20px; color: #44403c;">
        If you still want it, buy it on purpose. If the urge faded, skip it and keep the cash in your pocket.
      </p>
      <a href="${escapeHtml(wishlistUrl)}" style="display: inline-block; background: #1c1917; color: #fafaf9; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px;">
        Decide on my wishlist →
      </a>
    </div>
  `.trim();

  return sendEmail({
    to: reminder.email,
    subject,
    text,
    html,
    meta: { itemId: reminder.itemId },
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
