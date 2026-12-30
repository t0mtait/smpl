"use client";

import { useEffect, useState } from "react";
import type { Item, WishlistItem } from "@/lib/db";
import type { Change } from "@/lib/optimistic";
import { sendJson, type SaveResult } from "@/lib/save-client";
import { useOptimisticList } from "@/components/useOptimisticList";
import { useUndoToast } from "@/components/UndoToast";

/** What the server needs to put a removed item back. */
type Removed = { item: WishlistItem };

export type WishlistBulkAction = "remove" | "convert" | "category";

/** Every change the Wishlist can make. Each one shows at once and saves in the background. */
export function useWishlistActions(
  initial: WishlistItem[],
  onError: (message: string) => void
) {
  const { rows, report, write, commit } = useOptimisticList<WishlistItem>(initial, "wish", onError);
  const { showUndoToast } = useUndoToast();

  const takeOff = (items: WishlistItem[], send: () => Promise<SaveResult>, removed: (data: any) => Removed[]) => {
    const ids = items.map((item) => item.id);
    const removing = write({ change: { kind: "remove", ids }, send, saved: () => [] });

    const what = items.length === 1 ? `“${items[0].name}”` : `${items.length} items`;

    const putBack = async (): Promise<SaveResult> => {
      const result = await removing;
      if (!result.ok) return { ok: true, data: { restored: [] } };
      const restored: WishlistItem[] = [];
      for (const entry of removed(result.data)) {
        const r = await sendJson("POST", "/api/wishlist/restore", entry, "Couldn't restore every item.");
        if (!r.ok) return r;
        restored.push(r.data.item);
      }
      return { ok: true, data: { restored } };
    };

    const dismiss = showUndoToast({
      message: `Removed ${what}`,
      onUndo: () => {
        void write({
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
      },
    });
    void removing.then((result) => result.ok || dismiss());
    return removing;
  };

  return {
    items: rows,
    report,
    add: (item: WishlistItem) => commit({ kind: "insert", items: [item] }),
    /** Show the server's copy after a change it has already made. */
    merge: (item: WishlistItem) => commit({ kind: "patch", ids: [item.id], patch: item }),

    save: (id: number, patch: Partial<WishlistItem>, failed?: (error: string) => void) =>
      void write({
        change: { kind: "patch", ids: [id], patch },
        send: () => sendJson("PATCH", `/api/wishlist/${id}`, patch, "Failed to save changes."),
        failed,
      }),

    remove: (item: WishlistItem) =>
      void takeOff(
        [item],
        () =>
          sendJson("DELETE", `/api/wishlist/${item.id}`, undefined, "Failed to remove item."),
        // The server's copy: the row on the page may be older than its photo.
        (data) => [{ item: data.deletedItem ?? item }]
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
      if (action === "remove") {
        const items = rows.filter((item) => ids.includes(item.id));
        return (await takeOff(items, send, (data) => data.removed ?? [])).ok;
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
