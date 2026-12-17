import { getDb, withTransaction } from "./connection.ts";
import { createItem } from "./items.ts";
import { scheduleAutoBackup } from "../backup.ts";
import { today } from "../dates.ts";
import { normalizeCategory } from "../format.ts";
import type { AvoidedWishlistItem, DueWishlistReminder, Item, WishlistInput, WishlistItem } from "./types.ts";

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
  input: Partial<WishlistInput>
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
  };

  getDb()
    .prepare(
      `UPDATE wishlist_items
       SET name = ?, category = ?, subcategory = ?, price = ?, url = ?, notes = ?, priority = ?, cooldown_days = ?, updated_at = datetime('now')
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
      id,
      ownerId
    );

  scheduleAutoBackup();
  return getWishlistItem(ownerId, id);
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
    let avoidedId: number | null = null;
    if (opts.avoided) {
      const ins = d
        .prepare("INSERT INTO wishlist_avoided (owner_id, name, price) VALUES (?, ?, ?)")
        .run(ownerId, existing.name, existing.price);
      avoidedId = Number(ins.lastInsertRowid);
    }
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
  },
  avoidedId?: number | null
): WishlistItem {
  const restored = withTransaction((d) => {
    const created =
      typeof item.createdAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(item.createdAt)
        ? item.createdAt
        : null;
    const res = d
      .prepare(
        `INSERT INTO wishlist_items (owner_id, name, category, subcategory, price, url, notes, priority, cooldown_days, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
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
        created
      );
    if (avoidedId != null) {
      d.prepare("DELETE FROM wishlist_avoided WHERE id = ? AND owner_id = ?").run(avoidedId, ownerId);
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
    .prepare("INSERT INTO wishlist_avoided (owner_id, name, price) VALUES (?, ?, ?)")
    .run(ownerId, cleanName, cleanPrice);
  scheduleAutoBackup();
}

export function listAvoidedWishlistItems(ownerId: number): AvoidedWishlistItem[] {
  const rows = getDb()
    .prepare("SELECT id, name, price, created_at FROM wishlist_avoided WHERE owner_id = ? ORDER BY created_at DESC, id DESC")
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    price: r.price == null ? null : Number(r.price),
    createdAt: String(r.created_at),
  }));
}

export function deleteAvoidedWishlistItem(ownerId: number, id: number): boolean {
  const res = getDb()
    .prepare("DELETE FROM wishlist_avoided WHERE id = ? AND owner_id = ?")
    .run(id, ownerId);
  if (Number(res.changes) > 0) scheduleAutoBackup();
  return Number(res.changes) > 0;
}

/** Money the user decided not to spend: wishlist items removed without buying. */
export function getAvoidedTotals(ownerId: number): { total: number; count: number } {
  const row = getDb()
    .prepare("SELECT COALESCE(SUM(price), 0) AS total, COUNT(*) AS count FROM wishlist_avoided WHERE owner_id = ?")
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
      purchaseDate: today(),
      purchasePrice: finalPrice,
      currentValue: finalPrice,
      status: "owned",
      lastUsedAt: null,
      useFrequency: "unknown",
      photoPath: null,
      priority: "auto",
    });
    deleteWishlistItem(ownerId, id);
    return newItem;
  });
}

/* ----------------------------------------------------- cooldown reminders */

/**
 * Wishlist items whose cooldown timer has finished and that have not yet been
 * reminded, for users with email reminders enabled.
 */
export function listDueWishlistReminders(userId?: number): DueWishlistReminder[] {
  const d = getDb();
  const sql = `
    SELECT
      w.id AS itemId,
      u.id AS userId,
      u.email AS email,
      u.name AS userName,
      u.currency AS currency,
      w.name AS itemName,
      w.price AS price,
      w.cooldown_days AS cooldownDays
    FROM wishlist_items w
    JOIN users u ON u.id = w.owner_id
    WHERE w.cooldown_reminded_at IS NULL
      AND u.email_reminders = 1
      AND u.is_bootstrap = 0
      AND (julianday('now') - julianday(w.created_at)) >= w.cooldown_days
      ${userId !== undefined ? "AND u.id = ?" : ""}
    ORDER BY w.created_at ASC
    LIMIT 200
  `;
  const rows = (userId !== undefined ? d.prepare(sql).all(userId) : d.prepare(sql).all()) as Array<{
    itemId: number;
    userId: number;
    email: string;
    userName: string;
    currency: string;
    itemName: string;
    price: number | null;
    cooldownDays: number;
  }>;
  return rows.map((r) => ({
    itemId: Number(r.itemId),
    userId: Number(r.userId),
    email: String(r.email),
    userName: String(r.userName ?? ""),
    currency: String(r.currency || "USD"),
    itemName: String(r.itemName),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    cooldownDays: Number(r.cooldownDays) || 30,
  }));
}

export function markWishlistReminded(itemId: number): void {
  getDb()
    .prepare("UPDATE wishlist_items SET cooldown_reminded_at = datetime('now') WHERE id = ?")
    .run(itemId);
}
