"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Pagination } from "@/components/ui";

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
const STORAGE_KEY = "smpl-page-size";
const DEFAULT_PAGE_SIZE = 25;

/** The user's preferred rows per page, remembered across tables and visits. */
export function usePageSize(): [number, (size: number) => void] {
  const [size, setSizeState] = useState<number>(DEFAULT_PAGE_SIZE);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(STORAGE_KEY));
      if ((PAGE_SIZE_OPTIONS as readonly number[]).includes(stored)) setSizeState(stored);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setSize = useCallback((next: number) => {
    setSizeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      /* storage unavailable */
    }
  }, []);

  return [size, setSize];
}

/** Pagination plus a rows-per-page selector. */
export function PageSizePagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const sizeSelectId = useId();
  if (totalItems === 0) return null;
  return (
    <div>
      <Pagination
        currentPage={currentPage}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={onPageChange}
      />
      {totalItems > PAGE_SIZE_OPTIONS[0] ? (
        <div className="flex items-center justify-end gap-2 px-4 pb-3 text-xs text-muted">
          <label htmlFor={sizeSelectId}>Rows per page</label>
          <select
            id={sizeSelectId}
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="input h-7 w-auto py-0.5 pl-2 pr-7 text-xs"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}
