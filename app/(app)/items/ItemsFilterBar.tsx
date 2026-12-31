"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { formatCategory } from "@/lib/format";
import { currentQuarterIn } from "@/lib/dates";
import type { SortKey, SortState } from "@/lib/sort";
import { IconPlus, IconSort } from "@/components/icons";
import { FilterChips, HEADER_ICON, HeaderActions } from "@/components/phone";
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
  sort: SortState;
  onSortChange: (sort: SortState) => void;
};

/** The iPhone app's sort menu: each key in its usual direction first. */
const SORTS: { key: SortKey; label: string; directions: [SortState["direction"], string][] }[] = [
  { key: "name", label: "Name", directions: [["asc", "A to Z"], ["desc", "Z to A"]] },
  { key: "category", label: "Category", directions: [["asc", "A to Z"], ["desc", "Z to A"]] },
  { key: "value", label: "Value", directions: [["desc", "High to low"], ["asc", "Low to high"]] },
  { key: "acquired", label: "Date acquired", directions: [["desc", "Newest first"], ["asc", "Oldest first"]] },
  { key: "added", label: "Date added", directions: [["desc", "Newest first"], ["asc", "Oldest first"]] },
];

/** The sort menu in the phone header: the system's own menu, under an icon. */
function SortMenu({ sort, onChange }: { sort: SortState; onChange: (sort: SortState) => void }) {
  const known = SORTS.some((s) => s.key === sort.key);
  return (
    <span className={`relative ${HEADER_ICON}`}>
      <IconSort width={22} height={22} aria-hidden="true" />
      <select
        aria-label="Sort inventory"
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0"
        value={known ? `${sort.key}:${sort.direction}` : ""}
        onChange={(e) => {
          const [key, direction] = e.target.value.split(":");
          onChange({ key, direction } as SortState);
        }}
      >
        {known ? null : <option value="" disabled>Sort by…</option>}
        {SORTS.map((s) => (
          <optgroup key={s.key} label={s.label}>
            {s.directions.map(([direction, label]) => (
              <option key={direction} value={`${s.key}:${direction}`}>
                {s.label} · {label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </span>
  );
}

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
  sort,
  onSortChange,
}: ItemsFilterBarProps) {
  const tz = useTimezone();
  const [showFilters, setShowFilters] = useState(false);
  const active = status !== "all" || category !== "all" || acquired !== "all";
  const all = (label: string) => ({ value: "all", label });
  return (
    <>
      <HeaderActions>
        <SortMenu sort={sort} onChange={onSortChange} />
        <Link href="/items/new" aria-label="Add" className={HEADER_ICON}>
          <IconPlus width={24} height={24} />
        </Link>
      </HeaderActions>
      <header className="flex flex-wrap items-end justify-between gap-4">
        {/* Controls: Search, filters & Add Item */}
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
          <SearchField id="q" inputRef={searchInputRef} value={query} onChange={onQueryChange} names={names}
            filters={{ open: showFilters, active, onToggle: () => setShowFilters(!showFilters) }} />

          {showFilters ? (
            <FilterChips
              groups={[
                {
                  label: "Category",
                  value: category,
                  onChange: onCategoryChange,
                  options: [all("All"), ...categories.map((c) => ({ value: c, label: formatCategory(c) }))],
                },
                ...(category !== "all" && subcategories.length > 0
                  ? [{
                      label: "Subcategory",
                      value: subcategory,
                      onChange: onSubcategoryChange,
                      options: [all("All subcategories"), ...subcategories.map((s) => ({ value: s, label: s }))],
                    }]
                  : []),
                {
                  label: "Usage",
                  value: status,
                  onChange: onStatusChange,
                  options: [
                    all("All usage"),
                    { value: "heavy_use", label: "Heavy use" },
                    { value: "occasional_use", label: "Occasional" },
                    { value: "rare_use", label: "Rare / never" },
                  ],
                },
                {
                  label: "Acquired",
                  value: acquired,
                  onChange: onAcquiredChange,
                  options: [all("All time"), { value: "this_quarter", label: "This quarter" }],
                },
              ]}
            />
          ) : null}

          {/* Filters: Usage, Category, Subcategory, Acquired */}
          <div className="hidden sm:flex sm:items-end sm:gap-2.5">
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

          <Link href="/items/new" className="btn-ghost ml-auto text-ink hover:bg-wash max-sm:hidden">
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
