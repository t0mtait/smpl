import { getDb, withTransaction } from "./connection.ts";
import { extractTag } from "./migrations.ts";
import { scheduleAutoBackup } from "../backup.ts";
import { quarterToIso } from "../dates.ts";
import { todayFor } from "./users.ts";
import { normalizeCategory } from "../format.ts";
import { isOffloadedItem } from "../domain.ts";
import type {
  Disposal,
  Disposition,
  Item,
  ItemInput,
  ItemStatus,
  Priority,
  SearchItem,
  UseFrequency,
} from "./types.ts";

/** Rows come back as plain objects with snake_case keys; map them to camelCase. */
function toItem(row: Record<string, unknown>): Item {
  const desc = String(row.description ?? "");
  const brand =
    row.brand != null && String(row.brand).trim()
      ? String(row.brand).trim()
      : extractTag(desc, "Brand");
  const subcategory =
    row.subcategory != null && String(row.subcategory).trim()
      ? String(row.subcategory).trim()
      : (extractTag(desc, "Subcategory") || extractTag(desc, "Type"));
  const rawQuality =
    row.quality != null && String(row.quality).trim()
      ? String(row.quality).trim()
      : extractTag(desc, "Quality");
  const quality = rawQuality.toLowerCase() === "top" ? "High" : rawQuality;

  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    name: String(row.name),
    brand,
    category: normalizeCategory(String(row.category)),
    subcategory,
    quality,
    description: desc,
    location: String(row.location ?? ""),
    purchaseDate: (row.purchase_date as string) ?? null,
    offloadedDate: (row.offloaded_date as string) ?? null,
    purgatoryDate:
      (row.purgatory_date as string) ??
      (row.status === "purgatory"
        ? (row.created_at ? String(row.created_at).slice(0, 10) : null)
        : null),
    disposalAmount:
      row.disposal_amount != null ? Number(row.disposal_amount) : null,
    purchasePrice: row.purchase_price == null ? null : Number(row.purchase_price),
    currentValue: row.current_value == null ? null : Number(row.current_value),
    status: String(row.status) as ItemStatus,
    lastUsedAt: (row.last_used_at as string) ?? null,
    useFrequency: String(row.use_frequency) as UseFrequency,
    photoPath: (row.photo_path as string) ?? null,
    photoSource: row.photo_source === "auto" ? "auto" : "",
    photoCredit: String(row.photo_credit ?? ""),
    photoCreditUrl: String(row.photo_credit_url ?? ""),
    priority: String(row.priority) as Priority,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/* ------------------------------------------------------------------ items */

/** Every item belonging to one account, newest first. */
export function listItems(ownerId: number): Item[] {
  const rows = getDb()
    .prepare(`
      SELECT i.*, d.amount AS disposal_amount
      FROM items i
      LEFT JOIN (
        SELECT item_id, amount
        FROM disposals
        WHERE id IN (SELECT MAX(id) FROM disposals GROUP BY item_id)
      ) d ON d.item_id = i.id
      WHERE i.owner_id = ?
      ORDER BY i.created_at DESC, i.id DESC
    `)
    .all(ownerId) as Record<string, unknown>[];
  return rows.map(toItem);
}

/** Owned items, newest first, mapped as `toItem` maps them but without the rest. */
export function listSearchItems(ownerId: number): SearchItem[] {
  const rows = getDb()
    .prepare(`
      SELECT id, name, brand, category, current_value, location,
             CASE WHEN TRIM(COALESCE(brand, '')) = '' THEN description ELSE '' END AS description
      FROM items
      WHERE owner_id = ? AND status = 'owned'
      ORDER BY created_at DESC, id DESC
    `)
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    brand:
      row.brand != null && String(row.brand).trim()
        ? String(row.brand).trim()
        : extractTag(String(row.description ?? ""), "Brand"),
    category: normalizeCategory(String(row.category)),
    currentValue: row.current_value == null ? null : Number(row.current_value),
    location: String(row.location ?? ""),
  }));
}

