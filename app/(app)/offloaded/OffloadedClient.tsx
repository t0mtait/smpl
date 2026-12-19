"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Item } from "@/lib/db";
import { quarterToOrder } from "@/lib/dates";
import { CATEGORIES, formatCategory, formatMoney, formatQuarter, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { CategoryTag, ItemNameContent, StatusTag } from "@/components/ui";
import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { ShareWinModal } from "@/components/ShareWinModal";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories } from "@/components/useUserCategories";
import { IconBox, IconSearch, IconSparkles, IconTag, IconTrash, IconUndo } from "@/components/icons";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import { SortableTh } from "@/components/table/SortableTh";
import { OffloadedMobileList } from "./OffloadedMobileList";

type OffloadedSortKey = "name" | "brand" | "category" | "status" | "return" | "acquired" | "offloaded";

const COLUMNS: { key: OffloadedSortKey; label: string; align: "left" | "right" }[] = [
  { key: "name", label: "Item", align: "left" },
  { key: "brand", label: "Brand", align: "left" },
  { key: "category", label: "Category", align: "left" },
  { key: "status", label: "Status", align: "left" },
  { key: "return", label: "Return", align: "right" },
  { key: "acquired", label: "Acquired", align: "right" },
  { key: "offloaded", label: "Offloaded", align: "right" },
];

const STATUS_OPTIONS = [
  { value: "sold", label: "Sold" },
  { value: "donated", label: "Donated" },
  { value: "disposed", label: "Disposed" },
  { value: "closed", label: "Closed" },
];

