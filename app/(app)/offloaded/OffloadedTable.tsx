"use client";

import type { Item } from "@/lib/db";
import { formatMoney, formatQuarter, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { CategoryTag, ItemNameContent, StatusTag } from "@/components/ui";
import { IconTrash, IconUndo } from "@/components/icons";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { isRepeatClick } from "@/components/table/isRepeatClick";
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
const CELL = "px-3 py-1 align-middle";
const CELL_R = "px-3 py-1 align-middle text-right";
const QUARTER_CHIP = "inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular";

/**
 * Column widths, and how wide the table must be before a column shows. The
 * table is `table-fixed`, so it never outgrows its container: Item takes the
 * space the other columns leave.
 * As space runs out, columns go in this order: Category, Brand, Return,
 * Actions, Acquired. Everything hidden is still in the editor that opens from the name,
 * except Return, which is on the item's own page.
 */
const COL: Record<Exclude<OffloadedSortKey, "name"> | "actions", string> = {
  brand: "hidden [@container(min-width:980px)]:table-cell w-[max(130px,12cqw)]",
  category: "hidden [@container(min-width:1172px)]:table-cell w-[max(184px,17cqw)]",
  status: "w-[122px]",
  return: "hidden [@container(min-width:860px)]:table-cell w-[100px]",
  acquired: "hidden [@container(min-width:680px)]:table-cell w-[112px]",
  offloaded: "w-[120px]",
  actions: "hidden [@container(min-width:760px)]:table-cell w-[88px]",
};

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
  optionsForCategory,
  optionsForSubcategory,
  onOpen,
  onRestore,
  onDelete,
}: SharedTableProps<Item, OffloadedSortKey> & {
  saleAmounts: Record<number, number>;
  optionsForCategory: (item: Item) => Options;
  optionsForSubcategory: (item: Item) => Options;
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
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
              <SortableTh key={col.key} label={col.label} active={sort.key === col.key} direction={sort.direction} onSort={() => onSort(col.key)} align={col.align} className={`px-3 ${col.key === "name" ? "" : COL[col.key]}`} />
            ))}
            <th scope="col" className={`${CELL_R} ${COL.actions}`}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const statusInfo = getItemStatusInfo(item);
            return (
              <tr key={item.id} className="h-12 border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                <td className={`${CELL} w-10 text-center`} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                </td>
                <th scope="row" className={`${CELL} text-left font-normal`}>
                  <button type="button" onClick={() => onOpen(item)} className="font-medium text-ink hover:text-accent transition-colors text-left block w-full cursor-pointer" title="Click to edit item"><ItemNameContent item={item} /></button>
                </th>
                <td className={`${CELL} ${COL.brand} text-[13px] text-ink-soft`}>
                  <InlineCell editing={isEditing(item.id, "brand")} onStartEdit={() => startEdit(item.id, "brand")} type="text" value={item.brand || ""} onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit} title="Click to edit brand" className="max-w-full">{item.brand ? <span className="truncate">{item.brand}</span> : <span className="text-muted">—</span>}</InlineCell>
                </td>
                <td className={`${CELL} ${COL.category} whitespace-nowrap`}>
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
                <td className={`${CELL_R} ${COL.return} truncate tabular text-[13px] font-medium text-ink`}>{item.status === "sold" ? formatMoney(saleAmounts[item.id] ?? null) : "—"}</td>
                <td className={`${CELL_R} ${COL.acquired} tabular text-[13px]`}>
                  <InlineCell editing={isEditing(item.id, "acquired")} onStartEdit={() => startEdit(item.id, "acquired")} type="text" value={item.purchaseDate || ""} placeholder="YYYY-MM-DD or Q1 2024" editorClassName="tabular text-right !px-1" onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit acquired date">{item.purchaseDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.purchaseDate)}`}>{formatQuarter(item.purchaseDate)}</span> : <span className="text-muted">—</span>}</InlineCell>
                </td>
                <td className={`${CELL_R} tabular text-[13px]`}>
                  <InlineCell editing={isEditing(item.id, "offloaded")} onStartEdit={() => startEdit(item.id, "offloaded")} type="text" value={item.offloadedDate || ""} placeholder="YYYY-MM-DD or Q1 2024" editorClassName="tabular text-right !px-1" onSave={(v) => saveInline(item.id, { offloadedDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit offloaded date">{item.offloadedDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.offloadedDate)}`}>{formatQuarter(item.offloadedDate)}</span> : <span className="text-muted">—</span>}</InlineCell>
                </td>
                <td className={`${CELL_R} ${COL.actions}`}>
                  <div className="inline-flex items-center justify-end gap-1">
                    <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-accent transition-colors hover:bg-accent-soft" onClick={(e) => { e.stopPropagation(); if (!isRepeatClick(e)) onRestore(item); }} title="Restore back to inventory"><IconUndo width={16} height={16} /><span className="sr-only">Restore back to inventory</span></button>
                    <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger transition-colors hover:bg-danger-soft" onClick={(e) => { e.stopPropagation(); onDelete(item); }} title="Delete item"><IconTrash width={16} height={16} /><span className="sr-only">Delete item</span></button>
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
