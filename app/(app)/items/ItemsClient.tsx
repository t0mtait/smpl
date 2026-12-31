"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useEffect, useMemo, useRef, useState, Suspense } from "react";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory } from "@/lib/format";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox, IconExport, IconPlus } from "@/components/icons";
import { ImportModal } from "@/components/dialogs";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useItemActions, type BulkAction } from "@/components/useItemActions";
import { useWrites } from "@/components/WritesProvider";
import { isActiveOwnedItem } from "@/lib/domain";
import { DEFAULT_SORT, filterItems, sortItems, toggleSort, type SortDirection, type SortKey, type SortState } from "@/lib/sort";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { ItemsFilterBar } from "./ItemsFilterBar";
import { useCellEditing } from "@/components/table/useCellEditing";
import { ItemsMobileList } from "./ItemsMobileList";
import { ItemsTable } from "./ItemsTable";
import { ItemsDialogs } from "./ItemsDialogs";

function InventoryInner({
  initialItems,
  initialCategories,
}: {
  initialItems: Item[];
  initialCategories: UserCategoryGroup[];
}) {
  const tz = useTimezone();
  const writes = useWrites();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const actions = useItemActions(initialItems, isActiveOwnedItem, setError);
  const { items } = actions;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const initialStatus = params.get("status");
  const [status, setStatus] = useState(initialStatus === "owned" ? "all" : (initialStatus ?? "all"));
  const [category, setCategory] = useState(params.get("category") ?? "all");
  const [subcategory, setSubcategory] = useState(params.get("subcategory") ?? "all");
  const [acquired, setAcquired] = useState(params.get("acquired") ?? "all");
  const eolParam = params.get("eol") === "this_quarter" ? "this_quarter" : "all";
  const [endOfLife, setEndOfLife] = useState(eolParam);
  const [page, setPage] = useState(1);
  const initialSortKey = (params.get("sort") as SortKey) ?? DEFAULT_SORT.key;
  const initialSortDir = (params.get("direction") as SortDirection) ?? DEFAULT_SORT.direction;
  const [sort, setSort] = useState<SortState>({ key: initialSortKey, direction: initialSortDir });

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

  // Follows the address both ways: Inventory in the menu shows everything again.
  useEffect(() => setEndOfLife(eolParam), [eolParam]);

  // General edit popup state (opened from clicking on the item name)
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  // Deletion state
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  // Bulk action state
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkPurgatory, setConfirmBulkPurgatory] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const { userCategories, subOptions } = useUserCategories(initialCategories);

  // Inline cell edit state: clicking on individual column values
  const editing = useCellEditing((id, patch) =>
    // A new brand can turn up a photo.
    void actions.save(id, patch, { findPhoto: "brand" in patch })
  );
  useTableShortcuts(searchInputRef, editing.cancel);

  const categories = useMemo(() => {
    const set = new Set(items.map((i) => i.category));
    return [...set].sort();
  }, [items]);

  const subcategories = useMemo(() => {
    if (category === "all") return [];
    const set = new Set(
      items.filter((i) => i.category === category && i.subcategory?.trim()).map((i) => i.subcategory.trim())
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
    () => filterItems(items, { query, status, category, subcategory, acquired, endOfLife }, tz),
    [items, status, category, subcategory, acquired, endOfLife, query, tz]
  );

  const sorted = useMemo(() => sortItems(filtered, sort, tz), [filtered, sort, tz]);

  useEffect(() => {
    setPage(1);
  }, [query, status, category, subcategory, acquired, endOfLife]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear, setSelectedIds } =
    useBulkSelection(paginatedItems.map((i) => i.id), items);

  const onSort = (key: SortKey) => setSort((current) => toggleSort(current, key));

  const executeBulkAction = async (action: BulkAction, category?: string) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    clear();
    setConfirmBulkDelete(false);
    setConfirmBulkPurgatory(false);
    setShowBulkCategoryModal(false);
    // Select them again after a failure, so trying again is one tap.
    if (!(await actions.bulk(action, ids, category))) setSelectedIds(new Set(ids));
  };

  const deleteItem = (item: Item) => {
    setDeletingItem(null);
    actions.remove(item);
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

  return (
    <div className="space-y-3 sm:space-y-5">
      <ItemsFilterBar
        searchInputRef={searchInputRef} query={query} onQueryChange={setQuery}
        status={status} onStatusChange={setStatus}
        category={category}
        onCategoryChange={(value) => { setCategory(value); setSubcategory("all"); }}
        subcategory={subcategory} onSubcategoryChange={setSubcategory}
        acquired={acquired} onAcquiredChange={setAcquired}
        endOfLife={endOfLife} onEndOfLifeChange={setEndOfLife}
        categories={categories} subcategories={subcategories}
        names={items.map((i) => i.name)}
        sort={sort} onSortChange={setSort}
      />

      {items.length > 0 ? (
        <div className="flex items-center justify-between gap-3 text-xs text-muted sm:hidden">
          <span>
            {filtered.length === items.length ? items.length : `${filtered.length} of ${items.length}`} owned
          </span>
          {status !== "all" || category !== "all" || acquired !== "all" || endOfLife !== "all" ? (
            <button
              type="button"
              onClick={() => {
                setStatus("all");
                setCategory("all");
                setSubcategory("all");
                setAcquired("all");
                setEndOfLife("all");
              }}
              className="-my-2 py-2 font-medium text-accent"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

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
      {filtered.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-muted">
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
            onOpen={openEditModal}
          />

          <ItemsTable
            items={paginatedItems}
            totalCount={sorted.length}
            sort={sort}
            onSort={onSort}
            selectedIds={selectedIds}
            allPageSelected={allPageSelected}
            onToggleOne={toggleOne}
            onToggleAll={toggleAllPage}
            editing={editing}
            categoryOptions={categoryOptions}
            subOptions={subOptions}
            onOpen={openEditModal}
            onMoveToPurgatory={actions.toPurgatory}
            onDelete={setDeletingItem}
          />

          <Pagination currentPage={safePage} totalItems={sorted.length}
            onPageChange={setPage} />
        </div>
      ) : null}

      <ItemEditorDrawer
        item={editingItem}
        actions={actions}
        onClose={() => setEditingItem(null)}
        onReopen={setEditingItem}
        initialCategories={initialCategories}
      />

      <ItemsDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clear}
        onSelectAll={allPageSelected ? undefined : toggleAllPage}
        onBulkAction={executeBulkAction}
        deletingItem={deletingItem}
        setDeletingItem={setDeletingItem}
        onDeleteItem={deleteItem}
        confirmBulkDelete={confirmBulkDelete}
        setConfirmBulkDelete={setConfirmBulkDelete}
        confirmBulkPurgatory={confirmBulkPurgatory}
        setConfirmBulkPurgatory={setConfirmBulkPurgatory}
        showBulkCategoryModal={showBulkCategoryModal}
        setShowBulkCategoryModal={setShowBulkCategoryModal}
        categoryChoices={categoryChoices}
      />

      {/* Spreadsheet Import Modal */}
      <ImportModal isOpen={showImportModal} onClose={() => setShowImportModal(false)} onSuccess={() => writes.invalidate()} />
    </div>
  );
}

export default function ItemsClient({
  initialItems,
  initialCategories,
}: {
  initialItems: Item[];
  initialCategories: UserCategoryGroup[];
}) {
  return (
    <Suspense fallback={null}>
      <InventoryInner initialItems={initialItems} initialCategories={initialCategories} />
    </Suspense>
  );
}
