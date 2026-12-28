"use client";

import type { ReactNode } from "react";
import { IconArrowDown, IconArrowUp } from "@/components/icons";

/**
 * An accessible, sortable column heading (`aria-sort` + direction arrow).
 * Right-aligned columns put the arrow first, so the label ends where the
 * values end.
 */
export function SortableTh({
  label,
  active,
  direction,
  onSort,
  className = "",
  align = "left",
  children,
}: {
  label: ReactNode;
  active: boolean;
  direction: "asc" | "desc";
  onSort: () => void;
  className?: string;
  align?: "left" | "right" | "center";
  children?: ReactNode;
}) {
  const alignClass = align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
  return (
    <th
      scope="col"
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className={`whitespace-nowrap py-2.5 align-middle text-[11px] font-semibold uppercase tracking-[0.12em] ${alignClass} ${className}`}
    >
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex items-center gap-1.5 rounded ${align === "right" ? "flex-row-reverse" : ""} uppercase tracking-[inherit] transition-colors hover:text-ink ${
          active ? "text-ink" : "text-muted"
        }`}
      >
        {label}
        <span aria-hidden="true" className={`text-[9px] leading-none ${active ? "opacity-100" : "opacity-0"}`}>
          {direction === "asc" ? (
            <IconArrowUp width={10} height={10} />
          ) : (
            <IconArrowDown width={10} height={10} />
          )}
        </span>
      </button>
      {children}
    </th>
  );
}
