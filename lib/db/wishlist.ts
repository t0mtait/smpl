import { getDb, withTransaction } from "./connection.ts";
import { createItem } from "./items.ts";
import { scheduleAutoBackup } from "../backup.ts";
import { getUserById, todayFor } from "./users.ts";
import { wishlistDaysWaiting } from "../domain.ts";
import { normalizeCategory } from "../format.ts";
import type { AvoidedWishlistItem, Item, WishlistDecision, WishlistInput, WishlistItem } from "./types.ts";

/* ---------------------------------------------------------------- wishlist */

export const DEFAULT_COOLDOWN_DAYS = 30;

export function parseCooldownDays(val: unknown): number {
  const n = typeof val === "string" ? Number(val.trim()) : val;
  if (typeof n === "number" && Number.isFinite(n)) {
    return Math.min(3650, Math.max(1, Math.round(n)));
  }
  return DEFAULT_COOLDOWN_DAYS;
}

export function parseWishlistPriority(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.min(100, Math.max(0, Math.round(val)));
  }
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === "high") return 80;
    if (trimmed === "medium") return 50;
    if (trimmed === "low") return 20;
    const n = Number(trimmed);
    if (Number.isFinite(n)) {
      return Math.min(100, Math.max(0, Math.round(n)));
    }
  }
  return 50;
}

