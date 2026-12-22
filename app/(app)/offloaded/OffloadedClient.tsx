"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Item } from "@/lib/db";
import { quarterToOrder } from "@/lib/dates";
import { CATEGORIES, formatCategory } from "@/lib/format";
import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { ShareWinModal } from "@/components/ShareWinModal";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories } from "@/components/useUserCategories";
import { IconBox, IconTag, IconTrash, IconUndo } from "@/components/icons";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import { useCellEditing } from "@/components/table/useCellEditing";
import { OffloadedFilterBar } from "./OffloadedFilterBar";
import { OffloadedMobileList } from "./OffloadedMobileList";
import { OffloadedTable, type OffloadedSortKey } from "./OffloadedTable";

export default function OffloadedClient({
  initialItems,
  saleAmounts,
  disposalDates = {},
  currentQuarterLabel = "",
  initialQuarterFilter = "all",
  ownedCount = 0,
}: {
  initialItems: Item[];
  saleAmounts: Record<number, number>;
  disposalDates?: Record<number, string>;
  currentQuarterLabel?: string;
  initialQuarterFilter?: "all" | "this_quarter";
  ownedCount?: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(initialItems);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [quarterFilter, setQuarterFilter] = useState<"all" | "this_quarter">(initialQuarterFilter);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [drawerItem, setDrawerItem] = useState<Item | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<{ key: OffloadedSortKey; direction: "asc" | "desc" }>({ key: "offloaded", direction: "desc" });
  const { userCategories, subOptions } = useUserCategories();

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, categoryFilter, quarterFilter]);

  const editing = useCellEditing((id, patch) => saveInline(id, patch));
  useTableShortcuts(searchInputRef, editing.cancel);

  const toggleSort = (key: OffloadedSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "return" || key === "acquired" || key === "offloaded" ? "desc" : "asc" }
    );
  };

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

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => sorted.slice((safePage - 1) * pageSize, safePage * pageSize), [sorted, safePage, pageSize]);
  const pageIds = useMemo(() => paginated.map((i) => i.id), [paginated]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear, removeId } = useBulkSelection(pageIds);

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

  const restore = async (item: Item) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "PUT" });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        removeId(item.id);
        router.refresh();
      }
    } finally {
      setBusyId(null);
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
        setDrawerItem(null);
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

  const executeBulkAction = async (action: "restore" | "delete" | "category", extra: Record<string, unknown> = {}) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setBulkError(null);
    try {
      const res = await fetch("/api/items/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, itemIds: Array.from(selectedIds), ...extra }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Bulk action failed");
      }
      if (action === "restore" || action === "delete") {
        setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) => prev.map((i) => (selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i)));
      }
      clear();
      setConfirmBulkDelete(false);
      setShowBulkCategoryModal(false);
      if (action === "restore") router.refresh();
    } catch (err: unknown) {
      setBulkError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const soldItems = useMemo(() => items.filter((i) => i.status === "sold" && (saleAmounts[i.id] ?? 0) > 0), [items, saleAmounts]);
  const soldTotal = useMemo(() => soldItems.reduce((sum, i) => sum + (saleAmounts[i.id] ?? 0), 0), [soldItems, saleAmounts]);

  return (
    <div className="space-y-5">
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
        onShare={() => setShowShareModal(true)}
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
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-faint"><IconBox width={22} height={22} /></span>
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
            busyId={busyId}
            optionsForCategory={optionsForCategory}
            optionsForSubcategory={optionsForSubcategory}
            onOpen={setDrawerItem}
            onRestore={restore}
            onDelete={setDeletingItem}
          />

          <OffloadedMobileList
            items={paginated}
            selectedIds={selectedIds}
            saleAmounts={saleAmounts}
            busyId={busyId}
            onToggle={toggleOne}
            onOpen={setDrawerItem}
            onRestore={restore}
            onDelete={setDeletingItem}
          />

          <PageSizePagination currentPage={safePage} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </div>
      )}

      {/* The same slide-over editor Inventory uses */}
      <ItemEditorDrawer
        item={drawerItem}
        onClose={() => setDrawerItem(null)}
        onSaved={(saved) => {
          setItems((prev) => prev.map((it) => (it.id === saved.id ? { ...it, ...saved } : it)));
          setDrawerItem((cur) => (cur && cur.id === saved.id ? { ...cur, ...saved } : cur));
        }}
        onRemoved={(id) => {
          setItems((prev) => prev.filter((it) => it.id !== id));
          removeId(id);
          setDrawerItem(null);
          router.refresh();
        }}
        onDuplicated={(dup) => setItems((prev) => [dup, ...prev])}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete item permanently?"
        message={deletingItem ? (<>Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be completely removed as if it was made by mistake, and won&apos;t count in your offloaded or sales history.</>) : ""}
        confirmLabel="Delete permanently"
        busy={deleteBusy}
        onConfirm={() => { if (deletingItem) deleteItemPermanently(deletingItem); }}
        onCancel={() => setDeletingItem(null)}
      />

      <ShareWinModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        stats={{
          ownedCount,
          totalOffloaded: items.length,
          totalRecovered: soldTotal,
          soldCount: soldItems.length,
          donatedCount: items.filter((i) => i.status === "donated").length,
          disposedCount: items.filter((i) => i.status === "disposed").length,
        }}
      />

      {bulkError && <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">{bulkError}</div>}

      {/* Floating bulk action bar */}
      <BulkActionBar selectedCount={selectedIds.size} onClear={clear}>
        <button type="button" onClick={() => executeBulkAction("restore")} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Restore selected items to inventory"><IconUndo width={14} height={14} className="shrink-0" /><span>Restore</span></button>
        <button type="button" onClick={() => setShowBulkCategoryModal(true)} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Change category for selected items"><IconTag width={14} height={14} className="shrink-0" /><span>Category</span></button>
        <button type="button" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy} className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Delete selected items permanently"><IconTrash width={14} height={14} className="shrink-0" /><span>Delete</span></button>
      </BulkActionBar>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} permanently?`}
        message={<>Are you sure you want to permanently delete <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"}? Their photos and histories will be permanently removed.</>}
        confirmLabel="Delete selected"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("delete")}
        onCancel={() => setConfirmBulkDelete(false)}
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
