/** Writing a parsed export into an account. Adds rows; never changes or deletes any. */
import { withTransaction } from "./connection.ts";
import { parseCooldownDays, parseWishlistPriority } from "./wishlist.ts";
import { scheduleAutoBackup } from "../backup.ts";
import type { RestoreData } from "../restore.ts";

export interface RestoreCount {
  added: number;
  skipped: number;
}

export interface RestoreCounts {
  items: RestoreCount;
  disposals: RestoreCount;
  wishlist: RestoreCount;
  decisions: RestoreCount;
  categories: RestoreCount;
}

/**
 * Match rows by how many there are, not just whether one exists: four
 * identical chairs are four real rows. Returns true while the account
 * already holds a row for this occurrence of `key`.
 */
function matcher(existing: { key: string; c: number }[]): (key: string) => boolean {
  const left = new Map(existing.map((r) => [r.key, Number(r.c)]));
  return (key) => {
    const n = left.get(key) ?? 0;
    if (n > 0) left.set(key, n - 1);
    return n > 0;
  };
}

const keyOf = (...parts: string[]) => JSON.stringify(parts);

export function restoreBackup(ownerId: number, data: RestoreData): RestoreCounts {
  const counts: RestoreCounts = {
    items: { added: 0, skipped: data.invalid.items },
    disposals: { added: 0, skipped: data.invalid.disposals },
    wishlist: { added: 0, skipped: data.invalid.wishlist },
    decisions: { added: 0, skipped: data.invalid.decisions },
    categories: { added: 0, skipped: 0 },
  };

  withTransaction((d) => {
    const held = (sql: string, columns: number) =>
      matcher(
        (d.prepare(sql).all(ownerId) as Record<string, unknown>[]).map((r) => ({
          key: keyOf(...["a", "b", "c"].slice(0, columns).map((k) => String(r[k]))),
          c: Number(r.n),
        }))
      );
    const now = (d.prepare("SELECT datetime('now') AS t").get() as { t: string }).t;

    const hasItem = held(
      "SELECT name AS a, created_at AS b, COUNT(*) AS n FROM items WHERE owner_id = ? GROUP BY name, created_at",
      2
    );
    const insertItem = d.prepare(
      `INSERT INTO items (owner_id, name, brand, category, subcategory, quality, description, location,
         purchase_date, offloaded_date, purgatory_date, purchase_price, current_value, status,
         last_used_at, use_frequency, priority, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    /** Old id -> new id, for items this run added. */
    const newIds = new Map<number, number>();
    for (const item of data.items) {
      const createdAt = item.createdAt ?? now;
      if (hasItem(keyOf(item.name, createdAt))) {
        counts.items.skipped++;
        continue;
      }
      const res = insertItem.run(
        ownerId,
        item.name,
        item.brand,
        item.category,
        item.subcategory,
        item.quality,
        item.description,
        item.location,
        item.purchaseDate,
        item.offloadedDate,
        item.purgatoryDate,
        item.purchasePrice,
        item.currentValue,
        item.status,
        item.lastUsedAt,
        item.useFrequency,
        item.priority,
        createdAt,
        item.updatedAt ?? createdAt
      );
      if (item.sourceId !== null) newIds.set(item.sourceId, Number(res.lastInsertRowid));
      counts.items.added++;
    }

    const insertDisposal = d.prepare(
      "INSERT INTO disposals (item_id, disposition, disposed_at, amount, channel, notes) VALUES (?, ?, ?, ?, ?, ?)"
    );
    // Exports list newest first. Insert oldest first so ids keep that order.
    for (const row of [...data.disposals].reverse()) {
      const itemId = row.sourceItemId === null ? undefined : newIds.get(row.sourceItemId);
      if (itemId === undefined) {
        counts.disposals.skipped++;
        continue;
      }
      insertDisposal.run(itemId, row.disposition, row.disposedAt, row.amount, row.channel, row.notes);
      counts.disposals.added++;
    }

    const hasWish = held(
      "SELECT name AS a, created_at AS b, COUNT(*) AS n FROM wishlist_items WHERE owner_id = ? GROUP BY name, created_at",
      2
    );
    const insertWish = d.prepare(
      `INSERT INTO wishlist_items (owner_id, name, category, subcategory, price, url, notes, priority,
         cooldown_days, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const w of [...data.wishlist].reverse()) {
      const createdAt = w.createdAt ?? now;
      if (hasWish(keyOf(w.name, createdAt))) {
        counts.wishlist.skipped++;
        continue;
      }
      insertWish.run(
        ownerId,
        w.name,
        w.category,
        w.subcategory,
        w.price,
        w.url,
        w.notes,
        parseWishlistPriority(w.priority),
        parseCooldownDays(w.cooldownDays),
        createdAt,
        w.updatedAt ?? createdAt
      );
      counts.wishlist.added++;
    }

    const hasDecision = held(
      `SELECT outcome AS a, name AS b, decided_at AS c, COUNT(*) AS n FROM wishlist_decisions
       WHERE owner_id = ? GROUP BY outcome, name, decided_at`,
      3
    );
    const insertDecision = d.prepare(
      `INSERT INTO wishlist_decisions (owner_id, outcome, name, category, subcategory, price, paid_price,
         cooldown_days, days_waited, item_id, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const row of [...data.decisions].reverse()) {
      const decidedAt = row.decidedAt ?? now;
      if (hasDecision(keyOf(row.outcome, row.name, decidedAt))) {
        counts.decisions.skipped++;
        continue;
      }
      insertDecision.run(
        ownerId,
        row.outcome,
        row.name,
        row.category,
        row.subcategory,
        row.price,
        row.paidPrice,
        row.cooldownDays,
        row.daysWaited,
        row.sourceItemId === null ? null : newIds.get(row.sourceItemId) ?? null,
        decidedAt
      );
      counts.decisions.added++;
    }

    // Above the Free limit too: a downgrade never deletes data.
    const insertCategory = d.prepare(
      "INSERT OR IGNORE INTO user_categories (user_id, category, subcategory) VALUES (?, ?, ?)"
    );
    for (const c of data.categories) {
      const res = insertCategory.run(ownerId, c.category, c.subcategory);
      if (Number(res.changes) > 0) counts.categories.added++;
      else counts.categories.skipped++;
    }

    // An icon chosen since the export stays.
    const insertIcon = d.prepare(
      "INSERT OR IGNORE INTO category_icons (user_id, category, subcategory, preset) VALUES (?, ?, ?, ?)"
    );
    for (const icon of data.categoryIcons) insertIcon.run(ownerId, icon.category, icon.subcategory, icon.preset);
  });

  scheduleAutoBackup();
  return counts;
}
