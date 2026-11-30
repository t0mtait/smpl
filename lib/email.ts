import { formatMoney } from "@/lib/format";
import type { DueWishlistReminder } from "@/lib/db";

export interface EmailSendResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
}

/**
 * Lightweight, zero-dependency email sender for cooldown-end reminders.
 * Supports Resend (RESEND_API_KEY) or a generic JSON webhook (EMAIL_WEBHOOK_URL).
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
          to: [reminder.email],
          subject,
          text,
          html,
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
          to: reminder.email,
          subject,
          text,
          html,
          itemId: reminder.itemId,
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

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
