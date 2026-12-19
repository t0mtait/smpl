"use client";

import type { Item } from "@/lib/db";
import { formatMoney, getItemStatusInfo } from "@/lib/format";
import { CategoryTag, ItemPhoto } from "@/components/ui";
import { IconCopy, IconFlame, IconTrash } from "@/components/icons";

/**
 * The usage indicator dot — the same three tones the table uses.
 */
export function UsageDot({ statusKey, label }: { statusKey: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className={`h-3 w-3 rounded-full ${
        statusKey === "heavy_use"
          ? "bg-accent-mark"
          : statusKey === "rare_use"
          ? "bg-clay-mark"
          : "bg-warn-mark"
      }`}
    />
  );
}

/**
 * The per-item actions, shared by the desktop table and the mobile card so
 * both views offer exactly the same thing.
 */
export function ItemQuickActions({
  onDuplicate,
  onMoveToPurgatory,
  onDelete,
  duplicateBusy = false,
  className = "",
}: {
  onDuplicate: () => void;
  onMoveToPurgatory: () => void;
  onDelete: () => void;
  duplicateBusy?: boolean;
  className?: string;
}) {
  return (
    <div className={`inline-flex items-center justify-end gap-1 ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDuplicate();
        }}
        title="Duplicate item"
        disabled={duplicateBusy}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-info transition-colors hover:bg-info-soft disabled:opacity-50"
      >
        <IconCopy width={16} height={16} />
        <span className="sr-only">Duplicate item</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onMoveToPurgatory();
        }}
        title="Move to Purgatory"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-clay transition-colors hover:bg-clay-soft"
      >
        <IconFlame width={16} height={16} />
        <span className="sr-only">Move to Purgatory</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        title="Delete item permanently"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger transition-colors hover:bg-danger-soft"
      >
        <IconTrash width={16} height={16} />
        <span className="sr-only">Delete item permanently</span>
      </button>
    </div>
  );
}

/**
 * The Inventory card list for small screens. Same data, same actions as the
 * table — just stacked instead of tabulated.
 */
export function ItemsMobileList({
  items,
  selectedIds,
  onToggleSelect,
  onOpen,
  onDuplicate,
  onMoveToPurgatory,
  onDelete,
  duplicateBusy = false,
}: {
  items: Item[];
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpen: (item: Item) => void;
  onDuplicate: (id: number) => void;
  onMoveToPurgatory: (id: number) => void;
  onDelete: (item: Item) => void;
  duplicateBusy?: boolean;
}) {
  if (items.length === 0) return null;

  return (
    <div className="sm:hidden divide-y divide-line-soft">
      {items.map((item) => {
        const statusInfo = getItemStatusInfo(item);
        const meta = [item.brand, item.location].filter(Boolean).join(" · ");
        return (
          <div key={item.id} className="flex items-start gap-3 px-3 py-3">
            <input
              type="checkbox"
              aria-label={`Select ${item.name}`}
              checked={selectedIds.has(item.id)}
              onChange={() => onToggleSelect(item.id)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-line text-brand focus:ring-accent cursor-pointer"
            />

            <button
              type="button"
              onClick={() => onOpen(item)}
              title="Open item"
              aria-label={`Open ${item.name}`}
              className="shrink-0 overflow-hidden rounded-md border border-line-soft bg-wash [&_.photo-empty]:h-full [&_.photo-empty]:w-full [&_svg]:h-4 [&_svg]:w-4"
            >
              <span className="block h-9 w-9">
                <ItemPhoto src={item.photoPath ? `/api/photos/${item.photoPath}` : null} alt="" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate font-medium text-ink">{item.name}</span>
                  {meta ? (
                    <span className="block truncate text-[11px] text-muted">{meta}</span>
                  ) : null}
                </button>
                <div className="shrink-0 text-right">
                  <span className="block tabular text-[13px] font-medium text-ink">
                    {formatMoney(item.currentValue)}
                  </span>
                  {item.currentValue === null && item.purchasePrice !== null ? (
                    <span className="block tabular text-[11px] text-muted">
                      Paid {formatMoney(item.purchasePrice)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory />
                <span className="inline-flex items-center" title={statusInfo.label}>
                  <UsageDot statusKey={statusInfo.key} label={statusInfo.label} />
                </span>
              </div>
            </div>

            <ItemQuickActions
              onDuplicate={() => onDuplicate(item.id)}
              onMoveToPurgatory={() => onMoveToPurgatory(item.id)}
              onDelete={() => onDelete(item)}
              duplicateBusy={duplicateBusy}
              className="flex-col items-center"
            />
          </div>
        );
      })}
    </div>
  );
}
