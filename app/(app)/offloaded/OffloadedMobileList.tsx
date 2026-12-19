"use client";

import type { Item } from "@/lib/db";
import { formatMoney, getItemStatusInfo } from "@/lib/format";
import { CategoryTag, ItemPhoto, StatusTag } from "@/components/ui";
import { IconTrash, IconUndo } from "@/components/icons";

export interface OffloadedMobileListProps {
  /** The rows of the current page. */
  items: Item[];
  selectedIds: Set<number>;
  saleAmounts: Record<number, number>;
  /** The item whose row action is currently running. */
  busyId: number | null;
  onToggle: (id: number) => void;
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onDelete: (item: Item) => void;
}

/**
 * The offloaded list on small screens: one calm card per item instead of a
 * table squeezed into 380px. Same actions as the table — select, open the
 * editor, restore, delete.
 */
export function OffloadedMobileList({
  items,
  selectedIds,
  saleAmounts,
  busyId,
  onToggle,
  onOpen,
  onRestore,
  onDelete,
}: OffloadedMobileListProps) {
  if (items.length === 0) return null;

  return (
    <ul className="sm:hidden divide-y divide-line-soft">
      {items.map((item) => {
        const statusInfo = getItemStatusInfo(item);
        const sold = item.status === "sold";
        const money = sold ? saleAmounts[item.id] ?? null : item.purchasePrice ?? null;
        const meta = [item.brand, item.location].filter(Boolean).join(" · ");

        return (
          <li key={item.id} className="flex items-start gap-3 px-4 py-3">
            <input
              type="checkbox"
              aria-label={`Select ${item.name}`}
              checked={selectedIds.has(item.id)}
              onChange={() => onToggle(item.id)}
              className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-line text-brand focus:ring-accent"
            />

            <button
              type="button"
              onClick={() => onOpen(item)}
              aria-label={`Open ${item.name}`}
              title="Open item editor"
              className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line-soft bg-wash [&_.photo-empty]:h-full [&_.photo-empty]:w-full [&_svg]:h-5 [&_svg]:w-5"
            >
              <ItemPhoto
                src={item.photoPath ? `/api/photos/${item.photoPath}` : null}
                alt={item.name}
              />
            </button>

            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="block max-w-full truncate text-left text-sm font-medium text-ink transition-colors hover:text-accent"
              >
                {item.name}
              </button>
              <p className="mt-0.5 truncate text-xs text-muted">{meta || "—"}</p>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory />
                <StatusTag status={statusInfo} />
              </div>

              <p className="mt-1.5 text-xs text-ink-soft">
                {money === null ? (
                  <span className="text-muted/60">Value not recorded</span>
                ) : (
                  <>
                    {sold ? "Returned" : "Paid"}{" "}
                    <span className="tabular font-medium text-ink">{formatMoney(money)}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <button
                type="button"
                onClick={() => onRestore(item)}
                disabled={busyId === item.id}
                className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[12px]"
                title="Restore back to inventory"
              >
                <IconUndo width={13} height={13} />
                <span className="sm:hidden">Restore</span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(item)}
                disabled={busyId === item.id}
                className="btn inline-flex items-center gap-1 border border-line px-2.5 py-1 text-[12px] text-muted transition-colors hover:border-danger hover:bg-danger-soft hover:text-danger"
                title="Delete item permanently"
              >
                <IconTrash width={13} height={13} />
                <span className="sr-only">Delete item permanently</span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
