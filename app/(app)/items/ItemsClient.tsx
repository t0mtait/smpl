"use client";

import { useDeleteUndo } from "@/components/useDeleteUndo";
import { useTimezone } from "@/components/TimezoneProvider";
import { useEffect, useMemo, useRef, useState, Suspense } from "react";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Item } from "@/lib/db";
import { requestAutoPhoto } from "@/lib/auto-photo-client";
import { CATEGORIES, formatCategory } from "@/lib/format";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { IconBox, IconExport, IconPlus } from "@/components/icons";
import { ImportModal } from "@/components/ImportModal";
import { ItemEditorDrawer } from "@/components/ItemEditorDrawer";
import { useUndoToast } from "@/components/UndoToast";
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
  initialCategories?: UserCategoryGroup[];
}) {
  const tz = useTimezone();
  const router = useRouter();
  const params = useSearchParams();
  const { showUndoToast } = useUndoToast();
  const offerDeleteUndo = useDeleteUndo();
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
  // Bulk action state
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkPurgatory, setConfirmBulkPurgatory] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const { userCategories, subOptions } = useUserCategories(initialCategories);

  // Inline cell edit state: clicking on individual column values
  const editing = useCellEditing((id, patch) => saveInline(id, patch));
  useTableShortcuts(searchInputRef, editing.cancel);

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
    () => filterItems(items ?? [], { query, status, category, subcategory, acquired }, tz),
    [items, status, category, subcategory, acquired, query, tz]
  );

  const sorted = useMemo(() => sortItems(filtered, sort, tz), [filtered, sort, tz]);

  useEffect(() => {
    setPage(1);
  }, [query, status, category, subcategory, acquired]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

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
      if (action === "delete") offerDeleteUndo(ids);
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
        if (res.ok) offerDeleteUndo([id], items?.find((item) => item.id === id)?.name);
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
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        const merge = (next: Item) =>
          setItems((prev) => prev ? prev.map((it) => (it.id === id ? { ...it, ...next } : it)) : null);
        merge(data.item);
        if ("brand" in patch) void requestAutoPhoto(id).then((updated) => updated && merge(updated));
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
        names={(items ?? []).map((i) => i.name)}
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
            onOpen={openEditModal} onMoveToPurgatory={moveToPurgatory}
            onDelete={setDeletingItem}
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
            onMoveToPurgatory={moveToPurgatory}
            onDelete={setDeletingItem}
          />

          <Pagination currentPage={safePage} totalItems={sorted.length}
            onPageChange={setPage} />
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

      <ItemsDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clear}
        bulkBusy={bulkBusy}
        onBulkAction={executeBulkAction}
        deletingItem={deletingItem}
        setDeletingItem={setDeletingItem}
        deleteBusy={deleteBusy}
        onDeleteItem={deleteItemPermanently}
        confirmBulkDelete={confirmBulkDelete}
        setConfirmBulkDelete={setConfirmBulkDelete}
        confirmBulkPurgatory={confirmBulkPurgatory}
        setConfirmBulkPurgatory={setConfirmBulkPurgatory}
        showBulkCategoryModal={showBulkCategoryModal}
        setShowBulkCategoryModal={setShowBulkCategoryModal}
        categoryChoices={categoryChoices}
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
