"use client";

import { useUndoToast } from "@/components/UndoToast";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, formatMoney, formatQuarter, getCurrencySymbol } from "@/lib/format";
import { daysSinceDate } from "@/lib/dates";
import { CategoryTag, ItemNameContent } from "@/components/ui";
import { BulkActionBar } from "@/components/BulkActionBar";
import { useUserCategories } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox, IconCheck, IconSearch, IconTag, IconTrash, IconUndo } from "@/components/icons";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { SortableTh } from "@/components/table/SortableTh";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import OffloadModal from "./OffloadModal";
import DaysRing from "./DaysRing";
import PurgatoryMobileList, { PurgatoryRowActions } from "./PurgatoryMobileList";

type PurgatorySortKey = "name" | "brand" | "category" | "value" | "acquired" | "purgatoryDate";
type SortDirection = "asc" | "desc";

const SORTABLE_KEYS: PurgatorySortKey[] = ["name", "brand", "category", "value", "acquired", "purgatoryDate"];

/** The sortable columns of the table, in display order. */
const COLUMNS: { key: PurgatorySortKey; label: string; align?: "left" | "right"; className: string }[] = [
  { key: "name", label: "Item", className: "px-3 sm:px-4 w-full sm:w-auto" },
  { key: "brand", label: "Brand", className: "hidden sm:table-cell px-4" },
  { key: "category", label: "Category", className: "px-3 sm:px-4" },
  { key: "value", label: "Value", align: "right", className: "hidden sm:table-cell px-4" },
  { key: "acquired", label: "Acquired", align: "right", className: "hidden sm:table-cell px-4" },
  { key: "purgatoryDate", label: "Age", align: "right", className: "px-2 sm:px-4 w-16 sm:w-28" },
];

const CHECKBOX = "h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer";
const BULK_BTN = "text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap";

