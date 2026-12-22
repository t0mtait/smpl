"use client";

import { useEffect, useId, type ReactNode } from "react";
import { handleFormQuickSave } from "@/lib/keyboard";
import { IconX } from "@/components/icons";

export interface EditorSheetProps {
  title: string;
  /** Small line under the title, e.g. the "View full item page" link. */
  subtitle?: ReactNode;
  error: string | null;
  busy: boolean;
  /** False while a nested dialog is open, so Escape closes only that one. */
  closeOnEscape?: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  /** The row of secondary actions above Cancel / Save. */
  actions: ReactNode;
  children: ReactNode;
  /** Rendered outside the form, e.g. a ConfirmDialog. */
  dialogs?: ReactNode;
}

/** The slide-over editor shell: a full-height sheet on mobile, a side panel on desktop. */
export function EditorSheet({
  title,
  subtitle,
  error,
  busy,
  closeOnEscape = true,
  onClose,
  onSubmit,
  actions,
  children,
  dialogs,
}: EditorSheetProps) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && closeOnEscape) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeOnEscape, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 !m-0 flex justify-end bg-black/40 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <form
        onSubmit={onSubmit}
        onKeyDown={handleFormQuickSave}
        className="animate-rise flex h-full w-full flex-col bg-card shadow-xl sm:max-w-md sm:border-l sm:border-line"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="display truncate text-xl">
              {title}
            </h2>
            {subtitle}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-wash hover:text-ink"
          >
            <IconX width={18} height={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
              {error}
            </div>
          ) : null}
          {children}
        </div>

        <div className="space-y-3 border-t border-line bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-3.5 py-2 text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              title="Save changes (⌘+Enter / Ctrl+Enter)"
            >
              {busy ? "Saving…" : "Save changes"}
              <kbd className="ml-1 hidden items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 font-sans text-[10px] opacity-90 sm:inline-flex">
                ⌘↵
              </kbd>
            </button>
          </div>
        </div>
      </form>

      {dialogs}
    </div>
  );
}
