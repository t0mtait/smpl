"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoney, formatQuarter } from "@/lib/format";
import type { EolTimelinePoint, WishlistTimelinePoint } from "@/lib/stats";

function formatShortDate(dateOnly: string, today: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
  if (!m) return dateOnly;
  const year = Number(m[1]);
  const todayYear = Number(today.slice(0, 4));
  if (year !== todayYear) return dateOnly;
  const d = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function WishlistTimelineTile({
  count,
  value,
  today,
  timeline,
  currency,
}: {
  count: number;
  value: number | null;
  today: string;
  timeline: WishlistTimelinePoint[];
  currency: string;
}) {
  const router = useRouter();
  const [activeDays, setActiveDays] = useState<number | null>(null);

  const maxDays = timeline.length > 0 ? timeline[timeline.length - 1].daysFromNow : 0;
  const activePoint =
    activeDays !== null ? timeline.find((p) => p.daysFromNow === activeDays) ?? null : null;

  const first = timeline[0];
  const readySuffix =
    first?.daysFromNow === 0
      ? " · Ready now"
      : first
      ? ` · Next ${formatShortDate(first.date, today)}`
      : "";
  const defaultStatus = `${count} ${count === 1 ? "item" : "items"} · ${formatMoney(value, currency)}${readySuffix}`;

  const statusText = activePoint
    ? `${activePoint.daysFromNow === 0 ? "Now" : formatShortDate(activePoint.date, today)} · ${activePoint.count} ${
        activePoint.count === 1 ? "item" : "items"
      } · ${activePoint.items.map((i) => i.name).join(", ")}`
    : defaultStatus;

  const W = 360;
  const H = 112;
  const padL = 20;
  const padR = 24;
  const plotW = W - padL - padR;
  const axisY = 82;
  const stemTopY = 30;
  const span = Math.max(1, maxDays);

  return (
    <div className="flex h-[136px] flex-col justify-between">
      <p className="truncate text-xs leading-5 text-muted" title={statusText}>
        {statusText}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[112px] w-full select-none overflow-visible"
        role="img"
        aria-label="Wishlist purchase timeline"
        onMouseLeave={() => setActiveDays(null)}
      >
        <line x1={padL} y1={axisY} x2={padL + plotW} y2={axisY} className="stroke-line" strokeWidth={1.5} />
        <text x={padL} y={102} textAnchor="start" className="fill-chart-ink text-[11px] font-medium">
          Now
        </text>
        {maxDays > 0 && (
          <text x={padL + plotW} y={102} textAnchor="end" className="fill-chart-ink text-[11px] font-medium">
            {formatShortDate(timeline[timeline.length - 1].date, today)}
          </text>
        )}

        {timeline.map((point) => {
          const x = padL + (point.daysFromNow / span) * plotW;
          const isActive = activePoint?.daysFromNow === point.daysFromNow;
          const r = (point.count > 1 ? 9 : 6) + (isActive ? 1.5 : 0);
          const dateLabel = point.daysFromNow === 0 ? "Now" : formatShortDate(point.date, today);
          return (
            <g
              key={point.daysFromNow}
              role="button"
              tabIndex={0}
              aria-label={`${dateLabel}: ${point.count} ${point.count === 1 ? "item" : "items"} (${point.items
                .map((i) => i.name)
                .join(", ")})`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActiveDays(point.daysFromNow)}
              onFocus={() => setActiveDays(point.daysFromNow)}
              onBlur={() => setActiveDays((prev) => (prev === point.daysFromNow ? null : prev))}
              onClick={() => router.push("/wishlist")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push("/wishlist");
                }
              }}
            >
              <rect
                x={x - 12}
                y={stemTopY - 14}
                width={24}
                height={axisY - stemTopY + 20}
                fill="transparent"
              />
              <line
                x1={x}
                y1={axisY}
                x2={x}
                y2={stemTopY}
                className="stroke-accent"
                strokeWidth={isActive ? 2.5 : 1.75}
                strokeOpacity={isActive ? 1 : 0.75}
              />
              <circle
                cx={x}
                cy={stemTopY}
                r={r}
                className="fill-accent stroke-card transition-all duration-150"
                strokeWidth={2}
              />
              {point.count > 1 && (
                <text
                  x={x}
                  y={stemTopY}
                  dy="0.35em"
                  textAnchor="middle"
                  className="pointer-events-none fill-accent-fg text-[10px] font-bold tabular"
                >
                  {point.count}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function EolTimelineTile({
  currentQuarter,
  timeline,
}: {
  currentQuarter: string;
  timeline: EolTimelinePoint[];
}) {
  const router = useRouter();
  const [activeQ, setActiveQ] = useState<number | null>(null);

  const maxQuarters = timeline.length > 0 ? timeline[timeline.length - 1].quartersFromNow : 0;
  const maxCount = Math.max(1, ...timeline.map((p) => p.count));
  const activePoint =
    activeQ !== null ? timeline.find((p) => p.quartersFromNow === activeQ) ?? null : null;

  const first = timeline[0];
  const defaultStatus = first
    ? first.quartersFromNow === 0
      ? `Now (${formatQuarter(currentQuarter)}) · ${first.count} ${first.count === 1 ? "item" : "items"}`
      : `Next: ${formatQuarter(first.quarter)} · ${first.count} ${first.count === 1 ? "item" : "items"}`
    : "";

  const statusText = activePoint
    ? `${
        activePoint.quartersFromNow === 0
          ? `Now (${formatQuarter(activePoint.quarter)})`
          : formatQuarter(activePoint.quarter)
      } · ${activePoint.count} ${activePoint.count === 1 ? "item" : "items"} · ${activePoint.items
        .map((i) => i.name)
        .join(", ")}`
    : defaultStatus;

  const W = 360;
  const H = 112;
  const padL = 20;
  const padR = 24;
  const plotW = W - padL - padR;
  const axisY = 82;
  const maxBarH = 48;
  const span = Math.max(1, maxQuarters);
  const barW = Math.min(20, Math.max(10, Math.floor(plotW / Math.max(10, timeline.length * 1.8))));

  const hrefFor = (quartersFromNow: number) =>
    quartersFromNow === 0
      ? "/items?eol=this_quarter&sort=offloaded&direction=asc"
      : "/items?sort=offloaded&direction=asc";

  return (
    <div className="flex h-[136px] flex-col justify-between">
      <p className="truncate text-xs leading-5 text-muted" title={statusText}>
        {statusText}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[112px] w-full select-none overflow-visible"
        role="img"
        aria-label="End of life timeline"
        onMouseLeave={() => setActiveQ(null)}
      >
        <line x1={padL} y1={axisY} x2={padL + plotW} y2={axisY} className="stroke-line" strokeWidth={1.5} />
        <text x={padL} y={102} textAnchor="start" className="fill-chart-ink text-[11px] font-medium">
          Now
        </text>
        {maxQuarters > 0 && (
          <text x={padL + plotW} y={102} textAnchor="end" className="fill-chart-ink text-[11px] font-medium">
            {formatQuarter(timeline[timeline.length - 1].quarter)}
          </text>
        )}

        {timeline.map((point) => {
          const cx = padL + (point.quartersFromNow / span) * plotW;
          const barH = Math.max(8, Math.round((point.count / maxCount) * maxBarH));
          const barY = axisY - barH;
          const isActive = activePoint?.quartersFromNow === point.quartersFromNow;
          const qLabel =
            point.quartersFromNow === 0
              ? `Now (${formatQuarter(point.quarter)})`
              : formatQuarter(point.quarter);
          const href = hrefFor(point.quartersFromNow);

          return (
            <g
              key={point.quartersFromNow}
              role="button"
              tabIndex={0}
              aria-label={`${qLabel}: ${point.count} ${point.count === 1 ? "item" : "items"} (${point.items
                .map((i) => i.name)
                .join(", ")})`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActiveQ(point.quartersFromNow)}
              onFocus={() => setActiveQ(point.quartersFromNow)}
              onBlur={() => setActiveQ((prev) => (prev === point.quartersFromNow ? null : prev))}
              onClick={() => router.push(href)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(href);
                }
              }}
            >
              <rect
                x={cx - Math.max(12, barW / 2 + 4)}
                y={axisY - maxBarH - 18}
                width={Math.max(24, barW + 8)}
                height={maxBarH + 22}
                fill="transparent"
              />
              <rect
                x={cx - barW / 2}
                y={barY}
                width={barW}
                height={barH}
                rx={3}
                className={`${
                  point.quartersFromNow === 0 ? "fill-clay" : "fill-accent"
                } transition-opacity duration-150`}
                fillOpacity={isActive ? 1 : 0.85}
              />
              <text
                x={cx}
                y={barY - 5}
                textAnchor="middle"
                className="pointer-events-none fill-ink text-[11px] font-semibold tabular"
              >
                {point.count}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
