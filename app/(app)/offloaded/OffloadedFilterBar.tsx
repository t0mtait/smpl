"use client";

import type { RefObject } from "react";
import { formatCategory } from "@/lib/format";
import { IconSearch, IconSparkles } from "@/components/icons";

export function OffloadedFilterBar({
  searchInputRef,
  query,
  onQueryChange,
  statusFilter,
  onStatusChange,
  categoryFilter,
  onCategoryChange,
  categories,
  quarterFilter,
  onQuarterChange,
  currentQuarterLabel,
  onShare,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  categoryFilter: string;
  onCategoryChange: (value: string) => void;
  categories: string[];
  quarterFilter: "all" | "this_quarter";
  onQuarterChange: (value: "all" | "this_quarter") => void;
  currentQuarterLabel: string;
  onShare: () => void;
}) {
  return (
    <header className="animate-rise flex flex-wrap items-end justify-between gap-4">
      <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end xl:justify-between">
        <div className="min-w-[180px] flex-1 xl:max-w-[260px]">
          <label className="label hidden sm:block" htmlFor="offload-q">Search</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"><IconSearch width={15} height={15} /></span>
            <input ref={searchInputRef} id="offload-q" className="input pl-9 text-xs sm:text-sm py-1.5 sm:py-2" placeholder="Search offloaded items…" value={query} onChange={(e) => onQueryChange(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-3">
          <div className="sm:w-36">
            <label className="label hidden sm:block" htmlFor="offload-status">Status</label>
            <select id="offload-status" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={statusFilter} onChange={(e) => onStatusChange(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="sold">Sold</option>
              <option value="donated">Donated</option>
              <option value="disposed">Disposed</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div className="sm:w-40">
            <label className="label hidden sm:block" htmlFor="offload-cat">Category</label>
            <select id="offload-cat" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={categoryFilter} onChange={(e) => onCategoryChange(e.target.value)}>
              <option value="all">All categories</option>
              {categories.map((c) => (<option key={c} value={c}>{formatCategory(c)}</option>))}
            </select>
          </div>
          {currentQuarterLabel && (
            <div className="col-span-2 sm:col-span-1 sm:w-40">
              <label className="label hidden sm:block" htmlFor="offload-quarter">Quarter</label>
              <select id="offload-quarter" className="input text-xs sm:text-sm px-2 py-1.5 sm:py-2" value={quarterFilter} onChange={(e) => onQuarterChange(e.target.value === "this_quarter" ? "this_quarter" : "all")}>
                <option value="all">All time</option>
                <option value="this_quarter">This Qtr ({currentQuarterLabel})</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center">
          <button type="button" onClick={onShare} className="btn-secondary text-xs sm:text-sm flex items-center gap-1.5" title="Share your declutter wins"><IconSparkles width={15} height={15} />Share win</button>
        </div>
      </div>
    </header>
  );
}
