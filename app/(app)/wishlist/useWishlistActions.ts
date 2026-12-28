"use client";

import { useEffect, useState } from "react";
import type { Item, WishlistItem } from "@/lib/db";
import type { Change } from "@/lib/optimistic";
import { sendJson, type SaveResult } from "@/lib/save-client";
import { formatShareMoney } from "@/lib/share-types";
import { useOptimisticList } from "@/components/useOptimisticList";
import { useUndoToast } from "@/components/UndoToast";
import { useWrites } from "@/components/WritesProvider";

type Totals = { total: number; count: number };
/** What the server needs to put a removed item back. */
type Removed = { item: WishlistItem; avoidedId: number | null };

export type WishlistBulkAction = "skip" | "remove" | "convert" | "category";

/** Every change the Wishlist can make. Each one shows at once and saves in the background. */
export function useWishlistActions(
  initial: WishlistItem[],
  initialAvoided: Totals,
  currency: string | undefined,
  onError: (message: string) => void
) {
  const { rows, write, commit } = useOptimisticList<WishlistItem>(initial, "wish", onError);
  const writes = useWrites();
  const { showUndoToast } = useUndoToast();
  const [avoided, setAvoided] = useState(initialAvoided);
  /** Skips and undos the server has not confirmed yet. */
  const [unsaved, setUnsaved] = useState<Totals>({ total: 0, count: 0 });

  // As with the rows: totals loaded before a write finished are out of date.
  useEffect(() => {
    if (writes.settled()) setAvoided(initialAvoided);
  }, [initialAvoided, writes]);

  /** Runs `job` with the "not spent" total already changed by `items`. */
  const countWhile = async (items: WishlistItem[], sign: 1 | -1, job: Promise<SaveResult>) => {
    const total = sign * items.reduce((sum, item) => sum + (item.price ?? 0), 0);
    const count = sign * items.length;
    setUnsaved((u) => ({ total: u.total + total, count: u.count + count }));
    const result = await job;
    setUnsaved((u) => ({ total: u.total - total, count: u.count - count }));
    if (result.ok && result.data.avoided) setAvoided(result.data.avoided);
    return result;
  };

  /** `counted` adds the prices to money not spent; without it, this is for typos. */
  const takeOff = (items: WishlistItem[], counted: boolean, send: () => Promise<SaveResult>, removed: (data: any) => Removed[]) => {
    const ids = items.map((item) => item.id);
    const removing = write({ change: { kind: "remove", ids }, send, saved: () => [] });
    if (counted) void countWhile(items, 1, removing);

    const what = items.length === 1 ? `“${items[0].name}”` : `${items.length} items`;
    const total = items.reduce((sum, item) => sum + (item.price ?? 0), 0);

    const putBack = async (): Promise<SaveResult> => {
      const result = await removing;
      if (!result.ok) return { ok: true, data: { restored: [] } };
      const restored: WishlistItem[] = [];
      let avoidedNow: Totals | undefined;
      for (const entry of removed(result.data)) {
        const r = await sendJson("POST", "/api/wishlist/restore", entry, "Couldn't restore every item.");
        if (!r.ok) return r;
        restored.push(r.data.item);
        avoidedNow = r.data.avoided;
      }
      return { ok: true, data: { restored, avoided: avoidedNow } };
    };

    const dismiss = showUndoToast({
      message: counted ? `Skipped ${what} · +${formatShareMoney(total, currency)} not spent` : `Removed ${what}`,
      onUndo: () => {
        const undoing = write({
          change: { kind: "insert", items },
          send: putBack,
          // Restored items come back under new ids.
          saved: (data) => {
            const { restored } = data as { restored: WishlistItem[] };
            return restored.length === 0
              ? []
              : [{ kind: "remove", ids }, { kind: "insert", items: restored }];
          },
        });
        if (counted) void countWhile(items, -1, undoing);
      },
    });
    void removing.then((result) => result.ok || dismiss());
    return removing;
  };

  return {
    items: rows,
    avoided: { total: avoided.total + unsaved.total, count: avoided.count + unsaved.count },
    setAvoided,
    report: onError,
    add: (item: WishlistItem) => commit({ kind: "insert", items: [item] }),
    /** Show the server's copy after a change it has already made. */
    merge: (item: WishlistItem) => commit({ kind: "patch", ids: [item.id], patch: item }),

    save: (id: number, patch: Partial<WishlistItem>, failed?: (error: string) => void) =>
      void write({
        change: { kind: "patch", ids: [id], patch },
        send: () => sendJson("PATCH", `/api/wishlist/${id}`, patch, "Failed to save changes."),
        failed,
      }),

    skip: (item: WishlistItem, counted = true) =>
      void takeOff(
        [item],
        counted,
        () =>
          sendJson(
            "DELETE",
            `/api/wishlist/${item.id}${counted ? "" : "?avoided=false"}`,
            undefined,
            "Failed to remove item."
          ),
        // The server's copy: the row on the page may be older than its photo.
        (data) => [{ item: data.deletedItem ?? item, avoidedId: data.avoidedId ?? null }]
      ),

    /** Resolves to the new inventory item, or null if it failed. */
    convert: async (
      item: WishlistItem,
      purchasePrice: number | null,
      failed: (error: string) => void
    ): Promise<Item | null> => {
      const result = await write({
        change: { kind: "remove", ids: [item.id] },
        send: () =>
          sendJson("POST", `/api/wishlist/${item.id}/convert`, { purchasePrice }, "Failed to move item to inventory."),
        saved: () => [],
        failed,
      });
      return result.ok ? result.data.item : null;
    },

    /** Resolves to whether it was saved. */
    bulk: async (action: WishlistBulkAction, ids: number[], category?: string): Promise<boolean> => {
      const send = () =>
        sendJson("POST", "/api/wishlist/bulk", { action, itemIds: ids, ...(category ? { category } : {}) }, "Bulk action failed.");
      if (action === "skip" || action === "remove") {
        const items = rows.filter((item) => ids.includes(item.id));
        return (await takeOff(items, action === "skip", send, (data) => data.removed ?? [])).ok;
      }
      const change: Change<WishlistItem> =
        action === "category"
          ? { kind: "patch", ids, patch: { category, subcategory: "" } }
          : { kind: "remove", ids };
      return (await write({ change, send })).ok;
    },
  };
}

export type WishlistActions = ReturnType<typeof useWishlistActions>;