export default function PurgatoryClient({ initialItems }: { initialItems: Item[] }) {
  const currencySymbol = getCurrencySymbol();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showUndoToast } = useUndoToast();

  const initialQuery = searchParams.get("q") ?? "";
  const initialCategory = searchParams.get("category") ?? "all";
  const initialPage = parseInt(searchParams.get("page") ?? "1", 10) || 1;
  const rawSortKey = searchParams.get("sortKey") as PurgatorySortKey | null;
  const initialSortKey: PurgatorySortKey = rawSortKey && SORTABLE_KEYS.includes(rawSortKey) ? rawSortKey : "purgatoryDate";
  const rawSortDir = searchParams.get("sortDir") as SortDirection | null;
  const initialSortDir: SortDirection = rawSortDir === "asc" ? "asc" : "desc";

  const [items, setItems] = useState<Item[]>(initialItems);
  const [query, setQuery] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = usePageSize();
  const [sort, setSort] = useState<{ key: PurgatorySortKey; direction: SortDirection }>({ key: initialSortKey, direction: initialSortDir });
  const [offloadingItem, setOffloadingItem] = useState<Item | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // The unified editor drawer — the same one Inventory opens.
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkOffload, setConfirmBulkOffload] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { userCategories, subOptions } = useUserCategories();
  const categoryChoices = useMemo(
    () => (userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES),
    [userCategories]
  );
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items]);

  useTableShortcuts(searchInputRef, () => setEditingCell(null));

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.brand && item.brand.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q) ||
        (item.location && item.location.toLowerCase().includes(q)) ||
        (item.description && item.description.toLowerCase().includes(q))
      );
    });
  }, [items, query, categoryFilter]);

  const sortedItems = useMemo(() => {
    const dir = sort.direction === "asc" ? 1 : -1;
    return [...filteredItems].sort((a, b) => {
      if (sort.key === "purgatoryDate") return ((daysSinceDate(a.purgatoryDate) ?? -1) - (daysSinceDate(b.purgatoryDate) ?? -1)) * dir;
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
      if (sort.key === "brand") return (a.brand || "").localeCompare(b.brand || "") * dir;
      if (sort.key === "category") return a.category.localeCompare(b.category) * dir;
      if (sort.key === "value") return ((a.currentValue ?? -1) - (b.currentValue ?? -1)) * dir;
      if (sort.key === "acquired") return (a.purchaseDate ?? "").localeCompare(b.purchaseDate ?? "") * dir;
      return 0;
    });
  }, [filteredItems, sort]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = useMemo(
    () => sortedItems.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedItems, safePage, pageSize]
  );

  const pageIds = useMemo(() => paginatedItems.map((i) => i.id), [paginatedItems]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear: clearSelection, removeId } = useBulkSelection(pageIds);

  const toggleSort = (key: PurgatorySortKey) => {
    setSort((curr) => {
      if (curr.key === key) return { key, direction: curr.direction === "asc" ? "desc" : "asc" };
      return { key, direction: key === "purgatoryDate" || key === "value" ? "desc" : "asc" };
    });
  };

  // Keep the URL in step with the view so a reload restores it.
  useEffect(() => {
    const sp = new URLSearchParams();
    if (page > 1) sp.set("page", String(page));
    if (query.trim()) sp.set("q", query.trim());
    if (categoryFilter && categoryFilter !== "all") sp.set("category", categoryFilter);
    if (sort.key !== "purgatoryDate") sp.set("sortKey", sort.key);
    if (sort.direction !== "desc") sp.set("sortDir", sort.direction);
    const qs = sp.toString();
    window.history.replaceState(null, "", `/purgatory${qs ? `?${qs}` : ""}`);
  }, [page, query, categoryFilter, sort]);

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    setPage(1);
  }, [query, categoryFilter]);

  const saveInline = async (id: number, patch: Record<string, unknown>) => {
    setEditingCell(null);
    setSaveError(null);
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...data.item } : it)));
      } else {
        setSaveError("Failed to save changes.");
      }
    } catch {
      setSaveError("Network error while saving.");
    }
  };

  const isEditing = (id: number, field: string) => editingCell?.itemId === id && editingCell.field === field;

  const deleteItemPermanently = async (item: Item) => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        removeId(item.id);
        setEditingItem(null);
        setDeletingItem(null);
        router.refresh();
      } else {
        setSaveError("Failed to delete item.");
      }
    } catch {
      setSaveError("Failed to delete item.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const executeBulkAction = async (action: "restore" | "offload" | "delete" | "category", extra: Record<string, unknown> = {}) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setSaveError(null);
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
      if (action === "restore" || action === "offload" || action === "delete") {
        setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) =>
          prev.map((i) => (selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i))
        );
      }
      clearSelection();
      setConfirmBulkDelete(false);
      setConfirmBulkOffload(false);
      setShowBulkCategoryModal(false);
      if (action === "restore" || action === "offload") router.refresh();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const restore = async (item: Item) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/items/${item.id}/purgatory`, { method: "DELETE" });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        removeId(item.id);
        showUndoToast({
          message: `Restored “${item.name}” to inventory`,
          onUndo: async () => {
            const r = await fetch(`/api/items/${item.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "purgatory", purgatoryDate: item.purgatoryDate }),
            });
            if (r.ok) {
              const data = await r.json().catch(() => ({}));
              setItems((prev) => [data.item ?? item, ...prev]);
            }
          },
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleOffloaded = (updated: Item) => {
    setItems((prev) => prev.filter((i) => i.id !== updated.id));
    removeId(updated.id);
    setOffloadingItem(null);
  };

  const bulkActions = [
    { key: "restore", label: "Restore", title: "Restore selected items to inventory", Icon: IconUndo, tone: "", run: () => executeBulkAction("restore") },
    { key: "offload", label: "Offload", title: "Offload selected items", Icon: IconCheck, tone: "text-clay hover:bg-clay-soft", run: () => setConfirmBulkOffload(true) },
    { key: "category", label: "Category", title: "Change category for selected items", Icon: IconTag, tone: "", run: () => setShowBulkCategoryModal(true) },
    { key: "delete", label: "Delete", title: "Delete selected items permanently", Icon: IconTrash, tone: "", run: () => setConfirmBulkDelete(true) },
  ];

  return (
    <div className="space-y-5">
      <header className="animate-rise flex flex-wrap items-end justify-between gap-4">
        <div className="flex w-full flex-row items-center gap-2 sm:flex-wrap sm:items-end xl:justify-between">
          <div className="min-w-0 flex-1 xl:max-w-[260px]">
            <label className="label hidden sm:block" htmlFor="purgatory-q">
              Search
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint">
                <IconSearch width={15} height={15} />
              </span>
              <input
                ref={searchInputRef}
                id="purgatory-q"
                className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2"
                placeholder="Search purgatory…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="w-32 sm:w-40 shrink-0">
            <label className="label hidden sm:block" htmlFor="purgatory-cat">
              Category
            </label>
            <select
              id="purgatory-cat"
              className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {formatCategory(c)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      {saveError && (
        <div className="card border-danger-line bg-danger-soft p-4 text-sm text-danger flex items-center justify-between gap-3">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)} className="text-xs font-semibold hover:underline shrink-0" aria-label="Dismiss error">
            Dismiss
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-faint">
              <IconBox width={22} height={22} />
            </span>
            <h3 className="display text-xl">Purgatory is empty</h3>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              You haven&apos;t staged any items to get rid of yet. Click the <strong>flame</strong> icon on any item in your inventory to stage it here.
            </p>
            <Link href="/items" className="btn-primary mt-5">
              Go to inventory
            </Link>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Small screens: stacked cards */}
          <PurgatoryMobileList
            items={paginatedItems}
            selectedIds={selectedIds}
            busyId={busyId}
            onToggle={toggleOne}
            onOpen={setEditingItem}
            onRestore={restore}
            onOffload={setOffloadingItem}
            onDelete={setDeletingItem}
          />

          {/* Large screens: the table */}
          <div className="hidden sm:block relative overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th scope="col" className="w-10 px-3 sm:px-4 py-2.5 align-middle text-center">
                    <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={toggleAllPage} className={CHECKBOX} />
                  </th>
                  {COLUMNS.map((col) => (
                    <SortableTh
                      key={col.key}
                      label={col.label}
                      align={col.align ?? "left"}
                      active={sort.key === col.key}
                      direction={sort.direction}
                      onSort={() => toggleSort(col.key)}
                      className={col.className}
                    />
                  ))}
                  <th scope="col" className="hidden sm:table-cell px-4 py-2.5 align-middle text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setEditingItem(item)}
                    className="h-[52px] sm:h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash cursor-pointer"
                  >
                    <td className="w-10 px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-center" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => toggleOne(item.id)} className={CHECKBOX} />
                    </td>
                    <th scope="row" className="px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-left font-normal">
                      <span className="font-medium text-ink hover:text-accent transition-colors inline-block cursor-pointer">
                        <ItemNameContent item={item} />
                      </span>
                    </th>
                    <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle text-[13px] text-ink-soft">
                      <InlineCell
                        editing={isEditing(item.id, "brand")}
                        onStartEdit={() => setEditingCell({ itemId: item.id, field: "brand" })}
                        onSave={(v) => saveInline(item.id, { brand: v.trim() })}
                        onCancel={() => setEditingCell(null)}
                        type="text"
                        value={item.brand || ""}
                        title="Click to edit brand"
                        editorClassName="max-w-[120px]"
                      >
                        {item.brand || <span className="text-muted/60">—</span>}
                      </InlineCell>
                    </td>
                    <td className="px-3 sm:px-4 py-2 sm:py-2.5 align-middle whitespace-nowrap">
                      {isEditing(item.id, "category") ? (
                        <InlineEditor
                          type="select"
                          value={item.category}
                          options={categoryChoices.map((c) => ({ value: c, label: formatCategory(c) }))}
                          onSave={(v) => saveInline(item.id, { category: v })}
                          onCancel={() => setEditingCell(null)}
                        />
                      ) : isEditing(item.id, "subcategory") ? (
                        <InlineEditor
                          type="select"
                          value={item.subcategory || ""}
                          className="max-w-[160px]"
                          options={[{ value: "", label: "None" }, ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s }))]}
                          onSave={(v) => saveInline(item.id, { subcategory: v })}
                          onCancel={() => setEditingCell(null)}
                        />
                      ) : (
                        <CategoryTag
                          category={item.category}
                          subcategory={item.subcategory}
                          showSubcategory
                          onCategoryClick={(e) => {
                            e.stopPropagation();
                            setEditingCell({ itemId: item.id, field: "category" });
                          }}
                          onSubcategoryClick={(e) => {
                            e.stopPropagation();
                            setEditingCell({ itemId: item.id, field: "subcategory" });
                          }}
                        />
                      )}
                    </td>
                    <td className="hidden sm:table-cell tabular px-4 py-2 sm:py-2.5 align-middle text-right text-[13px] font-medium text-ink">
                      <InlineCell
                        editing={isEditing(item.id, "value")}
                        onStartEdit={() => setEditingCell({ itemId: item.id, field: "value" })}
                        onSave={(v) => saveInline(item.id, { currentValue: v.trim() === "" ? null : Number(v) })}
                        onCancel={() => setEditingCell(null)}
                        type="number"
                        value={item.currentValue === null ? "" : String(item.currentValue)}
                        title="Click to edit value"
                        className="tabular justify-end"
                        editorClassName="tabular max-w-[90px] text-right"
                      >
                        {formatMoney(item.currentValue)}
                      </InlineCell>
                    </td>
                    <td className="hidden sm:table-cell tabular px-4 py-2 sm:py-2.5 align-middle text-right text-[13px] text-muted">
                      <InlineCell
                        editing={isEditing(item.id, "acquired")}
                        onStartEdit={() => setEditingCell({ itemId: item.id, field: "acquired" })}
                        onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })}
                        onCancel={() => setEditingCell(null)}
                        type="text"
                        value={item.purchaseDate || ""}
                        placeholder="YYYY-MM-DD or Q1 2024"
                        title="Click to edit acquired date"
                        className="tabular justify-end"
                        editorClassName="tabular max-w-[120px] text-right"
                      >
                        {formatQuarter(item.purchaseDate)}
                      </InlineCell>
                    </td>
                    <td className="tabular px-2 sm:px-4 py-2 sm:py-2.5 align-middle text-right text-[13px] text-muted whitespace-nowrap w-16 sm:w-28" onClick={(e) => e.stopPropagation()}>
                      <DaysRing days={daysSinceDate(item.purgatoryDate)} />
                    </td>
                    <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle text-right">
                      <PurgatoryRowActions
                        busy={busyId === item.id}
                        onRestore={() => restore(item)}
                        onOffload={() => setOffloadingItem(item)}
                        onDelete={() => setDeletingItem(item)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PageSizePagination
            currentPage={safePage}
            totalItems={sortedItems.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {offloadingItem && (
        <OffloadModal item={offloadingItem} onClose={() => setOffloadingItem(null)} onSuccess={handleOffloaded} />
      )}

      {/* The unified editor drawer — the same one Inventory opens. */}
      <ItemEditorDrawer
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={(saved) => setItems((prev) => prev.map((it) => (it.id === saved.id ? { ...it, ...saved } : it)))}
        onRemoved={(id, reason) => {
          setItems((prev) => prev.filter((it) => it.id !== id));
          removeId(id);
          setEditingItem(null);
          if (reason === "restored") router.refresh();
        }}
        onDuplicated={(dup) => {
          // A copy of a purgatory item comes back as "owned", so it belongs to
          // the inventory rather than to this list.
          if (dup.status === "purgatory") setItems((prev) => [dup, ...prev]);
          else router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete item permanently?"
        message={
          deletingItem ? (
            <>
              Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be completely removed as if it was made by mistake, and won&apos;t count as offloaded or kept.
            </>
          ) : ""
        }
        confirmLabel="Delete permanently"
        busy={deleteBusy}
        onConfirm={() => {
          if (deletingItem) deleteItemPermanently(deletingItem);
        }}
        onCancel={() => setDeletingItem(null)}
      />

      <BulkActionBar selectedCount={selectedIds.size} onClear={clearSelection}>
        {bulkActions.map(({ key, label, title, Icon, tone, run }) => (
          <button
            key={key}
            type="button"
            onClick={run}
            disabled={bulkBusy}
            title={title}
            className={`${key === "delete" ? "btn-danger" : "btn-secondary"} ${BULK_BTN} ${tone}`}
          >
            <Icon width={14} height={14} className="shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </BulkActionBar>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} permanently?`}
        message={
          <>
            Are you sure you want to permanently delete <strong>{selectedIds.size}</strong> selected item
            {selectedIds.size === 1 ? "" : "s"}? Their photos and histories will be permanently removed.
          </>
        }
        confirmLabel="Delete selected"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("delete")}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={confirmBulkOffload}
        title={`Offload ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"}?`}
        message={
          <>
            Mark <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} as offloaded with {currencySymbol}0 return?
          </>
        }
        confirmLabel="Offload selected"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("offload")}
        onCancel={() => setConfirmBulkOffload(false)}
      />

      <BulkCategoryModal
        open={showBulkCategoryModal}
        count={selectedIds.size}
        categories={categoryChoices}
        busy={bulkBusy}
        onApply={(category) => executeBulkAction("category", { category })}
        onCancel={() => setShowBulkCategoryModal(false)}
      />
    </div>
  );
}
