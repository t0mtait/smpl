/**
 * Undo for deleted items. A deleted item's row, disposals and decision links
 * wait in `deleted_items`, so no query on `items` has to skip anything.
 */
import { getDb, withTransaction } from "./connection.ts";
import { PHOTO_TRASH_DAYS } from "../domain.ts";
import { scheduleAutoBackup } from "../backup.ts";

type Row = Record<string, string | number | null>;

interface DeletedPayload {
  item: Row;
  disposals: Row[];
  decisionIds: number[];
}

export interface DeletedItemSummary {
  id: number;
  name: string;
  /** Unix milliseconds. */
  deletedAt: number;
}

const cutoff = (now: number) => now - PHOTO_TRASH_DAYS * 24 * 60 * 60 * 1000;

/** Delete an item, keeping enough to put it back for PHOTO_TRASH_DAYS. */
export function deleteItem(ownerId: number, id: number): boolean {
  const changed = withTransaction((d) => {
    const item = d.prepare("SELECT * FROM items WHERE id = ? AND owner_id = ?").get(id, ownerId) as
      | Row
      | undefined;
    if (!item) return false;
    const disposals = d.prepare("SELECT * FROM disposals WHERE item_id = ? ORDER BY id").all(id) as Row[];
    const decisions = d
      .prepare("SELECT id FROM wishlist_decisions WHERE item_id = ? AND owner_id = ?")
      .all(id, ownerId) as { id: number }[];
    const payload: DeletedPayload = { item, disposals, decisionIds: decisions.map((r) => Number(r.id)) };
    d.prepare(
      "INSERT OR REPLACE INTO deleted_items (item_id, owner_id, name, payload, deleted_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id, ownerId, String(item.name), JSON.stringify(payload), Date.now());
    d.prepare("DELETE FROM disposals WHERE item_id = ?").run(id);
    d.prepare("DELETE FROM items WHERE id = ? AND owner_id = ?").run(id, ownerId);
    return true;
  });
  if (changed) {
    purgeDeletedItems();
    scheduleAutoBackup();
  }
  return changed;
}

/** Items that can still be restored, newest first. */
export function listDeletedItems(ownerId: number, now = Date.now()): DeletedItemSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT item_id, name, deleted_at FROM deleted_items
       WHERE owner_id = ? AND deleted_at >= ? ORDER BY deleted_at DESC, item_id DESC`
    )
    .all(ownerId, cutoff(now)) as { item_id: number; name: string; deleted_at: number }[];
  return rows.map((r) => ({ id: Number(r.item_id), name: r.name, deletedAt: Number(r.deleted_at) }));
}

/** Put deleted items back under their original IDs. Returns the IDs restored. */
export function restoreDeletedItems(ownerId: number, ids: number[], now = Date.now()): number[] {
  const restored = withTransaction((d) => {
    const columnsOf = (table: "items" | "disposals") =>
      (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    // Column names come from the schema, never from the saved payload.
    const insert = (table: "items" | "disposals", columns: string[], row: Row) => {
      const present = columns.filter((c) => Object.hasOwn(row, c));
      d.prepare(
        `INSERT INTO ${table} (${present.join(", ")}) VALUES (${present.map(() => "?").join(", ")})`
      ).run(...present.map((c) => row[c]));
    };
    const itemColumns = columnsOf("items");
    const disposalColumns = columnsOf("disposals");
    const done: number[] = [];
    for (const id of new Set(ids)) {
      const saved = d
        .prepare("SELECT payload FROM deleted_items WHERE item_id = ? AND owner_id = ? AND deleted_at >= ?")
        .get(id, ownerId, cutoff(now)) as { payload: string } | undefined;
      if (!saved) continue;
      const { item, disposals, decisionIds } = JSON.parse(saved.payload) as DeletedPayload;
      insert("items", itemColumns, { ...item, id, owner_id: ownerId });
      for (const disposal of disposals) insert("disposals", disposalColumns, { ...disposal, item_id: id });
      for (const decisionId of decisionIds) {
        d.prepare("UPDATE wishlist_decisions SET item_id = ? WHERE id = ? AND owner_id = ?").run(
          id,
          decisionId,
          ownerId
        );
      }
      d.prepare("DELETE FROM deleted_items WHERE item_id = ?").run(id);
      if (item.photo_path) d.prepare("DELETE FROM photo_trash WHERE path = ?").run(item.photo_path);
      done.push(id);
    }
    return done;
  });
  if (restored.length > 0) scheduleAutoBackup();
  return restored;
}

/** Forget items deleted more than PHOTO_TRASH_DAYS ago. */
export function purgeDeletedItems(now = Date.now()): number {
  return Number(getDb().prepare("DELETE FROM deleted_items WHERE deleted_at < ?").run(cutoff(now)).changes);
}
