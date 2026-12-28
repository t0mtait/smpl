"use client";

import type { Item } from "@/lib/db";
import { requestAutoPhoto } from "@/lib/auto-photo-client";
import type { Change } from "@/lib/optimistic";
import { sendJson, type SaveResult } from "@/lib/save-client";
import { useDeleteUndo } from "@/components/useDeleteUndo";
import { useOptimisticList } from "@/components/useOptimisticList";
import { useUndoToast } from "@/components/UndoToast";

export type BulkAction = "purgatory" | "restore" | "offload" | "delete" | "category";

const NOTHING_TO_UNDO: SaveResult = { ok: true, data: {} };

/**
 * Every change a list page can make to its items. Each one shows at once and
 * saves in the background. `belongs` says which items this page lists.
 */
export function useItemActions(
  initial: Item[],
  belongs: (item: Item) => boolean,
  onError: (message: string) => void
) {
  const { rows, write, commit } = useOptimisticList<Item>(initial, "item", onError);
  const { showUndoToast } = useUndoToast();
  const offerDeleteUndo = useDeleteUndo();

  const merge = (item: Item) => commit({ kind: "patch", ids: [item.id], patch: item });

  const leave = (ids: number[], send: () => Promise<SaveResult>) =>
    write({ change: { kind: "remove", ids }, send, saved: () => [] });

  /** A move with an Undo that also works while the move is still saving. */
  const move = (item: Item, message: string, send: () => Promise<SaveResult>, undo: () => Promise<SaveResult>) => {
    const moving = leave([item.id], send);
    const dismiss = showUndoToast({
      message,
      onUndo: () => {
        void write({
          change: { kind: "insert", items: [item] },
          send: async () => ((await moving).ok ? undo() : NOTHING_TO_UNDO),
        });
      },
    });
    void moving.then((result) => result.ok || dismiss());
  };

  const removeWithUndo = (items: Item[], send: () => Promise<SaveResult>) => {
    const ids = items.map((item) => item.id);
    const deleting = leave(ids, send);
    const dismiss = offerDeleteUndo(ids, items.length === 1 ? items[0].name : undefined, (putBack) =>
      write({
        change: { kind: "insert", items },
        send: async () => ((await deleting).ok ? putBack() : NOTHING_TO_UNDO),
        failed: () => {}, // the toast offers to try again
      })
    );
    void deleting.then((result) => {
      if (!result.ok || result.data.alreadyGone) dismiss();
    });
    return deleting;
  };

  return {
    items: rows,
    merge,
    report: onError,

    /** A new item from the server, if it belongs on this page. */
    add: (item: Item) => commit(belongs(item) ? { kind: "insert", items: [item] } : { kind: "remove", ids: [item.id] }),

    save: async (
      id: number,
      patch: Partial<Item>,
      { findPhoto = false, failed }: { findPhoto?: boolean; failed?: (error: string) => void } = {}
    ) => {
      const result = await write({
        change: { kind: "patch", ids: [id], patch },
        send: () => sendJson("PATCH", `/api/items/${id}`, patch, "Failed to save changes."),
        failed,
      });
      if (!result.ok || !findPhoto) return;
      const updated = await requestAutoPhoto(id);
      if (updated) merge(updated);
    },

    toPurgatory: (item: Item) => {
      const url = `/api/items/${item.id}/purgatory`;
      move(
        item,
        `Moved “${item.name}” to Purgatory`,
        () => sendJson("POST", url, undefined, "Failed to move item to Purgatory."),
        () => sendJson("DELETE", url, undefined, "Could not undo the move.")
      );
    },

    /** Back to the inventory, from Purgatory or from Offloaded. */
    restore: (item: Item) => {
      const failure = "Failed to restore item.";
      if (item.status !== "purgatory") {
        void leave([item.id], () => sendJson("PUT", `/api/items/${item.id}`, undefined, failure));
        return;
      }
      move(
        item,
        `Restored “${item.name}” to inventory`,
        () => sendJson("DELETE", `/api/items/${item.id}/purgatory`, undefined, failure),
        () =>
          sendJson(
            "PATCH",
            `/api/items/${item.id}`,
            { status: "purgatory", purgatoryDate: item.purgatoryDate },
            "Could not undo the restore."
          )
      );
    },

    offload: (item: Item, details: Record<string, unknown>) =>
      void leave([item.id], () =>
        sendJson("POST", `/api/items/${item.id}/offload`, details, "Failed to offload item.")
      ),

    remove: (item: Item) =>
      void removeWithUndo([item], async () => {
        const result = await sendJson("DELETE", `/api/items/${item.id}`, undefined, "Failed to delete item.");
        // Deleted on another device: gone is what was asked for, but there is nothing to undo.
        return !result.ok && result.status === 404 ? { ok: true, data: { alreadyGone: true } } : result;
      }),

    /** Resolves to whether it was saved. */
    bulk: async (action: BulkAction, ids: number[], category?: string): Promise<boolean> => {
      const send = () =>
        sendJson("POST", "/api/items/bulk", { action, itemIds: ids, ...(category ? { category } : {}) }, "Bulk action failed.");
      if (action === "delete") {
        return (await removeWithUndo(rows.filter((item) => ids.includes(item.id)), send)).ok;
      }
      const change: Change<Item> =
        action === "category"
          ? { kind: "patch", ids, patch: { category, subcategory: "" } }
          : { kind: "remove", ids };
      return (await write({ change, send })).ok;
    },
  };
}

export type ItemActions = ReturnType<typeof useItemActions>;
