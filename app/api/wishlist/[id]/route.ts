import { NextResponse } from "next/server";
import { getAvoidedTotals, getWishlistItem, removeWishlistItem, parseWishlistPriority, trackEvent, updateWishlistItem } from "@/lib/db";
import type { WishlistInput } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { sanitizeExternalUrl } from "@/lib/domain";
import { trashPhoto } from "@/lib/storage";
import { parseMoneyInput, parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const numId = parsePositiveIntId((await params).id);
  if (numId === null) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const item = getWishlistItem(user.id, numId);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({ item });
}

export async function PATCH(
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
  const patch: Partial<WishlistInput> & { photoPath?: null } = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return NextResponse.json({ error: "Item name cannot be empty" }, { status: 400 });
    patch.name = name;
  }
  if (body.category !== undefined) {
    patch.category = typeof body.category === "string" ? body.category.trim() : "misc";
  }
  if (body.subcategory !== undefined) {
    patch.subcategory = typeof body.subcategory === "string" ? body.subcategory.trim() : "";
  }
  if (body.price !== undefined) {
    patch.price = parseMoneyInput(body.price);
  }
  if (body.url !== undefined) {
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const url = sanitizeExternalUrl(rawUrl);
    if (rawUrl && !url) {
      return NextResponse.json({ error: "Store link must be a valid http(s) URL" }, { status: 400 });
    }
    patch.url = url;
  }
  if (body.notes !== undefined) {
    patch.notes = typeof body.notes === "string" ? body.notes.trim() : "";
  }
  if (body.priority !== undefined) {
    patch.priority = parseWishlistPriority(body.priority);
  }

  if (body.cooldownDays !== undefined) {
    patch.cooldownDays = body.cooldownDays;
  }

  // A photo can only be removed here; uploading has its own route.
  if (body.photoPath === null) {
    patch.photoPath = null;
  }

  const updated = updateWishlistItem(user.id, numId, patch);
  if (body.photoPath === null) await trashPhoto(existing.photoPath, user.id);
  return NextResponse.json({ item: updated });
}

/**
 * Remove a wishlist item. By default the removal counts as "skipped" (money
 * not spent); pass `?avoided=false` to remove a typo/duplicate without
 * counting it. The response carries what is needed for an Undo.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const numId = parsePositiveIntId((await params).id);
  if (numId === null) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  const avoided = new URL(req.url).searchParams.get("avoided") !== "false";
  const removed = removeWishlistItem(user.id, numId, { avoided });
  if (!removed) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await trashPhoto(removed.item.photoPath, user.id);
  if (avoided) trackEvent("wishlist_skip", { userId: user.id });
  return NextResponse.json({
    ok: true,
    avoidedId: removed.avoidedId,
    deletedItem: removed.item,
    avoided: getAvoidedTotals(user.id),
  });
}
