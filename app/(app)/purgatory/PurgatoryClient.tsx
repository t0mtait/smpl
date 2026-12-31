"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useItemActions, type BulkAction } from "@/components/useItemActions";
import { isPurgatoryItem } from "@/lib/domain";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { daysSinceDateIn } from "@/lib/dates";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox } from "@/components/icons";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import OffloadModal from "./OffloadModal";
import { useCellEditing } from "@/components/table/useCellEditing";
import PurgatoryMobileList from "./PurgatoryMobileList";
import { PurgatoryDialogs } from "./PurgatoryDialogs";
import { PurgatoryTable, type PurgatorySortKey } from "./PurgatoryTable";
import { FilterChips } from "@/components/phone";
import { SearchField } from "@/components/SearchField";

type SortDirection = "asc" | "desc";

const SORTABLE_KEYS: PurgatorySortKey[] = ["name", "brand", "category", "value", "acquired", "purgatoryDate"];

export default function PurgatoryClient({
  initialItems,
  initialCategories,
}: {
  initialItems: Item[];
  initialCategories: UserCategoryGroup[];
}) {
  const tz = useTimezone();
  const currencySymbol = getCurrencySymbol();
  const searchParams = useSearchParams();

  const initialQuery = searchParams.get("q") ?? "";
  const initialCategory = searchParams.get("category") ?? "all";
  const initialPage = parseInt(searchParams.get("page") ?? "1", 10) || 1;
  const rawSortKey = searchParams.get("sortKey") as PurgatorySortKey | null;
  const initialSortKey: PurgatorySortKey = rawSortKey && SORTABLE_KEYS.includes(rawSortKey) ? rawSortKey : "purgatoryDate";
  const rawSortDir = searchParams.get("sortDir") as SortDirection | null;
  const initialSortDir: SortDirection = rawSortDir === "asc" ? "asc" : "desc";

  const [saveError, setSaveError] = useState<string | null>(null);
  const actions = useItemActions(initialItems, isPurgatoryItem, setSaveError);
  const { items } = actions;
  const [query, setQuery] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(initialPage);
  const [sort, setSort] = useState<{ key: PurgatorySortKey; direction: SortDirection }>({ key: initialSortKey, direction: initialSortDir });
  const [offloadingItem, setOffloadingItem] = useState<Item | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  // The unified editor drawer — the same one Inventory opens.
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkOffload, setConfirmBulkOffload] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { userCategories, subOptions } = useUserCategories(initialCategories);
  const categoryChoices = useMemo(
    () => (userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES),
    [userCategories]
  );
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items]);

  const editing = useCellEditing((id, patch) => void actions.save(id, patch));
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
      if (sort.key === "purgatoryDate") return ((daysSinceDateIn(a.purgatoryDate, tz) ?? -1) - (daysSinceDateIn(b.purgatoryDate, tz) ?? -1)) * dir;
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
      if (sort.key === "brand") return (a.brand || "").localeCompare(b.brand || "") * dir;
      if (sort.key === "category") return a.category.localeCompare(b.category) * dir;
      if (sort.key === "value") return ((a.currentValue ?? -1) - (b.currentValue ?? -1)) * dir;
      if (sort.key === "acquired") return (a.purchaseDate ?? "").localeCompare(b.purchaseDate ?? "") * dir;
      return 0;
    });
  }, [filteredItems, sort, tz]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = useMemo(
    () => sortedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [sortedItems, safePage]
  );

  const pageIds = useMemo(() => paginatedItems.map((i) => i.id), [paginatedItems]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear: clearSelection, setSelectedIds } = useBulkSelection(pageIds, items);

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
    const url = `/purgatory${qs ? `?${qs}` : ""}`;
    // Next treats this call as a page change, even to the same address. Making it
    // while the page opens can cancel the person's next tap on another page.
    if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, "", url);
  }, [page, query, categoryFilter, sort]);

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    setPage(1);
  }, [query, categoryFilter]);

  const deleteItem = (item: Item) => {
    setDeletingItem(null);
    actions.remove(item);
  };

  const executeBulkAction = async (action: BulkAction, category?: string) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    clearSelection();
    setConfirmBulkDelete(false);
    setConfirmBulkOffload(false);
    setShowBulkCategoryModal(false);
    // Select them again after a failure, so trying again is one tap.
    if (!(await actions.bulk(action, ids, category))) setSelectedIds(new Set(ids));
  };

  const offload = (item: Item, details: Record<string, unknown>) => {
    setOffloadingItem(null);
    actions.offload(item, details);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
          <SearchField id="purgatory-q" inputRef={searchInputRef} value={query} onChange={setQuery} names={items.map((i) => i.name)}
            filters={{ open: showFilters, active: categoryFilter !== "all", onToggle: () => setShowFilters(!showFilters) }} />
          {showFilters ? (
            <FilterChips
              groups={[{
                label: "Category",
                value: categoryFilter,
                onChange: setCategoryFilter,
                options: [{ value: "all", label: "All" }, ...categories.map((c) => ({ value: c, label: formatCategory(c) }))],
              }]}
            />
          ) : null}
          <p className="text-[13px] leading-snug text-muted sm:hidden">
            Park what you are unsure about. After 30 days, keep it or let it go.
          </p>
          <div className="hidden w-40 shrink-0 sm:block">
            <label className="label hidden sm:block" htmlFor="purgatory-cat">
              Category
            </label>
            <select
              id="purgatory-cat"
              className="input text-xs sm:text-sm h-10 px-2 py-1.5"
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
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-muted">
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
            onToggle={toggleOne}
            onOpen={setEditingItem}
            onRestore={actions.restore}
            onOffload={setOffloadingItem}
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
            categoryChoices={categoryChoices}
            subOptions={subOptions}
            onOpen={setEditingItem}
            onRestore={actions.restore}
            onOffload={setOffloadingItem}
            onDelete={setDeletingItem}
          />
          <Pagination
            currentPage={safePage}
            totalItems={sortedItems.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {offloadingItem && (
        <OffloadModal item={offloadingItem} onClose={() => setOffloadingItem(null)} onOffload={offload} />
      )}

      {/* The unified editor drawer — the same one Inventory opens. */}
      <ItemEditorDrawer
        item={editingItem}
        actions={actions}
        onClose={() => setEditingItem(null)}
        onReopen={setEditingItem}
        initialCategories={initialCategories}
        onOffload={setOffloadingItem}
      />

      <PurgatoryDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clearSelection}
        onSelectAll={allPageSelected ? undefined : toggleAllPage}
        onBulkAction={executeBulkAction}
        deletingItem={deletingItem}
        setDeletingItem={setDeletingItem}
        onDeleteItem={deleteItem}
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
