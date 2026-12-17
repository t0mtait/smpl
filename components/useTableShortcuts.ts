"use client";

import { useEffect, type RefObject } from "react";

/**
 * Adds `/` to focus the table search input (when not typing in a form field)
 * and `Escape` to cancel an active inline cell edit.
 */
export function useTableShortcuts(
  searchInputRef: RefObject<HTMLInputElement | null>,
  onCancelInlineEdit?: () => void
) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isFormField =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable;

      const dialogOpen = Boolean(document.querySelector('[role="dialog"]'));

      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isFormField && !dialogOpen) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "Escape" && onCancelInlineEdit) {
        onCancelInlineEdit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchInputRef, onCancelInlineEdit]);
}
