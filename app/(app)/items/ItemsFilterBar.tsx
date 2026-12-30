"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { ReactNode, RefObject } from "react";
import Link from "next/link";
import { formatCategory } from "@/lib/format";
import { currentQuarterIn } from "@/lib/dates";
import { IconPlus } from "@/components/icons";
import { SearchField } from "@/components/SearchField";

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
  endOfLife: string;
  onEndOfLifeChange: (value: string) => void;
  categories: string[];
  subcategories: string[];
  /** Item names for the search placeholder. */
  names: string[];
};

function ActiveFilter({ children, onClear }: { children: ReactNode; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-accent-soft/45 px-4 py-2.5 rounded-xl border border-accent/40">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-fg">
          Active filter
        </span>
        <span className="text-ink-soft">{children}</span>
      </div>
      <button type="button" onClick={onClear} className="text-accent hover:underline font-semibold">
        Clear filter ×
      </button>
    </div>
  );
}

/**
 * The Inventory toolbar: search, usage / category / acquired filters and
 * the Add button. Presentational only — every piece of state and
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
  endOfLife,
  onEndOfLifeChange,
  categories,
  subcategories,
  names,
}: ItemsFilterBarProps) {
  const tz = useTimezone();
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        {/* Controls: Search, filters & Add Item */}
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
          <SearchField id="q" inputRef={searchInputRef} value={query} onChange={onQueryChange} names={names} />

          {/* Filters: Usage, Category, Subcategory, Acquired */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:flex sm:items-end sm:gap-2.5">
            <div className="sm:w-32">
              <select
                id="status"
                aria-label="Usage"
                className="input text-xs sm:text-sm h-10 px-2 py-1.5"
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
                className="input text-xs sm:text-sm h-10 px-2 py-1.5"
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
                  className="input text-xs sm:text-sm h-10 px-2 py-1.5"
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
                className="input text-xs sm:text-sm h-10 px-2 py-1.5"
                value={acquired}
                onChange={(e) => onAcquiredChange(e.target.value)}
              >
                <option value="all">All-time</option>
                <option value="this_quarter">This quarter</option>
              </select>
            </div>
          </div>

          <Link href="/items/new" className="btn-ghost text-ink hover:bg-wash self-start sm:ml-auto sm:self-auto">
            <IconPlus width={16} height={16} />
            Add
          </Link>
        </div>
      </header>

      {acquired !== "all" && (
        <ActiveFilter onClear={() => onAcquiredChange("all")}>
          Showing items acquired in{" "}
          <strong className="text-ink font-semibold">
            {acquired === "this_quarter" ? `this quarter (${currentQuarterIn(tz)})` : acquired}
          </strong>
        </ActiveFilter>
      )}
      {endOfLife !== "all" && (
        <ActiveFilter onClear={() => onEndOfLifeChange("all")}>
          Showing items with end of life{" "}
          <strong className="text-ink font-semibold">this quarter or earlier ({currentQuarterIn(tz)})</strong>
        </ActiveFilter>
      )}
    </>
  );
}
