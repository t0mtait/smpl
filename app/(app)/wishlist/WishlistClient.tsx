"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import type { WishlistItem } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { formatShareMoney } from "@/lib/share-types";
import { useUndoToast } from "@/components/UndoToast";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories } from "@/components/useUserCategories";
import { IconHeart, IconPlus } from "@/components/icons";
import WishlistAvoidedModal from "./WishlistAvoidedModal";
import WishlistConvertModal from "./WishlistConvertModal";
import WishlistMobileList from "./WishlistMobileList";
import { useCellEditing } from "@/components/table/useCellEditing";
import { WishlistTable } from "./WishlistTable";
import { WishlistToolbar } from "./WishlistToolbar";
import { WishlistDialogs } from "./WishlistDialogs";
import { WishlistEditorSheet } from "./WishlistEditorSheet";
import { filterAndSortWishlist, type SortDirection, type WishlistSortKey } from "./wishlist-list";
import WishlistQuickAdd from "./WishlistQuickAdd";
import { useWishlistQuickAdd } from "./useWishlistQuickAdd";
import { useWishlistConvert } from "./useWishlistConvert";
import { ConvertedNotice } from "./WishlistNotices";

const COMMON_CATEGORIES = CATEGORIES;

export default function WishlistClient({
  currency,
  initialSavedCount = 0,
  initialSumCost = 0,
  initialAvoided = { total: 0, count: 0 },
  initialItems,
}: {
  currency?: string;
  initialSavedCount?: number;
  initialSumCost?: number;
  initialAvoided?: { total: number; count: number };
  initialItems: WishlistItem[];
  initialCategories?: unknown;
}) {
  const tz = useTimezone();
  const currencySymbol = getCurrencySymbol(currency);
  const [items, setItems] = useState<WishlistItem[] | null>(initialItems);
  const [, setSavedCount] = useState<number>(initialSavedCount);
  const [avoided, setAvoided] = useState(initialAvoided);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { showUndoToast } = useUndoToast();
  const [showAvoided, setShowAvoided] = useState(false);

  // Filters, search, sorting and paging
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: WishlistSortKey; direction: SortDirection }>({ key: "waiting", direction: "desc" });

  const {
    showAddForm, setShowAddForm, addName, setAddName, addPrice, setAddPrice, addDetails, setAddDetails,
    addBusy, addError, addNameRef, handleAddSubmit,
  } = useWishlistQuickAdd(() => load());
  const {
    convertingItem, setConvertingItem, convertPrice, setConvertPrice, convertBusy, convertError,
    convertedNotice, openConvert, handleConvertSubmit,
  } = useWishlistConvert(() => load());

  // General edit popup state
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  // Inline cell edit state
  const editing = useCellEditing((id, patch) => saveInline(id, patch));
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { userCategories, subOptions } = useUserCategories();

  // Multi-select bulk actions
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkRemoval, setConfirmBulkRemoval] = useState<"skip" | "remove" | null>(null);
  const [confirmBulkConvert, setConfirmBulkConvert] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);

  useTableShortcuts(searchInputRef, editing.cancel);

  const categoryNames = useMemo(() => {
    const set = new Set((items ?? []).map((i) => i.category || "misc"));
    for (const u of userCategories) set.add(u.category);
    for (const c of COMMON_CATEGORIES) set.add(c);
    return [...set].sort();
  }, [items, userCategories]);

  const categoryOptions = useMemo(() => categoryNames.map((c) => ({ value: c, label: formatCategory(c) })), [categoryNames]);

  const load = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/wishlist");
      if (res.status === 401) {
        window.location.href = "/auth/login?next=/wishlist";
        return;
      }
      const data = await res.json();
      if (data.savedCount !== undefined) setSavedCount(data.savedCount);
      if (data.avoided) setAvoided(data.avoided);
      setItems(data.items ?? []);
      setError(null);
    } catch {
      setError("Failed to load wishlist items.");
    } finally {
      setLoading(false);
    }
  };

  const categories = useMemo(() => [...new Set((items ?? []).map((i) => i.category || "misc"))].sort(), [items]);

  const subcategories = useMemo(() => {
    if (categoryFilter === "all") return [];
    const set = new Set(
      (items ?? []).filter((i) => i.category === categoryFilter && i.subcategory?.trim()).map((i) => i.subcategory.trim())
    );
    for (const s of userCategories.find((u) => u.category === categoryFilter)?.subcategories || []) set.add(s);
    return [...set].sort();
  }, [items, categoryFilter, userCategories]);

  const filteredItems = useMemo(
    () =>
      filterAndSortWishlist(
        items ?? [],
        { query, priority: priorityFilter, category: categoryFilter, subcategory: subcategoryFilter },
        sort,
        tz
      ),
    [items, query, priorityFilter, categoryFilter, subcategoryFilter, sort, tz]
  );

  useEffect(() => {
    setPage(1);
  }, [query, priorityFilter, categoryFilter, subcategoryFilter]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE)));
  const paginatedItems = useMemo(() => filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filteredItems, safePage]);
  const pageIds = useMemo(() => paginatedItems.map((i) => i.id), [paginatedItems]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear } = useBulkSelection(pageIds);

  const toggleSort = (key: WishlistSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "price" || key === "waiting" || key === "priority" ? "desc" : "asc" }
    );
  };

  const executeBulkAction = async (action: "skip" | "remove" | "convert" | "category", extra: Record<string, unknown> = {}) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/wishlist/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, itemIds: Array.from(selectedIds), ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Bulk action failed");

      if (action === "skip" || action === "remove" || action === "convert") {
        setItems((prev) => (prev ? prev.filter((i) => !selectedIds.has(i.id)) : null));
        if (data.avoided) setAvoided(data.avoided);
        if (action === "convert" && typeof data.count === "number") setSavedCount((c) => c + data.count);
        if (action !== "convert") offerUndo(action === "skip", data.removed ?? []);
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) =>
          prev ? prev.map((i) => (selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i)) : null
        );
      }

      clear();
      setConfirmBulkRemoval(null);
      setConfirmBulkConvert(false);
      setShowBulkCategoryModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  /** Undo toast for items just skipped or removed. */
  const offerUndo = (counted: boolean, removed: { item: WishlistItem; avoidedId: number | null }[]) => {
    if (removed.length === 0) return;
    const what = removed.length === 1 ? `“${removed[0].item.name}”` : `${removed.length} items`;
    const total = removed.reduce((sum, r) => sum + (r.item.price ?? 0), 0);
    showUndoToast({
      message: counted ? `Skipped ${what} · +${formatShareMoney(total, currency)} not spent` : `Removed ${what}`,
      onUndo: async () => {
        for (const entry of removed) {
          const r = await fetch("/api/wishlist/restore", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry),
          });
          if (!r.ok) setError("Couldn't restore every item.");
        }
        await load();
      },
    });
  };

  // Inline cell save
  const saveInline = async (id: number, patch: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/wishlist/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) => (prev ? prev.map((it) => (it.id === id ? { ...it, ...data.item } : it)) : null));
      } else {
        setError("Failed to update item field.");
      }
    } catch {
      setError("Network error while saving.");
    }
  };

  // Skip / remove: immediate, with an undo toast (no confirmation dialog).
  const skipItem = async (item: WishlistItem, counted = true) => {
    try {
      const res = await fetch(`/api/wishlist/${item.id}${counted ? "" : "?avoided=false"}`, { method: "DELETE" });
      if (!res.ok) {
        setError("Failed to remove item.");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data.avoided) setAvoided(data.avoided);
      setItems((prev) => (prev ? prev.filter((i) => i.id !== item.id) : prev));
      setSavedCount((c) => Math.max(0, c - 1));
      offerUndo(counted, [{ item, avoidedId: data.avoidedId ?? null }]);
    } catch {
      setError("Network error while removing item.");
    }
  };

  const handleDelete = (item: WishlistItem) => {
    void skipItem(item, true);
  };

  return (
    <div className="space-y-3">
      <WishlistToolbar
        itemCount={items !== null ? items.length : initialSavedCount}
        totalCost={items !== null ? items.reduce((sum, i) => sum + (i.price ?? 0), 0) : initialSumCost}
        avoided={avoided}
        onShowAvoided={() => setShowAvoided(true)}
        searchInputRef={searchInputRef}
        query={query}
        onQueryChange={setQuery}
        priorityFilter={priorityFilter}
        onPriorityChange={setPriorityFilter}
        categoryFilter={categoryFilter}
        onCategoryChange={(value) => {
          setCategoryFilter(value);
          setSubcategoryFilter("all");
        }}
        subcategoryFilter={subcategoryFilter}
        onSubcategoryChange={setSubcategoryFilter}
        categories={categories}
        subcategories={subcategories}
        names={(items ?? []).map((i) => i.name)}
        showAddForm={showAddForm}
        onToggleAdd={() => setShowAddForm(!showAddForm)}
      />

      {convertedNotice && <ConvertedNotice notice={convertedNotice} />}

      {/* ---------------- Quick add: one line + "More details" ---------------- */}
      <WishlistQuickAdd
        currencySymbol={currencySymbol}
        name={addName}
        price={addPrice}
        onNameChange={setAddName}
        onPriceChange={setAddPrice}
        onSubmit={handleAddSubmit}
        busy={addBusy}
        error={addError}
        expanded={showAddForm}
        onToggleExpanded={() => setShowAddForm((v) => !v)}
        details={addDetails}
        onDetailsChange={(patch) => setAddDetails((prev) => ({ ...prev, ...patch }))}
        categoryNames={categoryNames}
        subOptions={subOptions}
        nameInputRef={addNameRef}
      />

      <WishlistAvoidedModal open={showAvoided} onClose={() => setShowAvoided(false)} onTotals={setAvoided} />

      {/* ---------------- Content / Items List ---------------- */}
      {loading ? (
        <div className="py-16 text-center text-sm text-muted">Loading your wishlist…</div>
      ) : error ? (
        <div className="rounded-xl border border-danger-line bg-danger-soft p-4 text-center text-sm text-danger">{error}</div>
      ) : filteredItems.length === 0 ? (
        <div className="card flex flex-col items-center justify-center p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/5 text-muted"><IconHeart width={28} height={28} /></div>
          <h3 className="display mt-4 text-2xl">{items && items.length > 0 ? "No matches found" : "Your wishlist is empty"}</h3>
          <p className="mt-2 max-w-sm text-sm text-muted">
            {items && items.length > 0
              ? "Try adjusting your search query or filters to find what you are looking for."
              : "Pause before impulse buying. Put things here and give them 30 days to see if you still need them."}
          </p>
          {!showAddForm && (
            <button type="button" onClick={() => setShowAddForm(true)} className="btn-primary mt-6">
              <IconPlus width={16} height={16} />
              Add something to wishlist
            </button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Phones: stacked cards. From sm: the table. */}
          <WishlistMobileList
            items={paginatedItems}
            selectedIds={selectedIds}
            onToggleOne={toggleOne}
            onSkip={(item) => void skipItem(item, true)}
            onConvert={openConvert}
            onEdit={setEditingItem}
          />

          <WishlistTable
            items={paginatedItems}
            sort={sort}
            onSort={toggleSort}
            selectedIds={selectedIds}
            allPageSelected={allPageSelected}
            onToggleOne={toggleOne}
            onToggleAll={toggleAllPage}
            editing={editing}
            categoryOptions={categoryOptions}
            subOptions={subOptions}
            onOpen={setEditingItem}
            onSkip={handleDelete}
            onConvert={openConvert}
          />

          <Pagination currentPage={safePage} totalItems={filteredItems.length} onPageChange={setPage} />
        </div>
      )}

      <WishlistEditorSheet
        item={editingItem}
        currencySymbol={currencySymbol}
        categoryNames={categoryNames}
        subOptions={subOptions}
        onClose={() => setEditingItem(null)}
        onSaved={(saved) =>
          setItems((prev) => (prev ? prev.map((it) => (it.id === saved.id ? { ...it, ...saved } : it)) : prev))
        }
        onSkip={(item) => void skipItem(item, true)}
        onRemove={(item) => void skipItem(item, false)}
        onConvert={openConvert}
      />

      {convertingItem && (
        <WishlistConvertModal
          item={convertingItem}
          currencySymbol={currencySymbol}
          price={convertPrice}
          onPriceChange={setConvertPrice}
          error={convertError}
          busy={convertBusy}
          onSubmit={handleConvertSubmit}
          onCancel={() => setConvertingItem(null)}
        />
      )}

      <WishlistDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clear}
        bulkBusy={bulkBusy}
        onBulkAction={executeBulkAction}
        confirmBulkRemoval={confirmBulkRemoval}
        setConfirmBulkRemoval={setConfirmBulkRemoval}
        confirmBulkConvert={confirmBulkConvert}
        setConfirmBulkConvert={setConfirmBulkConvert}
        showBulkCategoryModal={showBulkCategoryModal}
        setShowBulkCategoryModal={setShowBulkCategoryModal}
        categoryNames={categoryNames}
      />
    </div>
  );
}
