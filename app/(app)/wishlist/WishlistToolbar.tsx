"use client";

import type { RefObject } from "react";
import { formatCategory, formatMoney } from "@/lib/format";
import { IconPlus, IconSearch } from "@/components/icons";

export function WishlistToolbar({
  itemCount,
  totalCost,
  avoided,
  onShowAvoided,
  searchInputRef,
  query,
  onQueryChange,
  priorityFilter,
  onPriorityChange,
  categoryFilter,
  onCategoryChange,
  subcategoryFilter,
  onSubcategoryChange,
  categories,
  subcategories,
  showAddForm,
  onToggleAdd,
}: {
  itemCount: number;
  totalCost: number;
  avoided: { total: number; count: number };
  onShowAvoided: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  priorityFilter: string;
  onPriorityChange: (value: string) => void;
  categoryFilter: string;
  onCategoryChange: (value: string) => void;
  subcategoryFilter: string;
  onSubcategoryChange: (value: string) => void;
  categories: string[];
  subcategories: string[];
  showAddForm: boolean;
  onToggleAdd: () => void;
}) {
  return (
    <header className="animate-rise flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm text-muted font-medium">
          {itemCount}{" "}
          {itemCount === 1 ? "item" : "items"} ·{" "}
          <span className="tabular font-semibold text-ink">
            {formatMoney(totalCost)}
          </span>
        </span>
        {avoided.count > 0 && (
          <button type="button" onClick={onShowAvoided} className="text-xs sm:text-sm text-accent font-medium hover:underline" title="See what you skipped">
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
            <input ref={searchInputRef} type="search" value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Search wishlist…" className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2" />
          </div>
          <button type="button" onClick={onToggleAdd} className="btn-primary sm:hidden px-3 py-1.5 text-xs font-semibold shrink-0">
            <IconPlus width={15} height={15} />
            {showAddForm ? "Close" : "Add"}
          </button>
        </div>

        {/* Priorities and categories filter next to one another on mobile */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
          <select value={priorityFilter} onChange={(e) => onPriorityChange(e.target.value)} className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by priority">
            <option value="all">All priorities</option>
            <option value="high">High (70–100)</option>
            <option value="medium">Medium (40–69)</option>
            <option value="low">Low (0–39)</option>
          </select>
          <select value={categoryFilter} onChange={(e) => onCategoryChange(e.target.value)} className="input w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by category">
            <option value="all">All categories</option>
            {categories.map((c) => (<option key={c} value={c}>{formatCategory(c)}</option>))}
          </select>
        </div>

        {categoryFilter !== "all" && (
          <select value={subcategoryFilter} onChange={(e) => onSubcategoryChange(e.target.value)} className="input w-full sm:w-auto text-xs sm:text-sm px-2 py-1.5 sm:py-2" aria-label="Filter by subcategory">
            <option value="all">All subcategories</option>
            {subcategories.map((s) => (<option key={s} value={s}>{s}</option>))}
          </select>
        )}

        <button type="button" onClick={onToggleAdd} className="btn-primary hidden sm:inline-flex">
          <IconPlus width={16} height={16} />
          {showAddForm ? "Close form" : "Add to wishlist"}
        </button>
      </div>
    </header>
  );
}
