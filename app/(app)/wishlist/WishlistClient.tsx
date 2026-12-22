"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { daysSinceDate } from "@/lib/dates";
import { sanitizeExternalUrl } from "@/lib/domain";
import { shouldAutoSelectInput } from "@/lib/device";
import { CATEGORIES, formatCategory, formatMoney, getCurrencySymbol } from "@/lib/format";
import { handleFormQuickSave } from "@/lib/keyboard";
import { formatShareMoney } from "@/lib/share-types";
import { BulkActionBar } from "@/components/BulkActionBar";
import { CategoryTag, PriorityRing } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useUndoToast } from "@/components/UndoToast";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { InlineCell, InlineEditor } from "@/components/table/InlineCells";
import { PageSizePagination, usePageSize } from "@/components/table/PageSizePagination";
import { SortableTh } from "@/components/table/SortableTh";
import { useBulkSelection } from "@/components/table/useBulkSelection";
import { useTableShortcuts } from "@/components/useTableShortcuts";
import { useUserCategories } from "@/components/useUserCategories";
import { IconArrowRight, IconCheck, IconExternalLink, IconHeart, IconPlus, IconSearch, IconTag, IconTrash } from "@/components/icons";
import WishlistAvoidedModal from "./WishlistAvoidedModal";
import WishlistBookmarklet from "./WishlistBookmarklet";
import WishlistConvertModal from "./WishlistConvertModal";
import WishlistMobileList, { getDomain } from "./WishlistMobileList";
import WishlistQuickAdd, { type WishlistQuickAddDetails } from "./WishlistQuickAdd";

type WishlistSortKey = "name" | "priority" | "category" | "price" | "url" | "waiting";
type SortDirection = "asc" | "desc";

const COLUMNS: { key: WishlistSortKey; label: string; align?: "left" | "right" }[] = [
  { key: "name", label: "Item" },
  { key: "priority", label: "Priority" },
  { key: "category", label: "Category" },
  { key: "price", label: "Price", align: "right" },
  { key: "url", label: "Store Link" },
  { key: "waiting", label: "Cooldown", align: "right" },
];

const COMMON_CATEGORIES = CATEGORIES;
const DEFAULT_COOLDOWN_DAYS = 30;

/** Shared cell padding — the table itself only renders at sm and up. */
const CELL = "px-4 py-2.5 align-middle";
const CELL_R = "px-4 py-2.5 align-middle text-right";

const EMPTY_DETAILS: WishlistQuickAddDetails = {
  category: "misc",
  subcategory: "",
  url: "",
  notes: "",
  priority: 50,
  cooldownDays: "30",
};

const clampPriority = (value: string) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
const clampCooldown = (value: string) =>
  Math.min(3650, Math.max(1, Math.round(Number(value) || DEFAULT_COOLDOWN_DAYS)));

