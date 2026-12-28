import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import {
  convertWishlistItemToInventory,
  removeWishlistItem,
  withTransaction,
  getAvoidedTotals,
  getWishlistItem,
  trackEvent,
  updateWishlistItem,
} from "@/lib/db";
import { scheduleAutoBackup } from "@/lib/backup";
import { normalizeCategory } from "@/lib/format";
import { trashPhoto } from "@/lib/storage";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { action, itemIds } = body;
  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    return NextResponse.json({ error: "itemIds must be a non-empty array of numbers" }, { status: 400 });
  }

  const numericIds = itemIds.map(parsePositiveIntId).filter((n): n is number => n !== null);
  if (numericIds.length === 0) {
    return NextResponse.json({ error: "No valid item IDs provided" }, { status: 400 });
  }

  const targetIds = numericIds.filter((id) => Boolean(getWishlistItem(user.id, id)));
  if (targetIds.length === 0) {
    return NextResponse.json({ error: "No matching wishlist items found" }, { status: 404 });
  }

  // "skip" counts as money not spent; "remove" is for typos and duplicates.
  if (action === "skip" || action === "remove") {
    const avoided = action === "skip";
    const removed = withTransaction(() =>
      targetIds.flatMap((id) => removeWishlistItem(user.id, id, { avoided }) ?? [])
    );
    for (const { item } of removed) await trashPhoto(item.photoPath, user.id);
    if (avoided) trackEvent("wishlist_skip", { userId: user.id, meta: { count: removed.length } });
    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: removed.length, removed, avoided: getAvoidedTotals(user.id) });
  }

  if (action === "convert") {
    const convertedIds: number[] = [];
    withTransaction(() => {
      for (const id of targetIds) {
        const item = convertWishlistItemToInventory(user.id, id);
        if (item) convertedIds.push(id);
      }
    });
    if (convertedIds.length > 0) {
      trackEvent("wishlist_convert", { userId: user.id, meta: { count: convertedIds.length } });
      scheduleAutoBackup();
    }
    return NextResponse.json({ ok: true, count: convertedIds.length });
  }

  if (action === "category") {
    const category = typeof body.category === "string" ? normalizeCategory(body.category) : "";
    const subcategory = typeof body.subcategory === "string" ? body.subcategory.trim() : "";
    if (!category) {
      return NextResponse.json({ error: "Category is required" }, { status: 400 });
    }

    withTransaction(() => {
      for (const id of targetIds) updateWishlistItem(user.id, id, { category, subcategory });
    });
    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
