"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Item } from "@/lib/db";
import { quarterToOrder } from "@/lib/dates";
import { CATEGORIES, formatCategory, formatMoney, formatQuarter, getCurrencySymbol, getItemStatusInfo, getYearStyle } from "@/lib/format";
import { shouldAutoSelectInput } from "@/lib/device";
import { CategoryTag, Pagination, StatusTag } from "@/components/ui";
import { BulkActionBar } from "@/components/BulkActionBar";
import { useUserCategories } from "@/components/useUserCategories";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import {
  IconBox,
  IconSearch,
  IconSparkles,
  IconTag,
  IconTrash,
  IconUndo,
} from "@/components/icons";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ShareWinModal } from "@/components/ShareWinModal";
import { handleFormQuickSave } from "@/lib/keyboard";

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
  const currencySymbol = getCurrencySymbol();
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(initialItems);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [quarterFilter, setQuarterFilter] = useState<"all" | "this_quarter">(initialQuarterFilter);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  // Multi-select bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<string>("misc");

  // Inline cell editing state
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  type OffloadedSortKey = "name" | "brand" | "category" | "status" | "return" | "acquired" | "offloaded";
  const [sort, setSort] = useState<{ key: OffloadedSortKey; direction: "asc" | "desc" }>({
    key: "offloaded",
    direction: "desc",
  });

  const toggleSort = (key: OffloadedSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "return" || key === "acquired" || key === "offloaded" ? "desc" : "asc" }
    );
  };

  useTableShortcuts(searchInputRef, () => setEditingCell(null));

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
        setItems((prev) =>
          prev.map((it) => (it.id === id ? { ...it, ...data.item } : it))
        );
      } else {
        setSaveError("Failed to save changes.");
      }
    } catch {
      setSaveError("Network error while saving.");
    }
  };

  // General edit popup state (matching Inventory)
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const editNameInputRef = useRef<HTMLInputElement>(null);
  const [editName, setEditName] = useState("");
  const [editBrand, setEditBrand] = useState("");
  const [editCategory, setEditCategory] = useState("misc");
  const [editSubcategory, setEditSubcategory] = useState("");
  const [editQuality, setEditQuality] = useState("");
  const [editUsage, setEditUsage] = useState("monthly");
  const [editValue, setEditValue] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editPurchaseDate, setEditPurchaseDate] = useState("");
  const [editOffloadedDate, setEditOffloadedDate] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (editingItem) {
      const timer = setTimeout(() => {
        if (editNameInputRef.current && shouldAutoSelectInput()) {
          editNameInputRef.current.focus();
          editNameInputRef.current.select();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [editingItem]);

  const { userCategories, subOptions } = useUserCategories();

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

  const openEditModal = (item: Item) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditBrand(item.brand || "");
    setEditCategory(item.category || "misc");
    setEditSubcategory(item.subcategory || "");
    setEditQuality(item.quality || "");
    setEditUsage(
      item.useFrequency === "daily" || item.useFrequency === "weekly"
        ? "daily"
        : item.useFrequency === "rare" || item.useFrequency === "never"
        ? "rare"
        : item.useFrequency === "seasonal"
        ? "seasonal"
        : "monthly"
    );
    setEditValue(item.currentValue === null ? "" : String(item.currentValue));
    setEditPrice(item.purchasePrice === null ? "" : String(item.purchasePrice));
    setEditPurchaseDate(item.purchaseDate || "");
    setEditOffloadedDate(item.offloadedDate || "");
    setEditDescription(item.description || "");
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editName.trim()) return;
    setEditBusy(true);
    setEditError(null);

    try {
      const res = await fetch(`/api/items/${editingItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          brand: editBrand.trim(),
          category: editCategory.trim() || "uncategorized",
          subcategory: editSubcategory.trim(),
          quality: editQuality.trim(),
          location: "",
          useFrequency: editUsage,
          status: editingItem.status,
          currentValue: editValue.trim() === "" ? null : Number(editValue),
          purchasePrice: editPrice.trim() === "" ? null : Number(editPrice),
          purchaseDate: editPurchaseDate.trim() || null,
          offloadedDate: editOffloadedDate.trim() || null,
          description: editDescription.trim(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEditError(data.error ?? "Failed to update item.");
        setEditBusy(false);
        return;
      }

      const data = await res.json();
      setItems((prev) =>
        prev.map((it) => (it.id === editingItem.id ? { ...it, ...data.item } : it))
      );
      setEditingItem(null);
      setEditBusy(false);
    } catch {
      setEditError("Network error. Try again.");
      setEditBusy(false);
    }
  };

  const deleteItemPermanently = async (item: Item) => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        setSelectedIds((prev) => {
          if (!prev.has(item.id)) return prev;
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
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

  const categories = useMemo(() => {
    const set = new Set(items.map((i) => i.category));
    return [...set].sort();
  }, [items]);

  const curQuarterOrder = useMemo(
    () => (currentQuarterLabel ? quarterToOrder(currentQuarterLabel) : null),
    [currentQuarterLabel]
  );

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
        case "name":
          return a.name.localeCompare(b.name) * dir;
        case "brand":
          return (a.brand || "").localeCompare(b.brand || "") * dir;
        case "category":
          return a.category.localeCompare(b.category) * dir;
        case "status":
          return a.status.localeCompare(b.status) * dir;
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

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, categoryFilter, quarterFilter]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / 10));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * 10, safePage * 10);

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginated.map((i) => i.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const executeBulkAction = async (
    action: "restore" | "delete" | "category",
    extra: Record<string, unknown> = {}
  ) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setBulkError(null);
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

      if (action === "restore" || action === "delete") {
        setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) =>
          prev.map((i) =>
            selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i
          )
        );
      }

      clearSelection();
      setConfirmBulkDelete(false);
      setShowBulkCategoryModal(false);
      if (action === "restore") {
        router.refresh();
      }
    } catch (err: unknown) {
      setBulkError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const soldItems = useMemo(
    () => items.filter((i) => i.status === "sold" && (saleAmounts[i.id] ?? 0) > 0),
    [items]
  );
  const soldTotal = useMemo(
    () => soldItems.reduce((sum, i) => sum + (saleAmounts[i.id] ?? 0), 0),
    [soldItems, saleAmounts]
  );

  const restore = async (item: Item) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "PUT" });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="animate-rise flex flex-wrap items-end justify-between gap-4">
        {/* Search & filters */}
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end xl:justify-between">
          <div className="min-w-[180px] flex-1 xl:max-w-[260px]">
            <label className="label hidden sm:block" htmlFor="offload-q">
              Search
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint">
                <IconSearch width={15} height={15} />
              </span>
              <input
                ref={searchInputRef}
                id="offload-q"
                className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2"
                placeholder="Search offloaded items…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Status and Category filtering next to one another on mobile */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-3">
            <div className="sm:w-36">
              <label className="label hidden sm:block" htmlFor="offload-status">
                Status
              </label>
              <select
                id="offload-status"
                className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="sold">Sold</option>
                <option value="donated">Donated</option>
                <option value="disposed">Thrown out</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            <div className="sm:w-40">
              <label className="label hidden sm:block" htmlFor="offload-cat">
                Category
              </label>
              <select
                id="offload-cat"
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

            {currentQuarterLabel && (
              <div className="col-span-2 sm:col-span-1 sm:w-40">
                <label className="label hidden sm:block" htmlFor="offload-quarter">
                  Quarter
                </label>
                <select
                  id="offload-quarter"
                  className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                  value={quarterFilter}
                  onChange={(e) => setQuarterFilter(e.target.value === "this_quarter" ? "this_quarter" : "all")}
                >
                  <option value="all">All time</option>
                  <option value="this_quarter">This Qtr ({currentQuarterLabel})</option>
                </select>
              </div>
            )}
          </div>

          {/* Share milestone button */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="btn-secondary text-xs sm:text-sm flex items-center gap-1.5"
              title="Share your declutter wins"
            >
              <IconSparkles width={15} height={15} />
              Share win
            </button>
          </div>
        </div>
      </header>

      {quarterFilter === "this_quarter" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-accent-soft/45 px-4 py-2.5 rounded-xl border border-accent/40">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-fg">
              Active filter
            </span>
            <span className="text-ink-soft">
              Showing items offloaded in{" "}
              <strong className="text-ink font-semibold">this quarter ({currentQuarterLabel})</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuarterFilter("all")}
            className="text-accent hover:underline font-semibold"
          >
            Clear filter ×
          </button>
        </div>
      )}

      {saveError && (
        <div className="card border-danger-line bg-danger-soft p-4 text-sm text-danger flex items-center justify-between gap-3">
          <span>{saveError}</span>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            className="text-xs font-semibold hover:underline shrink-0"
            aria-label="Dismiss error"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Items table */}
      {filtered.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-faint">
              <IconBox width={22} height={22} />
            </span>
            <h3 className="display text-xl">
              {items.length === 0 ? "No offloaded items yet" : "No matches found"}
            </h3>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              {items.length === 0
                ? "When items leave your life through sale, donation, or disposal, they appear here."
                : "Try adjusting your search or filters."}
            </p>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-full sm:min-w-[960px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th
                    scope="col"
                    className="w-10 px-3 sm:px-4 py-2.5 align-middle text-center"
                  >
                    <input
                      type="checkbox"
                      aria-label="Select all items on this page"
                      checked={
                        paginated.length > 0 &&
                        paginated.every((i) => selectedIds.has(i.id))
                      }
                      onChange={toggleSelectAllPage}
                      className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer"
                    />
                  </th>
                  {(
                    [
                      { key: "name", label: "Item", cls: "px-3 sm:px-4 text-left" },
                      { key: "brand", label: "Brand", cls: "hidden sm:table-cell px-4 text-left" },
                      { key: "category", label: "Category", cls: "px-3 sm:px-4 text-left" },
                      { key: "status", label: "Status", cls: "hidden sm:table-cell px-4 text-left" },
                      { key: "return", label: "Return", cls: "px-3 sm:px-4 text-right" },
                      { key: "acquired", label: "Acquired", cls: "hidden sm:table-cell px-4 text-right" },
                      { key: "offloaded", label: "Offloaded", cls: "hidden sm:table-cell px-4 text-right" },
                    ] as const
                  ).map((col) => {
                    const active = sort.key === col.key;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                        className={`whitespace-nowrap py-2.5 align-middle ${col.cls}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={`inline-flex items-center gap-1.5 rounded transition-colors hover:text-ink ${
                            active ? "text-ink" : "text-muted"
                          }`}
                        >
                          {col.label}
                          <span
                            aria-hidden="true"
                            className={`text-[9px] leading-none ${active ? "opacity-100" : "opacity-0"}`}
                          >
                            {sort.direction === "asc" ? "▲" : "▼"}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col" className="hidden sm:table-cell px-4 py-2.5 align-middle text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((item) => {
                  const statusInfo = getItemStatusInfo(item);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => {
                        if (typeof window !== "undefined" && window.innerWidth < 640) {
                          openEditModal(item);
                        }
                      }}
                      className="h-[52px] sm:h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 dark:even:bg-shell/70 hover:bg-wash dark:hover:bg-wash/40 cursor-pointer sm:cursor-default"
                    >
                      <td
                        className="w-10 px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name}`}
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelectOne(item.id)}
                          className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer"
                        />
                      </td>
                      <th scope="row" className="px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-left font-normal">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item);
                          }}
                          className="font-medium text-ink hover:text-accent transition-colors text-left inline-block cursor-pointer"
                          title="Click to edit item"
                        >
                          {item.name}
                        </button>
                      </th>
                      {/* Brand: inline editable on desktop */}
                      <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle text-[13px] text-ink-soft">
                        {editingCell?.itemId === item.id && editingCell?.field === "brand" ? (
                          <input
                            type="text"
                            autoFocus
                            defaultValue={item.brand}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                saveInline(item.id, { brand: e.currentTarget.value.trim() });
                              }
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onBlur={(e) =>
                              saveInline(item.id, { brand: e.currentTarget.value.trim() })
                            }
                            className="input py-0.5 px-2 text-xs h-7 max-w-[120px]"
                          />
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "brand" });
                            }}
                            className="inline-block py-1 px-1.5 -mx-1.5 rounded hover:bg-wash cursor-pointer transition-colors"
                            title="Click to edit brand"
                          >
                            {item.brand || <span className="text-muted/60">—</span>}
                          </span>
                        )}
                      </td>

                      {/* Category & Subcategory: inline editable */}
                      <td className="px-3 sm:px-4 py-2 sm:py-2.5 align-middle whitespace-nowrap">
                        {editingCell?.itemId === item.id && editingCell?.field === "category" ? (
                          <select
                            autoFocus
                            defaultValue={item.category}
                            onChange={(e) => saveInline(item.id, { category: e.target.value })}
                            onBlur={() => setEditingCell(null)}
                            className="input py-0.5 px-2 text-xs h-7"
                          >
                            {(userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES).map((c) => (
                              <option key={c} value={c}>
                                {formatCategory(c)}
                              </option>
                            ))}
                          </select>
                        ) : editingCell?.itemId === item.id && editingCell?.field === "subcategory" ? (
                          <select
                            autoFocus
                            defaultValue={item.subcategory || ""}
                            onChange={(e) => saveInline(item.id, { subcategory: e.target.value })}
                            onBlur={() => setEditingCell(null)}
                            className="input py-0.5 px-2 text-xs h-7 max-w-[160px]"
                          >
                            <option value="">None</option>
                            {subOptions(item.category, item.subcategory).map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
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

                      {/* Status: inline editable on desktop */}
                      <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle">
                        {editingCell?.itemId === item.id && editingCell?.field === "status" ? (
                          <select
                            autoFocus
                            defaultValue={item.status}
                            onChange={(e) => saveInline(item.id, { status: e.target.value })}
                            onBlur={() => setEditingCell(null)}
                            className="input py-0.5 px-2 text-xs h-7"
                          >
                            <option value="sold">Sold</option>
                            <option value="donated">Donated</option>
                            <option value="disposed">Disposed</option>
                            <option value="closed">Closed</option>
                          </select>
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "status" });
                            }}
                            className="inline-block cursor-pointer hover:opacity-80 transition-opacity"
                            title="Click to edit status"
                          >
                            <StatusTag status={statusInfo} />
                          </span>
                        )}
                      </td>

                      <td className="tabular px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-right text-[13px] font-medium text-ink">
                        {item.status === "sold" ? formatMoney(saleAmounts[item.id] ?? null) : "—"}
                      </td>

                      {/* Acquired: inline editable on desktop */}
                      <td className="hidden sm:table-cell tabular px-4 py-2 sm:py-2.5 align-middle text-right text-[13px]">
                        {editingCell?.itemId === item.id && editingCell?.field === "acquired" ? (
                          <input
                            type="text"
                            autoFocus
                            placeholder="YYYY-MM-DD or Q1 2024"
                            defaultValue={item.purchaseDate || ""}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                saveInline(item.id, {
                                  purchaseDate: e.currentTarget.value.trim() || null,
                                });
                              }
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onBlur={(e) =>
                              saveInline(item.id, {
                                purchaseDate: e.currentTarget.value.trim() || null,
                              })
                            }
                            className="input py-0.5 px-2 text-xs h-7 tabular text-right max-w-[120px]"
                          />
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "acquired" });
                            }}
                            className="inline-block py-1 px-1.5 -mx-1.5 rounded hover:bg-wash cursor-pointer transition-colors"
                            title="Click to edit acquired date"
                          >
                            {item.purchaseDate ? (
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(
                                  item.purchaseDate
                                )}`}
                              >
                                {formatQuarter(item.purchaseDate)}
                              </span>
                            ) : (
                              <span className="text-muted/60">—</span>
                            )}
                          </span>
                        )}
                      </td>

                      {/* Offloaded: inline editable on desktop */}
                      <td className="hidden sm:table-cell tabular px-4 py-2 sm:py-2.5 align-middle text-right text-[13px]">
                        {editingCell?.itemId === item.id && editingCell?.field === "offloaded" ? (
                          <input
                            type="text"
                            autoFocus
                            placeholder="YYYY-MM-DD or Q1 2024"
                            defaultValue={item.offloadedDate || ""}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                saveInline(item.id, {
                                  offloadedDate: e.currentTarget.value.trim() || null,
                                });
                              }
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onBlur={(e) =>
                              saveInline(item.id, {
                                offloadedDate: e.currentTarget.value.trim() || null,
                              })
                            }
                            className="input py-0.5 px-2 text-xs h-7 tabular text-right max-w-[120px]"
                          />
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "offloaded" });
                            }}
                            className="inline-block py-1 px-1.5 -mx-1.5 rounded hover:bg-wash cursor-pointer transition-colors"
                            title="Click to edit offloaded date"
                          >
                            {item.offloadedDate ? (
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium tabular ${getYearStyle(
                                  item.offloadedDate
                                )}`}
                              >
                                {formatQuarter(item.offloadedDate)}
                              </span>
                            ) : (
                              <span className="text-muted/60">—</span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            className="btn-secondary px-2.5 py-1 text-[12px]"
                            onClick={(e) => {
                              e.stopPropagation();
                              restore(item);
                            }}
                            disabled={busyId === item.id}
                            title="Restore back to inventory"
                          >
                            <IconUndo width={13} height={13} />
                            Restore
                          </button>
                          <button
                            type="button"
                            className="btn border border-line text-muted hover:border-danger hover:bg-danger-soft hover:text-danger px-2.5 py-1 text-[12px]"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingItem(item);
                            }}
                            disabled={busyId === item.id}
                            title="Delete item permanently"
                          >
                            <IconTrash width={13} height={13} />
                            <span className="sr-only">Delete item permanently</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={safePage}
            totalItems={filtered.length}
            pageSize={10}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* ---------------- General Edit Modal (matching Inventory) ---------------- */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleEditSubmit}
            onKeyDown={handleFormQuickSave}
            className="card animate-rise w-full max-w-lg space-y-4 p-6 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="display text-xl">Edit item</h2>
                <Link
                  href={`/items/${editingItem.id}?returnTo=/offloaded`}
                  className="text-xs text-muted hover:text-accent underline transition-colors"
                >
                  View full item page &rarr;
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-xs text-muted hover:text-ink"
              >
                Close
              </button>
            </div>

            {editError && (
              <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
                {editError}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label className="label" htmlFor="edit-item-name">
                    Name *
                  </label>
                  <input
                    ref={editNameInputRef}
                    id="edit-item-name"
                    className="input"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="label" htmlFor="edit-item-brand">
                    Brand
                  </label>
                  <input
                    id="edit-item-brand"
                    className="input"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label className="label" htmlFor="edit-item-cat">
                    Category
                  </label>
                  <select
                    id="edit-item-cat"
                    className="input"
                    value={editCategory}
                    onChange={(e) => {
                      setEditCategory(e.target.value);
                      setEditSubcategory("");
                    }}
                  >
                    {(userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES).map((c) => (
                      <option key={c} value={c}>
                        {formatCategory(c)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label" htmlFor="edit-item-subcat">
                    Subcategory
                  </label>
                  <select
                    id="edit-item-subcat"
                    className="input"
                    value={editSubcategory}
                    onChange={(e) => setEditSubcategory(e.target.value)}
                  >
                    <option value="">None</option>
                    {subOptions(editCategory, editSubcategory).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label className="label" htmlFor="edit-item-quality">
                    Quality
                  </label>
                  <select
                    id="edit-item-quality"
                    className="input"
                    value={editQuality}
                    onChange={(e) => setEditQuality(e.target.value)}
                  >
                    <option value="">— None —</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="label" htmlFor="edit-item-usage">
                    Usage
                  </label>
                  <select
                    id="edit-item-usage"
                    className="input"
                    value={editUsage}
                    onChange={(e) => setEditUsage(e.target.value)}
                  >
                    <option value="daily">Heavy</option>
                    <option value="monthly">Occasional</option>
                    <option value="rare">Rare</option>
                    <option value="seasonal">Seasonal</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label className="label" htmlFor="edit-item-value">
                    Value ({currencySymbol})
                  </label>
                  <input
                    id="edit-item-value"
                    type="number"
                    min="0"
                    step="0.01"
                    className="input"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                  />
                </div>

                <div>
                  <label className="label" htmlFor="edit-item-price">
                    Paid ({currencySymbol})
                  </label>
                  <input
                    id="edit-item-price"
                    type="number"
                    min="0"
                    step="0.01"
                    className="input"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label className="label" htmlFor="edit-item-date">
                    Acquisition date
                  </label>
                  <input
                    id="edit-item-date"
                    className="input"
                    placeholder="YYYY-MM-DD or Q1 2024"
                    value={editPurchaseDate}
                    onChange={(e) => setEditPurchaseDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="label" htmlFor="edit-item-offloaded-date">
                    Offloaded date
                  </label>
                  <input
                    id="edit-item-offloaded-date"
                    className="input"
                    placeholder="YYYY-MM-DD or Q4 2026"
                    value={editOffloadedDate}
                    onChange={(e) => setEditOffloadedDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="label" htmlFor="edit-item-desc">
                  Notes / Description
                </label>
                <textarea
                  id="edit-item-desc"
                  rows={2}
                  className="input"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 mt-1 border-t border-line-soft">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingItem(editingItem)}
                  className="btn-danger text-xs sm:text-sm py-2 px-3 inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial"
                >
                  <IconTrash width={14} height={14} />
                  Delete item
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = editingItem;
                    setEditingItem(null);
                    await restore(target);
                  }}
                  disabled={editBusy || busyId === editingItem.id}
                  className="btn-secondary text-xs sm:text-sm py-2 px-3 inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial"
                  title="Restore to inventory"
                >
                  <IconUndo width={14} height={14} />
                  Restore
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="btn-secondary text-xs sm:text-sm py-2 px-3.5 flex-1 sm:flex-initial"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="btn-primary text-xs sm:text-sm py-2 px-4 inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial"
                  title="Save changes (⌘+Enter / Ctrl+Enter)"
                >
                  {editBusy ? "Saving…" : "Save changes"}
                  <kbd className="ml-1 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
                    ⌘↵
                  </kbd>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete item permanently?"
        message={
          deletingItem ? (
            <>
              Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be completely removed as if it was made by mistake, and won&apos;t count in your offloaded or sales history.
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

      {bulkError && (
        <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
          {bulkError}
        </div>
      )}

      {/* ---------------- Floating Bulk Action Bar ---------------- */}
      <BulkActionBar selectedCount={selectedIds.size} onClear={clearSelection}>
        <button
          type="button"
          onClick={() => executeBulkAction("restore")}
          disabled={bulkBusy}
          className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
          title="Restore selected items to inventory"
        >
          <IconUndo width={14} height={14} className="shrink-0" />
          <span>Restore</span>
        </button>

        <button
          type="button"
          onClick={() => setShowBulkCategoryModal(true)}
          disabled={bulkBusy}
          className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
          title="Change category for selected items"
        >
          <IconTag width={14} height={14} className="shrink-0" />
          <span>Category</span>
        </button>

        <button
          type="button"
          onClick={() => setConfirmBulkDelete(true)}
          disabled={bulkBusy}
          className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
          title="Delete selected items permanently"
        >
          <IconTrash width={14} height={14} className="shrink-0" />
          <span>Delete</span>
        </button>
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

      {showBulkCategoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setShowBulkCategoryModal(false)}
        >
          <div
            className="card w-full max-w-sm border border-line bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="display text-lg">Change Category</h3>
            <p className="mt-1 text-xs text-muted">
              Select a new category for the {selectedIds.size} selected item{selectedIds.size === 1 ? "" : "s"}.
            </p>

            <div className="mt-4">
              <label className="label" htmlFor="bulk-cat-select">
                New Category
              </label>
              <select
                id="bulk-cat-select"
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                className="input text-sm"
              >
                {(userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkCategoryModal(false)}
                className="btn border border-line text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => executeBulkAction("category", { category: bulkCategory })}
                className="btn-primary text-xs"
              >
                {bulkBusy ? "Updating…" : "Apply Category"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