function CooldownRing({ days, total }: { days: number; total: number }) {
  const d = Math.max(0, days);
  const pct = Math.min(d / total, 1);
  const r = 18.5;
  const c = 2 * Math.PI * r;
  const ready = d >= total;

  return (
    <span className="inline-flex items-center justify-end" title={`${d} ${d === 1 ? "day" : "days"} waiting${ready ? " — cooldown passed (ready to purchase)" : ` · ${total - d}d remaining of ${total}d`}`}>
      <span className="relative inline-flex h-10 w-10 items-center justify-center">
        <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="22" cy="22" r={r} fill="none" strokeWidth="3" className="stroke-line" />
          <circle cx="22" cy="22" r={r} fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${pct * c} ${c}`} className={ready ? "stroke-accent" : "stroke-accent/70"} />
        </svg>
        <span className={`tabular relative text-[11px] font-semibold ${ready ? "text-accent" : "text-ink"}`}>{Math.round(pct * 100)}%</span>
      </span>
    </span>
  );
}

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
  initialItems?: WishlistItem[];
  initialCategories?: unknown;
}) {
  const currencySymbol = getCurrencySymbol(currency);
  const [items, setItems] = useState<WishlistItem[] | null>(initialItems ?? null);
  const [, setSavedCount] = useState<number>(initialSavedCount);
  const [avoided, setAvoided] = useState(initialAvoided);
  const [loading, setLoading] = useState(!initialItems);
  const [error, setError] = useState<string | null>(null);
  const { showUndoToast } = useUndoToast();
  const [showAvoided, setShowAvoided] = useState(false);

  // Filters, search, sorting and paging
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [sort, setSort] = useState<{ key: WishlistSortKey; direction: SortDirection }>({ key: "waiting", direction: "desc" });

  // Quick add: the one-line bar plus the collapsible "More details" panel
  const [showAddForm, setShowAddForm] = useState(false);
  const [addName, setAddName] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addDetails, setAddDetails] = useState<WishlistQuickAddDetails>(EMPTY_DETAILS);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://gosmpl.app");
  const addNameRef = useRef<HTMLInputElement>(null);

  // General edit popup state
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  const editNameInputRef = useRef<HTMLInputElement>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editSubcategory, setEditSubcategory] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editPriority, setEditPriority] = useState<number>(50);
  const [editCooldown, setEditCooldown] = useState("30");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Inline cell edit state
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { userCategories, subOptions } = useUserCategories();

  // Convert to inventory modal state
  const [convertingItem, setConvertingItem] = useState<WishlistItem | null>(null);
  const [convertPrice, setConvertPrice] = useState("");
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertedNotice, setConvertedNotice] = useState<{ name: string; id: number } | null>(null);

  // Multi-select bulk actions
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkConvert, setConfirmBulkConvert] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);

  useTableShortcuts(searchInputRef, () => setEditingCell(null));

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

  useEffect(() => {
    if (!initialItems) load();
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      const sp = new URLSearchParams(window.location.search);
      const preName = (sp.get("name") || sp.get("title") || "").trim();
      const prePrice = (sp.get("price") || "").trim();
      const preUrl = sanitizeExternalUrl((sp.get("url") || "").trim());
      const preNotes = (sp.get("notes") || sp.get("text") || "").trim();
      if (sp.get("add") === "1" || preName || preUrl) {
        if (preName) setAddName(preName.slice(0, 120));
        if (prePrice && Number.isFinite(Number(prePrice))) setAddPrice(prePrice);
        if (preUrl) setAddDetails((prev) => ({ ...prev, url: preUrl }));
        if (preNotes && preNotes !== preUrl) setAddDetails((prev) => ({ ...prev, notes: preNotes.slice(0, 500) }));
        setShowAddForm(true);
        window.history.replaceState({}, "", "/wishlist");
      }
    }
  }, []);

  // Focus the name field when the "More details" panel opens, but only on
  // devices where that does not pop up an on-screen keyboard.
  useEffect(() => {
    if (!showAddForm) return;
    if (addNameRef.current && shouldAutoSelectInput()) {
      addNameRef.current.focus();
      addNameRef.current.select();
    }
  }, [showAddForm]);

  // Auto-select item name on desktop devices when the edit modal opens,
  // but avoid focusing on phones/ipads to prevent keyboard clutter.
  useEffect(() => {
    if (!editingItem) return;
    const timer = setTimeout(() => {
      if (editNameInputRef.current && shouldAutoSelectInput()) {
        editNameInputRef.current.focus();
        editNameInputRef.current.select();
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [editingItem]);

  const readyToDecide = useMemo(
    () => (items ?? []).filter((it) => (daysSinceDate(it.createdAt.slice(0, 10)) ?? 0) >= (it.cooldownDays ?? DEFAULT_COOLDOWN_DAYS)),
    [items]
  );

  const categories = useMemo(() => [...new Set((items ?? []).map((i) => i.category || "misc"))].sort(), [items]);

  const subcategories = useMemo(() => {
    if (categoryFilter === "all") return [];
    const set = new Set(
      (items ?? []).filter((i) => i.category === categoryFilter && i.subcategory?.trim()).map((i) => i.subcategory.trim())
    );
    for (const s of userCategories.find((u) => u.category === categoryFilter)?.subcategories || []) set.add(s);
    return [...set].sort();
  }, [items, categoryFilter, userCategories]);

  const filteredItems = useMemo(() => {
    let list = items ?? [];
    if (query.trim()) {
      const q = query.toLowerCase().trim();
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          (i.subcategory && i.subcategory.toLowerCase().includes(q)) ||
          i.notes.toLowerCase().includes(q) ||
          i.url.toLowerCase().includes(q)
      );
    }
    if (priorityFilter === "high") list = list.filter((i) => i.priority >= 70);
    else if (priorityFilter === "medium") list = list.filter((i) => i.priority >= 40 && i.priority < 70);
    else if (priorityFilter === "low") list = list.filter((i) => i.priority < 40);
    if (categoryFilter !== "all") {
      list = list.filter((i) => i.category === categoryFilter);
      if (subcategoryFilter !== "all") list = list.filter((i) => (i.subcategory || "") === subcategoryFilter);
    }

    const dir = sort.direction === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
      if (sort.key === "priority") return (a.priority - b.priority) * dir;
      if (sort.key === "category") {
        const cmp = a.category.localeCompare(b.category);
        return cmp !== 0 ? cmp * dir : (a.subcategory || "").localeCompare(b.subcategory || "") * dir;
      }
      if (sort.key === "price") {
        const pA = a.price ?? -1;
        const pB = b.price ?? -1;
        return pA === pB ? 0 : (pA - pB) * dir;
      }
      if (sort.key === "url") return (a.url || "").localeCompare(b.url || "") * dir;
      if (sort.key === "waiting") {
        const pctA = (daysSinceDate(a.createdAt.slice(0, 10)) ?? 0) / (a.cooldownDays || DEFAULT_COOLDOWN_DAYS);
        const pctB = (daysSinceDate(b.createdAt.slice(0, 10)) ?? 0) / (b.cooldownDays || DEFAULT_COOLDOWN_DAYS);
        if (pctA !== pctB) return (pctA - pctB) * dir;
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      }
      return 0;
    });
  }, [items, query, priorityFilter, categoryFilter, subcategoryFilter, sort]);

  useEffect(() => {
    setPage(1);
  }, [query, priorityFilter, categoryFilter, subcategoryFilter]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize)));
  const paginatedItems = useMemo(() => filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize), [filteredItems, safePage, pageSize]);
  const pageIds = useMemo(() => paginatedItems.map((i) => i.id), [paginatedItems]);
  const { selectedIds, toggleOne, toggleAllPage, allPageSelected, clear } = useBulkSelection(pageIds);

  const isEditing = (itemId: number, field: string) => editingCell?.itemId === itemId && editingCell.field === field;
  const startEdit = (itemId: number, field: string) => setEditingCell({ itemId, field });
  const cancelEdit = () => setEditingCell(null);

  const toggleSort = (key: WishlistSortKey) => {
    setSort((curr) =>
      curr.key === key
        ? { key, direction: curr.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "price" || key === "waiting" || key === "priority" ? "desc" : "asc" }
    );
  };

  const executeBulkAction = async (action: "delete" | "convert" | "category", extra: Record<string, unknown> = {}) => {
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

      if (action === "delete" || action === "convert") {
        setItems((prev) => (prev ? prev.filter((i) => !selectedIds.has(i.id)) : null));
        if (action === "delete" && data.avoided) setAvoided(data.avoided);
        if (action === "convert" && typeof data.count === "number") setSavedCount((c) => c + data.count);
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) =>
          prev ? prev.map((i) => (selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i)) : null
        );
      }

      clear();
      setConfirmBulkDelete(false);
      setConfirmBulkConvert(false);
      setShowBulkCategoryModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  // Submit the one-line quick add, or the full form when "More details" is open.
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = addName.trim();
    if (!name || addBusy) return;
    setAddBusy(true);
    setAddError(null);

    try {
      const price = addPrice.trim() === "" ? null : Number(addPrice);
      const body = showAddForm
        ? {
            name,
            category: addDetails.category.trim() || "misc",
            subcategory: addDetails.subcategory.trim(),
            price,
            url: addDetails.url.trim(),
            notes: addDetails.notes.trim(),
            priority: addDetails.priority,
            cooldownDays: Number(addDetails.cooldownDays) || DEFAULT_COOLDOWN_DAYS,
          }
        : { name, price };

      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddError(data.error ?? "Failed to save item.");
        setAddBusy(false);
        return;
      }

      setAddName("");
      setAddPrice("");
      if (showAddForm) {
        setAddDetails(EMPTY_DETAILS);
        setShowAddForm(false);
      }
      setAddBusy(false);
      load();
    } catch {
      setAddError("Network error. Try again.");
      setAddBusy(false);
    }
  };

  // Start edit (general edit popup opened by clicking item name)
  const openEdit = (item: WishlistItem) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditSubcategory(item.subcategory || "");
    setEditPrice(item.price === null ? "" : String(item.price));
    setEditUrl(item.url);
    setEditNotes(item.notes);
    setEditPriority(item.priority);
    setEditCooldown(String(item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS));
    setEditError(null);
  };

  // Submit edit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editName.trim()) return;
    setEditBusy(true);
    setEditError(null);

    try {
      const res = await fetch(`/api/wishlist/${editingItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          category: editCategory.trim() || "misc",
          subcategory: editSubcategory.trim(),
          price: editPrice.trim() === "" ? null : Number(editPrice),
          url: editUrl.trim(),
          notes: editNotes.trim(),
          priority: editPriority,
          cooldownDays: Number(editCooldown) || DEFAULT_COOLDOWN_DAYS,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEditError(data.error ?? "Failed to update item.");
        setEditBusy(false);
        return;
      }

      setEditingItem(null);
      setEditBusy(false);
      load();
    } catch {
      setEditError("Network error. Try again.");
      setEditBusy(false);
    }
  };

  // Inline cell save
  const saveInline = async (id: number, patch: Record<string, unknown>) => {
    setEditingCell(null);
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
      showUndoToast({
        message: counted
          ? `Skipped “${item.name}” · +${formatShareMoney(item.price ?? 0, currency)} not spent`
          : `Removed “${item.name}”`,
        onUndo: async () => {
          const r = await fetch("/api/wishlist/restore", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ item, avoidedId: data.avoidedId ?? null }),
          });
          if (r.ok) load();
        },
      });
    } catch {
      setError("Network error while removing item.");
    }
  };

  const handleDelete = (item: WishlistItem) => {
    void skipItem(item, true);
  };

  // Start conversion to inventory
  const openConvert = (item: WishlistItem) => {
    setConvertingItem(item);
    setConvertPrice(item.price === null ? "" : String(item.price));
    setConvertError(null);
  };

  // Confirm conversion
  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingItem) return;
    setConvertBusy(true);
    setConvertError(null);

    try {
      const res = await fetch(`/api/wishlist/${convertingItem.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purchasePrice: convertPrice.trim() === "" ? null : Number(convertPrice) }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setConvertError(data.error ?? "Failed to move item to inventory.");
        setConvertBusy(false);
        return;
      }

      const data = await res.json();
      setConvertedNotice({ name: convertingItem.name, id: data.item.id });
      setConvertingItem(null);
      setConvertBusy(false);
      load();
    } catch {
      setConvertError("Network error. Try again.");
      setConvertBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* ---------------- Summary + Controls ---------------- */}
      <header className="animate-rise flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm text-muted font-medium">
            {items !== null ? items.length : initialSavedCount}{" "}
            {(items !== null ? items.length : initialSavedCount) === 1 ? "item" : "items"} ·{" "}
            <span className="tabular font-semibold text-ink">
              {formatMoney(items !== null ? items.reduce((sum, i) => sum + (i.price ?? 0), 0) : initialSumCost)}
            </span>
          </span>
          {avoided.count > 0 && (
            <button type="button" onClick={() => setShowAvoided(true)} className="text-xs sm:text-sm text-accent font-medium hover:underline" title="See what you skipped">
              <span className="tabular font-bold">{formatMoney(avoided.total)}</span> kept by skipping {avoided.count}{" "}
              {avoided.count === 1 ? "purchase" : "purchases"}
            </button>
          )}
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:flex-1 lg:justify-end">
          {/* Search + the mobile shortcut into the add form */}
          <div className="flex items-center gap-2 flex-1 min-w-[200px] sm:max-w-xs">
            <div className="relative flex-1">
              <IconSearch width={15} height={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input ref={searchInputRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search wishlist…" className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2" />
            </div>
            <button type="button" onClick={() => setShowAddForm(!showAddForm)} className="btn-primary sm:hidden px-3 py-1.5 text-xs font-semibold shrink-0">
              <IconPlus width={15} height={15} />
              {showAddForm ? "Close" : "Add"}
            </button>
          </div>

          {/* Priorities and categories filter next to one another on mobile */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by priority">
              <option value="all">All priorities</option>
              <option value="high">High (70–100)</option>
              <option value="medium">Medium (40–69)</option>
              <option value="low">Low (0–39)</option>
            </select>
            <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setSubcategoryFilter("all"); }} className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by category">
              <option value="all">All categories</option>
              {categories.map((c) => (<option key={c} value={c}>{formatCategory(c)}</option>))}
            </select>
          </div>

          {categoryFilter !== "all" && (
            <select value={subcategoryFilter} onChange={(e) => setSubcategoryFilter(e.target.value)} className="input w-full sm:w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by subcategory">
              <option value="all">All subcategories</option>
              {subcategories.map((s) => (<option key={s} value={s}>{s}</option>))}
            </select>
          )}

          <button type="button" onClick={() => setShowAddForm(!showAddForm)} className="btn-primary hidden sm:inline-flex">
            <IconPlus width={16} height={16} />
            {showAddForm ? "Close form" : "Add to wishlist"}
          </button>
        </div>
      </header>

      {/* ---------------- Cooldown complete banner ---------------- */}
      {readyToDecide.length > 0 && (
        <div className="rounded-xl border border-accent/40 bg-accent-soft/50 px-4 py-3 text-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-ink">
                {readyToDecide.length === 1
                  ? `${readyToDecide[0].cooldownDays ?? DEFAULT_COOLDOWN_DAYS} days passed — still want "${readyToDecide[0].name}"?`
                  : `${readyToDecide.length} items finished their cooldown — ready to decide`}
              </p>
              <p className="text-xs text-muted">Buy it on purpose, or skip it to add its price to your money-not-spent total.</p>
            </div>
            {readyToDecide.length === 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => openConvert(readyToDecide[0])} className="btn-primary px-3 py-1.5 text-xs">Bought it</button>
                <button type="button" onClick={() => handleDelete(readyToDecide[0])} className="btn-secondary px-3 py-1.5 text-xs">Skip it</button>
              </div>
            )}
          </div>
        </div>
      )}

      <WishlistBookmarklet origin={origin} />

      {/* ---------------- Notice if converted ---------------- */}
      {convertedNotice && (
        <div className="flex items-center justify-between rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm text-accent">
          <div className="flex items-center gap-2">
            <IconCheck width={18} height={18} />
            <span><strong>{convertedNotice.name}</strong> was moved to your inventory!</span>
          </div>
          <Link href={`/items/${convertedNotice.id}`} className="inline-flex items-center gap-1 font-semibold underline hover:text-accent-solid">View item <IconArrowRight aria-hidden="true" /></Link>
        </div>
      )}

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
            onEdit={openEdit}
          />

          <div className="relative hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="h-11 border-b border-line divide-x divide-line-soft text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th scope="col" className="w-10 px-4 py-2.5 align-middle text-center">
                    <input type="checkbox" aria-label="Select all items on this page" checked={allPageSelected} onChange={toggleAllPage} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                  </th>
                  {COLUMNS.map((col) => (
                    <SortableTh key={col.key} label={col.label} active={sort.key === col.key} direction={sort.direction} onSort={() => toggleSort(col.key)} align={col.align ?? "left"} className="px-4" />
                  ))}
                  <th scope="col" className="px-4 py-2.5 align-middle text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item) => {
                  const daysWaiting = daysSinceDate(item.createdAt.slice(0, 10)) ?? 0;
                  const cooldown = item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS;
                  const safeHref = sanitizeExternalUrl(item.url);
                  return (
                    <tr key={item.id} className="h-[54px] border-b border-line-soft divide-x divide-line-soft transition-colors last:border-0 even:bg-wash/60 hover:bg-wash">
                      <td className={`${CELL} w-10 text-center`}>
                        <input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedIds.has(item.id)} onChange={() => toggleOne(item.id)} className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer" />
                      </td>
                      {/* Item Name (click to open the edit popup) */}
                      <th scope="row" className={`${CELL} text-left font-normal`}>
                        <button type="button" onClick={() => openEdit(item)} className="group block max-w-[240px] cursor-pointer truncate text-left font-medium text-ink transition-colors hover:text-accent" title="Click to edit item">
                          <span className="group-hover:underline underline-offset-2">{item.name}</span>
                        </button>
                        {item.notes && <p className="max-w-[240px] truncate text-[11px] font-normal text-muted" title={item.notes}>{item.notes}</p>}
                      </th>
                      {/* Priority */}
                      <td className={`${CELL} w-16 px-2`}>
                        <InlineCell editing={isEditing(item.id, "priority")} onStartEdit={() => startEdit(item.id, "priority")} type="number" value={String(item.priority)} onSave={(v) => saveInline(item.id, { priority: clampPriority(v) })} onCancel={cancelEdit} title="Click to edit priority (0–100)">
                          <PriorityRing priority={item.priority} size={40} stroke={3} />
                        </InlineCell>
                      </td>
                      {/* Category & Subcategory */}
                      <td className={`${CELL} min-w-[210px] whitespace-nowrap`}>
                        {isEditing(item.id, "category") ? (
                          <InlineEditor type="select" value={item.category} options={categoryOptions} onSave={(v) => saveInline(item.id, { category: v })} onCancel={cancelEdit} />
                        ) : isEditing(item.id, "subcategory") ? (
                          <InlineEditor type="select" value={item.subcategory || ""} options={[{ value: "", label: "None" }, ...subOptions(item.category, item.subcategory).map((s) => ({ value: s, label: s }))]} onSave={(v) => saveInline(item.id, { subcategory: v })} onCancel={cancelEdit} />
                        ) : (
                          <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory onCategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "category"); }} onSubcategoryClick={(e) => { e.stopPropagation(); startEdit(item.id, "subcategory"); }} />
                        )}
                      </td>
                      {/* Price */}
                      <td className={`${CELL_R} tabular text-[13px] font-medium text-ink`}>
                        <InlineCell editing={isEditing(item.id, "price")} onStartEdit={() => startEdit(item.id, "price")} type="number" value={item.price === null ? "" : String(item.price)} onSave={(v) => saveInline(item.id, { price: v.trim() === "" ? null : Number(v) })} onCancel={cancelEdit} title="Click to edit price">
                          {item.price !== null ? formatMoney(item.price) : <span className="text-muted">—</span>}
                        </InlineCell>
                      </td>
                      {/* Store / Shopping Link */}
                      <td className={`${CELL} w-16 px-1 text-[13px]`}>
                        {isEditing(item.id, "url") ? (
                          <InlineEditor type="text" value={item.url} placeholder="https://..." onSave={(v) => saveInline(item.id, { url: v.trim() })} onCancel={cancelEdit} />
                        ) : item.url ? (
                          <div className="flex items-center gap-1.5">
                            {safeHref ? (
                              <a href={safeHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent hover:opacity-80 transition-opacity" title={`Visit ${item.url}`}>
                                <IconExternalLink width={11} height={11} />
                                <span className="max-w-[100px] truncate">{getDomain(item.url)}</span>
                              </a>
                            ) : (
                              <span className="max-w-[100px] truncate text-[11px] text-muted" title={item.url}>{item.url}</span>
                            )}
                            <button type="button" onClick={() => startEdit(item.id, "url")} className="text-[11px] text-muted hover:text-ink transition-colors" title="Edit link">Edit</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => startEdit(item.id, "url")} className="inline-flex items-center gap-1 rounded border border-dashed border-line px-2 py-0.5 text-[11px] text-muted hover:border-line-strong hover:text-ink transition-colors" title="Add shopping link">
                            <IconPlus width={11} height={11} />
                            <span>Add link</span>
                          </button>
                        )}
                      </td>
                      {/* Cooldown */}
                      <td className={`${CELL_R} tabular text-[13px]`}>
                        <InlineCell editing={isEditing(item.id, "cooldown")} onStartEdit={() => startEdit(item.id, "cooldown")} type="number" value={String(cooldown)} onSave={(v) => saveInline(item.id, { cooldownDays: clampCooldown(v) })} onCancel={cancelEdit} title="Click to edit cooldown days">
                          <CooldownRing days={daysWaiting} total={cooldown} />
                        </InlineCell>
                      </td>
                      {/* Actions: icon-only matching /items */}
                      <td className={`${CELL} text-right`}>
                        <div className="inline-flex items-center justify-end gap-1">
                          <button type="button" onClick={() => openConvert(item)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-accent transition-colors hover:bg-accent-soft" title="I bought this: move to owned inventory">
                            <IconCheck width={16} height={16} />
                            <span className="sr-only">Mark as bought</span>
                          </button>
                          <button type="button" onClick={() => handleDelete(item)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-danger transition-colors hover:bg-danger-soft" title="Remove from wishlist">
                            <IconTrash width={16} height={16} />
                            <span className="sr-only">Remove from wishlist</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PageSizePagination currentPage={safePage} totalItems={filteredItems.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </div>
      )}

      {/* ---------------- Edit Modal ---------------- */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <form onSubmit={handleEditSubmit} onKeyDown={handleFormQuickSave} className="card animate-rise w-full max-w-lg space-y-4 p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="display text-xl">Edit wishlist item</h2>
              <button type="button" onClick={() => setEditingItem(null)} className="text-xs text-muted hover:text-ink">Close</button>
            </div>

            {editError && <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">{editError}</div>}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="edit-name">Item name *</label>
                <input ref={editNameInputRef} id="edit-name" className="input" required value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="edit-price">Price ({currencySymbol})</label>
                <input id="edit-price" type="number" min="0" step="0.01" className="input" placeholder="e.g. 120" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="edit-cat">Category</label>
                <input id="edit-cat" list="edit-category-suggestions" className="input" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
                <datalist id="edit-category-suggestions">
                  {categoryNames.map((c) => (<option key={c} value={c} />))}
                </datalist>
              </div>
              <div>
                <label className="label" htmlFor="edit-subcat">Subcategory</label>
                <input id="edit-subcat" list="edit-subcategory-suggestions" className="input" value={editSubcategory} onChange={(e) => setEditSubcategory(e.target.value)} />
                <datalist id="edit-subcategory-suggestions">
                  {subOptions(editCategory).map((s) => (<option key={s} value={s} />))}
                </datalist>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label mb-0" htmlFor="edit-priority">Priority</label>
                <span className="text-xs font-semibold tabular text-muted">{editPriority}</span>
              </div>
              <div className="flex items-center gap-3 min-w-0">
                <PriorityRing priority={editPriority} size={38} stroke={3.5} />
                <input id="edit-priority" type="range" min="0" max="100" value={editPriority} onChange={(e) => setEditPriority(Number(e.target.value))} className="flex-1 min-w-0 accent-brand h-2 bg-wash rounded-lg cursor-pointer" />
                <input type="number" min="0" max="100" value={editPriority} onChange={(e) => { const val = e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value))); setEditPriority(val); }} className="input w-16 shrink-0 py-1 px-2 text-center text-sm font-semibold tabular" />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="edit-cooldown">Cooldown (days)</label>
              <input id="edit-cooldown" type="number" min="1" max="3650" value={editCooldown} onChange={(e) => setEditCooldown(e.target.value)} className="input w-28 tabular" />
              <p className="text-xs text-muted mt-1">Default is 30 days.</p>
            </div>

            <div>
              <label className="label" htmlFor="edit-url">Store / Shopping Link</label>
              <input id="edit-url" type="url" className="input" placeholder="https://..." value={editUrl} onChange={(e) => setEditUrl(e.target.value)} />
            </div>

            <div>
              <label className="label" htmlFor="edit-notes">Notes</label>
              <textarea id="edit-notes" rows={2} className="input" placeholder="Why do you want this?" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-line-soft">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => { const target = editingItem; setEditingItem(null); void skipItem(target, true); }} className="btn-danger text-xs sm:text-sm py-2 px-3 inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial" title="Skip (counts as money not spent)">
                  <IconTrash width={14} height={14} />
                  Skip (count as saved)
                </button>
                <button type="button" onClick={() => { const target = editingItem; setEditingItem(null); void skipItem(target, false); }} className="btn-secondary text-xs sm:text-sm py-2 px-3 inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial" title="Remove without counting it as money not spent">
                  Remove without counting
                </button>
                <button type="button" onClick={() => { const target = editingItem; setEditingItem(null); setConvertingItem(target); setConvertPrice(target.price != null ? String(target.price) : ""); }} className="btn-secondary text-xs sm:text-sm py-2 px-3 inline-flex items-center justify-center gap-1.5 text-accent hover:bg-accent-soft flex-1 sm:flex-initial" title="Mark as bought and move to inventory">
                  <IconCheck width={14} height={14} />
                  Bought
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditingItem(null)} className="btn border border-line flex-1 sm:flex-initial">Cancel</button>
                <button type="submit" disabled={editBusy} className="btn-primary flex-1 sm:flex-initial" title="Save changes (⌘+Enter / Ctrl+Enter)">
                  {editBusy ? "Saving…" : "Save changes"}
                  <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">⌘↵</kbd>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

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

      {/* ---------------- Floating Bulk Action Bar ---------------- */}
      <BulkActionBar selectedCount={selectedIds.size} onClear={clear}>
        <button type="button" onClick={() => setConfirmBulkConvert(true)} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-accent hover:bg-accent-soft whitespace-nowrap" title="Mark selected items as bought and move to inventory">
          <IconCheck width={14} height={14} className="shrink-0" />
          <span>Bought</span>
        </button>
        <button type="button" onClick={() => setShowBulkCategoryModal(true)} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Change category for selected items">
          <IconTag width={14} height={14} className="shrink-0" />
          <span>Category</span>
        </button>
        <button type="button" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy} className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Remove selected items from wishlist">
          <IconTrash width={14} height={14} className="shrink-0" />
          <span>Delete</span>
        </button>
      </BulkActionBar>

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Skip ${selectedIds.size} wishlist item${selectedIds.size === 1 ? "" : "s"}?`}
        message={<>Remove <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} from your wishlist without buying?</>}
        confirmLabel="Skip selected"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("delete")}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={confirmBulkConvert}
        title={`Mark ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} as bought?`}
        message={<>Move <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} from your wishlist into your owned inventory?</>}
        confirmLabel="Move to inventory"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("convert")}
        onCancel={() => setConfirmBulkConvert(false)}
      />

      <BulkCategoryModal
        open={showBulkCategoryModal}
        count={selectedIds.size}
        categories={["misc", ...categoryNames.filter((c) => c !== "misc")]}
        busy={bulkBusy}
        onApply={(category) => executeBulkAction("category", { category })}
        onCancel={() => setShowBulkCategoryModal(false)}
      />
    </div>
  );
}
