"use client";

import { useState } from "react";
import Link from "next/link";
import { formatQuarter } from "@/lib/format";
import type { EolColumn } from "@/lib/stats";

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

/** Bars of how many items reach their end of life when. The selected bar's items are named below. */
export function EolChart({ columns }: { columns: EolColumn[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const selected =
    columns.find((c) => c.label === picked && c.items.length > 0) ?? columns.find((c) => c.items.length > 0);
  const most = Math.max(1, ...columns.map((c) => c.items.length));
  if (!selected) return null;

  return (
    <div className="flex h-full flex-col">
      <div
        role="group"
        aria-label="End of life by year"
        className="grid h-[84px] shrink-0 [@media(min-height:760px)]:h-[116px]"
        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
      >
        {columns.map(({ label, isNow, items: { length } }) => {
          const active = label === selected.label;
          const axis = (
            <span
              className={`tabular w-full border-t border-line pt-1 text-center text-[11px] leading-4 ${
                active ? "font-semibold text-ink" : "text-muted"
              }`}
            >
              {label}
            </span>
          );
          if (length === 0) {
            return (
              <div key={label} className="flex flex-col justify-end">
                {axis}
              </div>
            );
          }
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              aria-label={`${label}: ${items(length)}`}
              onClick={() => setPicked(label)}
              className="group flex min-w-0 flex-col items-center justify-end rounded-md focus-visible:-outline-offset-2"
            >
              <span className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
                <span className="tabular text-[11px] font-semibold leading-4 text-ink">{length}</span>
                <span
                  className={`min-h-1 w-3/5 max-w-10 rounded-t transition-opacity ${isNow ? "bg-clay" : "bg-accent"} ${
                    active ? "" : "opacity-50 group-hover:opacity-80"
                  }`}
                  style={{ height: `calc((100% - 1rem) * ${length / most})` }}
                />
              </span>
              {axis}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex shrink-0 items-baseline justify-between gap-3 text-xs leading-4">
        <p className="font-semibold text-ink">
          {selected.label} · {items(selected.items.length)}
        </p>
        {selected.isNow ? (
          <Link
            href="/items?eol=this_quarter&sort=offloaded&direction=asc"
            className="font-medium text-accent hover:underline"
          >
            Show in Inventory
          </Link>
        ) : null}
      </div>
      <ul className="mt-1 min-h-0 overflow-y-auto max-md:max-h-56 md:flex md:flex-1 md:flex-wrap md:content-start md:gap-x-4">
        {selected.items.map(({ id, name, quarter }) => (
          <li key={id} className="min-w-0 max-w-full">
            <Link
              href={`/items/${id}`}
              prefetch={false}
              className="flex items-center justify-between gap-1.5 text-[13px] leading-5 text-ink hover:text-accent max-md:min-h-11"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              {selected.isNow ? null : (
                <span className="tabular shrink-0 text-[11px] text-muted">{formatQuarter(quarter)}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
