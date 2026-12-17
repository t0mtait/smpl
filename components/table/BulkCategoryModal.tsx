"use client";

import { useEffect, useState } from "react";
import { CATEGORIES, formatCategory } from "@/lib/format";

/** The "change category for N selected" dialog used by every table. */
export function BulkCategoryModal({
  open,
  count,
  categories,
  busy,
  onApply,
  onCancel,
}: {
  open: boolean;
  count: number;
  categories?: string[];
  busy: boolean;
  onApply: (category: string) => void;
  onCancel: () => void;
}) {
  const choices = categories && categories.length > 0 ? categories : CATEGORIES;
  const [category, setCategory] = useState<string>(choices[0] ?? "misc");

  useEffect(() => {
    if (open) setCategory((c) => (choices.includes(c) ? c : choices[0] ?? "misc"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-cat-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="card w-full max-w-sm border border-line bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="bulk-cat-title" className="display text-lg">
          Change Category
        </h3>
        <p className="mt-1 text-xs text-muted">
          Select a new category for the {count} selected item{count === 1 ? "" : "s"}.
        </p>
        <div className="mt-4">
          <label className="label" htmlFor="bulk-cat-select">
            New Category
          </label>
          <select
            id="bulk-cat-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="input text-sm"
          >
            {choices.map((c) => (
              <option key={c} value={c}>
                {formatCategory(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="btn border border-line text-xs">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => onApply(category)} className="btn-primary text-xs">
            {busy ? "Updating…" : "Apply Category"}
          </button>
        </div>
      </div>
    </div>
  );
}
