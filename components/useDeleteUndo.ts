"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useUndoToast } from "@/components/UndoToast";

/** After a delete: a 10-second toast that puts the items back. */
export function useDeleteUndo() {
  const { showUndoToast } = useUndoToast();
  const router = useRouter();

  return useCallback(
    (ids: number[], name?: string) => {
      const label = ids.length === 1 ? (name ? `“${name}”` : "1 item") : `${ids.length} items`;
      const offer = (message: string) =>
        showUndoToast({
          message,
          durationMs: 10_000,
          onUndo: async () => {
            const res = await fetch("/api/items/deleted", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ itemIds: ids }),
            }).catch(() => null);
            // The toast closes when this returns, so offer again afterwards.
            if (!res?.ok) return void setTimeout(() => offer("Could not undo. Try again."), 0);
            // Re-renders whichever page is open now; lists reset from the new data.
            router.refresh();
          },
        });
      offer(`Deleted ${label}`);
    },
    [showUndoToast, router]
  );
}
