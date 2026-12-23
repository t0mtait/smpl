import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getDb, offloadItem, restoreItem, withTransaction } from "@/lib/db";
import type { Disposition } from "@/lib/db";
import { scheduleAutoBackup } from "@/lib/backup";
import { trashPhoto } from "@/lib/storage";
import { currentQuarterIn, todayIn } from "@/lib/dates";
import { normalizeCategory } from "@/lib/format";
import { parseMoneyInput, parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DISPOSITIONS: Disposition[] = ["sold", "donated", "disposed", "closed"];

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

  const numericIds = itemIds
    .map(parsePositiveIntId)
    .filter((n): n is number => n !== null);
  if (numericIds.length === 0) {
    return NextResponse.json({ error: "No valid item IDs provided" }, { status: 400 });
  }

  const d = getDb();
  const placeholders = numericIds.map(() => "?").join(",");

  // Verify and fetch targeted items owned by user
  const ownedItems = d
    .prepare(
      `SELECT id, photo_path, status FROM items WHERE owner_id = ? AND id IN (${placeholders})`
    )
    .all(user.id, ...numericIds) as { id: number; photo_path: string | null; status: string }[];

  if (ownedItems.length === 0) {
    return NextResponse.json({ error: "No matching items found for user" }, { status: 404 });
  }

  const targetIds = ownedItems.map((i) => i.id);
  const targetPlaceholders = targetIds.map(() => "?").join(",");

  if (action === "purgatory") {
    const todayStr = todayIn(user.timezone);
    withTransaction((tx) =>
      tx
        .prepare(
          `UPDATE items
           SET status = 'purgatory',
               purgatory_date = ?,
               updated_at = datetime('now')
           WHERE owner_id = ? AND id IN (${targetPlaceholders})`
        )
        .run(todayStr, user.id, ...targetIds)
    );

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  if (action === "delete") {
    withTransaction((tx) => {
      tx.prepare(`DELETE FROM disposals WHERE item_id IN (${targetPlaceholders})`).run(...targetIds);
      tx.prepare(`DELETE FROM items WHERE owner_id = ? AND id IN (${targetPlaceholders})`).run(
        user.id,
        ...targetIds
      );
    });

    // Photos go after the rows, and only when nothing else references them.
    for (const photo of new Set(ownedItems.map((i) => i.photo_path).filter(Boolean) as string[])) {
      await trashPhoto(photo, user.id);
    }

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  if (action === "category") {
    const rawCategory = typeof body.category === "string" ? body.category.trim() : "";
    const subcategory = typeof body.subcategory === "string" ? body.subcategory.trim() : "";
    if (!rawCategory) {
      return NextResponse.json({ error: "Category is required" }, { status: 400 });
    }
    const category = normalizeCategory(rawCategory);

    withTransaction((tx) =>
      tx
        .prepare(
          `UPDATE items
           SET category = ?,
               subcategory = ?,
               updated_at = datetime('now')
           WHERE owner_id = ? AND id IN (${targetPlaceholders})`
        )
        .run(category, subcategory, user.id, ...targetIds)
    );

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  if (action === "priority") {
    const priority = body.priority;
    if (priority !== "keep" && priority !== "get_rid" && priority !== "auto") {
      return NextResponse.json({ error: "Invalid priority value" }, { status: 400 });
    }

    withTransaction((tx) =>
      tx
        .prepare(
          `UPDATE items
           SET priority = ?,
               updated_at = datetime('now')
           WHERE owner_id = ? AND id IN (${targetPlaceholders})`
        )
        .run(priority, user.id, ...targetIds)
    );

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  if (action === "restore") {
    withTransaction(() => {
      for (const id of targetIds) restoreItem(user.id, id);
    });

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  if (action === "offload") {
    const amount = parseMoneyInput(body.amount);
    const disposition = DISPOSITIONS.includes(body.disposition as Disposition)
      ? (body.disposition as Disposition)
      : undefined;
    const dateStr =
      typeof body.date === "string" && body.date.trim() ? body.date.trim() : currentQuarterIn(user.timezone);
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    withTransaction(() => {
      for (const id of targetIds) offloadItem(user.id, id, amount, dateStr, notes, disposition);
    });

    scheduleAutoBackup();
    return NextResponse.json({ ok: true, count: targetIds.length });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
