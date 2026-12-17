import { NextResponse } from "next/server";
import { convertWishlistItemToInventory, getWishlistItem, trackEvent } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const numId = parsePositiveIntId((await params).id);
  if (numId === null) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const existing = getWishlistItem(user.id, numId);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  let purchasePrice: number | null | undefined = undefined;
  if (body.purchasePrice !== undefined) {
    if (body.purchasePrice === null || body.purchasePrice === "") {
      purchasePrice = null;
    } else {
      const p = Number(body.purchasePrice);
      purchasePrice = Number.isFinite(p) ? p : null;
    }
  }

  const item = convertWishlistItemToInventory(user.id, numId, purchasePrice);
  if (!item) return NextResponse.json({ error: "Failed to convert" }, { status: 500 });

  trackEvent("wishlist_convert", { userId: user.id });
  return NextResponse.json({ item }, { status: 200 });
}
