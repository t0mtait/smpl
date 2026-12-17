import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { deleteAvoidedWishlistItem, getAvoidedTotals } from "@/lib/db";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Delete an erroneous "money not spent" entry. */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = parsePositiveIntId((await params).id);
  if (id === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  if (!deleteAvoidedWishlistItem(user.id, id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, avoided: getAvoidedTotals(user.id) });
}
