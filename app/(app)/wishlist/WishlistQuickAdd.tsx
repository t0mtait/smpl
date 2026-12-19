"use client";

import { type FormEvent, type RefObject } from "react";
import { PriorityRing } from "@/components/ui";
import { handleFormQuickSave } from "@/lib/keyboard";

/**
 * The persistent one-line quick-add bar that sits at the top of the wishlist,
 * plus a collapsible "More details" panel for the fields that deserve a second
 * thought: store link, category, subcategory, notes, priority and cooldown
 * days.
 *
 * Purely presentational: the parent owns the field state and the submit
 * handler, so nothing here fetches on its own.
 */

export interface WishlistQuickAddDetails {
  category: string;
  subcategory: string;
  url: string;
  notes: string;
  priority: number;
  cooldownDays: string;
}

export default function WishlistQuickAdd({
  currencySymbol,
  name,
  price,
  onNameChange,
  onPriceChange,
  onSubmit,
  busy,
  error,
  expanded,
  onToggleExpanded,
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
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  error: string | null;
  expanded: boolean;
  onToggleExpanded: () => void;
  details: WishlistQuickAddDetails;
  onDetailsChange: (patch: Partial<WishlistQuickAddDetails>) => void;
  categoryNames: string[];
  subOptions: (category: string, current?: string | null) => string[];
  nameInputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <form onSubmit={onSubmit} onKeyDown={handleFormQuickSave} className="space-y-3">
      {/* ---------------- The one-line bar ---------------- */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={nameInputRef}
          className="input h-9 flex-1 min-w-[160px] text-sm"
          placeholder="Quick add: something you're thinking of buying…"
          aria-label="Quick add wishlist item"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          maxLength={200}
          required={expanded}
        />
        <input
          className="input h-9 w-28 text-sm"
          placeholder={`Price (${currencySymbol})`}
          aria-label="Price"
          inputMode="decimal"
          value={price}
          onChange={(e) => onPriceChange(e.target.value)}
        />
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-controls="wishlist-quick-add-details"
          className="btn h-9 text-xs whitespace-nowrap"
          title="Add a store link, category, notes, priority or cooldown"
        >
          {expanded ? "Hide details" : "More details"}
        </button>
        <button type="submit" className="btn-primary h-9 text-sm" disabled={busy || !name.trim()}>
          {busy ? "Adding…" : "Add"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger"
        >
          {error}
        </p>
      )}

      {/* ---------------- Collapsible "More details" ---------------- */}
      {expanded && (
        <div
          id="wishlist-quick-add-details"
          className="card animate-rise space-y-4 border-line-soft p-5"
        >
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

          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onToggleExpanded} className="btn border border-line">
              Hide details
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary"
              title="Save to wishlist (⌘+Enter / Ctrl+Enter)"
            >
              {busy ? "Adding…" : "Save to wishlist"}
              <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
                ⌘↵
              </kbd>
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
