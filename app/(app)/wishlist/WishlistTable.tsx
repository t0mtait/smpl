"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { WishlistItem } from "@/lib/db";
import { sanitizeExternalUrl, wishlistDaysWaiting } from "@/lib/domain";
import { formatMoney } from "@/lib/format";
import { ItemName, CategoryTag, PriorityRing, RowPhoto } from "@/components/ui";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { isRepeatClick } from "@/components/table/isRepeatClick";
import { SortableTh } from "@/components/table/SortableTh";
import type { SharedTableProps } from "@/components/table/useCellEditing";
import { IconCheck, IconExternalLink, IconPlus, IconTrash } from "@/components/icons";
import { getDomain } from "./WishlistMobileList";
import { DEFAULT_COOLDOWN_DAYS, type WishlistSortKey } from "./wishlist-list";

const COLUMNS: { key: WishlistSortKey; label: string; align?: "left" | "right" }[] = [
  { key: "name", label: "Item" },
  { key: "priority", label: "Priority" },
  { key: "category", label: "Category" },
  { key: "price", label: "Price", align: "right" },
  { key: "url", label: "Store Link" },
  { key: "waiting", label: "Cooldown", align: "right" },
];

/** Shared cell padding — the table itself only renders at sm and up. */
const CELL = "px-3 py-1 align-middle";
const CELL_R = "px-3 py-1 align-middle text-right";

/**
 * Column widths, and how wide the table must be before a column shows. The
 * table is `table-fixed`, so it never outgrows its container: Item takes the
 * space the other columns leave.
 * As space runs out, columns go in this order: Category, Store Link, Actions,
 * Priority, so that a name of 30 letters fits on one line.
 * Everything hidden is still in the editor that opens from the row.
 */
const COL: Record<Exclude<WishlistSortKey, "name"> | "actions", string> = {
  priority: "hidden [@container(min-width:680px)]:table-cell w-[106px]",
  category: "hidden [@container(min-width:1100px)]:table-cell w-[max(184px,17cqw)]",
  price: "w-[96px]",
  url: "hidden [@container(min-width:910px)]:table-cell w-[184px]",
  waiting: "w-[124px]",
  actions: "hidden [@container(min-width:730px)]:table-cell w-[92px]",
};

const clampPriority = (value: string) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
const clampCooldown = (value: string) =>
  Math.min(3650, Math.max(1, Math.round(Number(value) || DEFAULT_COOLDOWN_DAYS)));

