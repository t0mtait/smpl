"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { WishlistItem } from "@/lib/db";
import { formatMoney, formatCategory, getCurrencySymbol, CATEGORIES } from "@/lib/format";
import { daysSinceDate } from "@/lib/dates";
import { shouldAutoSelectInput } from "@/lib/device";
import { CategoryTag, Pagination, PriorityRing } from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { handleFormQuickSave } from "@/lib/keyboard";
import {
  IconCheck,
  IconExternalLink,
  IconHeart,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconTag,
  IconTrash,
} from "@/components/icons";

type WishlistSortKey = "name" | "priority" | "category" | "price" | "url" | "waiting";
type SortDirection = "asc" | "desc";

interface WishlistSortState {
  key: WishlistSortKey;
  direction: SortDirection;
}

const WISHLIST_COLUMNS: {
  key: WishlistSortKey;
  label: string;
  /**
   * Shown below sm:. The full label is wider than the column can be on a
   * phone, and a table cell cannot be narrower than its header text, so
   * "PRIORITY" and "COOLDOWN" alone pushed the table past the device
   * width even with the Store Link column hidden.
   */
  short?: string;
  numeric?: boolean;
}[] = [
  { key: "name", label: "Item" },
  { key: "priority", label: "Priority", short: "Pri" },
  { key: "category", label: "Category" },
  { key: "price", label: "Price", numeric: true },
  { key: "url", label: "Store Link" },
  { key: "waiting", label: "Cooldown", short: "Cd", numeric: true },
];

const COMMON_CATEGORIES = CATEGORIES;

function getDomain(urlStr: string): string {
  try {
    const u = new URL(urlStr.startsWith("http") ? urlStr : `https://${urlStr}`);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "Store";
  }
}

const DEFAULT_COOLDOWN_DAYS = 30;

