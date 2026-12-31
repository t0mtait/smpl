"use client";

import { type FormEvent, type RefObject } from "react";
import { PriorityRing } from "@/components/ui";
import { PhotoField } from "@/components/PhotoField";
import { useImagePaste } from "@/components/useImagePaste";
import { handleFormQuickSave } from "@/lib/keyboard";

/**
 * The form for a new wish, shown under the toolbar.
 *
 * Purely presentational: the parent owns the field state and the submit
 * handler, so nothing here fetches on its own.
 */

export interface WishlistAddDetails {
  category: string;
  subcategory: string;
  url: string;
  notes: string;
  priority: number;
  cooldownDays: string;
}

export default function WishlistAddForm({
  currencySymbol,
  name,
  price,
  onNameChange,
  onPriceChange,
  photoPreview,
  onPhoto,
  pasteEnabled,
  onSubmit,
  onCancel,
  busy,
  error,
  onError,
  details,
  onDetailsChange,
  categoryNames,
  subOptions,
  nameInputRef,
}: {
  currencySymbol: string;
  name: string;
  price: string;
  onNameChange: (value: string) => void;
  onPriceChange: (value: string) => void;
  /** The chosen photo, shown before it is uploaded. */
  photoPreview: string | null;
  onPhoto: (file: File | null) => void;
  /** False while a dialog that takes pasted images is open. */
  pasteEnabled: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  busy: boolean;
  error: string | null;
  onError: (message: string) => void;
  details: WishlistAddDetails;
  onDetailsChange: (patch: Partial<WishlistAddDetails>) => void;
  categoryNames: string[];
  subOptions: (category: string, current?: string | null) => string[];
  nameInputRef?: RefObject<HTMLInputElement | null>;
}) {
  useImagePaste(!busy && pasteEnabled, onPhoto);

  return (
    // On phones, a sheet over the page. From sm, a card in it.
    <div className="max-sm:fixed max-sm:inset-0 max-sm:z-50 max-sm:!m-0 max-sm:flex max-sm:bg-black/40">
    <form
      aria-label="Add to wishlist"
      onSubmit={onSubmit}
      onKeyDown={handleFormQuickSave}
      className="card sheet animate-rise space-y-4 border-line-soft p-5 max-sm:w-full max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:border-0 max-sm:px-4 max-sm:pt-0 max-sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
    >
      <div className="sticky top-0 z-10 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center bg-paper px-4 sm:hidden">
        <button type="button" onClick={onCancel} className="h-14 justify-self-start text-[15px] text-accent">
          Cancel
        </button>
        <h2 className="display text-lg">Wait on it</h2>
      </div>

      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <PhotoField
          src={photoPreview}
          alt={name}
          busy={busy}
          onFile={onPhoto}
          onRemove={() => onPhoto(null)}
          onError={onError}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="add-name">
              Item name *
            </label>
            <input
              ref={nameInputRef}
              id="add-name"
              className="input"
              required
              maxLength={200}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="add-price">
              Price ({currencySymbol})
            </label>
            <input
              id="add-price"
              type="number"
              min="0"
              step="0.01"
              className="input"
              value={price}
              onChange={(e) => onPriceChange(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="add-cat">
              Category
            </label>
            <input
              id="add-cat"
              list="category-suggestions"
              className="input"
              placeholder="misc"
              value={details.category}
              onChange={(e) => onDetailsChange({ category: e.target.value, subcategory: "" })}
            />
            <datalist id="category-suggestions">
              {categoryNames.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="label" htmlFor="add-subcat">
              Subcategory <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="add-subcat"
              list="subcategory-suggestions"
              className="input"
              placeholder="e.g. accessories"
              value={details.subcategory}
              onChange={(e) => onDetailsChange({ subcategory: e.target.value })}
            />
            <datalist id="subcategory-suggestions">
              {subOptions(details.category).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="label" htmlFor="add-cooldown">
              Cooldown (days)
            </label>
            <input
              id="add-cooldown"
              type="number"
              min="1"
              max="3650"
              value={details.cooldownDays}
              onChange={(e) => onDetailsChange({ cooldownDays: e.target.value })}
              className="input w-28 tabular"
            />
            <p className="text-xs text-muted mt-1">Default is 30 days.</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="label mb-0" htmlFor="add-priority">
                Priority
              </label>
              <span className="text-xs font-semibold tabular text-muted">{details.priority}</span>
            </div>
            <div className="flex items-center gap-3">
              <PriorityRing priority={details.priority} size={38} stroke={3.5} />
              <input
                id="add-priority"
                type="range"
                min="0"
                max="100"
                value={details.priority}
                onChange={(e) => onDetailsChange({ priority: Number(e.target.value) })}
                className="flex-1 min-w-0 accent-brand h-2 bg-wash rounded-lg cursor-pointer"
              />
              <input
                type="number"
                min="0"
                max="100"
                value={details.priority}
                onChange={(e) => {
                  const val =
                    e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value)));
                  onDetailsChange({ priority: val });
                }}
                className="input w-16 shrink-0 py-1 px-2 text-center text-sm font-semibold tabular"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="add-url">
            Store / Shopping Link <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="add-url"
            type="url"
            className="input"
            placeholder="https://..."
            value={details.url}
            onChange={(e) => onDetailsChange({ url: e.target.value })}
          />
        </div>

        <div>
          <label className="label" htmlFor="add-notes">
            Notes / Why do you want this? <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="add-notes"
            rows={2}
            className="input"
            placeholder="What problem does this solve? Does it replace something else?"
            value={details.notes}
            onChange={(e) => onDetailsChange({ notes: e.target.value })}
          />
        </div>
      </fieldset>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3 pt-1">
        <button type="button" onClick={onCancel} className="btn border border-line-strong max-sm:hidden">
          Cancel
        </button>
        <button type="submit" disabled={busy} className="btn-primary max-sm:w-full" title="Save to wishlist (⌘+Enter / Ctrl+Enter)">
          {busy ? "Adding…" : "Save to wishlist"}
          <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
            ⌘↵
          </kbd>
        </button>
      </div>
    </form>
    </div>
  );
}
