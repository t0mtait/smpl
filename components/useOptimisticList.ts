"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUndoToast } from "@/components/UndoToast";
import { useWrites } from "@/components/WritesProvider";
import { applyChange, type Change } from "@/lib/optimistic";
import type { SaveResult } from "@/lib/save-client";

export interface Write<T> {
  /** Shown at once, and taken back if the save fails. */
  change: Change<T>;
  send: () => Promise<SaveResult>;
  /** What the server's answer adds. By default its `item` is merged into the row. */
  saved?: (data: { item?: T }) => Change<T>[];
  /** Replaces the default error message on the page. */
  failed?: (error: string) => void;
}

/**
 * Rows from the server with unsaved changes applied on top. `scope` names the
 * kind of row, so writes to one row run in order.
 */
export function useOptimisticList<T extends { id: number }>(
  initial: T[],
  scope: "item" | "wish",
  onError: (message: string) => void
) {
  const writes = useWrites();
  const { showUndoToast } = useUndoToast();
  const [state, setState] = useState<{ base: T[]; unsaved: { key: number; change: Change<T> }[] }>({
    base: initial,
    unsaved: [],
  });
  const nextKey = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Data loaded before a write finished is out of date. Skip it: the queue
  // always refreshes again after the last write.
  useEffect(() => {
    if (writes.settled()) setState((s) => ({ ...s, base: initial }));
  }, [initial, writes]);

  const rows = useMemo(
    () => state.unsaved.reduce((list, u) => applyChange(list, u.change), state.base),
    [state]
  );

  /** Show an error on the page, or as a toast once the person has left it. */
  const report = useCallback(
    (message: string) => {
      if (!mounted.current) showUndoToast({ message });
      else onError(message);
    },
    [onError, showUndoToast]
  );

  const write = useCallback(
    async ({ change, send, saved, failed }: Write<T>): Promise<SaveResult> => {
      const key = nextKey.current++;
      setState((s) => ({ ...s, unsaved: [...s.unsaved, { key, change }] }));
      const ids = change.kind === "insert" ? change.items.map((row) => row.id) : change.ids;
      const result = await writes.add(ids.map((id) => `${scope}:${id}`), send);
      setState((s) => {
        const unsaved = s.unsaved.filter((u) => u.key !== key);
        if (!result.ok) return { ...s, unsaved };
        const item = result.data.item as T | undefined;
        const extra: Change<T>[] = saved
          ? saved(result.data)
          : item
            ? [{ kind: "patch", ids: [item.id], patch: item }]
            : [];
        return { base: [change, ...extra].reduce(applyChange, s.base), unsaved };
      });
      if (!result.ok) {
        if (failed && mounted.current) failed(result.error);
        else report(result.error);
      }
      return result;
    },
    [writes, scope, report]
  );

  /** Show a change the server has already made. */
  const commit = useCallback(
    (change: Change<T>) => {
      setState((s) => ({ ...s, base: applyChange(s.base, change) }));
      writes.invalidate();
    },
    [writes]
  );

  return { rows, report, write, commit };
}
