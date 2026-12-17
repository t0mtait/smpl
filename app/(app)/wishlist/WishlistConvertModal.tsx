"use client";

import type { WishlistItem } from "@/lib/db";
import { handleFormQuickSave } from "@/lib/keyboard";

export default function WishlistConvertModal({
  item,
  currencySymbol,
  price,
  onPriceChange,
  error,
  busy,
  onSubmit,
  onCancel,
}: {
  item: WishlistItem;
  currencySymbol: string;
  price: string;
  onPriceChange: (v: string) => void;
  error: string | null;
  busy: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <form
        onSubmit={onSubmit}
        onKeyDown={handleFormQuickSave}
        className="card animate-rise w-full max-w-md space-y-4 p-6 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 className="display text-xl">Bought item</h2>
          <button type="button" onClick={onCancel} className="text-xs text-muted hover:text-ink">
            Cancel
          </button>
        </div>

        <p className="text-sm text-ink-soft">
          Moving <strong>{item.name}</strong> to your owned inventory.
        </p>

        {error && (
          <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">{error}</div>
        )}

        <div>
          <label className="label" htmlFor="convert-price">
            Actual purchase price ({currencySymbol})
          </label>
          <input
            id="convert-price"
            type="number"
            min="0"
            step="0.01"
            className="input"
            placeholder="What did you pay?"
            value={price}
            onChange={(e) => onPriceChange(e.target.value)}
            autoFocus
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="btn border border-line">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary" title="Confirm purchase (⌘+Enter / Ctrl+Enter)">
            {busy ? "Moving…" : "Confirm purchase"}
          </button>
        </div>
      </form>
    </div>
  );
}
