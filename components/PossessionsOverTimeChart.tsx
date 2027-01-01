"use client";

import { useState } from "react";
import { formatMoney, formatQuarter, getCurrencySymbol, quarterYears } from "@/lib/format";
import { quarterlySegmentTone, type QuarterlySegmentTone } from "@/lib/domain";
import { MetricToggle, type Metric } from "@/components/MetricToggle";

const SEGMENT_TONES: readonly QuarterlySegmentTone[] = ["green", "red", "flat"];

const GRADIENT_TEXT_CLASS: Record<QuarterlySegmentTone, string> = {
  green: "text-accent",
  red: "text-danger",
  flat: "text-chart-ink",
};

const HOVER_TEXT_CLASS: Record<QuarterlySegmentTone, string> = {
  green: "text-accent",
  red: "text-danger",
  flat: "text-ink",
};

const STROKE_CLASS: Record<QuarterlySegmentTone, string> = {
  green: "stroke-accent",
  red: "stroke-danger",
  flat: "stroke-chart-ink",
};

function niceValueMax(maxVal: number): number {
  if (maxVal <= 0) return 100;
  if (maxVal <= 100) return Math.ceil(maxVal / 25) * 25;
  if (maxVal <= 1000) return Math.ceil(maxVal / 100) * 100;
  if (maxVal <= 10000) return Math.ceil(maxVal / 500) * 500;
  return Math.ceil(maxVal / 1000) * 1000;
}

