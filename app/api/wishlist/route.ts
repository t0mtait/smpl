import { NextResponse } from "next/server";
import { createWishlistItem, getAvoidedTotals, listWishlist, parseWishlistPriority, recordAvoidedWishlistItem, trackEvent } from "@/lib/db";
import type { WishlistInput } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { sanitizeExternalUrl } from "@/lib/domain";
import { cleanText, parseMoneyInput } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ items: listWishlist(user.id), avoided: getAvoidedTotals(user.id) });
}

export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = cleanText(body.name, "", 200);
  if (!name) {
    return NextResponse.json({ error: "Item name is required" }, { status: 400 });
  }

  if (body.avoided === true) {
    recordAvoidedWishlistItem(user.id, name, parseMoneyInput(body.price));
    return NextResponse.json({ ok: true, avoided: getAvoidedTotals(user.id) }, { status: 201 });
  }

  const priority = body.priority !== undefined ? parseWishlistPriority(body.priority) : 50;

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  const url = sanitizeExternalUrl(rawUrl);
  if (rawUrl && !url) {
    return NextResponse.json({ error: "Store link must be a valid http(s) URL" }, { status: 400 });
  }

  const input: WishlistInput = {
    name,
    category: typeof body.category === "string" && body.category.trim() ? body.category.trim() : "misc",
    subcategory: typeof body.subcategory === "string" ? body.subcategory.trim() : "",
    price: parseMoneyInput(body.price),
    url,
    notes: typeof body.notes === "string" ? body.notes.trim() : "",
    priority,
    ...(body.cooldownDays !== undefined ? { cooldownDays: body.cooldownDays } : {}),
  };

  const item = createWishlistItem(user.id, input);
  trackEvent("wishlist_add", { userId: user.id, meta: { hasPrice: item.price !== null } });
  return NextResponse.json({ item }, { status: 201 });
}
