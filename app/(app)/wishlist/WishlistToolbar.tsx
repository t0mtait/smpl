"use client";

import { useState, type RefObject } from "react";
import { formatCategory, formatMoney } from "@/lib/format";
import { IconPlus } from "@/components/icons";
import { FilterChips, HEADER_ICON, HeaderActions } from "@/components/phone";
import { SearchField } from "@/components/SearchField";

export function WishlistToolbar({
  itemCount,
  totalCost,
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
  names,
}: {
  itemCount: number;
  totalCost: number;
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
  names: string[];
}) {
  const [showFilters, setShowFilters] = useState(false);
  const active = priorityFilter !== "all" || categoryFilter !== "all";
  return (
    <header>
      <HeaderActions>
        <button type="button" onClick={onToggleAdd} aria-label="Add to wishlist" className={HEADER_ICON}>
          <IconPlus width={24} height={24} />
        </button>
      </HeaderActions>
      <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
        <SearchField id="wishlist-q" inputRef={searchInputRef} value={query} onChange={onQueryChange} names={names}
          filters={{ open: showFilters, active, onToggle: () => setShowFilters(!showFilters) }} />

        {showFilters ? (
          <FilterChips
            groups={[
              {
                label: "Category",
                value: categoryFilter,
                onChange: onCategoryChange,
                options: [{ value: "all", label: "All" }, ...categories.map((c) => ({ value: c, label: formatCategory(c) }))],
              },
              ...(categoryFilter !== "all" && subcategories.length > 0
                ? [{
                    label: "Subcategory",
                    value: subcategoryFilter,
                    onChange: onSubcategoryChange,
                    options: [{ value: "all", label: "All subcategories" }, ...subcategories.map((s) => ({ value: s, label: s }))],
                  }]
                : []),
              {
                label: "Priority",
                value: priorityFilter,
                onChange: onPriorityChange,
                options: [
                  { value: "all", label: "All priorities" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ],
              },
            ]}
          />
        ) : null}

        <div className="hidden sm:flex sm:items-center sm:gap-2.5">
          <select value={priorityFilter} onChange={(e) => onPriorityChange(e.target.value)} className="input w-auto text-xs sm:text-sm h-10 px-2 py-1.5" aria-label="Filter by priority">
            <option value="all">All priorities</option>
            <option value="high">High (70–100)</option>
            <option value="medium">Medium (40–69)</option>
            <option value="low">Low (0–39)</option>
          </select>
          <select value={categoryFilter} onChange={(e) => onCategoryChange(e.target.value)} className="input w-auto text-xs sm:text-sm h-10 px-2 py-1.5" aria-label="Filter by category">
            <option value="all">All categories</option>
            {categories.map((c) => (<option key={c} value={c}>{formatCategory(c)}</option>))}
          </select>
        </div>

        {categoryFilter !== "all" && (
          <select value={subcategoryFilter} onChange={(e) => onSubcategoryChange(e.target.value)} className="input hidden w-auto text-sm h-10 px-2 py-1.5 sm:block" aria-label="Filter by subcategory">
            <option value="all">All subcategories</option>
            {subcategories.map((s) => (<option key={s} value={s}>{s}</option>))}
          </select>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs text-muted sm:text-sm sm:font-medium">
              {itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
              <span className="tabular font-semibold text-ink">{formatMoney(totalCost)}</span>
            </span>
          </div>
          <button type="button" onClick={onToggleAdd} aria-expanded={showAddForm} className="btn-primary max-sm:hidden">
            <IconPlus width={16} height={16} />
            {showAddForm ? "Close form" : "Add to wishlist"}
          </button>
        </div>
      </div>
    </header>
  );
}
