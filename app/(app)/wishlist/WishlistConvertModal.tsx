"use client";

import type { WishlistItem } from "@/lib/db";
import { handleFormQuickSave } from "@/lib/keyboard";

export default function WishlistConvertModal({
  item,
  currencySymbol,
  price,
  onPriceChange,
  error,
  onSubmit,
  onCancel,
}: {
  item: WishlistItem;
  currencySymbol: string;
  price: string;
  onPriceChange: (v: string) => void;
  error: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <div className="dialog fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <form
        onSubmit={onSubmit}
        onKeyDown={handleFormQuickSave}
        className="card dialog-card animate-rise w-full max-w-md space-y-4 p-6 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 className="display text-xl">Add to inventory</h2>
          <button type="button" onClick={onCancel} className="text-xs text-muted hover:text-ink max-sm:hidden">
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

        <div className="dialog-actions flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="btn border border-line-strong">
            Cancel
          </button>
          <button type="submit" className="btn-primary" title="Add to inventory (⌘+Enter / Ctrl+Enter)">
            Add to inventory
          </button>
        </div>
      </form>
    </div>
  );
}
