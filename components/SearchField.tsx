"use client";

import type { RefObject } from "react";
import { IconFilter, IconSearch } from "@/components/icons";
import { useTypewriter } from "@/components/useTypewriter";

/**
 * The search bar above every list. One size and one place (first in the
 * toolbar, top left) so it does not move between pages. On phones it carries
 * the button that shows the filters.
 */
export function SearchField({
  id,
  inputRef,
  value,
  onChange,
  names,
  filters,
}: {
  id: string;
  /** Kept by the caller so the `/` shortcut can focus the field. */
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  /** The person's item names, typed out as the placeholder. */
  names: string[];
  filters: { open: boolean; active: boolean; onToggle: () => void };
}) {
  const placeholder = useTypewriter(names);
  return (
    <div className="w-full shrink-0 sm:w-72">
      <label className="label max-sm:sr-only" htmlFor={id}>
        Search
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
            <IconSearch width={15} height={15} />
          </span>
          <input
            ref={inputRef}
            id={id}
            type="search"
            autoComplete="off"
            className="input h-10 pl-9 max-sm:rounded-[10px]"
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <button
          type="button"
          onClick={filters.onToggle}
          aria-expanded={filters.open}
          aria-label={filters.open ? "Hide filters" : "Show filters"}
          className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[10px] border border-line-strong bg-card sm:hidden ${
            filters.open || filters.active ? "text-accent" : "text-ink"
          }`}
        >
          <IconFilter width={18} height={18} />
        </button>
      </div>
    </div>
  );
}
