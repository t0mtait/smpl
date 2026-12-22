"use client";

import type { RefObject } from "react";
import { IconSearch } from "@/components/icons";
import { useTypewriter } from "@/components/useTypewriter";

/**
 * The search bar above every list. One size and one place (first in the
 * toolbar, top left) so it does not move between pages.
 */
export function SearchField({
  id,
  inputRef,
  value,
  onChange,
  names,
}: {
  id: string;
  /** Kept by the caller so the `/` shortcut can focus the field. */
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  /** The person's item names, typed out as the placeholder. */
  names: string[];
}) {
  const placeholder = useTypewriter(names, "Search…");
  return (
    <div className="w-full shrink-0 sm:w-72">
      <label className="label" htmlFor={id}>
        Search
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint">
          <IconSearch width={15} height={15} />
        </span>
        <input
          ref={inputRef}
          id={id}
          type="search"
          autoComplete="off"
          className="input h-10 pl-9"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
