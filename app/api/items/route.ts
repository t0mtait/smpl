import { NextResponse } from "next/server";
import { createItem, listItems } from "@/lib/db";
import type { ItemInput, ItemStatus, Priority, UseFrequency } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { cleanText, normalizeDateInput, parseMoneyInput } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES: ItemStatus[] = ["owned", "sold", "donated", "disposed", "closed"];
const FREQUENCIES: UseFrequency[] = [
  "daily",
  "weekly",
  "monthly",
  "seasonal",
  "rare",
  "never",
  "unknown",
];
const PRIORITIES: Priority[] = ["auto", "keep", "get_rid"];

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ items: listItems(user.id) });
}

function parseInput(body: Record<string, unknown>): ItemInput {
  const status = STATUSES.includes(body.status as ItemStatus) ? (body.status as ItemStatus) : "owned";
  const useFrequency = FREQUENCIES.includes(body.useFrequency as UseFrequency)
    ? (body.useFrequency as UseFrequency)
    : "unknown";
  const priority = PRIORITIES.includes(body.priority as Priority)
    ? (body.priority as Priority)
    : "auto";

  return {
    name: cleanText(body.name, "Untitled item"),
    brand: cleanText(body.brand),
    category: cleanText(body.category, "uncategorized"),
    subcategory: cleanText(body.subcategory),
    quality: cleanText(body.quality),
    description: cleanText(body.description),
    location: cleanText(body.location),
    purchaseDate: normalizeDateInput(body.purchaseDate),
    offloadedDate: normalizeDateInput(body.offloadedDate),
    purgatoryDate: normalizeDateInput(body.purgatoryDate),
    purchasePrice: parseMoneyInput(body.purchasePrice),
    currentValue: parseMoneyInput(body.currentValue),
    status,
    lastUsedAt: normalizeDateInput(body.lastUsedAt),
    useFrequency,
    photoPath: cleanText(body.photoPath) || null,
    priority,
  };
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
  if (!body.name || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const item = createItem(user.id, parseInput(body));
  return NextResponse.json({ item }, { status: 201 });
}
