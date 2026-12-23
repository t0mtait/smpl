import { NextResponse } from "next/server";
import { adminDenial, apiUser } from "@/lib/auth";
import { getBackupStatus, performDatabaseBackup, runPhotoSync } from "@/lib/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Operator-only: CRON_SECRET or the admin account (ADMIN_USER_ID, default 1).

export async function GET(req: Request) {
  const denial = adminDenial(req, await apiUser());
  if (denial) return NextResponse.json({ error: denial.error }, { status: denial.status });

  return NextResponse.json(getBackupStatus());
}

export async function POST(req: Request) {
  const denial = adminDenial(req, await apiUser());
  if (denial) return NextResponse.json({ error: denial.error }, { status: denial.status });

  const result = await performDatabaseBackup();
  const photoSync = await runPhotoSync();
  if (!result.ok) {
    return NextResponse.json({ error: result.error || "Backup failed" }, { status: 500 });
  }

  return NextResponse.json({ ...result, photoSync });
}