/** Shared cell padding — the table itself only renders at sm and up. */
const CELL = "px-4 py-2.5 align-middle";
const CELL_R = "px-4 py-2.5 align-middle text-right";
const QUARTER_CHIP = "inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular";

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
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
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

  useTableShortcuts(searchInputRef, () => setEditingCell(null));

  const toggleSort = (key: OffloadedSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "return" || key === "acquired" || key === "offloaded" ? "desc" : "asc" }
    );
  };

  const isEditing = (itemId: number, field: string) => editingCell?.itemId === itemId && editingCell.field === field;
  const startEdit = (itemId: number, field: string) => setEditingCell({ itemId, field });
  const cancelEdit = () => setEditingCell(null);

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
      {/* Search & filters */}
      <header className="animate-rise flex flex-wrap items-end justify-between gap-4">
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end xl:justify-between">
          <div className="min-w-[180px] flex-1 xl:max-w-[260px]">
            <label className="label hidden sm:block" htmlFor="offload-q">Search</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"><IconSearch width={15} height={15} /></span>
              <input ref={searchInputRef} id="offload-q" className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2" placeholder="Search offloaded items…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-3">
            <div className="sm:w-36">
              <label className="label hidden sm:block" htmlFor="offload-status">Status</label>
              <select id="offload-status" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="sold">Sold</option>
                <option value="donated">Donated</option>
                <option value="disposed">Disposed</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div className="sm:w-40">
              <label className="label hidden sm:block" htmlFor="offload-cat">Category</label>
              <select id="offload-cat" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">All categories</option>
                {categories.map((c) => (<option key={c} value={c}>{formatCategory(c)}</option>))}
              </select>
            </div>
            {currentQuarterLabel && (
              <div className="col-span-2 sm:col-span-1 sm:w-40">
                <label className="label hidden sm:block" htmlFor="offload-quarter">Quarter</label>
                <select id="offload-quarter" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={quarterFilter} onChange={(e) => setQuarterFilter(e.target.value === "this_quarter" ? "this_quarter" : "all")}>
                  <option value="all">All time</option>
                  <option value="this_quarter">This Qtr ({currentQuarterLabel})</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center">
            <button type="button" onClick={() => setShowShareModal(true)} className="btn-secondary text-xs sm:text-sm flex items-center gap-1.5" title="Share your declutter wins"><IconSparkles width={15} height={15} />Share win</button>
          </div>
        </div>
      </header>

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
          <div className="hidden sm:block relative overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th scope="col" className="w-10 px-4 py-2.5 align-middle text-center">
                    <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={toggleAllPage} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                  </th>
                  {COLUMNS.map((col) => (
                    <SortableTh key={col.key} label={col.label} active={sort.key === col.key} direction={sort.direction} onSort={() => toggleSort(col.key)} align={col.align} className="px-4" />
                  ))}
                  <th scope="col" className="px-4 py-2.5 align-middle text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((item) => {
                  const statusInfo = getItemStatusInfo(item);
                  return (
                    <tr key={item.id} className="h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                      <td className={`${CELL} w-10 text-center`} onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => toggleOne(item.id)} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                      </td>
                      <th scope="row" className={`${CELL} text-left font-normal`}>
                        <button type="button" onClick={() => setDrawerItem(item)} className="font-medium text-ink hover:text-accent transition-colors text-left inline-block cursor-pointer" title="Click to edit item"><ItemNameContent item={item} /></button>
                      </th>
                      <td className={`${CELL} text-[13px] text-ink-soft`}>
                        <InlineCell editing={isEditing(item.id, "brand")} onStartEdit={() => startEdit(item.id, "brand")} type="text" value={item.brand || ""} onSave={(v) => saveInline(item.id, { brand: v.trim() })} onCancel={cancelEdit} title="Click to edit brand">{item.brand || <span className="text-muted/60">—</span>}</InlineCell>
                      </td>
                      <td className={`${CELL} whitespace-nowrap`}>
                        {isEditing(item.id, "category") ? (
                          <InlineEditor type="select" value={item.category} options={optionsForCategory(item)} onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                        ) : isEditing(item.id, "subcategory") ? (
                          <InlineEditor type="select" value={item.subcategory || ""} options={optionsForSubcategory(item)} onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                        ) : (
                          <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }} onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                        )}
                      </td>
                      <td className={CELL}>
                        <InlineCell editing={isEditing(item.id, "status")} onStartEdit={() => startEdit(item.id, "status")} type="select" value={item.status} options={STATUS_OPTIONS} onSave={(v) => saveInline(item.id, { status: v })} onCancel={cancelEdit} title="Click to edit status"><StatusTag status={statusInfo} /></InlineCell>
                      </td>
                      <td className={`${CELL_R} tabular text-[13px] font-medium text-ink`}>{item.status === "sold" ? formatMoney(saleAmounts[item.id] ?? null) : "—"}</td>
                      <td className={`${CELL_R} tabular text-[13px]`}>
                        <InlineCell editing={isEditing(item.id, "acquired")} onStartEdit={() => startEdit(item.id, "acquired")} type="text" value={item.purchaseDate || ""} placeholder="YYYY-MM-DD or Q1 2024" onSave={(v) => saveInline(item.id, { purchaseDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit acquired date">{item.purchaseDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.purchaseDate)}`}>{formatQuarter(item.purchaseDate)}</span> : <span className="text-muted/60">—</span>}</InlineCell>
                      </td>
                      <td className={`${CELL_R} tabular text-[13px]`}>
                        <InlineCell editing={isEditing(item.id, "offloaded")} onStartEdit={() => startEdit(item.id, "offloaded")} type="text" value={item.offloadedDate || ""} placeholder="YYYY-MM-DD or Q1 2024" onSave={(v) => saveInline(item.id, { offloadedDate: v.trim() || null })} onCancel={cancelEdit} title="Click to edit offloaded date">{item.offloadedDate ? <span className={`${QUARTER_CHIP} ${getYearStyle(item.offloadedDate)}`}>{formatQuarter(item.offloadedDate)}</span> : <span className="text-muted/60">—</span>}</InlineCell>
                      </td>
                      <td className={CELL_R}>
                        <div className="flex items-center justify-end gap-2">
                          <button type="button" className="btn-secondary px-2.5 py-1 text-[12px]" onClick={(e) => { e.stopPropagation(); restore(item); }} disabled={busyId === item.id} title="Restore back to inventory"><IconUndo width={13} height={13} />Restore</button>
                          <button type="button" className="btn border border-line text-muted hover:border-danger hover:bg-danger-soft hover:text-danger px-2.5 py-1 text-[12px]" onClick={(e) => { e.stopPropagation(); setDeletingItem(item); }} disabled={busyId === item.id} title="Delete item permanently"><IconTrash width={13} height={13} /><span className="sr-only">Delete item permanently</span></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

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