function formatCompactMoneyTick(val: number, currency: string): string {
  const sym = getCurrencySymbol(currency);
  if (val >= 1000) {
    const k = val / 1000;
    return `${sym}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${sym}${Math.round(val)}`;
}

export function PossessionsOverTimeChart({
  data,
  currency,
}: {
  data: {
    quarter: string;
    itemsCount: number;
    totalValue: number;
  }[];
  currency: string;
}) {
  const [metric, setMetric] = useState<Metric>("count");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const isValue = metric === "value";
  const getVal = (d: { itemsCount: number; totalValue: number }) =>
    isValue ? d.totalValue : d.itemsCount;

  const header = (
    <div className="mb-3 flex items-start justify-between gap-3">
      <h2 className="display text-lg">Possessions by quarter</h2>
      <MetricToggle value={metric} onChange={setMetric} label="Quarterly chart" />
    </div>
  );

  if (!data || data.length === 0 || data.every((d) => getVal(d) === 0)) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {header}
        {/* The space of the line and the chart below, so switching views never resizes the tile. */}
        <div className="mb-2 min-h-[18px]" />
        <div className="relative min-h-0 flex-1">
          <div className="flex aspect-[3/2] max-h-[360px] w-full items-center justify-center text-sm text-muted lg:absolute lg:inset-0 lg:aspect-auto lg:h-full lg:max-h-none">
            {isValue ? "No valuation history yet." : "No possession history yet."}
          </div>
        </div>
      </div>
    );
  }

  const w = 480;
  const h = 320;
  const pad = { top: 14, right: 24, bottom: 44, left: 60 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;

  const maxVal = Math.max(...data.map(getVal), 1);
  const yMax = isValue ? niceValueMax(maxVal) : Math.ceil(maxVal / 5) * 5 || maxVal;

  const x = (i: number) =>
    pad.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (val: number) => pad.top + innerH - (val / yMax) * innerH;

  const baselineY = (pad.top + innerH).toFixed(1);
  const segments = data.slice(0, -1).map((d, i) => {
    const v0 = getVal(d);
    const v1 = getVal(data[i + 1]);
    const tone = quarterlySegmentTone(v0, v1, metric);
    const x0 = x(i).toFixed(1);
    const x1 = x(i + 1).toFixed(1);
    const y0 = y(v0).toFixed(1);
    const y1 = y(v1).toFixed(1);
    return {
      i,
      tone,
      x0,
      x1,
      y0,
      y1,
      areaPath: `M ${x0} ${y0} L ${x1} ${y1} L ${x1} ${baselineY} L ${x0} ${baselineY} Z`,
    };
  });

  const pointTone = (i: number): QuarterlySegmentTone => {
    if (segments.length === 0) return "flat";
    if (i === 0) return segments[0].tone;
    return segments[i - 1].tone;
  };

  const ticks = [0, Math.round(yMax * 0.5), yMax];

  /** The quarter nearest to a point on the screen. */
  const nearest = (svg: SVGSVGElement, clientX: number, clientY: number): number => {
    const matrix = svg.getScreenCTM();
    if (!matrix) return data.length - 1;
    const svgX = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()).x;
    const fraction = Math.min(1, Math.max(0, (svgX - pad.left) / innerW));
    return Math.round(fraction * (data.length - 1));
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    setHoveredIdx(nearest(e.currentTarget, e.clientX, e.clientY));
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    const touch = e.touches[0];
    if (touch) setHoveredIdx(nearest(e.currentTarget, touch.clientX, touch.clientY));
  };

  const active = hoveredIdx !== null ? data[hoveredIdx] : null;
  const activeToneClass = hoveredIdx !== null ? HOVER_TEXT_CLASS[pointTone(hoveredIdx)] : "text-ink";
  const latest = data[data.length - 1];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <div
        className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <div className="mb-2 min-h-[18px] text-xs">
          {active ? (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-ink">{active.quarter}:</span>
              {isValue ? (
                <span className={`tabular font-medium ${activeToneClass}`}>
                  {formatMoney(active.totalValue, currency)}
                </span>
              ) : (
                <span className={`tabular font-medium ${activeToneClass}`}>
                  {active.itemsCount} {active.itemsCount === 1 ? "item" : "items"}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-muted">
              Latest:{" "}
              <span className="tabular font-medium text-ink">
                {isValue
                  ? formatMoney(latest.totalValue, currency)
                  : `${latest.itemsCount} ${latest.itemsCount === 1 ? "item" : "items"}`}
              </span>
            </span>
          )}
        </div>

        <div className="relative min-h-0 flex-1">
          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="block h-auto max-h-[360px] w-full cursor-crosshair select-none lg:absolute lg:inset-0 lg:h-full lg:max-h-none"
            role="img"
            aria-label={isValue ? "Quarterly total value" : "Quarterly possession count"}
            onMouseMove={handleMouseMove}
            onTouchMove={handleTouchMove}
            onTouchStart={handleTouchMove}
          >
            <defs>
              {SEGMENT_TONES.map((tone) => (
                <linearGradient
                  key={tone}
                  id={`possessionsSegmentFill-${metric}-${tone}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                  className={GRADIENT_TEXT_CLASS[tone]}
                >
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
                </linearGradient>
              ))}
            </defs>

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
                  fontSize="11"
                  className="tabular fill-chart-ink"
                >
                  {isValue ? formatCompactMoneyTick(t, currency) : t}
                </text>
              </g>
            ))}

            {hoveredIdx !== null && (
              <line
                x1={x(hoveredIdx)}
                x2={x(hoveredIdx)}
                y1={pad.top}
                y2={h - pad.bottom}
                className="stroke-ink/40 pointer-events-none"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            )}

            {segments.map((seg) => (
              <g key={seg.i}>
                <path
                  d={seg.areaPath}
                  fill={`url(#possessionsSegmentFill-${metric}-${seg.tone})`}
                  data-segment-tone={seg.tone}
                />
                <line
                  x1={seg.x0}
                  y1={seg.y0}
                  x2={seg.x1}
                  y2={seg.y1}
                  className={STROKE_CLASS[seg.tone]}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  data-segment-line={seg.tone}
                />
              </g>
            ))}

            {data.map((d, i) => {
              const isHovered = hoveredIdx === i;
              const strokeClass = STROKE_CLASS[pointTone(i)];
              return (
                <g key={i}>
                  <circle
                    cx={x(i)}
                    cy={y(getVal(d))}
                    r={isHovered ? "5.5" : "3.5"}
                    className={`fill-card ${strokeClass} transition-all ${isHovered ? "stroke-[3px]" : "stroke-2"}`}
                  />
                  <text
                    x={x(i)}
                    y={h - pad.bottom + 15}
                    textAnchor="middle"
                    fontSize="12"
                    className={`tabular transition-colors ${isHovered ? "fill-ink font-semibold" : "fill-chart-ink"}`}
                  >
                    {formatQuarter(d.quarter).split(" ")[1]}
                  </text>
                </g>
              );
            })}

            {/* Each year once, with a line up to each of its quarters, as in the end of life chart. */}
            {quarterYears(data.map((d) => d.quarter)).map(({ year, start, count }) => {
              const ends = [x(start), x(start + count - 1)];
              const middle = (ends[0] + ends[1]) / 2;
              const top = h - pad.bottom + 20;
              const ticks = Array.from({ length: count }, (_, i) => `M${x(start + i)} ${top}v4`).join("");
              return (
                <g key={year} data-year={year}>
                  <path
                    d={`${ticks}M${ends[0]} ${top + 4}H${ends[1]}M${middle} ${top + 4}v4`}
                    vectorEffect="non-scaling-stroke"
                    className="fill-none stroke-muted"
                  />
                  <text x={middle} y={h - 4} textAnchor="middle" fontSize="12" className="tabular fill-chart-ink">
                    {year}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
