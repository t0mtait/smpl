import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { listDueWishlistReminders, markWishlistReminded } from "@/lib/db";
import { sendCooldownReminderEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasCronAuth(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  const headerSecret = req.headers.get("x-cron-secret") || "";
  return auth === `Bearer ${secret}` || headerSecret === secret;
}

/**
 * Process due wishlist cooldown-end email reminders.
 * - With CRON_SECRET: processes all due reminders across users.
 * - With a signed-in user session: processes only that user's due reminders.
 */
export async function POST(req: Request) {
  const isCron = hasCronAuth(req);
  const user = isCron ? null : await apiUser();

  if (!isCron && !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const due = listDueWishlistReminders(user ? user.id : undefined);
  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const r of due) {
    const res = await sendCooldownReminderEmail(r);
    if (res.ok) {
      markWishlistReminded(r.itemId);
      sent++;
    } else if (res.skipped) {
      skipped++;
    } else if (res.reason) {
      errors.push(`item ${r.itemId}: ${res.reason}`);
    }
  }

  return NextResponse.json({
    due: due.length,
    sent,
    skipped,
    errors,
  });
}
