"use client";

import { useCallback } from "react";
import { sendJson, type SaveResult } from "@/lib/save-client";
import { useUndoToast } from "@/components/UndoToast";
import { useWrites } from "@/components/WritesProvider";

type PutBack = () => Promise<SaveResult>;

/**
 * After a delete: a 10-second toast that puts the items back. A list passes
 * `undo` to show them again at once. Returns a function that closes the toast.
 */
export function useDeleteUndo() {
  const { showUndoToast } = useUndoToast();
  const writes = useWrites();

  return useCallback(
    (ids: number[], name?: string, undo?: (putBack: PutBack) => Promise<SaveResult>) => {
      const label = ids.length === 1 ? (name ? `“${name}”` : "1 item") : `${ids.length} items`;
      const putBack: PutBack = () =>
        sendJson("POST", "/api/items/deleted", { itemIds: ids }, "Could not undo.");
      const offer = (message: string): (() => void) =>
        showUndoToast({
          message,
          durationMs: 10_000,
          onUndo: () => {
            const undoing = undo ? undo(putBack) : writes.add(ids.map((id) => `item:${id}`), putBack);
            void undoing.then((result) => {
              if (!result.ok) offer("Could not undo. Try again.");
            });
          },
        });
      return offer(`Deleted ${label}`);
    },
    [showUndoToast, writes]
  );
}
