"use client";

import { useState } from "react";
import Link from "next/link";
import { formatQuarter } from "@/lib/format";
import { fitName, ONE_LINE } from "@/components/ui";
import type { EolTimelinePoint } from "@/lib/stats";

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

/** A column's label: two lines tall, so "Now" lines up with a quarter over its year. */
const AXIS = "tabular h-[33px] w-full shrink-0 border-t border-line pt-1 text-center text-[11px] leading-[14px]";

/**
 * Bars of how many items reach their end of life in each quarter. Only Now and
 * the quarters with items have a column. The selected bar's items are named below.
 */
export function EolChart({ timeline }: { timeline: EolTimelinePoint[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const selected = timeline.find((p) => p.quarter === picked) ?? timeline[0];
  if (!selected) return null;
  const most = Math.max(...timeline.map((p) => p.count));
  const nowIsEmpty = timeline[0].quartersFromNow > 0;
  const isNow = selected.quartersFromNow === 0;

  return (
    <div className="flex h-full flex-col">
      <div
        role="group"
        aria-label="End of life by quarter"
        className="grid h-[88px] shrink-0 overflow-x-auto overflow-y-hidden [@media(min-height:760px)]:h-[124px]"
        style={{ gridTemplateColumns: `repeat(${timeline.length + (nowIsEmpty ? 1 : 0)}, minmax(32px, 1fr))` }}
      >
        {nowIsEmpty ? (
          <div className="flex flex-col justify-end">
            <span className={`${AXIS} text-muted`}>Now</span>
          </div>
        ) : null}
        {timeline.map(({ quarter, quartersFromNow, count }) => {
          const active = quarter === selected.quarter;
          const now = quartersFromNow === 0;
          const [year, q] = formatQuarter(quarter).split(" ");
          return (
            <button
              key={quarter}
              type="button"
              aria-pressed={active}
              aria-label={`${now ? "Now" : `${year} ${q}`}: ${items(count)}`}
              onClick={() => setPicked(quarter)}
              className="group flex min-w-0 flex-col items-center justify-end rounded-md focus-visible:-outline-offset-2"
            >
              <span className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
                <span className="tabular text-[11px] font-semibold leading-4 text-ink">{count}</span>
                <span
                  className={`min-h-1 w-3/5 max-w-10 rounded-t transition-opacity ${now ? "bg-clay" : "bg-accent"} ${
                    active ? "" : "opacity-50 group-hover:opacity-80"
                  }`}
                  style={{ height: `calc((100% - 1rem) * ${count / most})` }}
                />
              </span>
              <span className={`${AXIS} ${active ? "font-semibold text-ink" : "text-muted"}`}>
                {now ? (
                  "Now"
                ) : (
                  <>
                    {q}
                    <br />
                    {year}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex shrink-0 items-baseline justify-between gap-3 text-xs leading-4">
        <p className="font-semibold text-ink">
          {isNow ? "Now" : formatQuarter(selected.quarter)} · {items(selected.count)}
        </p>
        {isNow ? (
          <Link
            href="/items?eol=this_quarter&sort=offloaded&direction=asc"
            className="font-medium text-accent hover:underline"
          >
            Show in Inventory
          </Link>
        ) : null}
      </div>
      <ul className="mt-1 min-h-0 [container-type:inline-size] overflow-y-auto max-md:max-h-56 md:flex md:flex-1 md:flex-wrap md:content-start md:gap-x-4">
        {selected.items.map(({ id, name }) => (
          <li key={id} className="min-w-0 max-w-full">
            <Link
              href={`/items/${id}`}
              prefetch={false}
              className="flex items-center text-[13px] leading-5 text-ink hover:text-accent max-md:min-h-11"
            >
              <span data-item-name className={ONE_LINE} style={fitName(name)}>
                {name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