function toWishlistItem(row: Record<string, unknown>): WishlistItem {
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    name: String(row.name),
    category: normalizeCategory(String(row.category ?? "misc")),
    subcategory: String(row.subcategory ?? "").trim(),
    price: row.price === null || row.price === undefined ? null : Number(row.price),
    url: String(row.url ?? ""),
    notes: String(row.notes ?? ""),
    priority: parseWishlistPriority(row.priority),
    cooldownDays: parseCooldownDays(row.cooldown_days ?? DEFAULT_COOLDOWN_DAYS),
    photoPath: (row.photo_path as string) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listWishlist(ownerId: number): WishlistItem[] {
  const rows = getDb()
    .prepare("SELECT * FROM wishlist_items WHERE owner_id = ? ORDER BY created_at DESC, id DESC")
    .all(ownerId) as Record<string, unknown>[];
  return rows.map(toWishlistItem);
}

export function getWishlistItem(ownerId: number, id: number): WishlistItem | null {
  const row = getDb()
    .prepare("SELECT * FROM wishlist_items WHERE id = ? AND owner_id = ?")
    .get(id, ownerId) as Record<string, unknown> | undefined;
  return row ? toWishlistItem(row) : null;
}

export function createWishlistItem(ownerId: number, input: WishlistInput): WishlistItem {
  const priority = input.priority !== undefined ? parseWishlistPriority(input.priority) : 50;
  const res = getDb()
    .prepare(
      `INSERT INTO wishlist_items (owner_id, name, category, subcategory, price, url, notes, priority, cooldown_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      ownerId,
      input.name.trim(),
      normalizeCategory(input.category),
      (input.subcategory ?? "").trim(),
      input.price === null || input.price === undefined ? null : Number(input.price),
      (input.url ?? "").trim(),
      (input.notes ?? "").trim(),
      priority,
      input.cooldownDays !== undefined ? parseCooldownDays(input.cooldownDays) : DEFAULT_COOLDOWN_DAYS
    );
  const item = getWishlistItem(ownerId, Number(res.lastInsertRowid))!;
  scheduleAutoBackup();
  return item;
}

export function updateWishlistItem(
  ownerId: number,
  id: number,
  input: Partial<WishlistInput> & { photoPath?: string | null }
): WishlistItem | null {
  const existing = getWishlistItem(ownerId, id);
  if (!existing) return null;

  const merged = {
    name: input.name !== undefined ? input.name.trim() : existing.name,
    category: input.category !== undefined ? normalizeCategory(input.category) : existing.category,
    subcategory: input.subcategory !== undefined ? input.subcategory.trim() : existing.subcategory,
    price: input.price !== undefined ? (input.price === null ? null : Number(input.price)) : existing.price,
    url: input.url !== undefined ? input.url.trim() : existing.url,
    notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
    priority: input.priority !== undefined ? parseWishlistPriority(input.priority) : existing.priority,
    cooldownDays: input.cooldownDays !== undefined ? parseCooldownDays(input.cooldownDays) : existing.cooldownDays,
    photoPath: input.photoPath !== undefined ? input.photoPath : existing.photoPath,
  };

  getDb()
    .prepare(
      `UPDATE wishlist_items
       SET name = ?, category = ?, subcategory = ?, price = ?, url = ?, notes = ?, priority = ?, cooldown_days = ?, photo_path = ?, updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    )
    .run(
      merged.name,
      merged.category,
      merged.subcategory,
      merged.price,
      merged.url,
      merged.notes,
      merged.priority,
      merged.cooldownDays,
      merged.photoPath,
      id,
      ownerId
    );

  scheduleAutoBackup();
  return getWishlistItem(ownerId, id);
}

/** Record what became of a wishlist item. Returns the decision's id. */
function recordDecision(
  wish: WishlistItem,
  outcome: "skipped" | "bought",
  paidPrice: number | null = null,
  itemId: number | null = null
): number {
  const tz = getUserById(wish.ownerId)?.timezone ?? "";
  const res = getDb()
    .prepare(
      `INSERT INTO wishlist_decisions
         (owner_id, outcome, name, category, subcategory, price, paid_price, cooldown_days, days_waited, item_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      wish.ownerId,
      outcome,
      wish.name,
      wish.category,
      wish.subcategory,
      wish.price,
      paidPrice,
      wish.cooldownDays,
      wishlistDaysWaiting(wish, tz),
      itemId
    );
  return Number(res.lastInsertRowid);
}

/**
 * Remove a wishlist item. With `avoided: true` the removal also counts as
 * money not spent. Returns the removed item and the avoided-row id (if any).
 */
export function removeWishlistItem(
  ownerId: number,
  id: number,
  opts: { avoided?: boolean } = {}
): { item: WishlistItem; avoidedId: number | null } | null {
  const result = withTransaction((d) => {
    const existing = getWishlistItem(ownerId, id);
    if (!existing) return null;
    d.prepare("DELETE FROM wishlist_items WHERE id = ? AND owner_id = ?").run(id, ownerId);
    const avoidedId = opts.avoided ? recordDecision(existing, "skipped") : null;
    return { item: existing, avoidedId };
  });
  if (result) scheduleAutoBackup();
  return result;
}

export function deleteWishlistItem(
  ownerId: number,
  id: number,
  opts: { avoided?: boolean } = {}
): boolean {
  return removeWishlistItem(ownerId, id, opts) !== null;
}

/**
 * Undo a removal: re-insert the wishlist item with its ORIGINAL created_at
 * (so cooldown progress is kept) and drop the matching avoided row.
 */
export function restoreWishlistItem(
  ownerId: number,
  item: {
    name: string;
    category?: string;
    subcategory?: string;
    price?: number | null;
    url?: string;
    notes?: string;
    priority?: number | string;
    cooldownDays?: number | string;
    createdAt?: string;
    photoPath?: string | null;
  },
  avoidedId?: number | null
): WishlistItem {
  const restored = withTransaction((d) => {
    const created =
      typeof item.createdAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(item.createdAt)
        ? item.createdAt
        : null;
    // The client names the photo, so it is only believed if this owner's trash holds it.
    const photoPath =
      item.photoPath && d.prepare("SELECT 1 FROM photo_trash WHERE path = ? AND owner_id = ?").get(item.photoPath, ownerId)
        ? item.photoPath
        : null;
    const res = d
      .prepare(
        `INSERT INTO wishlist_items (owner_id, name, category, subcategory, price, url, notes, priority, cooldown_days, created_at, photo_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), ?)`
      )
      .run(
        ownerId,
        item.name.trim(),
        normalizeCategory(item.category),
        (item.subcategory ?? "").trim(),
        item.price === null || item.price === undefined ? null : Number(item.price),
        (item.url ?? "").trim(),
        (item.notes ?? "").trim(),
        item.priority !== undefined ? parseWishlistPriority(item.priority) : 50,
        item.cooldownDays !== undefined ? parseCooldownDays(item.cooldownDays) : DEFAULT_COOLDOWN_DAYS,
        created,
        photoPath
      );
    if (photoPath) {
      d.prepare("DELETE FROM photo_trash WHERE path = ? AND owner_id = ?").run(photoPath, ownerId);
    }
    if (avoidedId != null) {
      d.prepare("DELETE FROM wishlist_decisions WHERE id = ? AND owner_id = ? AND outcome = 'skipped'").run(
        avoidedId,
        ownerId
      );
    }
    return getWishlistItem(ownerId, Number(res.lastInsertRowid))!;
  });
  scheduleAutoBackup();
  return restored;
}

/** Record a wishlist item the user decided not to buy (money not spent). */
export function recordAvoidedWishlistItem(ownerId: number, name: string, price: number | null): void {
  const cleanName = name.trim().slice(0, 120);
  if (!cleanName) return;
  const cleanPrice = price !== null && Number.isFinite(price) && price >= 0 ? price : null;
  getDb()
    .prepare("INSERT INTO wishlist_decisions (owner_id, outcome, name, price) VALUES (?, 'skipped', ?, ?)")
    .run(ownerId, cleanName, cleanPrice);
  scheduleAutoBackup();
}

export function listAvoidedWishlistItems(ownerId: number): AvoidedWishlistItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, name, price, decided_at FROM wishlist_decisions
       WHERE owner_id = ? AND outcome = 'skipped' ORDER BY decided_at DESC, id DESC`
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    price: r.price == null ? null : Number(r.price),
    createdAt: String(r.decided_at),
  }));
}

