"use client";

import { useState } from "react";
import Link from "next/link";
import { formatQuarter, quarterYears } from "@/lib/format";
import { fitName, ONE_LINE } from "@/components/ui";
import { IconChevronRight } from "@/components/icons";
import type { EolTimelinePoint } from "@/lib/stats";

/** How many quarters show at once. */
const COLUMNS = 8;

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

/** A column's label: "Now" or the quarter. The years are in the row below. */
const AXIS = "tabular w-full shrink-0 border-t border-line pt-0.5 text-center text-[11px] leading-[14px]";

/** A year, centered under its quarters, with a line up to each of them. */
function YearLabel({ year, start, count }: { year: string; start: number; count: number }) {
  // Two units per column, so every quarter's middle is a whole number.
  const ticks = Array.from({ length: count }, (_, i) => `M${2 * i + 1} 0V1`).join("");
  return (
    <div
      aria-hidden="true"
      data-year={year}
      className="row-start-2 text-center"
      style={{ gridColumn: `${start + 1} / span ${count}` }}
    >
      <svg
        viewBox={`0 0 ${2 * count} 2`}
        preserveAspectRatio="none"
        className="mt-0.5 block h-2 w-full fill-none stroke-muted"
      >
        <path d={`${ticks}M1 1H${2 * count - 1}M${count} 1V2`} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="tabular block text-[11px] leading-[14px] text-muted">{year}</span>
    </div>
  );
}

/** Moves the chart to the quarters before or after the ones it shows. */
function Move({ label, disabled, onClick, back = false }: { label: string; disabled: boolean; onClick: () => void; back?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex w-7 shrink-0 items-center justify-center rounded-md text-ink hover:bg-wash disabled:pointer-events-none disabled:opacity-25"
    >
      <IconChevronRight aria-hidden="true" width={18} height={18} className={back ? "rotate-180" : ""} />
    </button>
  );
}

/**
 * Bars of how many items reach their end of life in each quarter. Only Now and
 * the quarters with items have a column, 8 at a time. The selected bar's items
 * are named below, once a bar or the line under the chart is pressed.
 */
export function EolChart({ timeline, currentQuarter }: { timeline: EolTimelinePoint[]; currentQuarter: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(0);
  const selected = timeline.find((p) => p.quarter === picked) ?? timeline[0];
  if (!selected) return null;
  const most = Math.max(...timeline.map((p) => p.count));
  const isNow = selected.quartersFromNow === 0;
  const empty: EolTimelinePoint = { quarter: currentQuarter, quartersFromNow: 0, count: 0, items: [] };
  const columns = timeline[0].quartersFromNow > 0 ? [empty, ...timeline] : timeline;
  const lastStart = Math.max(0, columns.length - COLUMNS);
  const from = Math.min(start, lastStart);
  const shown = columns.slice(from, from + COLUMNS);
  const moves = lastStart > 0;

  return (
    <div className="flex flex-1 flex-col md:max-h-[200px] md:[@media(min-height:760px)]:max-h-[280px]">
      <div
        className={`flex h-[88px] shrink-0 gap-1 max-md:[@media(min-height:760px)]:h-[124px] ${
          open ? "" : "md:min-h-0 md:flex-1"
        }`}
      >
        {moves ? (
          <Move back label="Earlier quarters" disabled={from === 0} onClick={() => setStart(Math.max(0, from - COLUMNS))} />
        ) : null}
        <div
          role="group"
          aria-label="End of life by quarter"
          className="grid min-w-0 flex-1 grid-rows-[minmax(0,1fr)_auto]"
          style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
        >
          {shown.map(({ quarter, quartersFromNow, count }) => {
            const active = quarter === selected.quarter;
            const now = quartersFromNow === 0;
            const [year, q] = formatQuarter(quarter).split(" ");
            if (count === 0) {
              return (
                <div key={quarter} className="row-start-1 flex min-w-0 flex-col justify-end">
                  <span className={`${AXIS} text-muted`}>Now</span>
                </div>
              );
            }
            return (
              <button
                key={quarter}
                type="button"
                aria-pressed={active}
                aria-label={`${now ? "Now" : `${year} ${q}`}: ${items(count)}`}
                onClick={() => {
                  setPicked(quarter);
                  setOpen(true);
                }}
                className="group row-start-1 flex min-w-0 flex-col items-center justify-end rounded-md focus-visible:-outline-offset-2"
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
                <span className={`${AXIS} ${active ? "font-semibold text-ink" : "text-muted"}`}>{now ? "Now" : q}</span>
              </button>
            );
          })}
          {quarterYears(shown.map((c) => c.quarter)).map((y) => (
            <YearLabel key={y.year} {...y} />
          ))}
        </div>
        {moves ? (
          <Move
            label="Later quarters"
            disabled={from === lastStart}
            onClick={() => setStart(Math.min(lastStart, from + COLUMNS))}
          />
        ) : null}
      </div>

      <div className="mt-1 flex shrink-0 items-center justify-between gap-3 text-xs leading-4 md:mt-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 font-semibold text-ink hover:text-accent max-md:min-h-11"
        >
          <IconChevronRight
            aria-hidden="true"
            width={14}
            height={14}
            className={`-ml-0.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
          />
          {isNow ? "Now" : formatQuarter(selected.quarter)} · {items(selected.count)}
        </button>
        {isNow ? (
          <Link
            href="/items?eol=this_quarter&sort=offloaded&direction=asc"
            className="flex items-center font-medium text-accent hover:underline max-md:min-h-11"
          >
            Show in Inventory
          </Link>
        ) : null}
      </div>
      {open ? (
        <ul className="flex min-h-0 flex-wrap content-start gap-x-3 overflow-y-auto [container-type:inline-size] max-md:max-h-[60svh] md:mt-1">
          {selected.items.map(({ id, name }) => (
            <li key={id} className="min-w-0 max-w-full">
              <Link
                href={`/items/${id}`}
                prefetch={false}
                className="flex items-center gap-1.5 text-[13px] leading-6 text-ink before:h-1 before:w-1 before:shrink-0 before:rounded-full before:bg-line-strong hover:text-accent md:text-xs md:leading-4"
              >
                <span data-item-name className={ONE_LINE} style={fitName(name)}>
                  {name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