/** A single item, but only if the account owns it. */
export function getItem(ownerId: number, id: number): Item | null {
  const row = getDb()
    .prepare(`
      SELECT i.*, d.amount AS disposal_amount
      FROM items i
      LEFT JOIN (
        SELECT item_id, amount
        FROM disposals
        WHERE id IN (SELECT MAX(id) FROM disposals GROUP BY item_id)
      ) d ON d.item_id = i.id
      WHERE i.id = ? AND i.owner_id = ?
    `)
    .get(id, ownerId) as Record<string, unknown> | undefined;
  return row ? toItem(row) : null;
}

/** Whether this account has an item or a wish with this photo. */
export function ownsPhoto(ownerId: number, photoPath: string): boolean {
  return !!getDb()
    .prepare(
      `SELECT 1 FROM items WHERE photo_path = ? AND owner_id = ?
       UNION ALL SELECT 1 FROM wishlist_items WHERE photo_path = ? AND owner_id = ?
       UNION ALL SELECT 1 FROM category_icons WHERE photo_path = ? AND user_id = ? LIMIT 1`
    )
    .get(photoPath, ownerId, photoPath, ownerId, photoPath, ownerId);
}

/** Every photo in use, of all accounts: items, wishes, category icons and avatars. For storage upkeep only. */
export function listReferencedPhotos(): string[] {
  const rows = getDb()
    .prepare(
      `SELECT photo_path AS p FROM items WHERE photo_path IS NOT NULL
       UNION SELECT photo_path FROM wishlist_items WHERE photo_path IS NOT NULL
       UNION SELECT photo_path FROM category_icons WHERE photo_path IS NOT NULL
       UNION SELECT avatar_path FROM users WHERE avatar_path IS NOT NULL`
    )
    .all() as { p: string }[];
  return rows.map((row) => String(row.p));
}

