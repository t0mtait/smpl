"use client";

import type { ReactNode } from "react";
import { IconX } from "@/components/icons";

type BulkActionBarProps = {
  selectedCount: number;
  onClear: () => void;
  /** Selects every row on the page. Left out when they all are. */
  onSelectAll?: () => void;
  children: ReactNode;
};

/**
 * The actions for the selected rows. A floating bar on larger screens. On phones,
 * as in the iPhone app: a bar above the tabs, and Cancel and Select all over the header.
 */
export function BulkActionBar({ selectedCount, onClear, onSelectAll, children }: BulkActionBarProps) {
  if (selectedCount <= 0) return null;

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 !m-0 grid grid-cols-[1fr_auto_1fr] items-center bg-paper px-4 pt-[env(safe-area-inset-top)] sm:hidden">
        <button type="button" onClick={onClear} className="h-14 justify-self-start text-[15px] font-medium text-accent">
          Cancel
        </button>
        <p className="display text-xl" aria-live="polite">
          {selectedCount} selected
        </p>
        {onSelectAll ? (
          <button type="button" onClick={onSelectAll} className="h-14 justify-self-end text-[15px] font-medium text-accent">
            Select all
          </button>
        ) : null}
      </div>

      {/* Room for the bar, so it never covers the last row. */}
      <div aria-hidden="true" className="h-12 sm:hidden" />

      <div className="fixed z-40 flex items-center gap-2 border-line bg-card max-sm:inset-x-0 max-sm:bottom-[var(--tab-bar)] max-sm:border-t max-sm:px-4 max-sm:py-2.5 sm:bottom-6 sm:left-1/2 sm:max-w-[95vw] sm:-translate-x-1/2 sm:animate-rise sm:gap-3 sm:overflow-x-auto sm:rounded-2xl sm:border sm:bg-card/95 sm:px-4 sm:py-3 sm:shadow-2xl sm:ring-1 sm:ring-line-strong/60 sm:backdrop-blur-md">
        <div className="hidden items-center gap-2 border-r border-line pr-3 sm:flex">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-fg">
            {selectedCount}
          </span>
          <span className="text-xs font-semibold text-ink whitespace-nowrap">
            {selectedCount === 1 ? "item" : "items"} selected
          </span>
        </div>

        <div className="flex items-center gap-1.5 max-sm:min-w-0 max-sm:flex-1 max-sm:gap-2 max-sm:[&>button]:min-w-0 max-sm:[&>button]:flex-auto max-sm:[&>button]:!text-sm max-sm:[&>button]:px-2 max-[359px]:[&_svg]:hidden sm:gap-2">
          {children}
        </div>

        <button
          type="button"
          onClick={onClear}
          className="ml-1 hidden shrink-0 rounded-full p-1 text-muted transition-colors hover:bg-wash hover:text-ink sm:block"
          aria-label="Clear selection"
          title="Clear selection"
        >
          <IconX width={14} height={14} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
