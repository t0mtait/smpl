"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatMonthShort(ym: string): string {
  const parts = ym.split("-");
  const mIdx = Number(parts[1]) - 1;
  return MONTH_NAMES[mIdx] ?? ym;
}

function formatMonthFull(ym: string): string {
  const [year, month] = ym.split("-");
  const mIdx = Number(month) - 1;
  return `${MONTH_NAMES[mIdx] ?? month} ${year}`;
}

export function MonthlyEarningsChart({
  data,
  currency,
}: {
  data: { month: string; amount: number }[];
  currency: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex flex-1 min-h-[96px] items-center justify-center text-sm text-muted">
        No sales data available yet.
      </div>
    );
  }

  const total12m = data.reduce((sum, d) => sum + d.amount, 0);
  const w = 640;
  const h = 96;
  const pad = { top: 10, right: 14, bottom: 18, left: 46 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;

  const maxAmt = Math.max(...data.map((d) => d.amount), 1);
  const ticks = [0, Math.round(maxAmt * 0.5), Math.round(maxAmt)];

  const slotW = innerW / data.length;
  const barW = Math.max(12, Math.min(28, slotW * 0.58));

  const y = (val: number) => pad.top + innerH - (val / maxAmt) * innerH;
  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div
      className="relative flex flex-1 flex-col justify-between w-full min-h-0 overflow-hidden"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {/* Top Bar */}
      <div className="mb-1 flex min-h-[18px] flex-wrap items-center justify-between gap-2 text-xs">
        {active ? (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-ink">{formatMonthFull(active.month)}:</span>
            <span className="tabular font-medium text-clay">
              {formatMoney(active.amount, currency)}
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-muted">
            12-mo total:{" "}
            <span className="tabular font-medium text-ink">
              {formatMoney(total12m, currency)}
            </span>
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-clay" />
          <span className="font-medium text-ink-soft">Sales proceeds</span>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 flex items-center">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-full max-h-[120px] select-none"
          role="img"
          aria-label="Monthly sales earnings over the last 12 months"
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line
                x1={pad.left}
                x2={w - pad.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-line"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y(t) + 4}
                textAnchor="end"
                fontSize="10"
                className="tabular fill-chart-ink"
              >
                {formatMoney(t, currency)}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const cx = pad.left + slotW * (i + 0.5);
            const barX = cx - barW / 2;
            const barH = d.amount > 0 ? Math.max(3, (d.amount / maxAmt) * innerH) : 2;
            const barY = pad.top + innerH - barH;
            const isHovered = hoveredIdx === i;
            const isDimmed = hoveredIdx !== null && !isHovered;

            return (
              <g
                key={d.month}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
              >
                {/* Invisible hit target for easy hover */}
                <rect
                  x={pad.left + slotW * i}
                  y={pad.top}
                  width={slotW}
                  height={innerH + pad.bottom}
                  fill="transparent"
                />
                <rect
                  x={barX}
                  y={barY}
                  width={barW}
                  height={barH}
                  rx={3}
                  className={`${
                    d.amount > 0 ? "fill-clay" : "fill-line-strong"
                  } transition-opacity duration-150`}
                  opacity={isDimmed ? 0.4 : isHovered ? 1 : 0.85}
                />
                <text
                  x={cx}
                  y={h - 5}
                  textAnchor="middle"
                  fontSize="10.5"
                  className={`tabular transition-colors ${
                    isHovered ? "fill-ink font-semibold" : "fill-chart-ink"
                  }`}
                >
                  {formatMonthShort(d.month)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
