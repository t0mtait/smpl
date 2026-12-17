"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import type { AvoidedWishlistItem } from "@/lib/db/types";

export default function WishlistAvoidedModal({
  open,
  onClose,
  onTotals,
}: {
  open: boolean;
  onClose: () => void;
  onTotals: (t: { total: number; count: number }) => void;
}) {
  const [rows, setRows] = useState<AvoidedWishlistItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows(null);
    setError(null);
    fetch("/api/wishlist/avoided")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setRows(d.items ?? []))
      .catch(() => setError("Couldn't load history."));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;

  const remove = async (id: number) => {
    const res = await fetch(`/api/wishlist/avoided/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Couldn't remove entry.");
      return;
    }
    const d = await res.json().catch(() => ({}));
    setRows((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    if (d.avoided) onTotals(d.avoided);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Money not spent"
      onClick={onClose}
    >
      <div className="card w-full max-w-md max-h-[80vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="display text-lg">Money not spent</h2>
          <button type="button" className="btn-secondary text-xs py-1 px-2" onClick={onClose}>
            Close
          </button>
        </div>
        {error && <p className="mb-2 text-xs text-danger">{error}</p>}
        {rows === null && !error && <p className="text-sm text-muted">Loading…</p>}
        {rows && rows.length === 0 && <p className="text-sm text-muted">Nothing skipped yet.</p>}
        <ul className="divide-y divide-line-soft">
          {rows?.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate">{r.name}</span>
              <span className="flex items-center gap-3 shrink-0">
                <span className="tabular text-muted">{r.price === null ? "—" : formatMoney(r.price)}</span>
                <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => remove(r.id)}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
