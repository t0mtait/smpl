"use client";

import type { Item } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { CategoryTag } from "@/components/ui";
import { PhoneRow, RowMoney } from "@/components/phone";
import { isRepeatClick } from "@/components/table/isRepeatClick";
import { IconChevronRight, IconFlame, IconTrash } from "@/components/icons";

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
 * The per-item actions, in the desktop table.
 */
export function ItemQuickActions({
  onMoveToPurgatory,
  onDelete,
  className = "",
}: {
  onMoveToPurgatory: () => void;
  onDelete: () => void;
  className?: string;
}) {
  return (
    <div className={`inline-flex items-center justify-end gap-1 ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!isRepeatClick(e)) onMoveToPurgatory();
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
        title="Delete item"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger transition-colors hover:bg-danger-soft"
      >
        <IconTrash width={16} height={16} />
        <span className="sr-only">Delete item</span>
      </button>
    </div>
  );
}

/** The Inventory list on phones: the iPhone app's rows. The row's actions are in its editor. */
export function ItemsMobileList({
  items,
  selectedIds,
  onToggleSelect,
  onOpen,
}: {
  items: Item[];
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpen: (item: Item) => void;
}) {
  if (items.length === 0) return null;

  return (
    <ul className="divide-y divide-line-soft sm:hidden">
      {items.map((item) => {
        const meta = [item.brand, item.location].filter(Boolean).join(" · ");
        return (
          <PhoneRow
            key={item.id}
            name={item.name}
            photoPath={item.photoPath}
            selected={selectedIds.has(item.id)}
            selecting={selectedIds.size > 0}
            onToggle={() => onToggleSelect(item.id)}
            onOpen={() => onOpen(item)}
            aside={
              <>
                <RowMoney unknown={item.currentValue === null}>{formatMoney(item.currentValue)}</RowMoney>
                {item.currentValue === null && item.purchasePrice !== null ? (
                  <span className="tabular text-xs text-muted">Paid {formatMoney(item.purchasePrice)}</span>
                ) : null}
                <IconChevronRight width={14} height={14} className="text-muted" />
              </>
            }
          >
            {meta ? <p className="truncate text-xs text-muted">{meta}</p> : null}
            <CategoryTag category={item.category} subcategory={item.subcategory} />
          </PhoneRow>
        );
      })}
    </ul>
  );
}
