"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SearchItem } from "@/lib/db";
import { KeptData } from "@/lib/kept-data";
import { CommandPalette } from "@/components/dialogs";
import { useWrites } from "@/components/WritesProvider";

async function load(): Promise<SearchItem[] | null> {
  const res = await fetch("/api/items/search");
  if (res.status === 401) return null;
  if (!res.ok) throw new Error("Could not load the item list");
  const data = (await res.json()) as { items: SearchItem[] };
  return data.items;
}

/**
 * The command palette's shortcut, open state and item list. It is on every page,
 * so it stays small: the palette itself is downloaded separately.
 *
 * `renderedAt` changes each time the server renders the layout, which covers
 * changes that skip the write queue.
 */
export function CommandPaletteHost({ renderedAt }: { renderedAt: number }) {
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [kept] = useState(() => new KeptData<SearchItem[]>(load, (data) => setItems(data ?? [])));
  const rendered = useRef(renderedAt);
  const key = useCallback(() => `${rendered.current}:${writes.dataVersion}`, [writes]);
  const close = useCallback(() => setOpen(false), []);

  // Loaded again after a server render, so the list is ready before the next opening.
  useEffect(() => {
    if (rendered.current === renderedAt) return;
    rendered.current = renderedAt;
    if (kept.used) void kept.refresh(key());
  }, [renderedAt, kept, key]);

  // Kept items show at once and are refreshed behind them. After a change the
  // key differs, so old names are never shown. Before paint, or the last list
  // would show for a frame.
  useLayoutEffect(() => {
    if (!open) return;
    setItems(kept.read(key()) ?? []);
    void kept.refresh(key());
  }, [open, kept, key]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Toggle on Cmd+K or Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }

      // Close on Escape
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Listen to custom trigger event so buttons anywhere in the app can open it
  useEffect(() => {
    const handleTrigger = () => setOpen(true);
    window.addEventListener("open-command-palette", handleTrigger);
    return () => window.removeEventListener("open-command-palette", handleTrigger);
  }, []);

  return <CommandPalette open={open} onClose={close} inventoryItems={items} />;
}
