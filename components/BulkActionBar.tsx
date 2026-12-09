"use client";

import type { ReactNode } from "react";

type BulkActionBarProps = {
  selectedCount: number;
  onClear: () => void;
  children: ReactNode;
};

/**
 * Shared floating bulk action bar displayed at the bottom of table views
 * when one or more rows are selected.
 */
export function BulkActionBar({ selectedCount, onClear, children }: BulkActionBarProps) {
  if (selectedCount <= 0) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 sm:gap-3 rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-2xl backdrop-blur-md animate-rise max-w-[95vw] overflow-x-auto ring-1 ring-black/5 dark:ring-white/10">
      <div className="flex items-center gap-2 border-r border-line pr-3">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-fg">
          {selectedCount}
        </span>
        <span className="text-xs font-semibold text-ink whitespace-nowrap">
          {selectedCount === 1 ? "item" : "items"} selected
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">{children}</div>

      <button
        type="button"
        onClick={onClear}
        className="ml-1 rounded-full p-1 text-muted hover:bg-wash hover:text-ink transition-colors shrink-0"
        aria-label="Clear selection"
        title="Clear selection"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
