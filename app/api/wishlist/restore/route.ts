import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getAvoidedTotals, restoreWishlistItem } from "@/lib/db";
import { sanitizeExternalUrl } from "@/lib/domain";
import { cleanText, parseMoneyInput } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Undo a wishlist removal: re-insert the item with its original created_at
 * (so cooldown progress survives) and drop the matching "money not spent" row.
 */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const raw = body.item;
  if (!raw || typeof raw !== "object") {
    return NextResponse.json({ error: "item is required" }, { status: 400 });
  }
  const item = raw as Record<string, unknown>;
  const name = cleanText(item.name, "", 200);
  if (!name) return NextResponse.json({ error: "Item name is required" }, { status: 400 });

  const avoidedId =
    typeof body.avoidedId === "number" && Number.isInteger(body.avoidedId) && body.avoidedId > 0
      ? body.avoidedId
      : null;

  const restored = restoreWishlistItem(
    user.id,
    {
      name,
      category: cleanText(item.category, "misc", 80),
      subcategory: cleanText(item.subcategory, "", 80),
      price: parseMoneyInput(item.price),
      url: sanitizeExternalUrl(typeof item.url === "string" ? item.url : ""),
      notes: cleanText(item.notes, "", 5000),
      priority: typeof item.priority === "number" || typeof item.priority === "string" ? item.priority : 50,
      cooldownDays:
        typeof item.cooldownDays === "number" || typeof item.cooldownDays === "string"
          ? item.cooldownDays
          : undefined,
      createdAt: typeof item.createdAt === "string" ? item.createdAt : undefined,
      photoPath: typeof item.photoPath === "string" ? item.photoPath : null,
    },
    avoidedId
  );
  return NextResponse.json({ item: restored, avoided: getAvoidedTotals(user.id) }, { status: 201 });
}
