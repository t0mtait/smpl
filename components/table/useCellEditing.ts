"use client";

import { useState } from "react";

export interface CellEditing {
  isEditing: (itemId: number, field: string) => boolean;
  start: (itemId: number, field: string) => void;
  cancel: () => void;
  save: (itemId: number, patch: Record<string, unknown>) => void;
}

/** The props every desktop table takes. */
export interface SharedTableProps<T, K> {
  items: T[]; // the current page only
  sort: { key: K; direction: "asc" | "desc" };
  onSort: (key: K) => void;
  selectedIds: Set<number>;
  allPageSelected: boolean;
  onToggleOne: (id: number) => void;
  onToggleAll: () => void;
  editing: CellEditing;
}

/** Owns which cell is open. `save` closes it first; the page keeps its error handling. */
export function useCellEditing(save: CellEditing["save"]): CellEditing {
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  return {
    isEditing: (itemId, field) => editingCell?.itemId === itemId && editingCell.field === field,
    start: (itemId, field) => setEditingCell({ itemId, field }),
    cancel: () => setEditingCell(null),
    save: (itemId, patch) => {
      setEditingCell(null);
      save(itemId, patch);
    },
  };
}
