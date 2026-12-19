"use client";

import { useEffect, useMemo, useRef, useState, Suspense, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, formatMoney, formatQuarter, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { CategoryTag, ItemNameContent, QualityIcon } from "@/components/ui";
import { BulkActionBar } from "@/components/BulkActionBar";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox, IconExport, IconFlame, IconPlus, IconTag, IconTrash } from "@/components/icons";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ImportModal } from "@/components/ImportModal";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useUndoToast } from "@/components/UndoToast";
import { DEFAULT_SORT, SORT_COLUMNS, filterItems, sortItems, toggleSort, type SortDirection, type SortKey, type SortState } from "@/lib/sort";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { SortableTh } from "@/components/table/SortableTh";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import { ItemsFilterBar } from "./ItemsFilterBar";
import { ItemQuickActions, ItemsMobileList, UsageDot } from "./ItemsMobileList";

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

function InventoryInner({
  initialItems,
  initialCategories,
}: {
  initialItems: Item[];
  initialCategories?: UserCategoryGroup[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { showUndoToast } = useUndoToast();
  const [items, setItems] = useState<Item[] | null>(initialItems);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const initialStatus = params.get("status");
  const [status, setStatus] = useState(initialStatus === "owned" ? "all" : (initialStatus ?? "all"));
  const [category, setCategory] = useState(params.get("category") ?? "all");
  const [subcategory, setSubcategory] = useState(params.get("subcategory") ?? "all");
  const [acquired, setAcquired] = useState(params.get("acquired") ?? "all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const initialSortKey = (params.get("sort") as SortKey) ?? DEFAULT_SORT.key;
  const initialSortDir = (params.get("direction") as SortDirection) ?? DEFAULT_SORT.direction;
  const [sort, setSort] = useState<SortState>({ key: initialSortKey, direction: initialSortDir });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const acq = params.get("acquired");
    if (acq !== null) setAcquired(acq);
    const cat = params.get("category");
    if (cat !== null) setCategory(cat);
    const sub = params.get("subcategory");
    if (sub !== null) setSubcategory(sub);
    const sKey = params.get("sort") as SortKey | null;
    const sDir = params.get("direction") as SortDirection | null;
    if (sKey) setSort({ key: sKey, direction: sDir || "asc" });
  }, [params]);

  // General edit popup state (opened from clicking on the item name)
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  // Deletion state
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  // Bulk action state
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkPurgatory, setConfirmBulkPurgatory] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  // Inline cell edit state: clicking on individual column values
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  const { userCategories, subOptions } = useUserCategories(initialCategories);

  useTableShortcuts(searchInputRef, () => setEditingCell(null));

  const load = async () => {
    try {
      const res = await fetch("/api/items");
      if (res.status === 401) {
        window.location.href = "/auth/login?next=/items";
        return;
      }
      const data = await res.json();
      // Offloaded items or items in purgatory should not appear in the items table (inventory)
      const activeItems = (data.items ?? []).filter((item: Item) => {
        const isOffloaded =
          item.status === "sold" || item.status === "donated" || item.status === "disposed" ||
          item.status === "closed" || item.status === "offloaded" ||
          Boolean(item.offloadedDate && item.status !== "owned");
        const isPurgatory = item.status === "purgatory" || Boolean(item.purgatoryDate && item.status !== "owned");
        return !isOffloaded && !isPurgatory && item.status === "owned";
      });
      setItems(activeItems);
      setError(null);
    } catch {
      setError("Could not load items.");
    }
  };

  const categories = useMemo(() => {
    const set = new Set((items ?? []).map((i) => i.category));
    return [...set].sort();
  }, [items]);

  const subcategories = useMemo(() => {
    if (category === "all") return [];
    const set = new Set(
      (items ?? []).filter((i) => i.category === category && i.subcategory?.trim()).map((i) => i.subcategory.trim())
    );
    return [...set].sort();
  }, [items, category]);

  const categoryChoices = useMemo(
    () => (userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES),
    [userCategories]
  );

  const categoryOptions = useMemo(
    () => categoryChoices.map((c) => ({ value: c, label: formatCategory(c) })),
    [categoryChoices]
  );

  const filtered = useMemo(
    () => filterItems(items ?? [], { query, status, category, subcategory, acquired }),
    [items, status, category, subcategory, acquired, query]
  );

  const sorted = useMemo(() => sortItems(filtered, sort), [filtered, sort]);

  useEffect(() => {
    setPage(1);
  }, [query, status, category, subcategory, acquired]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear, removeId } =
    useBulkSelection(paginatedItems.map((i) => i.id));

  const onSort = (key: SortKey) => setSort((current) => toggleSort(current, key));

  const executeBulkAction = async (
    action: "purgatory" | "delete" | "category" | "priority",
    extra: Record<string, unknown> = {}
  ) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setError(null);
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, itemIds: ids, ...extra }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Bulk action failed");
      }
      if (action === "purgatory" || action === "delete") {
        setItems((prev) => (prev ? prev.filter((i) => !selectedIds.has(i.id)) : null));
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) => prev
          ? prev.map((i) => selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i)
          : null);
      } else if (action === "priority" && typeof extra.priority === "string") {
        setItems((prev) => prev
          ? prev.map((i) => selectedIds.has(i.id) ? { ...i, priority: extra.priority as any } : i)
          : null);
      }
      clear();
      setConfirmBulkDelete(false);
      setConfirmBulkPurgatory(false);
      setShowBulkCategoryModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const moveToPurgatory = async (id: number) => {
    try {
      const res = await fetch(`/api/items/${id}/purgatory`, { method: "POST" });
      if (res.ok) {
        // Remove immediately from active inventory
        const moved = items?.find((item) => item.id === id);
        setItems((prev) => (prev ? prev.filter((item) => item.id !== id) : null));
        showUndoToast({
          message: `Moved “${moved?.name ?? "item"}” to Purgatory`,
          onUndo: async () => {
            const r = await fetch(`/api/items/${id}/purgatory`, { method: "DELETE" });
            if (r.ok && moved) setItems((prev) => (prev ? [moved, ...prev] : [moved]));
          },
        });
      } else {
        setError("Failed to move item to Purgatory.");
      }
    } catch {
      setError("Failed to move item to Purgatory.");
    }
  };

  const deleteItemPermanently = async (id: number) => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/items/${id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        setItems((prev) => (prev ? prev.filter((item) => item.id !== id) : null));
        removeId(id);
        setEditingItem(null);
        setDeletingItem(null);
        router.refresh();
      } else {
        setError("Failed to delete item.");
      }
    } catch {
      setError("Failed to delete item.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDuplicate = async (id: number) => {
    setDuplicateBusy(true);
    try {
      const res = await fetch(`/api/items/${id}/duplicate`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.item) {
          setItems((prev) => (prev ? [data.item, ...prev] : [data.item]));
          setEditingItem(null);
        }
      } else {
        setError("Failed to duplicate item.");
      }
    } catch {
      setError("Failed to duplicate item.");
    } finally {
      setDuplicateBusy(false);
    }
  };

  useEffect(() => {
    if (!editingItem) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (deletingItem) return;
        setEditingItem(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editingItem, deletingItem]);

  const openEditModal = (item: Item) => setEditingItem(item);

  // Inline cell save helper
  const saveInline = async (id: number, patch: Record<string, unknown>) => {
    setEditingCell(null);
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) => prev ? prev.map((it) => (it.id === id ? { ...it, ...data.item } : it)) : null);
      } else {
        setError("Failed to save changes.");
      }
    } catch {
      setError("Network error while saving.");
    }
  };

  return (
    <div className="space-y-5">
      <ItemsFilterBar
        searchInputRef={searchInputRef} query={query} onQueryChange={setQuery}
        status={status} onStatusChange={setStatus}
        category={category}
        onCategoryChange={(value) => { setCategory(value); setSubcategory("all"); }}
        subcategory={subcategory} onSubcategoryChange={setSubcategory}
        acquired={acquired} onAcquiredChange={setAcquired}
        categories={categories} subcategories={subcategories}
        onImport={() => setShowImportModal(true)}
      />

      {error && (
        <div className="card border-danger-line bg-danger-soft p-4 text-sm text-danger flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}
            className="text-xs font-semibold hover:underline shrink-0" aria-label="Dismiss error">
            Dismiss
          </button>
        </div>
      )}

      {/* ---------------- Empty state ---------------- */}
      {items !== null && filtered.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-faint">
              <IconBox width={22} height={22} />
            </span>
            <h3 className="display text-xl">{items.length === 0 ? "Nothing tracked yet" : "No matches"}</h3>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              {items.length === 0
                ? "Start with the things you own most of. You can add photos and details later."
                : "Loosen the filters and they'll come back."}
            </p>
            {items.length === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
                <Link href="/items/new" className="btn-primary">
                  <IconPlus width={16} height={16} />
                  Add your first item
                </Link>
                <button type="button" onClick={() => setShowImportModal(true)} className="btn-secondary">
                  <IconExport width={16} height={16} className="rotate-180" />
                  Import spreadsheet
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ---------------- Mobile cards (small screens) & table (desktop) ---------------- */}
      {sorted.length > 0 ? (
        <div className="card overflow-hidden">
          <ItemsMobileList
            items={paginatedItems} selectedIds={selectedIds} onToggleSelect={toggleOne}
            onOpen={openEditModal} onDuplicate={handleDuplicate} onMoveToPurgatory={moveToPurgatory}
            onDelete={setDeletingItem} duplicateBusy={duplicateBusy}
          />

          <div className="hidden sm:block relative overflow-x-auto">
            <table className="w-full min-w-full sm:min-w-[960px] border-collapse text-left">
              <caption className="sr-only">
                Your inventory: {sorted.length} item{sorted.length === 1 ? "" : "s"}. Choose a column
                heading to sort by that column.
              </caption>
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th scope="col" className="w-10 px-3 sm:px-4 py-2.5 align-middle text-center">
                    <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected}
                      onChange={toggleAllPage}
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
                          : col.key === "category"
                          ? "min-w-[210px] sm:min-w-[230px] px-3 sm:px-4"
                          : "px-3 sm:px-4"}
                      />
                    );
                  })}
                  <th scope="col"
                    className="whitespace-nowrap px-4 py-2.5 align-middle text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item) => {
                  const statusInfo = getItemStatusInfo(item);
                  const isEditing = (field: string) =>
                    editingCell?.itemId === item.id && editingCell?.field === field;
                  const startEdit = (field: string) => setEditingCell({ itemId: item.id, field });
                  const cancelEdit = () => setEditingCell(null);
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
                      <td className="w-10 px-3 sm:px-4 py-2.5 align-middle text-center"
                        onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${item.name}`}
                          checked={selectedIds.has(item.id)} onChange={() => toggleOne(item.id)}
                          className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                      </td>

                      {/* Item Name */}
                      <th scope="row" className="px-3 sm:px-4 py-2.5 align-middle text-left font-normal">
                        <button type="button" onClick={(e) => { e.stopPropagation(); openEditModal(item); }}
                          className="min-w-0 text-left block group cursor-pointer" title="Click to edit item">
                          <span className="block font-medium text-ink group-hover:text-accent group-hover:underline underline-offset-2 transition-colors">
                            <ItemNameContent item={item} />
                          </span>
                        </button>
                      </th>

                      {/* Brand */}
                      <td className="px-4 py-2.5 align-middle text-[13px] text-ink-soft">
                        <InlineValueCell
                          editing={isEditing("brand")} onStartEdit={() => startEdit("brand")}
                          onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit}
                          type="text" value={item.brand || ""} widthClass="w-[120px]" title="Click to edit brand">
                          {item.brand || <span className="text-muted/60">—</span>}
                        </InlineValueCell>
                      </td>

                      {/* Category & Subcategory: single connected tag on one row */}
                      <td className="min-w-[210px] sm:min-w-[230px] px-4 py-2.5 align-middle whitespace-nowrap">
                        {isEditing("category") ? (
                          <InlineEditor type="select" value={item.category} options={categoryOptions}
                            onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                        ) : isEditing("subcategory") ? (
                          <span className="inline-block w-[160px]">
                            <InlineEditor type="select" value={item.subcategory || ""} options={subcategoryOptions}
                              onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                          </span>
                        ) : (
                          <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory
                            onCategoryClick={(e) => { e.stopPropagation(); startEdit("category"); }}
                            onSubcategoryClick={(e) => { e.stopPropagation(); startEdit("subcategory"); }} />
                        )}
                      </td>

                      {/* Quality */}
                      <td className="w-14 sm:w-[70px] px-1.5 sm:px-2 py-2.5 align-middle text-center text-[13px] text-ink-soft">
                        <InlineCell editing={isEditing("quality")} onStartEdit={() => startEdit("quality")}
                          type="select" value={item.quality || ""} options={QUALITY_OPTIONS}
                          onSave={(v) => saveInline(item.id, { quality: v })} onCancel={cancelEdit}
                          title={item.quality ? `Quality: ${item.quality}` : "Click to edit quality"}>
                          <QualityIcon quality={item.quality} />
                        </InlineCell>
                      </td>

                      {/* Usage */}
                      <td className="w-14 sm:w-[70px] px-1.5 sm:px-2 py-2.5 align-middle text-center">
                        <InlineCell editing={isEditing("status")} onStartEdit={() => startEdit("status")}
                          type="select" value={usageValue} options={USAGE_OPTIONS}
                          onSave={(v) => saveInline(item.id, { useFrequency: v })} onCancel={cancelEdit}
                          title={`${statusInfo.label} — Click to edit usage`}>
                          <UsageDot statusKey={statusInfo.key} label={statusInfo.label} />
                        </InlineCell>
                      </td>

                      {/* Value */}
                      <td className="tabular px-4 py-2.5 align-middle text-right text-[13px] font-medium text-ink">
                        <InlineValueCell
                          editing={isEditing("value")} onStartEdit={() => startEdit("value")}
                          onSave={(v) => saveInline(item.id, { currentValue: v.trim() === "" ? null : Number(v) })}
                          onCancel={cancelEdit} type="number"
                          value={item.currentValue === null ? "" : String(item.currentValue)}
                          widthClass="w-[90px]" editorClassName="tabular text-right" title="Click to edit value">
                          {formatMoney(item.currentValue)}
                        </InlineValueCell>
                      </td>

                      {/* Acquired */}
                      <td className="tabular px-4 py-2.5 align-middle text-right text-[13px]">
                        <InlineValueCell
                          editing={isEditing("acquired")} onStartEdit={() => startEdit("acquired")}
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
                      <td className="tabular px-4 py-2.5 align-middle text-right text-[13px]">
                        <InlineValueCell
                          editing={isEditing("offloaded")} onStartEdit={() => startEdit("offloaded")}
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
                      <td className="px-4 py-2.5 align-middle text-right">
                        <ItemQuickActions
                          onDuplicate={() => handleDuplicate(item.id)}
                          onMoveToPurgatory={() => moveToPurgatory(item.id)}
                          onDelete={() => setDeletingItem(item)}
                          duplicateBusy={duplicateBusy}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PageSizePagination currentPage={safePage} totalItems={sorted.length} pageSize={pageSize}
            onPageChange={setPage} onPageSizeChange={setPageSize} />
        </div>
      ) : null}

      <ItemEditorDrawer
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={(saved) => {
          setItems((prev) => (prev ? prev.map((it) => (it.id === saved.id ? { ...it, ...saved } : it)) : prev));
          setEditingItem((cur) => (cur && cur.id === saved.id ? { ...cur, ...saved } : cur));
        }}
        onRemoved={(id) => {
          setItems((prev) => (prev ? prev.filter((it) => it.id !== id) : prev));
          setEditingItem(null);
        }}
        onDuplicated={(dup) => setItems((prev) => (prev ? [dup, ...prev] : [dup]))}
      />

      {/* ---------------- Floating Bulk Action Bar ---------------- */}
      <BulkActionBar selectedCount={selectedIds.size} onClear={clear}>
        <button type="button" onClick={() => setConfirmBulkPurgatory(true)} disabled={bulkBusy}
          className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-clay hover:bg-clay-soft whitespace-nowrap"
          title="Move selected items to Purgatory">
          <IconFlame width={14} height={14} className="shrink-0" />
          <span>Purgatory</span>
        </button>

        <button type="button" onClick={() => setShowBulkCategoryModal(true)} disabled={bulkBusy}
          className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
          title="Change category for selected items">
          <IconTag width={14} height={14} className="shrink-0" />
          <span>Category</span>
        </button>

        <button type="button" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy}
          className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
          title="Delete selected items permanently">
          <IconTrash width={14} height={14} className="shrink-0" />
          <span>Delete</span>
        </button>
      </BulkActionBar>

      {/* Confirm Bulk Delete Dialog */}
      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} permanently?`}
        message={<>Are you sure you want to permanently delete <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"}? Their photos and histories will be permanently removed.</>}
        confirmLabel="Delete selected" busy={bulkBusy}
        onConfirm={() => executeBulkAction("delete")} onCancel={() => setConfirmBulkDelete(false)}
      />

      {/* Confirm Bulk Purgatory Dialog */}
      <ConfirmDialog
        open={confirmBulkPurgatory}
        title={`Move ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} to Purgatory?`}
        message={<>Move <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} to Purgatory? They will be removed from active inventory to test living without them.</>}
        confirmLabel="Move to Purgatory" busy={bulkBusy}
        onConfirm={() => executeBulkAction("purgatory")} onCancel={() => setConfirmBulkPurgatory(false)}
      />

      {/* Delete One Item Dialog */}
      <ConfirmDialog
        open={deletingItem !== null}
        title={`Delete “${deletingItem?.name ?? "item"}” permanently?`}
        message={<>Are you sure you want to permanently delete <strong>{deletingItem?.name}</strong>? Its photo and history will be permanently removed.</>}
        confirmLabel="Delete permanently" busy={deleteBusy}
        onConfirm={() => deletingItem && deleteItemPermanently(deletingItem.id)}
        onCancel={() => setDeletingItem(null)}
      />

      {/* Bulk Category Change Modal */}
      <BulkCategoryModal
        open={showBulkCategoryModal} count={selectedIds.size} categories={categoryChoices} busy={bulkBusy}
        onApply={(value) => executeBulkAction("category", { category: value })}
        onCancel={() => setShowBulkCategoryModal(false)}
      />

      {/* Spreadsheet Import Modal */}
      <ImportModal isOpen={showImportModal} onClose={() => setShowImportModal(false)} onSuccess={load} />
    </div>
  );
}

export default function ItemsClient({
  initialItems,
  initialCategories,
}: {
  initialItems: Item[];
  initialCategories?: UserCategoryGroup[];
}) {
  return (
    <Suspense fallback={null}>
      <InventoryInner initialItems={initialItems} initialCategories={initialCategories} />
    </Suspense>
  );
}
