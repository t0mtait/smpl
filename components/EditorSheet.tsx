"use client";

import { useEffect, useId, type ReactNode } from "react";
import { handleFormQuickSave } from "@/lib/keyboard";
import { IconX } from "@/components/icons";

export interface EditorSheetProps {
  title: string;
  /** Small line under the title, e.g. the "View full item page" link. */
  subtitle?: ReactNode;
  error: string | null;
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
        className="sheet animate-rise flex h-full w-full flex-col bg-card shadow-xl sm:max-w-md sm:border-l sm:border-line max-sm:overflow-hidden"
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-line-soft px-4 sm:hidden">
          <button type="button" onClick={onClose} className="h-14 justify-self-start text-[15px] text-accent">
            Cancel
          </button>
          <div className="text-center">
            <p className="display text-lg leading-tight">{title}</p>
            {subtitle}
          </div>
        </div>
        <div className="hidden items-start justify-between gap-3 border-b sm:flex border-line px-5 py-4">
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

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {error ? (
            <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
              {error}
            </div>
          ) : null}
          {children}
        </div>

        <div className="space-y-3 border-t border-line bg-card px-4 py-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:flex-auto max-sm:[&>*]:justify-center">{actions}</div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-3.5 py-2 text-sm max-sm:hidden">
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm max-sm:w-full"
              title="Save changes (⌘+Enter / Ctrl+Enter)"
            >
              Save changes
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
