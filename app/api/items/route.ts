import { NextResponse } from "next/server";
import { createItem, listItems } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { parseItemCreatePayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ items: listItems(user.id) });
}

export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseItemCreatePayload(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // Photos are only ever attached through POST /api/items/[id]/photo, which
  // generates an owner-scoped filename. A client-supplied path is never trusted.
  const item = createItem(user.id, { ...parsed.value, photoPath: null });
  return NextResponse.json({ item }, { status: 201 });
}
