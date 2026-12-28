"use client";

import { useCallback, useState } from "react";

/** Which rows wait for a save. Several can at once. */
export function useBusyIds(): {
  isBusy: (id: number | null) => boolean;
  /** Marks `id` busy until `job` is done. */
  whileBusy: <R>(id: number, job: () => Promise<R>) => Promise<R>;
} {
  const [ids, setIds] = useState<ReadonlySet<number>>(() => new Set());

  const isBusy = useCallback((id: number | null) => id !== null && ids.has(id), [ids]);

  const whileBusy = useCallback(async <R,>(id: number, job: () => Promise<R>): Promise<R> => {
    setIds((current) => new Set(current).add(id));
    try {
      return await job();
    } finally {
      setIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }, []);

  return { isBusy, whileBusy };
}
