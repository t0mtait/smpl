import { NextResponse } from "next/server";
import { getItem, offloadItem } from "@/lib/db";
import type { Disposition } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { currentQuarterIn } from "@/lib/dates";
import { parseMoneyInput, parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DISPOSITIONS: Disposition[] = ["sold", "donated", "disposed", "closed"];

type Ctx = { params: Promise<{ id: string }> };

/** Offload an item from purgatory or inventory. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  if (!getItem(user.id, itemId)) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    // defaults apply
  }

  // Blank means "no proceeds recorded" (null); only a sale keeps an amount.
  const amount = parseMoneyInput(body.amount);
  const disposition = DISPOSITIONS.includes(body.disposition as Disposition)
    ? (body.disposition as Disposition)
    : undefined;

  const dateStr =
    typeof body.date === "string" && body.date.trim()
      ? body.date.trim()
      : currentQuarterIn(user.timezone);

  const notes = typeof body.notes === "string" ? body.notes.trim() : "";

  const item = offloadItem(user.id, itemId, amount, dateStr, notes, disposition);
  return NextResponse.json({ item });
}
