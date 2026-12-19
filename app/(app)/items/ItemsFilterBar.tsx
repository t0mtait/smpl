"use client";

import type { RefObject } from "react";
import Link from "next/link";
import { formatCategory } from "@/lib/format";
import { currentQuarter } from "@/lib/dates";
import { IconExport, IconPlus, IconSearch } from "@/components/icons";

export type ItemsFilterBarProps = {
  /** Kept by the caller so the `/` shortcut can focus the search field. */
  searchInputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  subcategory: string;
  onSubcategoryChange: (value: string) => void;
  acquired: string;
  onAcquiredChange: (value: string) => void;
  categories: string[];
  subcategories: string[];
  onImport: () => void;
};

/**
 * The Inventory toolbar: search, usage / category / acquired filters and
 * the Add & Import buttons. Presentational only — every piece of state and
 * every action lives in ItemsClient.
 */
export function ItemsFilterBar({
  searchInputRef,
  query,
  onQueryChange,
  status,
  onStatusChange,
  category,
  onCategoryChange,
  subcategory,
  onSubcategoryChange,
  acquired,
  onAcquiredChange,
  categories,
  subcategories,
  onImport,
}: ItemsFilterBarProps) {
  return (
    <>
      <header className="animate-rise flex flex-wrap items-end justify-between gap-4">
        {/* Controls: Search, filters & Add Item */}
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end xl:justify-between">
          {/* Mobile search row: Add item & Import to the left of search bar on mobile */}
          <div className="flex items-center gap-1.5 flex-1 min-w-[200px] xl:max-w-[340px]">
            <Link
              href="/items/new"
              className="btn-primary sm:hidden px-2.5 py-2 text-xs font-semibold shrink-0"
              title="Add item"
            >
              <IconPlus width={15} height={15} />
              Add
            </Link>
            <button
              type="button"
              onClick={onImport}
              className="btn-secondary sm:hidden px-2 py-2 text-xs font-semibold shrink-0"
              title="Import from spreadsheet"
            >
              Import
            </button>
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint">
                <IconSearch width={15} height={15} />
              </span>
              <input
                ref={searchInputRef}
                id="q"
                className="input pl-9"
                placeholder="Search name, brand, location…"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
              />
            </div>
          </div>

          {/* Filters: Usage, Category, Subcategory, Acquired */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:flex sm:items-end sm:gap-2.5">
            <div className="sm:w-32">
              <select
                id="status"
                aria-label="Usage"
                className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                value={status}
                onChange={(e) => onStatusChange(e.target.value)}
              >
                <option value="all">All usage</option>
                <option value="heavy_use">Heavy</option>
                <option value="occasional_use">Occasional</option>
                <option value="rare_use">Rare</option>
              </select>
            </div>
            <div className="sm:w-36">
              <select
                id="category"
                aria-label="Category"
                className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                value={category}
                onChange={(e) => onCategoryChange(e.target.value)}
              >
                <option value="all">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
            </div>
            {category !== "all" && (
              <div className="sm:w-36">
                <select
                  id="subcategory"
                  aria-label="Subcategory"
                  className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                  value={subcategory}
                  onChange={(e) => onSubcategoryChange(e.target.value)}
                >
                  <option value="all">All subcategories</option>
                  {subcategories.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="sm:w-36">
              <select
                id="acquired-filter"
                aria-label="Acquired"
                className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2"
                value={acquired}
                onChange={(e) => onAcquiredChange(e.target.value)}
              >
                <option value="all">All-time</option>
                <option value="this_quarter">This quarter</option>
              </select>
            </div>
          </div>

          {/* Desktop Add item & Import buttons */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onImport}
              className="btn-secondary"
              title="Import from CSV, Excel, or Notion"
            >
              <IconExport width={16} height={16} className="rotate-180" />
              Import
            </button>
            <Link href="/items/new" className="btn-primary">
              <IconPlus width={16} height={16} />
              Add
            </Link>
          </div>
        </div>
      </header>

      {acquired !== "all" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-accent-soft/45 px-4 py-2.5 rounded-xl border border-accent/40">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-fg">
              Active filter
            </span>
            <span className="text-ink-soft">
              Showing items acquired in{" "}
              <strong className="text-ink font-semibold">
                {acquired === "this_quarter" ? `this quarter (${currentQuarter()})` : acquired}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onAcquiredChange("all")}
            className="text-accent hover:underline font-semibold"
          >
            Clear filter ×
          </button>
        </div>
      )}
    </>
  );
}
