import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { listDeletedItems, restoreDeletedItems } from "@/lib/db";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ items: listDeletedItems(user.id) });
}

/** Restore deleted items: `{ itemIds }`. */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { itemIds?: unknown } | null;
  const ids = Array.isArray(body?.itemIds)
    ? body.itemIds.map(parsePositiveIntId).filter((n): n is number => n !== null)
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "itemIds must be a non-empty array of numbers" }, { status: 400 });
  }

  const restored = restoreDeletedItems(user.id, ids);
  if (restored.length === 0) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ ok: true, count: restored.length });
}
