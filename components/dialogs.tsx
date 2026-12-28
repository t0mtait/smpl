"use client";

/** The dialogs that most visits never open. Their code loads after the page. */
import { lazyDialog } from "@/components/lazyDialog";

export const CommandPalette = lazyDialog({
  load: () => import("@/components/CommandPalette").then((m) => m.CommandPalette),
  isOpen: (p) => p.open,
  close: (p) => p.onClose(),
});

export const ImportModal = lazyDialog({
  load: () => import("@/components/ImportModal").then((m) => m.ImportModal),
  isOpen: (p) => p.isOpen,
  close: (p) => p.onClose(),
});

export const ShareWinModal = lazyDialog({
  load: () => import("@/components/ShareWinModal").then((m) => m.ShareWinModal),
  isOpen: (p) => p.isOpen,
  close: (p) => p.onClose(),
});
