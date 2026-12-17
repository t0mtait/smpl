"use client";

import { useCallback, useState } from "react";

/**
 * Row selection shared by the Inventory, Purgatory, Offloaded and Wishlist
 * tables. Selection is by id so it survives sorting and filtering.
 */
export function useBulkSelection(pageIds: number[]) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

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

  const removeId = useCallback((id: number) => {
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  return { selectedIds, setSelectedIds, toggleOne, toggleAllPage, allPageSelected, clear, removeId };
}
