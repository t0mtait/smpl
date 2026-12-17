import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getAvoidedTotals, listAvoidedWishlistItems } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The "money not spent" history. */
export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({
    items: listAvoidedWishlistItems(user.id),
    avoided: getAvoidedTotals(user.id),
  });
}
