"use client";

import type { Item } from "@/lib/db";
import { formatMoney, formatQuarter, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { CategoryTag, ItemNameContent, StatusTag } from "@/components/ui";
import { IconTrash, IconUndo } from "@/components/icons";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { SortableTh } from "@/components/table/SortableTh";
import type { SharedTableProps } from "@/components/table/useCellEditing";

export type OffloadedSortKey = "name" | "brand" | "category" | "status" | "return" | "acquired" | "offloaded";

const COLUMNS: { key: OffloadedSortKey; label: string; align: "left" | "right" }[] = [
  { key: "name", label: "Item", align: "left" },
  { key: "brand", label: "Brand", align: "left" },
  { key: "category", label: "Category", align: "left" },
  { key: "status", label: "Status", align: "left" },
  { key: "return", label: "Return", align: "right" },
  { key: "acquired", label: "Acquired", align: "right" },
  { key: "offloaded", label: "Offloaded", align: "right" },
];

const STATUS_OPTIONS = [
  { value: "sold", label: "Sold" },
  { value: "donated", label: "Donated" },
  { value: "disposed", label: "Disposed" },
  { value: "closed", label: "Closed" },
];

/** Shared cell padding — the table itself only renders at sm and up. */
const CELL = "px-4 py-2.5 align-middle";
const CELL_R = "px-4 py-2.5 align-middle text-right";
const QUARTER_CHIP = "inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular";

type Options = { value: string; label: string }[];

export function OffloadedTable({
  items,
  sort,
  onSort,
  selectedIds,
  allPageSelected,
  onToggleOne,
  onToggleAll,
  editing,
  saleAmounts,
  busyId,
  optionsForCategory,
  optionsForSubcategory,
  onOpen,
  onRestore,
  onDelete,
}: SharedTableProps<Item, OffloadedSortKey> & {
  saleAmounts: Record<number, number>;
  busyId: number | null;
  optionsForCategory: (item: Item) => Options;
  optionsForSubcategory: (item: Item) => Options;
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  const { isEditing, start: startEdit, cancel: cancelEdit, save: saveInline } = editing;

  return (
    <div className="hidden sm:block relative overflow-x-auto">
      <table className="w-full min-w-[960px] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="w-10 px-4 py-2.5 align-middle text-center">
              <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={onToggleAll} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
            </th>
            {COLUMNS.map((col) => (
              <SortableTh key={col.key} label={col.label} active={sort.key === col.key} direction={sort.direction} onSort={() => onSort(col.key)} align={col.align} className="px-4" />
            ))}
            <th scope="col" className="px-4 py-2.5 align-middle text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const statusInfo = getItemStatusInfo(item);
            return (
              <tr key={item.id} className="h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                <td className={`${CELL} w-10 text-center`} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                </td>
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  <button type="button" onClick={() => onOpen(item)} className="font-medium text-ink hover:text-accent transition-colors text-left inline-block cursor-pointer" title="Click to edit item"><ItemNameContent item={item} /></button>
                </th>
                <td className={`${CELL} text-[13px] text-ink-soft`}>
                  <InlineCell editing={isEditing(item.id, "brand")} onStartEdit={() => startEdit(item.id, "brand")} type="text" value={item.brand || ""} onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit} title="Click to edit brand">{item.brand || <span className="text-muted/60">—</span>}</InlineCell>
                </td>
                <td className={`${CELL} whitespace-nowrap`}>
                  {isEditing(item.id, "category") ? (
                    <InlineEditor type="select" value={item.category} options={optionsForCategory(item)} onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                  ) : isEditing(item.id, "subcategory") ? (
                    <InlineEditor type="select" value={item.subcategory || ""} options={optionsForSubcategory(item)} onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                  ) : (
                    <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }} onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                  )}
                </td>
                <td className={CELL}>
                  <InlineCell editing={isEditing(item.id, "status")} onStartEdit={() => startEdit(item.id, "status")} type="select" value={item.status} options={STATUS_OPTIONS} onSave={(v) => saveInline(item.id, { status: v })} onCancel={cancelEdit} title="Click to edit status"><StatusTag status={statusInfo} /></InlineCell>
                </td>
                <td className={`${CELL_R} tabular text-[13px] font-medium text-ink`}>{item.status === "sold" ? formatMoney(saleAmounts[item.id] ?? null) : "—"}</td>
                <td className={`${CELL_R} tabular text-[13px]`}>
                  <InlineCell editing={isEditing(item.id, "acquired")} onStartEdit={() => startEdit(item.id, "acquired")} type="text" value={item.purchaseDate || ""} placeholder="YYYY-MM-DD or Q1 2024" onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit acquired date">{item.purchaseDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.purchaseDate)}`}>{formatQuarter(item.purchaseDate)}</span> : <span className="text-muted/60">—</span>}</InlineCell>
                </td>
                <td className={`${CELL_R} tabular text-[13px]`}>
                  <InlineCell editing={isEditing(item.id, "offloaded")} onStartEdit={() => startEdit(item.id, "offloaded")} type="text" value={item.offloadedDate || ""} placeholder="YYYY-MM-DD or Q1 2024" onSave={(v) => saveInline(item.id, { offloadedDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit offloaded date">{item.offloadedDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.offloadedDate)}`}>{formatQuarter(item.offloadedDate)}</span> : <span className="text-muted/60">—</span>}</InlineCell>
                </td>
                <td className={CELL_R}>
                  <div className="flex items-center justify-end gap-2">
                    <button type="button" className="btn-secondary px-2.5 py-1 text-[12px]" onClick={(e) => { e.stopPropagation(); onRestore(item); }} disabled={busyId === item.id} title="Restore back to inventory"><IconUndo width={13} height={13} />Restore</button>
                    <button type="button" className="btn border border-line text-muted hover:border-danger hover:bg-danger-soft hover:text-danger px-2.5 py-1 text-[12px]" onClick={(e) => { e.stopPropagation(); onDelete(item); }} disabled={busyId === item.id} title="Delete item permanently"><IconTrash width={13} height={13} /><span className="sr-only">Delete item permanently</span></button>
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