export function createItem(ownerId: number, input: ItemInput): Item {
  const rawQuality = (input.quality ?? "").trim();
  const quality = rawQuality.toLowerCase() === "top" ? "High" : rawQuality;
  const purgatoryDate =
    input.status === "purgatory"
      ? (input.purgatoryDate ? input.purgatoryDate.slice(0, 10) : todayFor(ownerId))
      : (input.purgatoryDate ? input.purgatoryDate.slice(0, 10) : null);
  const res = getDb()
    .prepare(
      `INSERT INTO items (owner_id, name, brand, category, subcategory, quality, description, location, purchase_date, offloaded_date,
                          purgatory_date, purchase_price, current_value, status, last_used_at, use_frequency, photo_path, priority)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      ownerId,
      input.name,
      input.brand ?? "",
      normalizeCategory(input.category),
      input.subcategory ?? "",
      quality,
      input.description,
      input.location,
      input.purchaseDate,
      input.offloadedDate ?? null,
      purgatoryDate,
      input.purchasePrice,
      input.currentValue,
      input.status,
      input.lastUsedAt,
      input.useFrequency,
      input.photoPath,
      input.priority
    );
  const item = getItem(ownerId, Number(res.lastInsertRowid))!;
  scheduleAutoBackup();
  return item;
}

export function duplicateItem(ownerId: number, itemId: number): Item | null {
  const original = getItem(ownerId, itemId);
  if (!original) return null;

  const copy = createItem(ownerId, {
    name: `${original.name} (Copy)`,
    brand: original.brand,
    category: original.category,
    subcategory: original.subcategory,
    quality: original.quality,
    description: original.description,
    location: original.location,
    purchaseDate: original.purchaseDate,
    offloadedDate: null,
    purgatoryDate: null,
    purchasePrice: original.purchasePrice,
    currentValue: original.currentValue,
    status:
      original.status === "purgatory" ||
      original.status === "sold" ||
      original.status === "donated" ||
      original.status === "disposed" ||
      original.status === "closed"
        ? "owned"
        : original.status,
    lastUsedAt: original.lastUsedAt,
    useFrequency: original.useFrequency,
    photoPath: original.photoPath,
    priority: original.priority,
  });
  getDb()
    .prepare(
      `UPDATE items
       SET (photo_source, photo_credit, photo_credit_url, auto_photo_key) =
           (SELECT photo_source, photo_credit, photo_credit_url, auto_photo_key FROM items WHERE id = ?)
       WHERE id = ? AND owner_id = ?`
    )
    .run(original.id, copy.id, ownerId);
  return getItem(ownerId, copy.id);
}

export function updateItem(ownerId: number, id: number, input: Partial<ItemInput>): Item | null {
  const existing = getItem(ownerId, id);
  if (!existing) return null;
  const newStatus = input.status ?? existing.status;
  let purgatoryDate: string | null = null;
  if (input.purgatoryDate !== undefined) {
    purgatoryDate = input.purgatoryDate ? input.purgatoryDate.slice(0, 10) : null;
  } else if (newStatus === "purgatory") {
    purgatoryDate = existing.purgatoryDate ? existing.purgatoryDate.slice(0, 10) : todayFor(ownerId);
  } else {
    purgatoryDate =
      input.status !== undefined && input.status !== "purgatory"
        ? null
        : (existing.purgatoryDate ? existing.purgatoryDate.slice(0, 10) : null);
  }

  const merged: ItemInput = {
    name: input.name ?? existing.name,
    brand: input.brand !== undefined ? input.brand : existing.brand,
    category: input.category ? normalizeCategory(input.category) : existing.category,
    subcategory: input.subcategory !== undefined ? input.subcategory : existing.subcategory,
    quality:
      input.quality !== undefined
        ? (input.quality.trim().toLowerCase() === "top" ? "High" : input.quality.trim())
        : existing.quality,
    description: input.description ?? existing.description,
    location: input.location ?? existing.location,
    purchaseDate: input.purchaseDate !== undefined ? input.purchaseDate : existing.purchaseDate,
    offloadedDate:
      input.offloadedDate !== undefined ? input.offloadedDate : existing.offloadedDate,
    purgatoryDate,
    purchasePrice:
      input.purchasePrice !== undefined ? input.purchasePrice : existing.purchasePrice,
    currentValue: input.currentValue !== undefined ? input.currentValue : existing.currentValue,
    status: newStatus,
    lastUsedAt: input.lastUsedAt !== undefined ? input.lastUsedAt : existing.lastUsedAt,
    useFrequency: input.useFrequency ?? existing.useFrequency,
    photoPath: input.photoPath !== undefined ? input.photoPath : existing.photoPath,
    priority: input.priority ?? existing.priority,
  };
  getDb()
    .prepare(
      `UPDATE items SET name = ?, brand = ?, category = ?, subcategory = ?, quality = ?, description = ?, location = ?, purchase_date = ?, offloaded_date = ?,
              purgatory_date = ?,
              purchase_price = ?, current_value = ?, status = ?, last_used_at = ?, use_frequency = ?,
              photo_path = ?, priority = ?, updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    )
    .run(
      merged.name,
      merged.brand ?? "",
      merged.category,
      merged.subcategory ?? "",
      merged.quality ?? "",
      merged.description,
      merged.location,
      merged.purchaseDate,
      merged.offloadedDate ?? null,
      merged.purgatoryDate ?? null,
      merged.purchasePrice,
      merged.currentValue,
      merged.status,
      merged.lastUsedAt,
      merged.useFrequency,
      merged.photoPath,
      merged.priority,
      id,
      ownerId
    );
  // A photo set this way is the user's own. auto_photo_key stays: it is what
  // stops a removed automatic photo from coming back.
  if (input.photoPath !== undefined && input.photoPath !== existing.photoPath) {
    getDb()
      .prepare("UPDATE items SET photo_source = '', photo_credit = '', photo_credit_url = '' WHERE id = ? AND owner_id = ?")
      .run(id, ownerId);
  }
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/** Point an item at another copy of the same photo, keeping its source and credit. */
export function setItemPhotoFile(ownerId: number, id: number, photoPath: string): Item | null {
  getDb()
    .prepare("UPDATE items SET photo_path = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?")
    .run(photoPath, id, ownerId);
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/** The name and brand last searched for an automatic photo. */
export function getAutoPhotoKey(ownerId: number, id: number): string {
  const row = getDb()
    .prepare("SELECT auto_photo_key FROM items WHERE id = ? AND owner_id = ?")
    .get(id, ownerId) as { auto_photo_key?: string } | undefined;
  return row?.auto_photo_key ?? "";
}

export function setAutoPhotoKey(ownerId: number, id: number, key: string): void {
  getDb().prepare("UPDATE items SET auto_photo_key = ? WHERE id = ? AND owner_id = ?").run(key, id, ownerId);
  scheduleAutoBackup();
}

/**
 * Attach an automatic photo, unless the user added their own or renamed the
 * item while the search was running. Returns null when it was not applied.
 */
export function saveAutoPhoto(
  ownerId: number,
  id: number,
  searched: { name: string; brand: string },
  photo: { path: string; credit: string; creditUrl: string; key: string }
): { item: Item; previousPath: string | null } | null {
  const result = withTransaction((d) => {
    const before = getItem(ownerId, id);
    if (!before || before.name !== searched.name || before.brand !== searched.brand) return null;
    const res = d
      .prepare(
        `UPDATE items
         SET photo_path = ?, photo_source = 'auto', photo_credit = ?, photo_credit_url = ?,
             auto_photo_key = ?, updated_at = datetime('now')
         WHERE id = ? AND owner_id = ? AND (photo_path IS NULL OR photo_source = 'auto')`
      )
      .run(photo.path, photo.credit, photo.creditUrl, photo.key, id, ownerId);
    if (Number(res.changes) === 0) return null;
    return { item: getItem(ownerId, id)!, previousPath: before.photoPath };
  });
  if (result) scheduleAutoBackup();
  return result;
}

/**
 * Mark an item sold / donated / disposed. Records a disposal row and flips
 * the item's status. Items are never silently deleted — they stay in the
 * inventory with a status so lifetime stats stay accurate.
 */
export function disposeItem(
  ownerId: number,
  id: number,
  disposition: Disposition,
  disposedAt: string,
  amount: number | null,
  channel: string,
  notes: string
): Item | null {
  const ok = withTransaction((d) => {
    const existing = getItem(ownerId, id);
    if (!existing) return false;
    d.prepare(
      `INSERT INTO disposals (item_id, disposition, disposed_at, amount, channel, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, disposition, disposedAt, amount, channel, notes);
    d.prepare(
      `UPDATE items
       SET status = ?, offloaded_date = ?, purgatory_date = NULL, updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    ).run(disposition, disposedAt, id, ownerId);
    return true;
  });
  if (!ok) return null;
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/** Move an item into purgatory. */
export function moveItemToPurgatory(ownerId: number, id: number): Item | null {
  const existing = getItem(ownerId, id);
  if (!existing) return null;
  getDb()
    .prepare("UPDATE items SET status = 'purgatory', purgatory_date = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?")
    .run(todayFor(ownerId), id, ownerId);
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/**
 * Offload an item from purgatory or inventory.
 *
 * `disposition` defaults to "sold" when `amount > 0`, otherwise "disposed".
 * Only a sale records an amount: a donation or disposal stores NULL, never a
 * made-up $0.
 */
export function offloadItem(
  ownerId: number,
  id: number,
  amount: number | null,
  dateStr: string,
  notes: string = "",
  disposition?: Disposition
): Item | null {
  const ok = withTransaction((d) => {
    const existing = getItem(ownerId, id);
    if (!existing) return false;
    const outcome: Disposition = disposition ?? ((amount ?? 0) > 0 ? "sold" : "disposed");
    const isoDate = quarterToIso(dateStr) || todayFor(ownerId);
    const stored = outcome === "sold" ? (amount ?? null) : null;
    d.prepare(
      `INSERT INTO disposals (item_id, disposition, disposed_at, amount, channel, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, outcome, isoDate, stored, "", notes);
    d.prepare(
      `UPDATE items
       SET status = ?, offloaded_date = ?, purgatory_date = NULL, updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    ).run(outcome, isoDate, id, ownerId);
    return true;
  });
  if (!ok) return null;
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/** Un-dispose: puts an item back to owned and removes the disposal record. */
export function restoreItem(ownerId: number, id: number): Item | null {
  const ok = withTransaction((d) => {
    const existing = getItem(ownerId, id);
    if (!existing) return false;
    d.prepare("DELETE FROM disposals WHERE item_id = ?").run(id);
    // A planned end-of-life date on a still-owned item is user data; only a
    // real offload date (terminal status) is cleared on restore.
    const wasOffloaded = isOffloadedItem(existing);
    d.prepare(
      `UPDATE items
       SET status = 'owned', purgatory_date = NULL,
           offloaded_date = CASE WHEN ? = 1 THEN NULL ELSE offloaded_date END,
           updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    ).run(wasOffloaded ? 1 : 0, id, ownerId);
    return true;
  });
  if (!ok) return null;
  scheduleAutoBackup();
  return getItem(ownerId, id);
}

/** Disposals for one account, newest first. */
export function listDisposals(ownerId: number): Disposal[] {
  const rows = getDb()
    .prepare(
      `SELECT d.* FROM disposals d
       JOIN items i ON i.id = d.item_id
       WHERE i.owner_id = ?
       ORDER BY d.disposed_at DESC, d.id DESC`
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    itemId: Number(r.item_id),
    disposition: String(r.disposition) as Disposition,
    disposedAt: String(r.disposed_at),
    amount: r.amount == null ? null : Number(r.amount),
    channel: String(r.channel ?? ""),
    notes: String(r.notes ?? ""),
  }));
}

/* ---------------------------------------------------------- photo trash */

/** Whether any item, wish or avatar still points at this photo. */
export function isPhotoReferenced(photoPath: string): boolean {
  return !!getDb()
    .prepare(
      `SELECT 1 FROM items WHERE photo_path = ?
       UNION ALL SELECT 1 FROM wishlist_items WHERE photo_path = ?
       UNION ALL SELECT 1 FROM category_icons WHERE photo_path = ?
       UNION ALL SELECT 1 FROM users WHERE avatar_path = ? LIMIT 1`
    )
    .get(photoPath, photoPath, photoPath, photoPath);
}

/** An existing row keeps its original time. */
export function insertPhotoTrash(photoPath: string, ownerId: number, trashedAt: number): void {
  getDb()
    .prepare("INSERT OR IGNORE INTO photo_trash (path, owner_id, trashed_at) VALUES (?, ?, ?)")
    .run(photoPath, ownerId, trashedAt);
}

export function hasPhotoTrash(photoPath: string): boolean {
  return !!getDb().prepare("SELECT 1 FROM photo_trash WHERE path = ?").get(photoPath);
}

/** Paths trashed before `cutoff`, oldest first. */
export function listExpiredPhotoTrash(cutoff: number, limit?: number): string[] {
  const rows = getDb()
    .prepare("SELECT path FROM photo_trash WHERE trashed_at < ? ORDER BY trashed_at LIMIT ?")
    .all(cutoff, limit ?? -1) as { path: string }[];
  return rows.map((r) => r.path);
}

export function deletePhotoTrash(photoPath: string): void {
  getDb().prepare("DELETE FROM photo_trash WHERE path = ?").run(photoPath);
}
