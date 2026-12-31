"use client";

import { useItemActions, type BulkAction } from "@/components/useItemActions";
import { isOffloadedItem } from "@/lib/domain";
import { useEffect, useMemo, useRef, useState } from "react";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import type { Item } from "@/lib/db";
import { quarterToOrder } from "@/lib/dates";
import { CATEGORIES, formatCategory } from "@/lib/format";
import { BulkActionBar } from "@/components/BulkActionBar";
import { SOLID } from "@/components/phone";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { IconBox, IconTag, IconTrash, IconUndo } from "@/components/icons";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { useCellEditing } from "@/components/table/useCellEditing";
import { OffloadedFilterBar } from "./OffloadedFilterBar";
import { OffloadedMobileList } from "./OffloadedMobileList";
import { OffloadedTable, type OffloadedSortKey } from "./OffloadedTable";

export default function OffloadedClient({
  initialItems,
  initialCategories,
  saleAmounts,
  disposalDates = {},
  currentQuarterLabel = "",
  initialQuarterFilter = "all",
}: {
  initialItems: Item[];
  initialCategories: UserCategoryGroup[];
  saleAmounts: Record<number, number>;
  disposalDates?: Record<number, string>;
  currentQuarterLabel?: string;
  initialQuarterFilter?: "all" | "this_quarter";
}) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const actions = useItemActions(initialItems, isOffloadedItem, setSaveError);
  const { items } = actions;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [quarterFilter, setQuarterFilter] = useState<"all" | "this_quarter">(initialQuarterFilter);
  const [page, setPage] = useState(1);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  const [drawerItem, setDrawerItem] = useState<Item | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<{ key: OffloadedSortKey; direction: "asc" | "desc" }>({ key: "offloaded", direction: "desc" });
  const { userCategories, subOptions } = useUserCategories(initialCategories);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, categoryFilter, quarterFilter]);

  const editing = useCellEditing((id, patch) => void actions.save(id, patch));
  useTableShortcuts(searchInputRef, editing.cancel);

  const toggleSort = (key: OffloadedSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "return" || key === "acquired" || key === "offloaded" ? "desc" : "asc" }
    );
  };

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))].sort(), [items]);
  const curQuarterOrder = useMemo(() => (currentQuarterLabel ? quarterToOrder(currentQuarterLabel) : null), [currentQuarterLabel]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (quarterFilter === "this_quarter" && curQuarterOrder !== null) {
        const dispDate = disposalDates[item.id];
        const ord = quarterToOrder(item.offloadedDate) ?? (dispDate ? quarterToOrder(dispDate) : null);
        if (ord !== curQuarterOrder) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.brand && item.brand.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q) ||
        (item.subcategory && item.subcategory.toLowerCase().includes(q)) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [items, query, statusFilter, categoryFilter, quarterFilter, curQuarterOrder, disposalDates]);

  const sorted = useMemo(() => {
    const dir = sort.direction === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case "name": return a.name.localeCompare(b.name) * dir;
        case "brand": return (a.brand || "").localeCompare(b.brand || "") * dir;
        case "category": return a.category.localeCompare(b.category) * dir;
        case "status": return a.status.localeCompare(b.status) * dir;
        case "return": {
          const av = a.status === "sold" ? (saleAmounts[a.id] ?? -1) : -1;
          const bv = b.status === "sold" ? (saleAmounts[b.id] ?? -1) : -1;
          return (av - bv) * dir;
        }
        case "acquired": {
          const ao = quarterToOrder(a.purchaseDate) ?? -1;
          const bo = quarterToOrder(b.purchaseDate) ?? -1;
          return (ao - bo) * dir;
        }
        case "offloaded": {
          const ao = quarterToOrder(a.offloadedDate) ?? quarterToOrder(disposalDates[a.id]) ?? -1;
          const bo = quarterToOrder(b.offloadedDate) ?? quarterToOrder(disposalDates[b.id]) ?? -1;
          return (ao - bo) * dir;
        }
      }
    });
  }, [filtered, sort, saleAmounts, disposalDates]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [sorted, safePage]);
  const pageIds = useMemo(() => paginated.map((i) => i.id), [paginated]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear, setSelectedIds } = useBulkSelection(pageIds, items);

  const categoryChoices = useMemo(() => (userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES), [userCategories]);
  const categoryOptions = useMemo(() => categoryChoices.map((c) => ({ value: c, label: formatCategory(c) })), [categoryChoices]);
  const optionsForCategory = (item: Item) =>
    categoryOptions.some((o) => o.value === item.category)
      ? categoryOptions
      : [{ value: item.category, label: formatCategory(item.category) }, ...categoryOptions];
  const optionsForSubcategory = (item: Item) => [
    { value: "", label: "None" },
    ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s })),
  ];

  const deleteItem = (item: Item) => {
    setDeletingItem(null);
    actions.remove(item);
  };

  const executeBulkAction = async (action: BulkAction, category?: string) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    clear();
    setConfirmBulkDelete(false);
    setShowBulkCategoryModal(false);
    // Select them again after a failure, so trying again is one tap.
    if (!(await actions.bulk(action, ids, category))) setSelectedIds(new Set(ids));
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <OffloadedFilterBar
        searchInputRef={searchInputRef}
        query={query}
        onQueryChange={setQuery}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        categoryFilter={categoryFilter}
        onCategoryChange={setCategoryFilter}
        categories={categories}
        quarterFilter={quarterFilter}
        onQuarterChange={setQuarterFilter}
        currentQuarterLabel={currentQuarterLabel}
        names={items.map((i) => i.name)}
      />

      {quarterFilter === "this_quarter" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-accent-soft/45 px-4 py-2.5 rounded-xl border border-accent/40">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-fg">Active filter</span>
            <span className="text-ink-soft">Showing items offloaded in <strong className="text-ink font-semibold">this quarter ({currentQuarterLabel})</strong></span>
          </div>
          <button type="button" onClick={() => setQuarterFilter("all")} className="text-accent hover:underline font-semibold">Clear filter ×</button>
        </div>
      )}

      {saveError && (
        <div className="card border-danger-line bg-danger-soft p-4 text-sm text-danger flex items-center justify-between gap-3">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)} className="text-xs font-semibold hover:underline shrink-0" aria-label="Dismiss error">Dismiss</button>
        </div>
      )}

      {/* A table on desktop, stacked cards on a phone */}
      {filtered.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-muted"><IconBox width={22} height={22} /></span>
            <h3 className="display text-xl">{items.length === 0 ? "No offloaded items yet" : "No matches found"}</h3>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              {items.length === 0 ? "When items leave your life through sale, donation, or disposal, they appear here." : "Try adjusting your search or filters."}
            </p>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <OffloadedTable
            items={paginated}
            sort={sort}
            onSort={toggleSort}
            selectedIds={selectedIds}
            allPageSelected={allPageSelected}
            onToggleOne={toggleOne}
            onToggleAll={toggleAllPage}
            editing={editing}
            saleAmounts={saleAmounts}
            optionsForCategory={optionsForCategory}
            optionsForSubcategory={optionsForSubcategory}
            onOpen={setDrawerItem}
            onRestore={actions.restore}
            onDelete={setDeletingItem}
          />

          <OffloadedMobileList
            items={paginated}
            selectedIds={selectedIds}
            saleAmounts={saleAmounts}
            onToggle={toggleOne}
            onOpen={setDrawerItem}
          />

          <Pagination currentPage={safePage} totalItems={filtered.length} onPageChange={setPage} />
        </div>
      )}

      {/* The same slide-over editor Inventory uses */}
      <ItemEditorDrawer
        item={drawerItem}
        actions={actions}
        onClose={() => setDrawerItem(null)}
        onReopen={setDrawerItem}
        initialCategories={initialCategories}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete item?"
        message={deletingItem ? (<>Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be removed as if it was made by mistake, and won&apos;t count in your offloaded or sales history. You can restore it from Account for 30 days.</>) : ""}
        confirmLabel="Delete"
        onConfirm={() => { if (deletingItem) deleteItem(deletingItem); }}
        onCancel={() => setDeletingItem(null)}
      />

      {/* Floating bulk action bar */}
      <BulkActionBar selectedCount={selectedIds.size} onClear={clear} onSelectAll={allPageSelected ? undefined : toggleAllPage}>
        <button type="button" onClick={() => executeBulkAction("restore")} className={`btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap ${SOLID.accent}`} title="Restore selected items to inventory"><IconUndo width={14} height={14} className="shrink-0" /><span>Restore</span></button>
        <button type="button" onClick={() => setShowBulkCategoryModal(true)} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Change category for selected items"><IconTag width={14} height={14} className="shrink-0 max-sm:hidden" /><span>Category</span></button>
        <button type="button" onClick={() => setConfirmBulkDelete(true)} className={`btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap ${SOLID.danger}`} title="Delete selected items"><IconTrash width={14} height={14} className="shrink-0" /><span>Delete</span></button>
      </BulkActionBar>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"}?`}
        message={<>Are you sure you want to delete <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"}? You can restore them from Account for 30 days.</>}
        confirmLabel="Delete selected"
        onConfirm={() => executeBulkAction("delete")}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <BulkCategoryModal
        open={showBulkCategoryModal}
        count={selectedIds.size}
        categories={categoryChoices}
        onApply={(category) => executeBulkAction("category", category)}
        onCancel={() => setShowBulkCategoryModal(false)}
      />
    </div>
  );
}
