"use client";

import { IconSearch } from "@/components/icons";
import { openCommandPalette } from "@/components/CommandPalette";

export function CommandPaletteIconButton() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-muted hover:text-ink transition-colors"
      title="Search (⌘K)"
      aria-label="Search"
    >
      <IconSearch width={16} height={16} />
    </button>
  );
}
