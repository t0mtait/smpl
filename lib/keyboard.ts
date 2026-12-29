import type { KeyboardEvent } from "react";

/**
 * Detects whether a keyboard event matches Command+Enter (Mac) or Ctrl+Enter (Windows/Linux).
 */
export function isQuickSaveKey(e: KeyboardEvent | globalThis.KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && e.key === "Enter";
}

/**
 * Universal keyboard event handler for forms that executes a quick save
 * on Command+Enter or Ctrl+Enter.
 *
 * It triggers native constraint validation and form submission via requestSubmit(),
 * ensuring required fields and patterns are respected before submission.
 */
export function handleFormQuickSave(e: KeyboardEvent<HTMLFormElement>) {
  if (isQuickSaveKey(e)) {
    e.preventDefault();
    if (typeof e.currentTarget.requestSubmit === "function") {
      e.currentTarget.requestSubmit();
    } else {
      e.currentTarget.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
  }
}

/**
 * Page delta for Left/Right arrow navigation in paginated lists.
 * Ignored when modifiers are held, the event was already handled, a form field
 * is focused, or a dialog is open.
 */
export function paginationArrowDelta(
  e: {
    key: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    defaultPrevented?: boolean;
  },
  ctx: { isFormField: boolean; dialogOpen: boolean }
): -1 | 0 | 1 {
  if (e.defaultPrevented || ctx.isFormField || ctx.dialogOpen) return 0;
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return 0;
  if (e.key === "ArrowLeft") return -1;
  if (e.key === "ArrowRight") return 1;
  return 0;
}
