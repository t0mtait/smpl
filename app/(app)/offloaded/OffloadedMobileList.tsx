"use client";

import type { Item } from "@/lib/db";
import { formatMoney, formatQuarter, STATUS_LABELS } from "@/lib/format";
import { PhoneRow, RowMoney } from "@/components/phone";

export interface OffloadedMobileListProps {
  /** The rows of the current page. */
  items: Item[];
  selectedIds: Set<number>;
  saleAmounts: Record<number, number>;
  onToggle: (id: number) => void;
  onOpen: (item: Item) => void;
}

/** The offloaded list on phones: the iPhone app's rows. Restore and delete are in the row's editor. */
export function OffloadedMobileList({ items, selectedIds, saleAmounts, onToggle, onOpen }: OffloadedMobileListProps) {
  if (items.length === 0) return null;

  return (
    <ul className="divide-y divide-line-soft sm:hidden">
      {items.map((item) => {
        // Only a sale has an amount. One that was never recorded is a dash, not $0.
        const amount = saleAmounts[item.id] ?? null;
        return (
          <PhoneRow
            key={item.id}
            name={item.name}
            photoPath={item.photoPath}
            selected={selectedIds.has(item.id)}
            selecting={selectedIds.size > 0}
            onToggle={() => onToggle(item.id)}
            onOpen={() => onOpen(item)}
            aside={
              item.status === "sold" ? <RowMoney unknown={amount === null}>{formatMoney(amount)}</RowMoney> : null
            }
          >
            <p className="text-xs text-muted">
              {STATUS_LABELS[item.status] ?? "Offloaded"}
              {item.offloadedDate ? ` · ${formatQuarter(item.offloadedDate)}` : ""}
            </p>
          </PhoneRow>
        );
      })}
    </ul>
  );
}
