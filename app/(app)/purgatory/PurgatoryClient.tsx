"use client";

import { useUndoToast } from "@/components/UndoToast";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { daysSinceDate } from "@/lib/dates";
import { useUserCategories } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox, IconSearch } from "@/components/icons";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import OffloadModal from "./OffloadModal";
import { useCellEditing } from "@/components/table/useCellEditing";
import PurgatoryMobileList from "./PurgatoryMobileList";
import { PurgatoryDialogs } from "./PurgatoryDialogs";
import { PurgatoryTable, type PurgatorySortKey } from "./PurgatoryTable";

type SortDirection = "asc" | "desc";

const SORTABLE_KEYS: PurgatorySortKey[] = ["name", "brand", "category", "value", "acquired", "purgatoryDate"];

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

  const editing = useCellEditing((id, patch) => saveInline(id, patch));
  useTableShortcuts(searchInputRef, editing.cancel);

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

          <PurgatoryTable
            items={paginatedItems}
            sort={sort}
            onSort={toggleSort}
            selectedIds={selectedIds}
            allPageSelected={allPageSelected}
            onToggleOne={toggleOne}
            onToggleAll={toggleAllPage}
            editing={editing}
            busyId={busyId}
            categoryChoices={categoryChoices}
            subOptions={subOptions}
            onOpen={setEditingItem}
            onRestore={restore}
            onOffload={setOffloadingItem}
            onDelete={setDeletingItem}
          />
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

      <PurgatoryDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clearSelection}
        bulkBusy={bulkBusy}
        onBulkAction={executeBulkAction}
        deletingItem={deletingItem}
        setDeletingItem={setDeletingItem}
        deleteBusy={deleteBusy}
        onDeleteItem={deleteItemPermanently}
        confirmBulkDelete={confirmBulkDelete}
        setConfirmBulkDelete={setConfirmBulkDelete}
        confirmBulkOffload={confirmBulkOffload}
        setConfirmBulkOffload={setConfirmBulkOffload}
        showBulkCategoryModal={showBulkCategoryModal}
        setShowBulkCategoryModal={setShowBulkCategoryModal}
        categoryChoices={categoryChoices}
        currencySymbol={currencySymbol}
      />
    </div>
  );
}
