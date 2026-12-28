"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { PAGE_SIZE, Pagination } from "@/components/ui";
import type { WishlistItem } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { useWrites } from "@/components/WritesProvider";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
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
import WishlistAddForm from "./WishlistAddForm";
import { useWishlistAdd } from "./useWishlistAdd";
import { useWishlistActions, type WishlistBulkAction } from "./useWishlistActions";
import { useWishlistConvert } from "./useWishlistConvert";
import { ConvertedNotice } from "./WishlistNotices";

const COMMON_CATEGORIES = CATEGORIES;
const NONE_AVOIDED = { total: 0, count: 0 };

export default function WishlistClient({
  currency,
  initialAvoided = NONE_AVOIDED,
  initialItems,
  initialCategories,
}: {
  currency?: string;
  initialAvoided?: { total: number; count: number };
  initialItems: WishlistItem[];
  initialCategories: UserCategoryGroup[];
}) {
  const tz = useTimezone();
  const currencySymbol = getCurrencySymbol(currency);
  const writes = useWrites();
  const [error, setError] = useState<string | null>(null);
  const actions = useWishlistActions(initialItems, initialAvoided, currency, setError);
  const { items, avoided } = actions;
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
    photoPreview, choosePhoto, addBusy, addError, setAddError, addNameRef, handleAddSubmit,
  } = useWishlistAdd(actions.add, actions.report);
  const {
    convertingItem, setConvertingItem, convertPrice, setConvertPrice, convertError,
    convertedNotice, openConvert, handleConvertSubmit,
  } = useWishlistConvert(actions);

  // General edit popup state
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  // Inline cell edit state
  const editing = useCellEditing((id, patch) => actions.save(id, patch));
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { userCategories, subOptions } = useUserCategories(initialCategories);

  // Multi-select bulk actions
  const [confirmBulkRemoval, setConfirmBulkRemoval] = useState<"skip" | "remove" | null>(null);
  const [confirmBulkConvert, setConfirmBulkConvert] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);

  useTableShortcuts(searchInputRef, editing.cancel);

  const categoryNames = useMemo(() => {
    const set = new Set(items.map((i) => i.category || "misc"));
    for (const u of userCategories) set.add(u.category);
    for (const c of COMMON_CATEGORIES) set.add(c);
    return [...set].sort();
  }, [items, userCategories]);

  const categoryOptions = useMemo(() => categoryNames.map((c) => ({ value: c, label: formatCategory(c) })), [categoryNames]);

  const categories = useMemo(() => [...new Set(items.map((i) => i.category || "misc"))].sort(), [items]);

  const subcategories = useMemo(() => {
    if (categoryFilter === "all") return [];
    const set = new Set(
      items.filter((i) => i.category === categoryFilter && i.subcategory?.trim()).map((i) => i.subcategory.trim())
    );
    for (const s of userCategories.find((u) => u.category === categoryFilter)?.subcategories || []) set.add(s);
    return [...set].sort();
  }, [items, categoryFilter, userCategories]);

  const filteredItems = useMemo(
    () =>
      filterAndSortWishlist(
        items,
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
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear, setSelectedIds } = useBulkSelection(pageIds, items);

  const toggleSort = (key: WishlistSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "price" || key === "waiting" || key === "priority" ? "desc" : "asc" }
    );
  };

  const executeBulkAction = async (action: WishlistBulkAction, category?: string) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    clear();
    setConfirmBulkRemoval(null);
    setConfirmBulkConvert(false);
    setShowBulkCategoryModal(false);
    // Select them again after a failure, so trying again is one tap.
    if (!(await actions.bulk(action, ids, category))) setSelectedIds(new Set(ids));
  };

  return (
    <div className="space-y-3">
      <WishlistToolbar
        itemCount={items.length}
        totalCost={items.reduce((sum, i) => sum + (i.price ?? 0), 0)}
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
        names={items.map((i) => i.name)}
        showAddForm={showAddForm}
        onToggleAdd={() => setShowAddForm(!showAddForm)}
      />

      {convertedNotice && <ConvertedNotice notice={convertedNotice} />}

      {showAddForm && (
        <WishlistAddForm
          currencySymbol={currencySymbol}
          name={addName}
          price={addPrice}
          onNameChange={setAddName}
          onPriceChange={setAddPrice}
          photoPreview={photoPreview}
          onPhoto={choosePhoto}
          pasteEnabled={!editingItem && !convertingItem}
          onSubmit={handleAddSubmit}
          onCancel={() => setShowAddForm(false)}
          busy={addBusy}
          error={addError}
          onError={setAddError}
          details={addDetails}
          onDetailsChange={(patch) => setAddDetails((prev) => ({ ...prev, ...patch }))}
          categoryNames={categoryNames}
          subOptions={subOptions}
          nameInputRef={addNameRef}
        />
      )}

      <WishlistAvoidedModal open={showAvoided} onClose={() => setShowAvoided(false)} onTotals={(totals) => { actions.setAvoided(totals); writes.invalidate(); }} />

      {/* ---------------- Content / Items List ---------------- */}
      {error && (
        <div className="card border-danger-line bg-danger-soft p-4 text-sm text-danger flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold hover:underline shrink-0" aria-label="Dismiss error">Dismiss</button>
        </div>
      )}
      {filteredItems.length === 0 ? (
        <div className="card flex flex-col items-center justify-center p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/5 text-muted"><IconHeart width={28} height={28} /></div>
          <h3 className="display mt-4 text-2xl">{items.length > 0 ? "No matches found" : "Your wishlist is empty"}</h3>
          <p className="mt-2 max-w-sm text-sm text-muted">
            {items.length > 0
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
            onSkip={(item) => actions.skip(item)}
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
            onSkip={(item) => actions.skip(item)}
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
        onReopen={setEditingItem}
        actions={actions}
        onConvert={openConvert}
      />

      {convertingItem && (
        <WishlistConvertModal
          item={convertingItem}
          currencySymbol={currencySymbol}
          price={convertPrice}
          onPriceChange={setConvertPrice}
          error={convertError}
          onSubmit={handleConvertSubmit}
          onCancel={() => setConvertingItem(null)}
        />
      )}

      <WishlistDialogs
        selectedCount={selectedIds.size}
        onClearSelection={clear}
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
