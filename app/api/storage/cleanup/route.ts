import { NextResponse } from "next/server";
import { adminDenial, apiUser } from "@/lib/auth";
import { cleanupOrphanedPhotos } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denial = adminDenial(req, await apiUser());
  if (denial) return NextResponse.json({ error: denial.error }, { status: denial.status });

  try {
    const result = await cleanupOrphanedPhotos();
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cleanup failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
