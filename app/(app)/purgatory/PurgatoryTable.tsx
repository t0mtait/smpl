"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { Item } from "@/lib/db";
import { formatCategory, formatMoney, formatQuarter } from "@/lib/format";
import { daysSinceDateIn } from "@/lib/dates";
import { CategoryTag, ItemNameContent } from "@/components/ui";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { SortableTh } from "@/components/table/SortableTh";
import type { SharedTableProps } from "@/components/table/useCellEditing";
import DaysRing from "./DaysRing";
import { PurgatoryRowActions } from "./PurgatoryMobileList";

export type PurgatorySortKey = "name" | "brand" | "category" | "value" | "acquired" | "purgatoryDate";

/** The sortable columns of the table, in display order. */
const COLUMNS: { key: PurgatorySortKey; label: string; align?: "left" | "right" }[] = [
  { key: "name", label: "Item" },
  { key: "brand", label: "Brand" },
  { key: "category", label: "Category" },
  { key: "value", label: "Value", align: "right" },
  { key: "acquired", label: "Acquired", align: "right" },
  { key: "purgatoryDate", label: "Age", align: "right" },
];

/**
 * Column widths, and how wide the table must be before a column shows. The
 * table is `table-fixed`, so it never outgrows its container: Item takes the
 * space the other columns leave.
 * As space runs out, columns go in this order: Category, Brand, Actions.
 * Everything hidden is still in the editor.
 */
const COL: Record<Exclude<PurgatorySortKey, "name"> | "actions", string> = {
  brand: "hidden [@container(min-width:790px)]:table-cell w-[max(150px,15cqw)]",
  category: "hidden [@container(min-width:990px)]:table-cell w-[max(200px,20cqw)]",
  value: "w-[96px]",
  acquired: "w-[112px]",
  purgatoryDate: "w-[84px]",
  actions: "hidden [@container(min-width:700px)]:table-cell w-[132px]",
};

const CHECKBOX = "h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer";

export function PurgatoryTable({
  items,
  sort,
  onSort,
  selectedIds,
  allPageSelected,
  onToggleOne,
  onToggleAll,
  editing,
  categoryChoices,
  subOptions,
  onOpen,
  onRestore,
  onOffload,
  onDelete,
}: SharedTableProps<Item, PurgatorySortKey> & {
  categoryChoices: string[];
  subOptions: (category: string, current?: string) => string[];
  onOpen: (item: Item) => void;
  onRestore: (item: Item) => void;
  onOffload: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  const tz = useTimezone();
  const { isEditing, start: startEdit, cancel: cancelEdit, save: saveInline } = editing;

  return (
    <div className="table-fit hidden sm:block">
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="w-10 px-3 py-1 align-middle text-center">
              <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={onToggleAll} className={CHECKBOX} />
            </th>
            {COLUMNS.map((col) => (
              <SortableTh
                key={col.key}
                label={col.label}
                align={col.align ?? "left"}
                active={sort.key === col.key}
                direction={sort.direction}
                onSort={() => onSort(col.key)}
                className={`px-3 ${col.key === "name" ? "" : COL[col.key]}`}
              />
            ))}
            <th scope="col" className={`${COL.actions} px-3 py-1 align-middle text-right`}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              onClick={() => onOpen(item)}
              className="h-12 border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash cursor-pointer"
            >
              <td className="w-10 px-3 py-1 align-middle text-center" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => onToggleOne(item.id)} className={CHECKBOX} />
              </td>
              <th scope="row" className="px-3 py-1 align-middle text-left font-normal">
                <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(item); }}
                  className="block max-w-full text-left group cursor-pointer" title="Click to edit item">
                  <span className="block font-medium text-ink group-hover:text-accent group-hover:underline underline-offset-2 transition-colors">
                    <ItemNameContent item={item} />
                  </span>
                </button>
              </th>
              <td className={`${COL.brand} px-3 py-1 align-middle text-[13px] text-ink-soft`}>
                <InlineCell
                  editing={isEditing(item.id, "brand")}
                  onStartEdit={() => startEdit(item.id, "brand")}
                  onSave={(v) => saveInline(item.id, { brand: v.trim() })}
                  onCancel={() => cancelEdit()}
                  type="text"
                  value={item.brand || ""}
                  title="Click to edit brand"
                  className="max-w-full"
                >
                  {item.brand ? <span className="truncate">{item.brand}</span> : <span className="text-muted/60">—</span>}
                </InlineCell>
              </td>
              <td className={`${COL.category} px-3 py-1 align-middle whitespace-nowrap`}>
                {isEditing(item.id, "category") ? (
                  <InlineEditor
                    type="select"
                    value={item.category}
                    options={categoryChoices.map((c) => ({ value: c, label: formatCategory(c) }))}
                    onSave={(v) => saveInline(item.id, { category: v })}
                    onCancel={() => cancelEdit()}
                  />
                ) : isEditing(item.id, "subcategory") ? (
                  <InlineEditor
                    type="select"
                    value={item.subcategory || ""}
                    options={[{ value: "", label: "None" }, ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s }))]}
                    onSave={(v) => saveInline(item.id, { subcategory: v })}
                    onCancel={() => cancelEdit()}
                  />
                ) : (
                  <CategoryTag
                    category={item.category}
                    subcategory={item.subcategory}
                    showSubcategory
                    onCategoryClick={(e) => {
                      e.stopPropagation();
                      startEdit(item.id, "category");
                    }}
                    onSubcategoryClick={(e) => {
                      e.stopPropagation();
                      startEdit(item.id, "subcategory");
                    }}
                  />
                )}
              </td>
              <td className={`${COL.value} tabular px-3 py-1 align-middle text-right text-[13px] font-medium text-ink`}>
                <InlineCell
                  editing={isEditing(item.id, "value")}
                  onStartEdit={() => startEdit(item.id, "value")}
                  onSave={(v) => saveInline(item.id, { currentValue: v.trim() === "" ? null : Number(v) })}
                  onCancel={() => cancelEdit()}
                  type="number"
                  value={item.currentValue === null ? "" : String(item.currentValue)}
                  title="Click to edit value"
                  className="tabular max-w-full justify-end"
                  editorClassName="tabular text-right !px-1"
                >
                  <span className="truncate">{formatMoney(item.currentValue)}</span>
                </InlineCell>
              </td>
              <td className="tabular px-3 py-1 align-middle text-right text-[13px] text-muted">
                <InlineCell
                  editing={isEditing(item.id, "acquired")}
                  onStartEdit={() => startEdit(item.id, "acquired")}
                  onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })}
                  onCancel={() => cancelEdit()}
                  type="text"
                  value={item.purchaseDate || ""}
                  placeholder="YYYY-MM-DD or Q1 2024"
                  title="Click to edit acquired date"
                  className="tabular justify-end"
                  editorClassName="tabular text-right !px-1"
                >
                  {formatQuarter(item.purchaseDate)}
                </InlineCell>
              </td>
              <td className="tabular px-3 py-1 align-middle text-right text-[13px] text-muted whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                <DaysRing days={daysSinceDateIn(item.purgatoryDate, tz)} />
              </td>
              <td className={`${COL.actions} px-3 py-1 align-middle text-right`}>
                <PurgatoryRowActions
                  onRestore={() => onRestore(item)}
                  onOffload={() => onOffload(item)}
                  onDelete={() => onDelete(item)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