function CooldownRing({ days, total }: { days: number; total: number }) {
  const d = Math.max(0, days);
  const pct = Math.min(d / total, 1);
  const r = 18.5;
  const c = 2 * Math.PI * r;
  const ready = d >= total;

  return (
    <span className="inline-flex items-center justify-end" title={`${d} ${d === 1 ? "day" : "days"} waiting${ready ? " — cooldown passed (ready to purchase)" : ` · ${total - d}d remaining of ${total}d`}`}>
      <span className="relative inline-flex h-10 w-10 items-center justify-center">
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="20" cy="20" r={r} fill="none" strokeWidth="3" className="stroke-line" />
          <circle cx="20" cy="20" r={r} fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${pct * c} ${c}`} className={ready ? "stroke-accent" : "stroke-accent/70"} />
        </svg>
        <span className={`tabular relative text-[11px] font-semibold ${ready ? "text-accent" : "text-ink"}`}>{Math.round(pct * 100)}%</span>
      </span>
    </span>
  );
}

export function WishlistTable({
  items,
  sort,
  onSort,
  selectedIds,
  allPageSelected,
  onToggleOne,
  onToggleAll,
  editing,
  categoryOptions,
  subOptions,
  onOpen,
  onRemove,
  onConvert,
}: SharedTableProps<WishlistItem, WishlistSortKey> & {
  categoryOptions: { value: string; label: string }[];
  subOptions: (category: string, current?: string) => string[];
  onOpen: (item: WishlistItem) => void;
  onRemove: (item: WishlistItem) => void;
  onConvert: (item: WishlistItem) => void;
}) {
  const tz = useTimezone();
  const { isEditing, start: startEdit, cancel: cancelEdit, save: saveInline } = editing;

  return (
    <div className="table-fit hidden sm:block">
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="w-10 px-3 py-1 align-middle text-center">
              <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={onToggleAll} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
            </th>
            {COLUMNS.map((col) => (
              <SortableTh key={col.key} label={col.label} active={sort.key === col.key} direction={sort.direction} onSort={() => onSort(col.key)} align={col.align ?? "left"} className={`px-3 ${col.key === "name" ? "" : COL[col.key]}`} />
            ))}
            <th scope="col" className={`${CELL_R} ${COL.actions}`}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const daysWaiting = wishlistDaysWaiting(item, tz);
            const cooldown = item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS;
            const safeHref = sanitizeExternalUrl(item.url);
            return (
              <tr key={item.id} onClick={() => onOpen(item)} className="cursor-pointer h-12 border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                <td className={`${CELL} w-10 text-center`} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                </td>
                {/* Item Name (click to open the edit popup) */}
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  <div className="flex items-center gap-2">
                    <RowPhoto item={item} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(item); }} className="block w-full cursor-pointer text-left font-medium leading-tight text-ink transition-colors hover:text-accent" title="Click to edit item">
                        <ItemName name={item.name} className="underline-offset-2 hover:underline" />
                      </button>
                      {item.notes && <p className="truncate text-[11px] font-normal leading-tight text-muted" title={item.notes}>{item.notes}</p>}
                    </div>
                  </div>
                </th>
                {/* Priority */}
                <td className={`${CELL} ${COL.priority}`}>
                  <InlineCell className="!py-0 align-middle" editing={isEditing(item.id, "priority")} onStartEdit={() => startEdit(item.id, "priority")} type="number" value={String(item.priority)} onSave={(v) => saveInline(item.id, { priority: clampPriority(v) })} onCancel={cancelEdit} title="Click to edit priority (0–100)">
                    <PriorityRing priority={item.priority} size={40} stroke={3} />
                  </InlineCell>
                </td>
                {/* Category & Subcategory */}
                <td className={`${CELL} ${COL.category} whitespace-nowrap`}>
                  {isEditing(item.id, "category") ? (
                    <InlineEditor type="select" value={item.category} options={categoryOptions} onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                  ) : isEditing(item.id, "subcategory") ? (
                    <InlineEditor type="select" value={item.subcategory || ""} options={[{ value: "", label: "None" }, ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s }))]} onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                  ) : (
                    <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }} onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                  )}
                </td>
                {/* Price */}
                <td className={`${CELL_R} tabular text-[13px] font-medium text-ink`}>
                  <InlineCell editing={isEditing(item.id, "price")} onStartEdit={() => startEdit(item.id, "price")} type="number" value={item.price === null ? "" : String(item.price)} onSave={(v) => saveInline(item.id, { price: v.trim() === "" ? null : Number(v) })} onCancel={cancelEdit} title="Click to edit price" className="max-w-full" editorClassName="tabular text-right !px-1">
                    {item.price !== null ? <span className="truncate">{formatMoney(item.price)}</span> : <span className="text-muted">—</span>}
                  </InlineCell>
                </td>
                {/* Store / Shopping Link */}
                <td className={`${CELL} ${COL.url} text-[13px]`}>
                  {isEditing(item.id, "url") ? (
                    <InlineEditor type="text" value={item.url} placeholder="https://..." onSave={(v) => saveInline(item.id, { url: v.trim() })} onCancel={cancelEdit} />
                  ) : item.url ? (
                    <div className="flex items-center gap-1.5">
                      {safeHref ? (
                        <a href={safeHref} onClick={(e) => e.stopPropagation()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent hover:opacity-80 transition-opacity" title={`Visit ${item.url}`}>
                          <IconExternalLink width={11} height={11} />
                          <span className="max-w-[100px] truncate">{getDomain(item.url)}</span>
                        </a>
                      ) : (
                        <span className="max-w-[100px] truncate text-[11px] text-muted" title={item.url}>{item.url}</span>
                      )}
                      <button type="button" onClick={(e) => { e.stopPropagation(); startEdit(item.id, "url"); }} className="text-[11px] text-muted hover:text-ink transition-colors" title="Edit link">Edit</button>
                    </div>
                  ) : (
                    <button type="button" onClick={(e) => { e.stopPropagation(); startEdit(item.id, "url"); }} className="inline-flex items-center gap-1 rounded border border-dashed border-line-strong px-2 py-0.5 text-[11px] text-muted hover:border-ink-faint hover:text-ink transition-colors" title="Add shopping link">
                      <IconPlus width={11} height={11} />
                      <span>Add link</span>
                    </button>
                  )}
                </td>
                {/* Cooldown */}
                <td className={`${CELL_R} tabular text-[13px]`}>
                  <InlineCell className="!py-0 align-middle" editing={isEditing(item.id, "cooldown")} onStartEdit={() => startEdit(item.id, "cooldown")} type="number" value={String(cooldown)} onSave={(v) => saveInline(item.id, { cooldownDays: clampCooldown(v) })} onCancel={cancelEdit} title="Click to edit cooldown days">
                    <CooldownRing days={daysWaiting} total={cooldown} />
                  </InlineCell>
                </td>
                {/* Actions: icon-only matching /items */}
                <td className={`${CELL_R} ${COL.actions}`}>
                  <div className="inline-flex items-center justify-end gap-1">
                    <button type="button" onClick={(e) => { e.stopPropagation(); onConvert(item); }} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-accent transition-colors hover:bg-accent-soft" title="Add to inventory">
                      <IconCheck width={16} height={16} />
                      <span className="sr-only">Add to inventory</span>
                    </button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); if (!isRepeatClick(e)) onRemove(item); }} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger transition-colors hover:bg-danger-soft" title="Remove from wishlist">
                      <IconTrash width={16} height={16} />
                      <span className="sr-only">Remove</span>
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
