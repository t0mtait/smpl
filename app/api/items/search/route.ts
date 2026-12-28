import { NextResponse } from "next/server";
import { listSearchItems } from "@/lib/db";
import { apiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The command palette's list of owned items. */
export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ items: listSearchItems(user.id) });
}