export function deleteAvoidedWishlistItem(ownerId: number, id: number): boolean {
  const res = getDb()
    .prepare("DELETE FROM wishlist_decisions WHERE id = ? AND owner_id = ? AND outcome = 'skipped'")
    .run(id, ownerId);
  if (Number(res.changes) > 0) scheduleAutoBackup();
  return Number(res.changes) > 0;
}

/** Every decision, skipped and bought, newest first. */
export function listDecisions(ownerId: number): WishlistDecision[] {
  const rows = getDb()
    .prepare("SELECT * FROM wishlist_decisions WHERE owner_id = ? ORDER BY decided_at DESC, id DESC")
    .all(ownerId) as Record<string, unknown>[];
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({
    id: Number(r.id),
    outcome: r.outcome === "bought" ? "bought" : "skipped",
    name: String(r.name),
    category: String(r.category ?? ""),
    subcategory: String(r.subcategory ?? ""),
    price: num(r.price),
    paidPrice: num(r.paid_price),
    cooldownDays: num(r.cooldown_days),
    daysWaited: num(r.days_waited),
    itemId: num(r.item_id),
    decidedAt: String(r.decided_at),
  }));
}

/** Money the user decided not to spend: wishlist items removed without buying. */
export function getAvoidedTotals(ownerId: number): { total: number; count: number } {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(price), 0) AS total, COUNT(*) AS count
       FROM wishlist_decisions WHERE owner_id = ? AND outcome = 'skipped'`
    )
    .get(ownerId) as { total: number; count: number };
  return { total: Number(row.total) || 0, count: Number(row.count) || 0 };
}

export function convertWishlistItemToInventory(
  ownerId: number,
  id: number,
  purchasePrice?: number | null
): Item | null {
  return withTransaction(() => {
    const wish = getWishlistItem(ownerId, id);
    if (!wish) return null;
    const finalPrice = purchasePrice !== undefined ? purchasePrice : wish.price;
    const newItem = createItem(ownerId, {
      name: wish.name,
      category: wish.category,
      subcategory: wish.subcategory || "",
      description: wish.notes,
      location: "",
      purchaseDate: todayFor(ownerId),
      purchasePrice: finalPrice,
      currentValue: finalPrice,
      status: "owned",
      lastUsedAt: null,
      useFrequency: "unknown",
      photoPath: wish.photoPath,
      priority: "auto",
    });
    recordDecision(wish, "bought", finalPrice, newItem.id);
    deleteWishlistItem(ownerId, id);
    return newItem;
  });
}
