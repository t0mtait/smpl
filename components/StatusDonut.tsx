"use client";

import { useState } from "react";

export interface DonutSlice {
  label: string;
  value: number;
  /** Tailwind stroke + background classes, e.g. "stroke-accent". */
  stroke: string;
  dot: string;
}

/** Interactive donut chart; hovering or clicking a slice shows its count and percentage. */
export function StatusDonut({ slices }: { slices: DonutSlice[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = 40;
  const c = 2 * Math.PI * r;

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
  const activeSlice = activeIdx !== null ? slices[activeIdx] : null;

  let offset = 0;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative flex shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 100 100"
          className="h-28 w-28 sm:h-32 sm:w-32 -rotate-90 transition-transform duration-200"
          role="img"
          aria-label="Items by status"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Base ring */}
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" className="stroke-wash" />

          {total > 0 &&
            slices.map((s, idx) => {
              if (s.value <= 0) return null;
              const len = (s.value / total) * c;
              const currentOffset = offset;
              offset += len;

              const isActive = activeIdx === idx;
              const isOtherActive = activeIdx !== null && !isActive;

              return (
                <circle
                  key={s.label}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  strokeWidth={isActive ? 15 : 12}
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-currentOffset}
                  className={`${s.stroke} cursor-pointer transition-all duration-200 ${
                    isOtherActive ? "opacity-35" : "opacity-100"
                  }`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
                />
              );
            })}

          {/* Center text */}
          <g className="rotate-90 origin-center pointer-events-none select-none">
            {activeSlice ? (
              <>
                <text
                  x="50"
                  y="45"
                  textAnchor="middle"
                  className="fill-ink text-[15px] font-bold"
                >
                  {activeSlice.value}
                </text>
                <text
                  x="50"
                  y="56"
                  textAnchor="middle"
                  className="fill-muted text-[5.8px] font-semibold uppercase tracking-wider"
                >
                  {activeSlice.label}
                </text>
                <text
                  x="50"
                  y="66"
                  textAnchor="middle"
                  className="fill-accent text-[6.5px] font-semibold"
                >
                  {total > 0 ? `${Math.round((activeSlice.value / total) * 100)}%` : "0%"}
                </text>
              </>
            ) : (
              <>
                <text
                  x="50"
                  y="49"
                  textAnchor="middle"
                  className="fill-ink text-[16px] font-bold"
                >
                  {total}
                </text>
                <text
                  x="50"
                  y="61"
                  textAnchor="middle"
                  className="fill-muted text-[7px] uppercase tracking-wider"
                >
                  total items
                </text>
              </>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}
