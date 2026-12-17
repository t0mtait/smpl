import { NextResponse } from "next/server";
import { deleteItem, getItem, restoreItem, updateItem } from "@/lib/db";
import type { ItemInput } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { safeDeleteItemPhoto } from "@/lib/storage";
import { parsePositiveIntId, parseItemPatchPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const item = getItem(user.id, itemId);
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ item });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const existing = getItem(user.id, itemId);
  if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parseItemPatchPayload(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // photoPath: only an explicit null (remove the photo) is honoured. A string
  // is ignored so nobody can point an item at another account's file.
  const patch: Partial<ItemInput> = { ...parsed.value };
  if (parsed.clearPhoto) patch.photoPath = null;

  const item = updateItem(user.id, itemId, patch);
  if (parsed.clearPhoto && existing.photoPath) {
    await safeDeleteItemPhoto(existing.photoPath);
  }
  return NextResponse.json({ item });
}

/** Delete an item outright (with its disposal history and, if unshared, its photo file). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const existing = getItem(user.id, itemId);
  if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  const ok = deleteItem(user.id, itemId);
  if (!ok) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  await safeDeleteItemPhoto(existing.photoPath);
  return NextResponse.json({ ok: true });
}

/** Restore a sold/donated/disposed item back to owned. */
export async function PUT(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const item = restoreItem(user.id, itemId);
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ item });
}
