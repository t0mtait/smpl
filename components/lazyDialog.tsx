"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { useUndoToast } from "@/components/UndoToast";

/** Runs `run` when the browser has nothing better to do. Returns a cancel function. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  // Safari.
  const id = window.setTimeout(run, 1500);
  return () => window.clearTimeout(id);
}

/**
 * A dialog whose code is downloaded after the page: when the browser is idle, or
 * at once if it is opened first. Once loaded it stays mounted, open or closed.
 */
export function lazyDialog<P extends object>(options: {
  load: () => Promise<ComponentType<P>>;
  isOpen: (props: P) => boolean;
  close: (props: P) => void;
}): ComponentType<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;

  const download = () => {
    pending ??= options.load().then(
      (component) => (loaded = component),
      (error: unknown) => {
        // Try again the next time it is opened.
        pending = null;
        throw error;
      }
    );
    return pending;
  };

  return function LazyDialog(props: P) {
    const [Dialog, setDialog] = useState<ComponentType<P> | null>(() => loaded);
    const open = options.isOpen(props);
    const { showUndoToast } = useUndoToast();
    const latest = useRef(props);
    useEffect(() => {
      latest.current = props;
    });

    useEffect(() => {
      if (Dialog) return;
      let mounted = true;
      const show = () =>
        void download().then(
          (component) => {
            if (mounted) setDialog(() => component);
          },
          () => {
            if (!mounted || !open) return;
            options.close(latest.current);
            showUndoToast({ message: "Couldn't open that. Reload the page and try again." });
          }
        );
      const cancel = open ? (show(), undefined) : whenIdle(show);
      return () => {
        mounted = false;
        cancel?.();
      };
    }, [Dialog, open, showUndoToast]);

    return Dialog ? <Dialog {...props} /> : null;
  };
}
