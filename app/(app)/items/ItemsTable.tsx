"use client";

import type { Item } from "@/lib/db";
import { formatQuarter, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { SORT_COLUMNS, type SortKey } from "@/lib/sort";
import { CategoryTag, ItemNameContent, QualityIcon } from "@/components/ui";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { SortableTh } from "@/components/table/SortableTh";
import type { SharedTableProps } from "@/components/table/useCellEditing";
import { ItemQuickActions, UsageDot } from "./ItemsMobileList";

const QUALITY_OPTIONS = [
  { value: "", label: "— None —" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const USAGE_OPTIONS = [
  { value: "daily", label: "Heavy" },
  { value: "monthly", label: "Occasional" },
  { value: "rare", label: "Rare" },
];

type EditorOptions = { value: string; label: string }[];

/**
 * Column widths, and how wide the table must be before a column shows. The
 * table is `table-fixed`, so it never outgrows its container: Item takes the
 * space the other columns leave.
 * As space runs out, columns go in this order: Category, Brand, Actions,
 * Quality, so that a name of 30 letters fits on one line.
 * Everything hidden is still in the editor that opens from the item's name.
 */
const COL: Partial<Record<SortKey | "actions", string>> = {
  brand: "hidden [@container(min-width:916px)]:table-cell w-[max(130px,12cqw)]",
  category: "hidden [@container(min-width:1100px)]:table-cell w-[max(184px,17cqw)]",
  quality: "hidden [@container(min-width:680px)]:table-cell w-[92px]",
  status: "w-[78px]",
  acquired: "w-[112px]",
  offloaded: "w-[104px]",
  actions: "hidden [@container(min-width:760px)]:table-cell w-[92px]",
};

export function ItemsTable({
  items,
  totalCount,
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
  onMoveToPurgatory,
  onDelete,
}: SharedTableProps<Item, SortKey> & {
  totalCount: number;
  categoryOptions: EditorOptions;
  subOptions: (category: string, current?: string) => string[];
  onOpen: (item: Item) => void;
  onMoveToPurgatory: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  const { isEditing, start: startEdit, cancel: cancelEdit, save: saveInline } = editing;

  return (
    <div className="table-fit hidden sm:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">
          Your inventory: {totalCount} item{totalCount === 1 ? "" : "s"}. Choose a column
          heading to sort by that column.
        </caption>
        <thead>
          <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="w-10 px-3 py-1 align-middle text-center">
              <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected}
                onChange={onToggleAll}
                className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
            </th>
            {SORT_COLUMNS.map((col) => {
              const active = sort.key === col.key;
              const compact = col.key === "quality" || col.key === "status";
              return (
                <SortableTh
                  key={col.key} label={col.label} active={active} direction={sort.direction}
                  onSort={() => onSort(col.key)}
                  align={compact ? "center" : col.numeric ? "right" : "left"}
                  className={`${compact ? "px-2" : "px-3"} ${COL[col.key] ?? ""}`}
                />
              );
            })}
            <th scope="col"
              className={`${COL.actions} whitespace-nowrap px-3 py-1 align-middle text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted`}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const statusInfo = getItemStatusInfo(item);
            const usageValue =
              item.useFrequency === "daily" || item.useFrequency === "weekly" ? "daily"
              : item.useFrequency === "rare" || item.useFrequency === "never" ? "rare"
              : "monthly";
            const subcategoryOptions = [
              { value: "", label: "None" },
              ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s })),
            ];
            return (
              <tr key={item.id} className="h-12 border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                {/* Selection Checkbox */}
                <td className="w-10 px-3 py-1 align-middle text-center"
                  onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${item.name}`}
                    checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)}
                    className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                </td>

                {/* Item Name */}
                <th scope="row" className="px-3 py-1 align-middle text-left font-normal">
                  <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(item); }}
                    className="block w-full text-left group cursor-pointer" title="Click to edit item">
                    <span className="block font-medium text-ink group-hover:text-accent group-hover:underline underline-offset-2 transition-colors">
                      <ItemNameContent item={item} />
                    </span>
                  </button>
                </th>

                {/* Brand */}
                <td className={`${COL.brand} px-3 py-1 align-middle text-[13px] text-ink-soft`}>
                  <InlineCell
                    editing={isEditing(item.id, "brand")} onStartEdit={() => startEdit(item.id, "brand")}
                    onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit}
                    type="text" value={item.brand || ""} title="Click to edit brand" className="max-w-full">
                    {item.brand ? <span className="truncate">{item.brand}</span> : <span className="text-muted">—</span>}
                  </InlineCell>
                </td>

                {/* Category & Subcategory: single connected tag on one row */}
                <td className={`${COL.category} px-3 py-1 align-middle whitespace-nowrap`}>
                  {isEditing(item.id, "category") ? (
                    <InlineEditor type="select" value={item.category} options={categoryOptions}
                      onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                  ) : isEditing(item.id, "subcategory") ? (
                    <InlineEditor type="select" value={item.subcategory || ""} options={subcategoryOptions}
                      onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                  ) : (
                    <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory
                      onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }}
                      onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                  )}
                </td>

                {/* Quality */}
                <td className={`${COL.quality} px-2 py-1 align-middle text-center text-[13px] text-ink-soft`}>
                  <InlineCell editing={isEditing(item.id, "quality")} onStartEdit={() => startEdit(item.id, "quality")}
                    type="select" value={item.quality || ""} options={QUALITY_OPTIONS}
                    onSave={(v) => saveInline(item.id, { quality: v })} onCancel={cancelEdit}
                    title={item.quality ? `Quality: ${item.quality}` : "Click to edit quality"}>
                    <QualityIcon quality={item.quality} />
                  </InlineCell>
                </td>

                {/* Usage */}
                <td className="px-2 py-1 align-middle text-center">
                  <InlineCell editing={isEditing(item.id, "status")} onStartEdit={() => startEdit(item.id, "status")}
                    type="select" value={usageValue} options={USAGE_OPTIONS}
                    onSave={(v) => saveInline(item.id, { useFrequency: v })} onCancel={cancelEdit}
                    title={`${statusInfo.label} — Click to edit usage`}>
                    <UsageDot statusKey={statusInfo.key} label={statusInfo.label} />
                  </InlineCell>
                </td>

                {/* Acquired */}
                <td className="tabular px-3 py-1 align-middle text-right text-[13px]">
                  <InlineCell
                    editing={isEditing(item.id, "acquired")} onStartEdit={() => startEdit(item.id, "acquired")}
                    onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })} onCancel={cancelEdit}
                    type="text" value={item.purchaseDate || ""} placeholder="YYYY-MM-DD or Q1 2024"
                    editorClassName="tabular text-right !px-1" title="Click to edit acquired date">
                    {item.purchaseDate ? (
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(item.purchaseDate)}`}>
                        {formatQuarter(item.purchaseDate)}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </InlineCell>
                </td>

                {/* Est. EOL */}
                <td className="tabular px-3 py-1 align-middle text-right text-[13px]">
                  <InlineCell
                    editing={isEditing(item.id, "offloaded")} onStartEdit={() => startEdit(item.id, "offloaded")}
                    onSave={(v) => saveInline(item.id, { offloadedDate: v.trim() || null })} onCancel={cancelEdit}
                    type="text" value={item.offloadedDate || ""} placeholder="YYYY-MM-DD or Q1 2027"
                    editorClassName="tabular text-right !px-1" title="Click to edit Est. EOL">
                    {item.offloadedDate ? (
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(item.offloadedDate)}`}>
                        {formatQuarter(item.offloadedDate)}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </InlineCell>
                </td>

                {/* Actions */}
                <td className={`${COL.actions} px-3 py-1 align-middle text-right`}>
                  <ItemQuickActions
                    onMoveToPurgatory={() => onMoveToPurgatory(item)}
                    onDelete={() => onDelete(item)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
