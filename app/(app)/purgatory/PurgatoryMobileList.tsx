"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { ComponentType, SVGProps } from "react";
import type { Item } from "@/lib/db";
import { daysSinceDateIn } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { CategoryTag } from "@/components/ui";
import { PhoneRow, RowButton, RowMoney } from "@/components/phone";
import { isRepeatClick } from "@/components/table/isRepeatClick";
import { IconCheck, IconTrash, IconUndo } from "@/components/icons";
import DaysRing, { PURGATORY_LIMIT_DAYS } from "./DaysRing";

type RowAction = {
  key: string;
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: string;
  run: () => void;
};

/**
 * The per-item actions, in the desktop table.
 */
export function PurgatoryRowActions({
  onRestore,
  onOffload,
  onDelete,
}: {
  onRestore: () => void;
  onOffload: () => void;
  onDelete: () => void;
}) {
  const actions: RowAction[] = [
    { key: "restore", title: "Restore back to inventory", Icon: IconUndo, tone: "text-accent hover:bg-accent-soft", run: onRestore },
    { key: "offload", title: "Offload item", Icon: IconCheck, tone: "text-clay hover:bg-clay-soft", run: onOffload },
    { key: "delete", title: "Delete item", Icon: IconTrash, tone: "text-danger hover:bg-danger-soft", run: onDelete },
  ];
  return (
    <div className="inline-flex items-center justify-end gap-1">
      {actions.map(({ key, title, Icon, tone, run }) => (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!isRepeatClick(e)) run();
          }}
          title={title}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${tone}`}
        >
          <Icon width={16} height={16} />
          <span className="sr-only">{title}</span>
        </button>
      ))}
    </div>
  );
}

/** The Purgatory list on phones: the iPhone app's rows. Delete is in the row's editor. */
export default function PurgatoryMobileList({
  items,
  selectedIds,
  onToggle,
  onOpen,
  onRestore,
  onOffload,
}: {
  items: Item[];
  selectedIds: Set<number>;
  onToggle: (id: number) => void;
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onOffload: (item: Item) => void;
}) {
  const tz = useTimezone();
  if (items.length === 0) return null;

  return (
    <ul className="divide-y divide-line-soft sm:hidden">
      {items.map((item) => {
        const days = daysSinceDateIn(item.purgatoryDate, tz);
        const left = days === null ? null : PURGATORY_LIMIT_DAYS - Math.max(0, days);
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
              <>
                <RowMoney unknown={item.currentValue === null}>{formatMoney(item.currentValue)}</RowMoney>
                <DaysRing days={days} />
              </>
            }
            actions={
              <>
                <RowButton tone="accent" onClick={() => onRestore(item)}>Keep</RowButton>
                <RowButton tone="clay" onClick={() => onOffload(item)}>Let go</RowButton>
              </>
            }
          >
            <CategoryTag category={item.category} subcategory={item.subcategory} />
            {left === null ? null : (
              <p className={`text-xs ${left <= 0 ? "text-clay" : "text-muted"}`}>
                {left <= 0 ? "Time to decide" : `${left}d left`}
              </p>
            )}
          </PhoneRow>
        );
      })}
    </ul>
  );
}
