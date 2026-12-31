"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { IconUndo, IconX } from "@/components/icons";

export interface UndoToastOptions {
  /** e.g. 'Moved "Espresso machine" to Purgatory' */
  message: string;
  /** Leave out for a plain message. */
  onUndo?: () => Promise<void> | void;
  /** How long the toast stays up. Defaults to 5000ms. */
  durationMs?: number;
}

interface ActiveToast extends UndoToastOptions {
  id: number;
  durationMs: number;
}

interface UndoToastContextValue {
  /** Returns a function that closes this toast if it is still showing. */
  showUndoToast: (options: UndoToastOptions) => () => void;
}

const UndoToastContext = createContext<UndoToastContextValue | null>(null);

const DEFAULT_DURATION = 5000;

/**
 * Global "5-second undo" toast.
 *
 * A new toast replaces the current one (the old action simply becomes
 * permanent). Hovering or focusing the toast pauses the countdown.
 */
export function UndoToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const [paused, setPaused] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [remaining, setRemaining] = useState(DEFAULT_DURATION);
  const idRef = useRef(0);

  const showUndoToast = useCallback((options: UndoToastOptions) => {
    idRef.current += 1;
    const durationMs = options.durationMs ?? DEFAULT_DURATION;
    setUndoing(false);
    setPaused(false);
    setRemaining(durationMs);
    const id = idRef.current;
    setToast({ ...options, id, durationMs });
    return () => setToast((current) => (current?.id === id ? null : current));
  }, []);

  // Countdown — ticks while visible and not paused.
  useEffect(() => {
    if (!toast || paused || undoing) return;
    const tick = 100;
    const timer = window.setInterval(() => {
      setRemaining((r) => r - tick);
    }, tick);
    return () => window.clearInterval(timer);
  }, [toast, paused, undoing]);

  useEffect(() => {
    if (toast && remaining <= 0) setToast(null);
  }, [toast, remaining]);

  const dismiss = useCallback(() => setToast(null), []);

  const handleUndo = useCallback(async () => {
    if (!toast?.onUndo || undoing) return;
    const undone = toast.onUndo();
    // Nothing to wait for: the page already shows the result.
    if (!undone) return setToast(null);
    setUndoing(true);
    try {
      await undone;
    } finally {
      setUndoing(false);
      setToast(null);
    }
  }, [toast, undoing]);

  const value = useMemo(() => ({ showUndoToast }), [showUndoToast]);
  const progress = toast ? Math.max(0, Math.min(1, remaining / toast.durationMs)) : 0;

  return (
    <UndoToastContext.Provider value={value}>
      {children}
      {toast ? (
        <div
          className="pointer-events-none fixed bottom-[calc(var(--tab-bar)+0.5rem)] inset-x-4 z-[60] flex justify-center sm:inset-x-auto sm:right-5 sm:justify-end lg:bottom-5"
          key={toast.id}
        >
          <div
            role="status"
            aria-live="polite"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            className="pointer-events-auto animate-rise relative w-full max-w-sm overflow-hidden rounded-[10px] border sm:rounded-xl border-line-strong bg-brand text-brand-fg shadow-lift"
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <p className="min-w-0 flex-1 text-sm leading-snug sm:text-[13px]">{toast.message}</p>
              {toast.onUndo ? (
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoing}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand-fg/30 px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-brand-fg/10"
                >
                  <IconUndo width={13} height={13} />
                  {undoing ? "Undoing…" : "Undo"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={dismiss}
                aria-label="Dismiss"
                className="shrink-0 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
              >
                <IconX width={14} height={14} />
              </button>
            </div>
            <div className="h-0.5 w-full bg-brand-fg/15" aria-hidden="true">
              <div
                className="h-full bg-brand-mark transition-[width] duration-100 ease-linear"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </UndoToastContext.Provider>
  );
}

/** Show a toast with an Undo button. Safe no-op outside the provider. */
export function useUndoToast(): UndoToastContextValue {
  const ctx = useContext(UndoToastContext);
  return ctx ?? { showUndoToast: () => () => {} };
}
