"use client";

import { IconSearch } from "@/components/icons";

/** Trigger helper component to open command palette from any button */
export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-command-palette"));
  }
}

export function CommandPaletteIconButton() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line-strong bg-card text-muted hover:text-ink transition-colors"
      title="Search (⌘K)"
      aria-label="Search"
    >
      <IconSearch width={16} height={16} />
    </button>
  );
}
