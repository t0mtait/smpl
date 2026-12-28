"use client";

import { useCallback, useMemo, useState } from "react";

/**
 * Row selection shared by the Inventory, Purgatory, Offloaded and Wishlist
 * tables. Selection is by id so it survives sorting and filtering. A row that
 * leaves the list is no longer selected.
 */
export function useBulkSelection(pageIds: number[], rows: { id: number }[]) {
  const [chosenIds, setSelectedIds] = useState<Set<number>>(new Set());
  const selectedIds = useMemo(
    () => new Set(rows.filter((row) => chosenIds.has(row.id)).map((row) => row.id)),
    [rows, chosenIds]
  );

  const toggleOne = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));

  const toggleAllPage = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const everySelected = pageIds.length > 0 && pageIds.every((id) => prev.has(id));
      for (const id of pageIds) {
        if (everySelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, [pageIds]);

  const clear = useCallback(() => setSelectedIds(new Set()), []);

  return { selectedIds, setSelectedIds, toggleOne, toggleAllPage, allPageSelected, clear };
}
