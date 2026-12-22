"use client";

import type { ReactNode } from "react";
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

type EditorType = "text" | "number" | "date" | "select";
type EditorOptions = { value: string; label: string }[];

/**
 * A table cell that shows a value and swaps to the shared inline editor.
 *
 * It composes the shared InlineCell / InlineEditor rather than re-implementing
 * them; the only thing it adds is a width constraint, so opening an editor
 * never stretches the column it lives in.
 */
function InlineValueCell({
  editing, onStartEdit, onSave, onCancel, type, value, options, placeholder,
  widthClass = "", editorClassName = "", title, children,
}: {
  editing: boolean;
  onStartEdit: () => void;
  onSave: (value: string) => void;
  onCancel: () => void;
  type: EditorType;
  value: string;
  options?: EditorOptions;
  placeholder?: string;
  widthClass?: string;
  editorClassName?: string;
  title?: string;
  children: ReactNode;
}) {
  if (editing) {
    return (
      <span className={`inline-block ${widthClass}`}>
        <InlineEditor type={type} value={value} options={options} placeholder={placeholder}
          className={editorClassName} onSave={onSave} onCancel={onCancel} />
      </span>
    );
  }
  return (
    <InlineCell editing={false} onStartEdit={onStartEdit} type={type} value={value}
      options={options} placeholder={placeholder} onSave={onSave} onCancel={onCancel} title={title}>
      {children}
    </InlineCell>
  );
}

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
  onMoveToPurgatory: (id: number) => void;
  onDelete: (item: Item) => void;
}) {
  const { isEditing, start: startEdit, cancel: cancelEdit, save: saveInline } = editing;

  return (
    <div className="hidden sm:block relative overflow-x-auto">
      <table className="w-full min-w-full sm:min-w-[960px] border-collapse text-left">
        <caption className="sr-only">
          Your inventory: {totalCount} item{totalCount === 1 ? "" : "s"}. Choose a column
          heading to sort by that column.
        </caption>
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="w-10 px-3 2xl:px-4 py-2.5 align-middle text-center">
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
                  className={compact
                    ? "w-14 sm:w-[70px] px-1.5 sm:px-2"
                    : col.key === "brand"
                    ? "min-w-[150px] px-3 2xl:px-4"
                    : col.key === "category"
                    ? "min-w-[210px] px-3 2xl:px-4"
                    : "px-3 2xl:px-4"}
                />
              );
            })}
            <th scope="col"
              className="whitespace-nowrap px-3 2xl:px-4 py-2.5 align-middle text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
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
              <tr key={item.id} className="h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                {/* Selection Checkbox */}
                <td className="w-10 px-3 2xl:px-4 py-2.5 align-middle text-center"
                  onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label={`Select ${item.name}`}
                    checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)}
                    className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                </td>

                {/* Item Name */}
                <th scope="row" className="px-3 2xl:px-4 py-2.5 align-middle text-left font-normal">
                  <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(item); }}
                    className="min-w-0 text-left block group cursor-pointer" title="Click to edit item">
                    <span className="block font-medium text-ink group-hover:text-accent group-hover:underline underline-offset-2 transition-colors">
                      <ItemNameContent item={item} />
                    </span>
                  </button>
                </th>

                {/* Brand */}
                <td className="min-w-[150px] px-3 2xl:px-4 py-2.5 align-middle text-[13px] text-ink-soft">
                  <InlineValueCell
                    editing={isEditing(item.id, "brand")} onStartEdit={() => startEdit(item.id, "brand")}
                    onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit}
                    type="text" value={item.brand || ""} widthClass="w-[140px]" title="Click to edit brand">
                    {item.brand || <span className="text-muted/60">—</span>}
                  </InlineValueCell>
                </td>

                {/* Category & Subcategory: single connected tag on one row */}
                <td className="min-w-[210px] px-3 2xl:px-4 py-2.5 align-middle whitespace-nowrap">
                  {isEditing(item.id, "category") ? (
                    <InlineEditor type="select" value={item.category} options={categoryOptions}
                      onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                  ) : isEditing(item.id, "subcategory") ? (
                    <span className="inline-block w-[160px]">
                      <InlineEditor type="select" value={item.subcategory || ""} options={subcategoryOptions}
                        onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                    </span>
                  ) : (
                    <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory
                      onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }}
                      onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                  )}
                </td>

                {/* Quality */}
                <td className="w-14 sm:w-[70px] px-1.5 sm:px-2 py-2.5 align-middle text-center text-[13px] text-ink-soft">
                  <InlineCell editing={isEditing(item.id, "quality")} onStartEdit={() => startEdit(item.id, "quality")}
                    type="select" value={item.quality || ""} options={QUALITY_OPTIONS}
                    onSave={(v) => saveInline(item.id, { quality: v })} onCancel={cancelEdit}
                    title={item.quality ? `Quality: ${item.quality}` : "Click to edit quality"}>
                    <QualityIcon quality={item.quality} />
                  </InlineCell>
                </td>

                {/* Usage */}
                <td className="w-14 sm:w-[70px] px-1.5 sm:px-2 py-2.5 align-middle text-center">
                  <InlineCell editing={isEditing(item.id, "status")} onStartEdit={() => startEdit(item.id, "status")}
                    type="select" value={usageValue} options={USAGE_OPTIONS}
                    onSave={(v) => saveInline(item.id, { useFrequency: v })} onCancel={cancelEdit}
                    title={`${statusInfo.label} — Click to edit usage`}>
                    <UsageDot statusKey={statusInfo.key} label={statusInfo.label} />
                  </InlineCell>
                </td>

                {/* Acquired */}
                <td className="tabular px-3 2xl:px-4 py-2.5 align-middle text-right text-[13px]">
                  <InlineValueCell
                    editing={isEditing(item.id, "acquired")} onStartEdit={() => startEdit(item.id, "acquired")}
                    onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })} onCancel={cancelEdit}
                    type="text" value={item.purchaseDate || ""} placeholder="YYYY-MM-DD or Q1 2024"
                    widthClass="w-[120px]" editorClassName="tabular text-right" title="Click to edit acquired date">
                    {item.purchaseDate ? (
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(item.purchaseDate)}`}>
                        {formatQuarter(item.purchaseDate)}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </InlineValueCell>
                </td>

                {/* Est. EOL */}
                <td className="tabular px-3 2xl:px-4 py-2.5 align-middle text-right text-[13px]">
                  <InlineValueCell
                    editing={isEditing(item.id, "offloaded")} onStartEdit={() => startEdit(item.id, "offloaded")}
                    onSave={(v) => saveInline(item.id, { offloadedDate: v.trim() || null })} onCancel={cancelEdit}
                    type="text" value={item.offloadedDate || ""} placeholder="YYYY-MM-DD or Q1 2027"
                    widthClass="w-[120px]" editorClassName="tabular text-right" title="Click to edit Est. EOL">
                    {item.offloadedDate ? (
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(item.offloadedDate)}`}>
                        {formatQuarter(item.offloadedDate)}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </InlineValueCell>
                </td>

                {/* Actions */}
                <td className="px-3 2xl:px-4 py-2.5 align-middle text-right">
                  <ItemQuickActions
                    onMoveToPurgatory={() => onMoveToPurgatory(item.id)}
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
