import { NextResponse } from "next/server";
import { apiUser, isAdminRequest } from "@/lib/auth";
import { listDueWishlistReminders, markWishlistReminded } from "@/lib/db";
import { sendCooldownReminderEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Process due wishlist cooldown-end email reminders.
 * - With CRON_SECRET: processes all due reminders across users.
 * - With a signed-in user session: processes only that user's due reminders.
 */
export async function POST(req: Request) {
  const sessionUser = await apiUser();
  // Cron branch: only a valid CRON_SECRET (not merely the admin session) runs all users.
  const isCron = isAdminRequest(req, null);
  const user = isCron ? null : sessionUser;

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
