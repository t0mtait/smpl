"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { ComponentType, SVGProps } from "react";
import type { Item } from "@/lib/db";
import { daysSinceDateIn } from "@/lib/dates";
import { FREQUENCY_LABELS, STATUS_STYLES, formatMoney } from "@/lib/format";
import { CategoryTag, ItemPhoto } from "@/components/ui";
import { IconCheck, IconTrash, IconUndo } from "@/components/icons";
import DaysRing from "./DaysRing";

type RowAction = {
  key: string;
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: string;
  run: () => void;
};

/**
 * The per-item actions, shared by the desktop table and the mobile card so
 * both views offer exactly the same thing.
 */
export function PurgatoryRowActions({
  busy,
  onRestore,
  onOffload,
  onDelete,
}: {
  busy: boolean;
  onRestore: () => void;
  onOffload: () => void;
  onDelete: () => void;
}) {
  const actions: RowAction[] = [
    { key: "restore", title: "Restore back to inventory", Icon: IconUndo, tone: "text-accent hover:bg-accent-soft", run: onRestore },
    { key: "offload", title: "Offload item", Icon: IconCheck, tone: "text-clay hover:bg-clay-soft", run: onOffload },
    { key: "delete", title: "Delete item permanently", Icon: IconTrash, tone: "text-danger hover:bg-danger-soft", run: onDelete },
  ];
  return (
    <div className="inline-flex items-center justify-end gap-1">
      {actions.map(({ key, title, Icon, tone, run }) => (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            run();
          }}
          title={title}
          disabled={busy}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${tone}`}
        >
          <Icon width={16} height={16} />
          <span className="sr-only">{title}</span>
        </button>
      ))}
    </div>
  );
}

/** How often the item is used, as a chip label + Warm Paper style. */
function usageInfo(item: Item): { key: string; label: string; style: string } {
  const freq = item.useFrequency || "monthly";
  const label = FREQUENCY_LABELS[freq] ?? FREQUENCY_LABELS.monthly;
  if (freq === "daily" || freq === "weekly") return { key: "heavy_use", label, style: STATUS_STYLES.heavy_use };
  if (freq === "rare" || freq === "never") return { key: "rare_use", label, style: STATUS_STYLES.rare_use };
  if (freq === "seasonal") return { key: "seasonal", label, style: "bg-wash text-muted" };
  if (freq === "unknown") return { key: "unknown", label, style: "bg-wash text-muted" };
  return { key: "occasional_use", label, style: STATUS_STYLES.occasional_use };
}

/**
 * The Purgatory card list for small screens. Same data and same actions as
 * the table — just stacked instead of tabulated.
 */
export default function PurgatoryMobileList({
  items,
  selectedIds,
  busyId,
  onToggle,
  onOpen,
  onRestore,
  onOffload,
  onDelete,
}: {
  items: Item[];
  selectedIds: Set<number>;
  busyId: number | null;
  onToggle: (id: number) => void;
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onOffload: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  const tz = useTimezone();
  if (items.length === 0) return null;

  return (
    <div className="sm:hidden divide-y divide-line-soft">
      {items.map((item) => {
        const usage = usageInfo(item);
        const meta = [item.brand, item.location].filter(Boolean).join(" · ");
        return (
          <div key={item.id} className="flex items-start gap-3 px-3 py-3">
            <input
              type="checkbox"
              aria-label={`Select ${item.name}`}
              checked={selectedIds.has(item.id)}
              onChange={() => onToggle(item.id)}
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
                <ItemPhoto src={item.photoPath ? `/api/photos/${item.photoPath}` : null} alt={item.name} />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate font-medium text-ink">{item.name}</span>
                  {meta ? <span className="block truncate text-[11px] text-muted">{meta}</span> : null}
                </button>
                <div className="shrink-0 text-right">
                  <span className="block tabular text-[13px] font-medium text-ink">{formatMoney(item.currentValue)}</span>
                  {item.currentValue === null && item.purchasePrice !== null ? (
                    <span className="block tabular text-[11px] text-muted">Paid {formatMoney(item.purchasePrice)}</span>
                  ) : null}
                  <DaysRing days={daysSinceDateIn(item.purgatoryDate, tz)} />
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory />
                <span className={`status-tag ${usage.style}`} title={usage.label}>
                  <span className="status-tag-eyelet" aria-hidden="true" />
                  <span>{usage.label}</span>
                </span>
              </div>
            </div>

            <PurgatoryRowActions
              busy={busyId === item.id}
              onRestore={() => onRestore(item)}
              onOffload={() => onOffload(item)}
              onDelete={() => onDelete(item)}
            />
          </div>
        );
      })}
    </div>
  );
}