function CooldownRing({ days, total }: { days: number; total: number }) {
  const d = Math.max(0, days);
  const pct = Math.min(d / total, 1);
  const pctLabel = Math.round(pct * 100);
  const r = 18.5;
  const c = 2 * Math.PI * r;
  const ready = d >= total;

  return (
    <span
      className="inline-flex items-center justify-end"
      title={`${d} ${d === 1 ? "day" : "days"} waiting${ready ? " — cooldown passed (ready to purchase)" : ` · ${total - d}d remaining of ${total}d`}`}
    >
      <span className="relative inline-flex h-10 w-10 items-center justify-center">
        <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="22" cy="22" r={r} fill="none" strokeWidth="3" className="stroke-line" />
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${pct * c} ${c}`}
            className={ready ? "stroke-accent" : "stroke-accent/70"}
          />
        </svg>
        <span className={`tabular relative text-[11px] font-semibold ${ready ? "text-accent" : "text-ink"}`}>
          {pctLabel}%
        </span>
      </span>
    </span>
  );
}

export default function WishlistClient({
  isPro = true,
  currency,
  initialSavedCount = 0,
  initialSumCost = 0,
  initialAvoided = { total: 0, count: 0 },
}: {
  isPro?: boolean;
  currency?: string;
  initialSavedCount?: number;
  initialSumCost?: number;
  initialAvoided?: { total: number; count: number };
}) {
  const currencySymbol = getCurrencySymbol(currency);
  const [items, setItems] = useState<WishlistItem[] | null>(null);
  const [savedCount, setSavedCount] = useState<number>(initialSavedCount);
  const [avoided, setAvoided] = useState(initialAvoided);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & search
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<WishlistSortState>({ key: "waiting", direction: "desc" });

  // Add form toggle
  const [showAddForm, setShowAddForm] = useState(false);
  const [addName, setAddName] = useState("");
  const [addCategory, setAddCategory] = useState("misc");
  const [addSubcategory, setAddSubcategory] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addUrl, setAddUrl] = useState("");
  const [addNotes, setAddNotes] = useState("");
  const [addPriority, setAddPriority] = useState<number>(50);
  const [addCooldown, setAddCooldown] = useState("30");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [showBookmarklet, setShowBookmarklet] = useState(false);
  const [bookmarkletCopied, setBookmarkletCopied] = useState(false);
  const [origin, setOrigin] = useState("https://gosmpl.app");

  // General edit popup state
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  const editNameInputRef = useRef<HTMLInputElement>(null);
  const [deletingItem, setDeletingItem] = useState<WishlistItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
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

  // Auto-select item name on desktop devices when the edit modal opens,
  // but avoid focusing on phones/ipads to prevent keyboard clutter.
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

  // Inline cell edit state
  const [editingCell, setEditingCell] = useState<{ itemId: number; field: string } | null>(null);
  const [inlinePriority, setInlinePriority] = useState<number>(50);
  const [inlineCooldown, setInlineCooldown] = useState<string>("30");
  const [userCategories, setUserCategories] = useState<{ category: string; subcategories: string[] }[]>([]);

  useEffect(() => {
    fetch("/api/user/categories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.categories?.length) {
          setUserCategories(data.categories);
        }
      })
      .catch(() => {});
  }, []);

  const subOptions = (cat: string, current?: string) => {
    const opts = userCategories.find((u) => u.category === cat)?.subcategories || [];
    return current && !opts.includes(current) ? [current, ...opts] : opts;
  };

  const categoryNames = useMemo(() => {
    const set = new Set((items ?? []).map((i) => i.category || "misc"));
    for (const u of userCategories) set.add(u.category);
    for (const c of COMMON_CATEGORIES) set.add(c);
    return [...set].sort();
  }, [items, userCategories]);

  // Convert to inventory modal state
  const [convertingItem, setConvertingItem] = useState<WishlistItem | null>(null);
  const [convertPrice, setConvertPrice] = useState("");
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertedNotice, setConvertedNotice] = useState<{ name: string; id: number } | null>(null);

  // Multi-select bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkConvert, setConfirmBulkConvert] = useState(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<string>("misc");

  const load = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/wishlist");
      if (res.status === 401) {
        window.location.href = "/auth/login?next=/wishlist";
        return;
      }
      const data = await res.json();
      if (data.savedCount !== undefined) {
        setSavedCount(data.savedCount);
      }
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
    load();
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      const sp = new URLSearchParams(window.location.search);
      const preName = (sp.get("name") || sp.get("title") || "").trim();
      const prePrice = (sp.get("price") || "").trim();
      const preUrl = (sp.get("url") || "").trim();
      const preNotes = (sp.get("notes") || sp.get("text") || "").trim();
      if (sp.get("add") === "1" || preName || preUrl) {
        if (preName) setAddName(preName.slice(0, 120));
        if (prePrice && Number.isFinite(Number(prePrice))) setAddPrice(prePrice);
        if (preUrl) setAddUrl(preUrl);
        if (preNotes && preNotes !== preUrl) setAddNotes(preNotes.slice(0, 500));
        setShowAddForm(true);
        window.history.replaceState({}, "", "/wishlist");
      }
    }
  }, []);

  const readyToDecide = useMemo(() => {
    return (items ?? []).filter((it) => {
      const days = Math.max(0, daysSinceDate(it.createdAt.slice(0, 10)) ?? 0);
      return days >= (it.cooldownDays ?? DEFAULT_COOLDOWN_DAYS);
    });
  }, [items]);

  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);

  const bookmarkletHref = useMemo(() => {
    const code = `(function(){var t=document.title.trim().slice(0,120);var m=document.querySelector('meta[property="product:price:amount"],meta[property="og:price:amount"],[itemprop="price"]');var p=m?(m.getAttribute('content')||m.textContent||'').replace(/[^0-9.]/g,''):'';var u=location.href;window.open('${origin}/wishlist?add=1&name='+encodeURIComponent(t)+'&price='+encodeURIComponent(p)+'&url='+encodeURIComponent(u),'_blank');})();`;
    return `javascript:${encodeURIComponent(code)}`;
  }, [origin]);

  useEffect(() => {
    if (showBookmarklet && bookmarkletRef.current) {
      // Set href directly on the DOM node so React 19 doesn't block javascript: URLs.
      bookmarkletRef.current.setAttribute("href", bookmarkletHref);
    }
  }, [showBookmarklet, bookmarkletHref]);

  const categories = useMemo(() => {
    const set = new Set((items ?? []).map((i) => i.category || "misc"));
    return [...set].sort();
  }, [items]);

  const subcategories = useMemo(() => {
    if (categoryFilter === "all") return [];
    const set = new Set(
      (items ?? [])
        .filter((i) => i.category === categoryFilter && i.subcategory?.trim())
        .map((i) => i.subcategory.trim())
    );
    const userSubs = userCategories.find((u) => u.category === categoryFilter)?.subcategories || [];
    for (const s of userSubs) set.add(s);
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
    if (priorityFilter === "high") {
      list = list.filter((i) => i.priority >= 70);
    } else if (priorityFilter === "medium") {
      list = list.filter((i) => i.priority >= 40 && i.priority < 70);
    } else if (priorityFilter === "low") {
      list = list.filter((i) => i.priority < 40);
    }
    if (categoryFilter !== "all") {
      list = list.filter((i) => i.category === categoryFilter);
      if (subcategoryFilter !== "all") {
        list = list.filter((i) => (i.subcategory || "") === subcategoryFilter);
      }
    }

    const dir = sort.direction === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sort.key === "name") {
        return a.name.localeCompare(b.name) * dir;
      }
      if (sort.key === "priority") {
        return (a.priority - b.priority) * dir;
      }
      if (sort.key === "category") {
        const cmp = a.category.localeCompare(b.category);
        if (cmp !== 0) return cmp * dir;
        return (a.subcategory || "").localeCompare(b.subcategory || "") * dir;
      }
      if (sort.key === "price") {
        const pA = a.price ?? -1;
        const pB = b.price ?? -1;
        if (pA === pB) return 0;
        return (pA - pB) * dir;
      }
      if (sort.key === "url") {
        return (a.url || "").localeCompare(b.url || "") * dir;
      }
      if (sort.key === "waiting") {
        const pctA = (daysSinceDate(a.createdAt.slice(0, 10)) ?? 0) / (a.cooldownDays || DEFAULT_COOLDOWN_DAYS);
        const pctB = (daysSinceDate(b.createdAt.slice(0, 10)) ?? 0) / (b.cooldownDays || DEFAULT_COOLDOWN_DAYS);
        if (pctA !== pctB) {
          return (pctA - pctB) * dir;
        }
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      }
      return 0;
    });
  }, [items, query, priorityFilter, categoryFilter, subcategoryFilter, sort]);

  useEffect(() => {
    setPage(1);
  }, [query, priorityFilter, categoryFilter, subcategoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / 10));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = filteredItems.slice((safePage - 1) * 10, safePage * 10);

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginatedItems.map((i) => i.id);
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
    action: "delete" | "convert" | "category",
    extra: Record<string, unknown> = {}
  ) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    setError(null);
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch("/api/wishlist/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, itemIds: ids, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Bulk action failed");
      }

      if (action === "delete" || action === "convert") {
        setItems((prev) => (prev ? prev.filter((i) => !selectedIds.has(i.id)) : null));
        if (action === "delete" && data.avoided) {
          setAvoided(data.avoided);
        }
        if (action === "convert" && typeof data.count === "number") {
          setSavedCount((c) => c + data.count);
        }
      } else if (action === "category" && typeof extra.category === "string") {
        setItems((prev) =>
          prev
            ? prev.map((i) =>
                selectedIds.has(i.id) ? { ...i, category: extra.category as string, subcategory: "" } : i
              )
            : null
        );
      }

      clearSelection();
      setConfirmBulkDelete(false);
      setConfirmBulkConvert(false);
      setShowBulkCategoryModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSort = (key: WishlistSortKey) => {
    setSort((curr) => {
      if (curr.key === key) {
        return { key, direction: curr.direction === "asc" ? "desc" : "asc" };
      }
      const defaultDir: "asc" | "desc" =
        key === "price" || key === "waiting" || key === "priority" ? "desc" : "asc";
      return { key, direction: defaultDir };
    });
  };

  const stats = useMemo(() => {
    const list = items ?? [];
    const totalCount = list.length;
    const totalEstCost = list.reduce((sum, item) => sum + (item.price ?? 0), 0);
    const highPriorityCount = list.filter((i) => i.priority >= 70).length;
    const matureCount = list.filter((i) => {
      const days = daysSinceDate(i.createdAt.slice(0, 10));
      return days !== null && days >= 30;
    }).length;
    return { totalCount, totalEstCost, highPriorityCount, matureCount };
  }, [items]);

  // Submit new item
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim()) return;
    setAddBusy(true);
    setAddError(null);

    try {
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: addName.trim(),
          category: addCategory.trim() || "misc",
          subcategory: addSubcategory.trim(),
          price: addPrice.trim() === "" ? null : Number(addPrice),
          url: addUrl.trim(),
          notes: addNotes.trim(),
          priority: addPriority,
          cooldownDays: Number(addCooldown) || DEFAULT_COOLDOWN_DAYS,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddError(data.error ?? "Failed to save item.");
        setAddBusy(false);
        return;
      }

      setAddName("");
      setAddCategory("misc");
      setAddSubcategory("");
      setAddPrice("");
      setAddUrl("");
      setAddNotes("");
      setAddPriority(50);
      setAddCooldown("30");
      setShowAddForm(false);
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
        setItems((prev) =>
          prev ? prev.map((it) => (it.id === id ? { ...it, ...data.item } : it)) : null
        );
      } else {
        setError("Failed to update item field.");
      }
    } catch {
      setError("Network error while saving.");
    }
  };

  // Delete
  const handleDelete = (item: WishlistItem) => {
    setDeletingItem(item);
  };

  const confirmDeleteWishlistItem = async () => {
    if (!deletingItem) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/wishlist/${deletingItem.id}`, { method: "DELETE" });
      if (res.ok) {
        setDeletingItem(null);
        load();
      }
    } finally {
      setDeleteBusy(false);
    }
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
        body: JSON.stringify({
          purchasePrice: convertPrice.trim() === "" ? null : Number(convertPrice),
        }),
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
              {formatMoney(
                items !== null
                  ? items.reduce((sum, i) => sum + (i.price ?? 0), 0)
                  : initialSumCost
              )}
            </span>
          </span>
          {avoided.count > 0 && (
            <span className="text-xs sm:text-sm text-accent font-medium">
              💸 <span className="tabular font-bold">{formatMoney(avoided.total)}</span> kept by skipping{" "}
              {avoided.count} {avoided.count === 1 ? "purchase" : "purchases"}
            </span>
          )}
        </div>

        {isPro && (
          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:flex-1 lg:justify-end">
            {/* Mobile search row: Add to wishlist beside the searchbar */}
            <div className="flex items-center gap-2 flex-1 min-w-[200px] sm:max-w-xs">
              <div className="relative flex-1">
                <IconSearch
                  width={15}
                  height={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search wishlist…"
                  className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="btn-primary sm:hidden px-3 py-1.5 text-xs font-semibold shrink-0"
              >
                <IconPlus width={15} height={15} />
                {showAddForm ? "Close" : "Add"}
              </button>
            </div>

            {/* Priorities and categories filter next to one another on mobile */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                aria-label="Filter by priority"
              >
                <option value="all">All priorities</option>
                <option value="high">High (70–100)</option>
                <option value="medium">Medium (40–69)</option>
                <option value="low">Low (0–39)</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setSubcategoryFilter("all");
                }}
                className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                aria-label="Filter by category"
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
            </div>

            {categoryFilter !== "all" && (
              <select
                value={subcategoryFilter}
                onChange={(e) => setSubcategoryFilter(e.target.value)}
                className="input w-full sm:w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                aria-label="Filter by subcategory"
              >
                <option value="all">All subcategories</option>
                {subcategories.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="btn-primary hidden sm:inline-flex"
            >
              <IconPlus width={16} height={16} />
              {showAddForm ? "Close form" : "Add to wishlist"}
            </button>
          </div>
        )}
      </header>

      {!isPro ? (
        <div className="card border-accent/40 bg-paper p-8 sm:p-12 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent mb-4">
            <IconHeart width={28} height={28} />
          </span>
          <h2 className="display text-2xl sm:text-3xl">Wishlist is a Pro Feature</h2>
          <p className="mt-2 text-[14px] text-muted max-w-lg mx-auto">
            Upgrade to smpl. Pro to unlock intentional purchasing and cooldown tracking. Give potential buys a 30-day cooling-off period, prioritize candidates from 0 to 100, and convert them seamlessly into owned inventory when ready.
          </p>

          {savedCount > 0 && (
            <div className="mt-5 mx-auto max-w-md rounded-xl border border-line bg-card p-4 text-left flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <IconCheck width={18} height={18} />
              </span>
              <div>
                <h3 className="font-semibold text-ink text-sm">
                  Your wishlist data is safely stored ({savedCount} {savedCount === 1 ? "item" : "items"})
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  None of your wishlist candidates, priorities, or cooldown tracking progress are lost. Your data is preserved and will be ready when you return to Pro.
                </p>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/account#subscription" className="btn-primary">
              <IconSparkles width={16} height={16} />
              Upgrade to Pro for $4.29/mo
            </Link>
            <Link href="/items" className="btn-secondary">
              Back to Inventory
            </Link>
          </div>
        </div>
      ) : (
        <>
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
              <p className="text-xs text-muted">
                Buy it on purpose, or skip it to add its price to your money-not-spent total.
              </p>
            </div>
            {readyToDecide.length === 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openConvert(readyToDecide[0])}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  Bought it
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(readyToDecide[0])}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Skip it
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- Quick-add bookmarklet bar ---------------- */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-shell/60 px-4 py-2.5 text-xs">
        <span className="text-muted">
          Log an impulse in 1 click from any store page using the{" "}
          <button
            type="button"
            onClick={() => setShowBookmarklet((v) => !v)}
            className="font-semibold text-accent underline-offset-2 hover:underline"
          >
            Quick-add bookmarklet
          </button>
          .
        </span>
        {showBookmarklet && (
          <div className="mt-2 w-full border-t border-line pt-2.5 flex flex-wrap items-center gap-3">
            <a
              ref={bookmarkletRef}
              onClick={(e) => e.preventDefault()}
              title="Drag this button to your bookmarks bar"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 font-semibold text-brand-fg shadow-sm cursor-grab"
            >
              + Add to smpl.
            </a>
            <span className="text-muted">Drag this button to your bookmarks bar, or</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(bookmarkletHref).then(() => {
                  setBookmarkletCopied(true);
                  setTimeout(() => setBookmarkletCopied(false), 2000);
                });
              }}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              {bookmarkletCopied ? "Copied!" : "Copy bookmarklet URL"}
            </button>
          </div>
        )}
      </div>

      {/* ---------------- Notice if converted ---------------- */}
      {convertedNotice && (
        <div className="flex items-center justify-between rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm text-accent">
          <div className="flex items-center gap-2">
            <IconCheck width={18} height={18} />
            <span>
              <strong>{convertedNotice.name}</strong> was moved to your inventory!
            </span>
          </div>
          <Link href={`/items/${convertedNotice.id}`} className="font-semibold underline hover:text-accent-solid">
            View item &rarr;
          </Link>
        </div>
      )}

      {/* ---------------- Add Form Card ---------------- */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          onKeyDown={handleFormQuickSave}
          className="card animate-rise space-y-4 p-6 border-brand"
        >
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="display text-xl">New wishlist candidate</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>

          {addError && (
            <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
              {addError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="add-name">
                Item name *
              </label>
              <input
                id="add-name"
                className="input"
                required
                placeholder="e.g. Merino Wool Sweater"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                autoFocus
              />
            </div>

            <div>
              <label className="label" htmlFor="add-price">
                Price ({currencySymbol})
              </label>
              <input
                id="add-price"
                type="number"
                min="0"
                step="0.01"
                className="input"
                placeholder="e.g. 120"
                value={addPrice}
                onChange={(e) => setAddPrice(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="add-cat">
                Category
              </label>
              <input
                id="add-cat"
                list="category-suggestions"
                className="input"
                placeholder="misc"
                value={addCategory}
                onChange={(e) => {
                  setAddCategory(e.target.value);
                  setAddSubcategory("");
                }}
              />
              <datalist id="category-suggestions">
                {categoryNames.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="label" htmlFor="add-subcat">
                Subcategory <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="add-subcat"
                list="subcategory-suggestions"
                className="input"
                placeholder="e.g. accessories"
                value={addSubcategory}
                onChange={(e) => setAddSubcategory(e.target.value)}
              />
              <datalist id="subcategory-suggestions">
                {subOptions(addCategory).map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="label" htmlFor="add-cooldown">Cooldown (days)</label>
              <input
                id="add-cooldown"
                type="number"
                min="1"
                max="3650"
                value={addCooldown}
                onChange={(e) => setAddCooldown(e.target.value)}
                className="input w-28 tabular"
              />
              <p className="text-xs text-muted mt-1">Default is 30 days.</p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label mb-0" htmlFor="add-priority">Priority</label>
                <span className="text-xs font-semibold tabular text-muted">{addPriority}</span>
              </div>
              <div className="flex items-center gap-3">
                <PriorityRing priority={addPriority} size={38} stroke={3.5} />
                <input
                  id="add-priority"
                  type="range"
                  min="0"
                  max="100"
                  value={addPriority}
                  onChange={(e) => setAddPriority(Number(e.target.value))}
                  className="flex-1 min-w-0 accent-brand h-2 bg-wash rounded-lg cursor-pointer"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={addPriority}
                  onChange={(e) => {
                    const val = e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value)));
                    setAddPriority(val);
                  }}
                  className="input w-16 shrink-0 py-1 px-2 text-center text-sm font-semibold tabular"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="add-url">
              Store / Shopping Link <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="add-url"
              type="url"
              className="input"
              placeholder="https://..."
              value={addUrl}
              onChange={(e) => setAddUrl(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="add-notes">
              Notes / Why do you want this? <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="add-notes"
              rows={2}
              className="input"
              placeholder="What problem does this solve? Does it replace something else?"
              value={addNotes}
              onChange={(e) => setAddNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="btn border border-line"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addBusy}
              className="btn-primary"
              title="Save to wishlist (⌘+Enter / Ctrl+Enter)"
            >
              {addBusy ? "Adding…" : "Save to wishlist"}
              <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
                ⌘↵
              </kbd>
            </button>
          </div>
        </form>
      )}

      {/* ---------------- Content / Items List ---------------- */}
      {loading ? (
        <div className="py-16 text-center text-sm text-muted">Loading your wishlist…</div>
      ) : error ? (
        <div className="rounded-xl border border-danger-line bg-danger-soft p-4 text-center text-sm text-danger">
          {error}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="card flex flex-col items-center justify-center p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/5 text-muted">
            <IconHeart width={28} height={28} />
          </div>
          <h3 className="display mt-4 text-2xl">
            {items && items.length > 0 ? "No matches found" : "Your wishlist is empty"}
          </h3>
          <p className="mt-2 max-w-sm text-sm text-muted">
            {items && items.length > 0
              ? "Try adjusting your search query or filters to find what you are looking for."
              : "Pause before impulse buying. Put things here and give them 30 days to see if you still need them."}
          </p>
          {!showAddForm && (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="btn-primary mt-6"
            >
              <IconPlus width={16} height={16} />
              Add something to wishlist
            </button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-0 sm:min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="h-11 border-b border-line text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <th
                    scope="col"
                    className="w-8 px-1 sm:w-10 sm:px-4 py-2.5 align-middle text-center"
                  >
                    <input
                      type="checkbox"
                      aria-label="Select all items on this page"
                      checked={
                        paginatedItems.length > 0 &&
                        paginatedItems.every((i) => selectedIds.has(i.id))
                      }
                      onChange={toggleSelectAllPage}
                      className="h-4 w-4 rounded border-line text-brand focus:ring-accent cursor-pointer"
                    />
                  </th>
                  {WISHLIST_COLUMNS.map((col) => {
                    const active = sort.key === col.key;
                    // The Store Link column is hidden below sm: the
                    // remaining columns then fit the device width with no
                    // horizontal scrolling. The same flag must be read by
                    // the body cell, or the column counts drift apart.
                    const isVisibleOnMobile =
                      col.key === "name" || col.key === "priority" || col.key === "waiting";
                    const isPriority = col.key === "priority";
                    const isWaiting = col.key === "waiting";
                    const isUrl = col.key === "url";
                    const isCategory = col.key === "category";

                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={
                          active
                            ? sort.direction === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                        className={`whitespace-nowrap px-3 sm:px-4 py-2.5 align-middle text-[11px] font-semibold uppercase tracking-[0.12em] ${
                          !isVisibleOnMobile ? "hidden sm:table-cell" : ""
                        } ${isPriority ? "w-14 sm:w-auto px-1.5 sm:px-4" : ""} ${
                          isWaiting ? "w-14 sm:w-auto px-1.5 sm:px-4" : ""
                        } ${
                          isUrl ? "w-16 sm:w-auto px-1 sm:px-4" : ""
                        } ${isCategory ? "min-w-[210px] sm:min-w-[230px]" : ""} ${col.numeric ? "text-right" : "text-left"}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          title={col.label}
                          className={`inline-flex items-center gap-1.5 rounded transition-colors hover:text-ink ${
                            active ? "text-ink" : "text-muted"
                          }`}
                        >
                          {col.key === "url" ? (
                            <>
                              <span className="hidden sm:inline">Store </span>Link
                            </>
                          ) : col.short ? (
                            <>
                              {/* Below sm: the short label is shown and the full
                                  one is kept for screen readers only. From sm:
                                  the full label is shown once. */}
                              <span className="sm:hidden">
                                <span aria-hidden="true">{col.short}</span>
                                <span className="sr-only">{col.label}</span>
                              </span>
                              <span className="hidden sm:inline">{col.label}</span>
                            </>
                          ) : (
                            col.label
                          )}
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
                  <th
                    scope="col"
                    className="hidden sm:table-cell whitespace-nowrap px-4 py-2.5 align-middle text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item) => {
                  const daysWaiting = daysSinceDate(item.createdAt.slice(0, 10)) ?? 0;
                  const cooldownPassed = daysWaiting >= (item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS);

                  return (
                    <tr
                      key={item.id}
                      onClick={() => {
                        if (typeof window !== "undefined" && window.innerWidth < 640) {
                          openEdit(item);
                        }
                      }}
                      className="h-[52px] sm:h-[54px] border-b border-line-soft transition-colors last:border-0 even:bg-wash/60 dark:even:bg-shell/70 hover:bg-wash dark:hover:bg-wash/40 cursor-pointer sm:cursor-default"
                    >
                      <td
                        className="w-8 px-1 sm:w-10 sm:px-4 py-2 sm:py-2.5 align-middle text-center"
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
                      {/* Item Name (click to open general edit popup) */}
                      <th scope="row" className="px-3 sm:px-4 py-2 sm:py-2.5 align-middle text-left font-normal">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(item);
                            }}
                            className="text-left font-medium text-ink hover:text-accent transition-colors block cursor-pointer group truncate max-w-[150px] sm:max-w-[240px]"
                            title="Click to edit item"
                          >
                            <span className="group-hover:underline underline-offset-2">{item.name}</span>
                          </button>
                          {item.notes && (
                            <p className="text-[11px] text-muted truncate max-w-[150px] sm:max-w-[240px] font-normal" title={item.notes}>
                              {item.notes}
                            </p>
                          )}
                        </div>
                      </th>

                      {/* Priority (click to edit field) */}
                      <td className="px-1 sm:px-4 py-2 sm:py-2.5 align-middle w-11 sm:w-auto">
                        {editingCell?.itemId === item.id && editingCell?.field === "priority" ? (
                          <div className="flex items-center gap-2">
                            <PriorityRing priority={inlinePriority} size={40} stroke={3} />
                            <input
                              type="number"
                              min="0"
                              max="100"
                              autoFocus
                              value={inlinePriority}
                              onChange={(e) => {
                                const val = e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value)));
                                setInlinePriority(val);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  saveInline(item.id, { priority: inlinePriority });
                                }
                                if (e.key === "Escape") setEditingCell(null);
                              }}
                              onBlur={() => {
                                saveInline(item.id, { priority: inlinePriority });
                              }}
                              className="input py-0.5 px-2 text-xs h-7 tabular text-center w-16"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInlinePriority(item.priority);
                              setEditingCell({ itemId: item.id, field: "priority" });
                            }}
                            className="inline-flex items-center gap-2 rounded-lg py-1 px-1.5 -mx-1.5 hover:bg-wash transition-colors group cursor-pointer"
                            title="Click to edit priority (0–100)"
                          >
                            <PriorityRing priority={item.priority} size={40} stroke={3} />
                          </button>
                        )}
                      </td>

                      {/* Category & Subcategory: single connected tag on one row, single-click editable */}
                      <td className="hidden sm:table-cell min-w-[210px] sm:min-w-[230px] px-4 py-2 sm:py-2.5 align-middle whitespace-nowrap">
                        {editingCell?.itemId === item.id && editingCell?.field === "category" ? (
                          <select
                            autoFocus
                            defaultValue={item.category}
                            onChange={(e) => saveInline(item.id, { category: e.target.value })}
                            onBlur={() => setEditingCell(null)}
                            className="input py-0.5 px-2 text-xs h-7"
                          >
                            {categoryNames.map((c) => (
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

                      {/* Price (click to edit field) */}
                      <td className="hidden sm:table-cell tabular px-4 py-2 sm:py-2.5 align-middle text-right text-[13px] font-medium text-ink">
                        {editingCell?.itemId === item.id && editingCell?.field === "price" ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            autoFocus
                            defaultValue={item.price === null ? "" : String(item.price)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                const val = e.currentTarget.value.trim();
                                saveInline(item.id, { price: val === "" ? null : Number(val) });
                              }
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onBlur={(e) => {
                              const val = e.currentTarget.value.trim();
                              saveInline(item.id, { price: val === "" ? null : Number(val) });
                            }}
                            className="input py-0.5 px-2 text-xs h-7 tabular text-right max-w-[90px]"
                          />
                        ) : (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "price" });
                            }}
                            className="inline-block py-1 px-1.5 -mx-1.5 rounded hover:bg-wash cursor-pointer transition-colors"
                            title="Click to edit price"
                          >
                            {item.price !== null ? (
                              formatMoney(item.price)
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </span>
                        )}
                      </td>

                      {/* Store / Shopping Link (click to add/edit field) */}
                      <td className="hidden sm:table-cell px-1 sm:px-4 py-2 sm:py-2.5 align-middle text-[13px] w-16 sm:w-auto">
                        {editingCell?.itemId === item.id && editingCell?.field === "url" ? (
                          <input
                            type="url"
                            placeholder="https://..."
                            autoFocus
                            defaultValue={item.url}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                saveInline(item.id, { url: e.currentTarget.value.trim() });
                              }
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onBlur={(e) => {
                              saveInline(item.id, { url: e.currentTarget.value.trim() });
                            }}
                            className="input py-0.5 px-2 text-xs h-7 max-w-[170px]"
                          />
                        ) : item.url ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded bg-accent-soft px-1.5 sm:px-2 py-0.5 text-[11px] font-medium text-accent hover:opacity-80 transition-opacity"
                              title={`Visit ${item.url}`}
                            >
                              <IconExternalLink width={11} height={11} />
                              <span className="max-w-[48px] sm:max-w-[100px] truncate">{getDomain(item.url)}</span>
                            </a>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingCell({ itemId: item.id, field: "url" });
                              }}
                              className="hidden sm:inline text-[11px] text-muted hover:text-ink transition-colors"
                              title="Edit link"
                            >
                              Edit
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCell({ itemId: item.id, field: "url" });
                            }}
                            className="inline-flex items-center gap-1 rounded border border-dashed border-line px-1.5 sm:px-2 py-0.5 text-[11px] text-muted hover:border-line-strong hover:text-ink transition-colors"
                            title="Add shopping link"
                          >
                            <IconPlus width={11} height={11} />
                            <span><span className="hidden sm:inline">Add </span>link</span>
                          </button>
                        )}
                      </td>

                      {/* Cooldown */}
                      <td className="tabular px-2 sm:px-4 py-2 sm:py-2.5 align-middle text-right text-[13px]">
                        {editingCell?.itemId === item.id && editingCell?.field === "cooldown" ? (
                          <input
                            type="number"
                            min="1"
                            max="3650"
                            autoFocus
                            value={inlineCooldown}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setInlineCooldown(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.currentTarget.blur();
                              if (e.key === "Escape") {
                                setInlineCooldown(String(item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS));
                                setEditingCell(null);
                              }
                            }}
                            onBlur={() => {
                              const n = Math.min(3650, Math.max(1, Math.round(Number(inlineCooldown) || DEFAULT_COOLDOWN_DAYS)));
                              if (n === (item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS)) {
                                setEditingCell(null);
                              } else {
                                saveInline(item.id, { cooldownDays: n });
                              }
                            }}
                            className="input py-0.5 px-2 text-xs h-7 tabular text-center w-16"
                            aria-label="Cooldown days"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInlineCooldown(String(item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS));
                              setEditingCell({ itemId: item.id, field: "cooldown" });
                            }}
                            className="inline-flex cursor-pointer"
                          >
                            <CooldownRing days={daysWaiting} total={item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS} />
                          </button>
                        )}
                      </td>

                      {/* Actions: icon-only matching /items */}
                      <td className="hidden sm:table-cell px-4 py-2 sm:py-2.5 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openConvert(item);
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-accent transition-colors hover:bg-accent-soft"
                            title="I bought this: move to owned inventory"
                          >
                            <IconCheck width={16} height={16} />
                            <span className="sr-only">Mark as bought</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(item);
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-800 dark:text-red-500 transition-colors hover:bg-red-50 dark:hover:bg-red-950/50"
                            title="Remove from wishlist"
                          >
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
          <Pagination
            currentPage={safePage}
            totalItems={filteredItems.length}
            pageSize={10}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* ---------------- Edit Modal ---------------- */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleEditSubmit}
            onKeyDown={handleFormQuickSave}
            className="card animate-rise w-full max-w-lg space-y-4 p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="display text-xl">Edit wishlist item</h2>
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
              <div>
                <label className="label" htmlFor="edit-name">
                  Item name *
                </label>
                <input
                  ref={editNameInputRef}
                  id="edit-name"
                  className="input"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              <div>
                <label className="label" htmlFor="edit-price">
                  Price ({currencySymbol})
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  placeholder="e.g. 120"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="edit-cat">
                  Category
                </label>
                <input
                  id="edit-cat"
                  list="edit-category-suggestions"
                  className="input"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                />
                <datalist id="edit-category-suggestions">
                  {categoryNames.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="label" htmlFor="edit-subcat">
                  Subcategory
                </label>
                <input
                  id="edit-subcat"
                  list="edit-subcategory-suggestions"
                  className="input"
                  value={editSubcategory}
                  onChange={(e) => setEditSubcategory(e.target.value)}
                />
                <datalist id="edit-subcategory-suggestions">
                  {subOptions(editCategory).map((s) => (
                    <option key={s} value={s} />
                  ))}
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
                <input
                  id="edit-priority"
                  type="range"
                  min="0"
                  max="100"
                  value={editPriority}
                  onChange={(e) => setEditPriority(Number(e.target.value))}
                  className="flex-1 min-w-0 accent-brand h-2 bg-wash rounded-lg cursor-pointer"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editPriority}
                  onChange={(e) => {
                    const val = e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value)));
                    setEditPriority(val);
                  }}
                  className="input w-16 shrink-0 py-1 px-2 text-center text-sm font-semibold tabular"
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="edit-cooldown">Cooldown (days)</label>
              <input
                id="edit-cooldown"
                type="number"
                min="1"
                max="3650"
                value={editCooldown}
                onChange={(e) => setEditCooldown(e.target.value)}
                className="input w-28 tabular"
              />
              <p className="text-xs text-muted mt-1">Default is 30 days.</p>
            </div>

            <div>
              <label className="label" htmlFor="edit-url">
                Store / Shopping Link
              </label>
              <input
                id="edit-url"
                type="url"
                className="input"
                placeholder="https://..."
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="edit-notes">
                Notes
              </label>
              <textarea
                id="edit-notes"
                rows={2}
                className="input"
                placeholder="Why do you want this?"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="btn border border-line"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="btn-primary"
                title="Save changes (⌘+Enter / Ctrl+Enter)"
              >
                {editBusy ? "Saving…" : "Save changes"}
                <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
                  ⌘↵
                </kbd>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ---------------- Convert to Inventory Modal ---------------- */}
      {convertingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConvertSubmit}
            onKeyDown={handleFormQuickSave}
            className="card animate-rise w-full max-w-md space-y-4 p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="display text-xl">Bought item</h2>
              <button
                type="button"
                onClick={() => setConvertingItem(null)}
                className="text-xs text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>

            <p className="text-sm text-ink-soft">
              Moving <strong>{convertingItem.name}</strong> to your owned inventory.
            </p>

            {convertError && (
              <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
                {convertError}
              </div>
            )}

            <div>
              <label className="label" htmlFor="convert-price">
                Actual purchase price ({currencySymbol})
              </label>
              <input
                id="convert-price"
                type="number"
                min="0"
                step="0.01"
                className="input"
                placeholder="What did you pay?"
                value={convertPrice}
                onChange={(e) => setConvertPrice(e.target.value)}
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConvertingItem(null)}
                className="btn border border-line"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={convertBusy}
                className="btn-primary"
                title="Confirm purchase (⌘+Enter / Ctrl+Enter)"
              >
                {convertBusy ? "Moving…" : "Confirm purchase"}
                <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
                  ⌘↵
                </kbd>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* ---------------- Confirm Delete Modal ---------------- */}
      <ConfirmDialog
        open={!!deletingItem}
        title="Not buying this?"
        message={
          deletingItem ? (
            <>
              Remove <strong className="text-ink">{deletingItem.name}</strong> without buying it?{deletingItem.price ? <> That counts {formatMoney(deletingItem.price)} toward money you didn&apos;t spend.</> : null}
            </>
          ) : null
        }
        confirmLabel="Skip it"
        busy={deleteBusy}
        onConfirm={confirmDeleteWishlistItem}
        onCancel={() => setDeletingItem(null)}
      />

      {/* ---------------- Floating Bulk Action Bar ---------------- */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 sm:gap-3 rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-2xl backdrop-blur-md animate-rise max-w-[95vw] overflow-x-auto ring-1 ring-black/5 dark:ring-white/10">
          <div className="flex items-center gap-2 border-r border-line pr-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-fg">
              {selectedIds.size}
            </span>
            <span className="text-xs font-semibold text-ink whitespace-nowrap">
              {selectedIds.size === 1 ? "item" : "items"} selected
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setConfirmBulkConvert(true)}
              disabled={bulkBusy}
              className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-accent hover:bg-accent-soft whitespace-nowrap"
              title="Mark selected items as bought and move to inventory"
            >
              <IconCheck width={14} height={14} className="shrink-0" />
              <span>Bought</span>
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
              title="Remove selected items from wishlist"
            >
              <IconTrash width={14} height={14} className="shrink-0" />
              <span>Delete</span>
            </button>

            <button
              type="button"
              onClick={clearSelection}
              className="text-xs text-muted hover:text-ink px-2 py-1 ml-1 whitespace-nowrap transition-colors"
              title="Deselect all"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Skip ${selectedIds.size} wishlist item${selectedIds.size === 1 ? "" : "s"}?`}
        message={
          <>
            Remove <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} from your wishlist without buying?
          </>
        }
        confirmLabel="Skip selected"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("delete")}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={confirmBulkConvert}
        title={`Mark ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"} as bought?`}
        message={
          <>
            Move <strong>{selectedIds.size}</strong> selected item{selectedIds.size === 1 ? "" : "s"} from your wishlist into your owned inventory?
          </>
        }
        confirmLabel="Move to inventory"
        busy={bulkBusy}
        onConfirm={() => executeBulkAction("convert")}
        onCancel={() => setConfirmBulkConvert(false)}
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
                {categoryNames.map((c) => (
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
        </>
      )}
    </div>
  );
}
