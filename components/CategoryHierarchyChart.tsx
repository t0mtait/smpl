"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatCategory, formatMoney } from "@/lib/format";
import type { CategoryHierarchy } from "@/lib/stats";
import { IconArrowLeft } from "@/components/icons";

interface CategoryHierarchyChartProps {
  hierarchy: CategoryHierarchy;
  currency: string;
}

type MetricMode = "count" | "value";

// Warm editorial palette for category & subcategory flows (works in light & dark mode)
const FLOW_COLORS = [
  "#5a7d5c", // moss / accent
  "#b86b4b", // clay / terracotta
  "#4f759b", // slate blue
  "#c28e3a", // ochre / amber
  "#7b6b9e", // muted plum
  "#4c8b87", // sage teal
  "#a65b6e", // dusty rose
  "#6e7a58", // olive
];

function getColor(idx: number): string {
  return FLOW_COLORS[idx % FLOW_COLORS.length];
}

function sankeyRibbon(
  x0: number,
  y0Top: number,
  y0Bot: number,
  x1: number,
  y1Top: number,
  y1Bot: number
): string {
  const cx = (x0 + x1) / 2;
  return [
    `M ${x0.toFixed(1)} ${y0Top.toFixed(1)}`,
    `C ${cx.toFixed(1)} ${y0Top.toFixed(1)}, ${cx.toFixed(1)} ${y1Top.toFixed(1)}, ${x1.toFixed(1)} ${y1Top.toFixed(1)}`,
    `L ${x1.toFixed(1)} ${y1Bot.toFixed(1)}`,
    `C ${cx.toFixed(1)} ${y1Bot.toFixed(1)}, ${cx.toFixed(1)} ${y0Bot.toFixed(1)}, ${x0.toFixed(1)} ${y0Bot.toFixed(1)}`,
    "Z",
  ].join(" ");
}

/**
 * 2-level Sankey distribution chart:
 * Categories -> Subcategories, with proportional node/ribbon sizes,
 * Count vs Value ($) scaling toggle, and smooth zoom drill-down into a category.
 */
function CategorySankey({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const router = useRouter();
  const { totalCount, totalValue, categories } = hierarchy;

  const [mode, setMode] = useState<MetricMode>("count");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [drillOriginY, setDrillOriginY] = useState<number>(50);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);

  if (totalCount === 0 || categories.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center text-sm text-muted">
        No items tracked yet.
      </div>
    );
  }

  // Metric accessor: if user selects "value" but totalValue is 0, fall back gracefully to count weights
  const useValueWeights = mode === "value" && totalValue > 0;
  const totalMetric = useValueWeights ? totalValue : totalCount;

  const getCatMetric = (c: { count: number; value: number }) =>
    useValueWeights ? c.value : c.count;
  const getSubMetric = (s: { count: number; value: number }) =>
    useValueWeights ? s.value : s.count;

  // Sort categories & subcategories by active metric descending
  const sortedCats = [...categories]
    .map((c) => ({
      ...c,
      subcategories: [...c.subcategories].sort(
        (a, b) => getSubMetric(b) - getSubMetric(a) || b.count - a.count
      ),
    }))
    .sort((a, b) => getCatMetric(b) - getCatMetric(a) || b.count - a.count);

  const totalSubs = sortedCats.reduce((sum, c) => sum + c.subcategories.length, 0);

  // SVG dimensions sized to fill the dashboard tile
  const W = 640;
  const padY = 10;
  const H = Math.max(480, Math.min(680, totalSubs * 26 + sortedCats.length * 14 + padY * 2));
  const barW = 14;
  const leftBarW = 28;
  const x0 = 10; // Left bar x (Categories in overview, Selected Category in drill-down)
  const x2 = W - 10 - barW; // Right bar x (Subcategories)

  const catGap = sortedCats.length > 1 ? Math.min(10, Math.max(4, Math.floor(60 / sortedCats.length))) : 0;
  const subGap = 3;

  // Compute Category bar positions (Column 1)
  const availCatH = H - padY * 2 - catGap * Math.max(0, sortedCats.length - 1);
  const catMinH = 6;
  const rawCatHeights = sortedCats.map((c) =>
    totalMetric > 0 ? (getCatMetric(c) / totalMetric) * availCatH : availCatH / sortedCats.length
  );
  // Enforce minimum height for visibility and normalize to fit availCatH
  const clampedCatHeights = rawCatHeights.map((h) => Math.max(catMinH, h));
  const clampedCatSum = clampedCatHeights.reduce((s, h) => s + h, 0);
  const catScale = clampedCatSum > 0 ? availCatH / clampedCatSum : 1;

  // Compute Subcategory bar positions (Column 2)
  const totalSubGaps =
    catGap * Math.max(0, sortedCats.length - 1) +
    sortedCats.reduce((s, c) => s + subGap * Math.max(0, c.subcategories.length - 1), 0);
  const availSubH = H - padY * 2 - totalSubGaps;
  const subMinH = 4;
  const rawSubHeights = sortedCats.flatMap((c) =>
    c.subcategories.map((s) =>
      totalMetric > 0 ? (getSubMetric(s) / totalMetric) * availSubH : availSubH / Math.max(1, totalSubs)
    )
  );
  const clampedSubHeights = rawSubHeights.map((h) => Math.max(subMinH, h));
  const clampedSubSum = clampedSubHeights.reduce((s, h) => s + h, 0);
  const subScale = clampedSubSum > 0 ? availSubH / clampedSubSum : 1;

  // Root bar spans full height from top of first category to bottom of last category
  const rootYTop = padY;
  const rootYBot = H - padY;
  const rootH = rootYBot - rootYTop;

  // Build layout nodes & ribbons
  interface SubLayout {
    key: string;
    subcategory: string;
    label: string;
    count: number;
    value: number;
    pct: number;
    yTop: number;
    yBot: number;
    catYTop: number;
    catYBot: number;
    color: string;
    href: string;
  }

  interface CatLayout {
    category: string;
    label: string;
    count: number;
    value: number;
    pct: number;
    yTop: number;
    yBot: number;
    rootYTop: number;
    rootYBot: number;
    color: string;
    href: string;
    subs: SubLayout[];
  }

  const catLayouts: CatLayout[] = [];
  let curRootY = rootYTop;
  let curCatY = padY;
  let curSubY = padY;
  let subFlatIdx = 0;

  sortedCats.forEach((cat, catIdx) => {
    const color = getColor(catIdx);
    const cHeight = clampedCatHeights[catIdx] * catScale;
    const catYTop = curCatY;
    const catYBot = curCatY + cHeight;
    curCatY = catYBot + catGap;

    const rootShareH =
      totalMetric > 0 ? (getCatMetric(cat) / totalMetric) * rootH : rootH / sortedCats.length;
    const rTop = curRootY;
    const rBot = curRootY + rootShareH;
    curRootY = rBot;

    const catMetric = getCatMetric(cat);
    const catPct = totalMetric > 0 ? Math.round((catMetric / totalMetric) * 100) : 0;

    let curCatLeftY = catYTop;
    const subs: SubLayout[] = cat.subcategories.map((sub, sIdx) => {
      const sHeight = clampedSubHeights[subFlatIdx++] * subScale;
      const sTop = curSubY;
      const sBot = curSubY + sHeight;
      curSubY = sBot + (sIdx < cat.subcategories.length - 1 ? subGap : 0);

      const subShareInCat =
        catMetric > 0
          ? (getSubMetric(sub) / catMetric) * cHeight
          : cHeight / Math.max(1, cat.subcategories.length);
      const cSubTop = curCatLeftY;
      const cSubBot = curCatLeftY + subShareInCat;
      curCatLeftY = cSubBot;

      const subPct = totalMetric > 0 ? Math.round((getSubMetric(sub) / totalMetric) * 100) : 0;
      const subLabel = sub.subcategory || "No subcategory";
      const href = sub.subcategory
        ? `/items?category=${encodeURIComponent(cat.category)}&subcategory=${encodeURIComponent(
            sub.subcategory
          )}`
        : `/items?category=${encodeURIComponent(cat.category)}`;

      return {
        key: `${cat.category}::${sub.subcategory}`,
        subcategory: sub.subcategory,
        label: subLabel,
        count: sub.count,
        value: sub.value,
        pct: subPct,
        yTop: sTop,
        yBot: sBot,
        catYTop: cSubTop,
        catYBot: cSubBot,
        color,
        href,
      };
    });

    curSubY += catGap;

    catLayouts.push({
      category: cat.category,
      label: formatCategory(cat.category),
      count: cat.count,
      value: cat.value,
      pct: catPct,
      yTop: catYTop,
      yBot: catYBot,
      rootYTop: rTop,
      rootYBot: rBot,
      color,
      href: `/items?category=${encodeURIComponent(cat.category)}`,
      subs,
    });
  });

  // Active inspection info for the top summary bar
  const selectedCatIdx = selectedCategory
    ? sortedCats.findIndex((c) => c.category === selectedCategory)
    : -1;
  const selectedCatData = selectedCatIdx >= 0 ? sortedCats[selectedCatIdx] : null;

  // Build 2-level drilled-down layout when a category is selected
  let drilledLayout: {
    category: string;
    label: string;
    count: number;
    value: number;
    color: string;
    href: string;
    subs: SubLayout[];
  } | null = null;

  if (selectedCatData) {
    const color = getColor(selectedCatIdx);
    const catMetric = getCatMetric(selectedCatData);
    const subsCount = selectedCatData.subcategories.length;
    const drillGap = subsCount > 1 ? Math.min(12, Math.max(4, Math.floor(80 / subsCount))) : 0;
    const availDrillH = H - padY * 2 - drillGap * Math.max(0, subsCount - 1);
    const drillMinH = 10;
    const rawHeights = selectedCatData.subcategories.map((s) =>
      catMetric > 0 ? (getSubMetric(s) / catMetric) * availDrillH : availDrillH / Math.max(1, subsCount)
    );
    const clamped = rawHeights.map((h) => Math.max(drillMinH, h));
    const clampedSum = clamped.reduce((s, h) => s + h, 0);
    const drillScale = clampedSum > 0 ? availDrillH / clampedSum : 1;

    let curLeftY = rootYTop;
    let curRightY = padY;

    const drilledSubs: SubLayout[] = selectedCatData.subcategories.map((sub, sIdx) => {
      const sHeight = clamped[sIdx] * drillScale;
      const sTop = curRightY;
      const sBot = curRightY + sHeight;
      curRightY = sBot + (sIdx < subsCount - 1 ? drillGap : 0);

      const leftShareH =
        catMetric > 0 ? (getSubMetric(sub) / catMetric) * rootH : rootH / Math.max(1, subsCount);
      const cTop = curLeftY;
      const cBot = curLeftY + leftShareH;
      curLeftY = cBot;

      const subPct = catMetric > 0 ? Math.round((getSubMetric(sub) / catMetric) * 100) : 0;
      const subLabel = sub.subcategory || "No subcategory";
      const href = sub.subcategory
        ? `/items?category=${encodeURIComponent(selectedCatData.category)}&subcategory=${encodeURIComponent(
            sub.subcategory
          )}`
        : `/items?category=${encodeURIComponent(selectedCatData.category)}`;

      return {
        key: `${selectedCatData.category}::${sub.subcategory}`,
        subcategory: sub.subcategory,
        label: subLabel,
        count: sub.count,
        value: sub.value,
        pct: subPct,
        yTop: sTop,
        yBot: sBot,
        catYTop: cTop,
        catYBot: cBot,
        color,
        href,
      };
    });

    drilledLayout = {
      category: selectedCatData.category,
      label: formatCategory(selectedCatData.category),
      count: selectedCatData.count,
      value: selectedCatData.value,
      color,
      href: `/items?category=${encodeURIComponent(selectedCatData.category)}`,
      subs: drilledSubs,
    };
  }

  const activeSubObj = hoveredSub
    ? (drilledLayout
        ? drilledLayout.subs.map((s) => ({ cat: drilledLayout!, sub: s }))
        : catLayouts.flatMap((c) => c.subs.map((s) => ({ cat: c, sub: s })))
      ).find((x) => x.sub.key === hoveredSub)
    : null;
  const activeCatObj = !activeSubObj && hoveredCat
    ? (drilledLayout && drilledLayout.category === hoveredCat
        ? { ...drilledLayout, pct: 100 }
        : catLayouts.find((c) => c.category === hoveredCat) ?? null)
    : null;

  const handleDrillCategory = (category: string, yCenter?: number) => {
    if (typeof yCenter === "number" && H > 0) {
      setDrillOriginY(Math.max(5, Math.min(95, Math.round((yCenter / H) * 100))));
    }
    setSelectedCategory(category);
    setHoveredCat(null);
    setHoveredSub(null);
  };

  const handleResetDrill = () => {
    setSelectedCategory(null);
    setHoveredCat(null);
    setHoveredSub(null);
  };

  return (
    <div className="flex flex-1 flex-col gap-2 h-full">
      {/* Top control & inspection bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-h-[20px] flex items-center gap-2 text-muted">
          {drilledLayout && (
            <button
              type="button"
              onClick={handleResetDrill}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-paper px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent transition-colors shrink-0"
            >
              <IconArrowLeft aria-hidden="true" />
              All categories
            </button>
          )}
          {activeSubObj ? (
            <span className="flex flex-wrap items-center gap-1.5 text-ink">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: activeSubObj.cat.color }}
              />
              <span className="font-semibold">{activeSubObj.cat.label}</span>
              <span className="text-muted">›</span>
              <span className="font-semibold">{activeSubObj.sub.label}:</span>
              <span className="tabular font-medium">
                {activeSubObj.sub.count} {activeSubObj.sub.count === 1 ? "item" : "items"}
              </span>
              <span className="text-muted">·</span>
              <span className="tabular font-semibold text-accent">
                {formatMoney(activeSubObj.sub.value, currency)}
              </span>
              <span className="tabular text-muted">({activeSubObj.sub.pct}%)</span>
            </span>
          ) : activeCatObj ? (
            <span className="flex flex-wrap items-center gap-1.5 text-ink">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: activeCatObj.color }}
              />
              <span className="font-semibold">{activeCatObj.label}:</span>
              <span className="tabular font-medium">
                {activeCatObj.count} {activeCatObj.count === 1 ? "item" : "items"}
              </span>
              <span className="text-muted">·</span>
              <span className="tabular font-semibold text-accent">
                {formatMoney(activeCatObj.value, currency)}
              </span>
              <span className="tabular text-muted">({activeCatObj.pct}%)</span>
            </span>
          ) : drilledLayout ? (
            <span className="text-[11px] text-muted">
              Click <span className="font-medium text-ink">{drilledLayout.label}</span> to view all or a subcategory to filter
            </span>
          ) : (
            <span className="text-[11px] text-muted">
              Hover to inspect · Click a category to drill down or a subcategory to filter
            </span>
          )}
        </div>

        {/* Scale toggle: Count vs Value ($) */}
        <div
          className="inline-flex rounded-lg border border-line bg-paper p-0.5 text-[11px]"
          role="group"
          aria-label="Distribution scale"
        >
          <button
            type="button"
            onClick={() => setMode("count")}
            className={`rounded-md px-2.5 py-0.5 font-medium transition-colors ${
              mode === "count"
                ? "bg-card text-ink shadow-sm"
                : "text-muted hover:text-ink"
            }`}
          >
            By count
          </button>
          <button
            type="button"
            onClick={() => setMode("value")}
            className={`rounded-md px-2.5 py-0.5 font-medium transition-colors ${
              mode === "value"
                ? "bg-card text-ink shadow-sm"
                : "text-muted hover:text-ink"
            }`}
          >
            By value ($)
          </button>
        </div>
      </div>

      {/* Responsive Sankey SVG */}
      <div className="flex-1 min-h-0 w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-full min-w-[480px] select-none"
          role="img"
          aria-label="Hierarchical category and subcategory distribution Sankey chart"
          onMouseLeave={() => {
            setHoveredCat(null);
            setHoveredSub(null);
          }}
        >
          <g
            key={drilledLayout ? `drill-${drilledLayout.category}` : "overview"}
            className="animate-chart-zoom"
            style={{ transformOrigin: `18% ${drillOriginY}%` }}
          >
            {drilledLayout ? (
              <>
              {/* Drilled-down view: Selected Category (left) -> Subcategories (right) */}
              {drilledLayout.subs.map((sub) => {
                const isSubActive = hoveredSub === sub.key;
                const isCatActive = hoveredSub === null && hoveredCat === drilledLayout.category;
                const isActive = isSubActive || isCatActive;
                const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;

                return (
                  <path
                    key={`drill-ribbon-${sub.key}`}
                    d={sankeyRibbon(
                      x0 + leftBarW,
                      sub.catYTop,
                      sub.catYBot,
                      x2,
                      sub.yTop,
                      sub.yBot
                    )}
                    fill={sub.color}
                    fillOpacity={isActive ? 0.52 : isDimmed ? 0.1 : 0.32}
                    stroke={sub.color}
                    strokeOpacity={isActive ? 0.75 : 0.3}
                    strokeWidth="0.75"
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => {
                      setHoveredCat(drilledLayout.category);
                      setHoveredSub(sub.key);
                    }}
                    onClick={() => router.push(sub.href)}
                  />
                );
              })}

              {/* Left Node Bar: Selected Category (clicking again redirects to /items?category=...) */}
              <g
                className="cursor-pointer"
                onClick={() => router.push(drilledLayout.href)}
                onMouseEnter={() => {
                  setHoveredCat(drilledLayout.category);
                  setHoveredSub(null);
                }}
              >
                <rect
                  x={x0}
                  y={rootYTop}
                  width={leftBarW}
                  height={rootH}
                  rx={3}
                  fill={drilledLayout.color}
                  fillOpacity={0.92}
                  className="stroke-card"
                  strokeWidth="1"
                />
                <text
                  x={x0 + leftBarW + 10}
                  y={rootYTop + rootH / 2}
                  dominantBaseline="middle"
                  className="fill-ink text-[12px] font-semibold"
                >
                  {drilledLayout.label} · {drilledLayout.count} ·{" "}
                  {formatMoney(drilledLayout.value, currency)}
                </text>
              </g>

              {/* Right Node Bars: Subcategories */}
              {drilledLayout.subs.map((sub) => {
                const h = sub.yBot - sub.yTop;
                const midY = sub.yTop + h / 2;
                const isSubActive = hoveredSub === sub.key;
                const isCatActive = hoveredSub === null && hoveredCat === drilledLayout.category;
                const isActive = isSubActive || isCatActive;
                const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;

                return (
                  <g
                    key={`drill-sub-${sub.key}`}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setHoveredCat(drilledLayout.category);
                      setHoveredSub(sub.key);
                    }}
                    onClick={() => router.push(sub.href)}
                  >
                    <rect
                      x={x2}
                      y={sub.yTop}
                      width={barW}
                      height={h}
                      rx={2}
                      fill={sub.color}
                      fillOpacity={isDimmed ? 0.35 : 0.9}
                      className="stroke-card transition-opacity duration-150"
                      strokeWidth="1"
                    />
                    {h >= 11 && (
                      <text
                        x={x2 - 8}
                        y={midY}
                        textAnchor="end"
                        dominantBaseline="middle"
                        className={`text-[11px] pointer-events-none transition-opacity duration-150 ${
                          isActive
                            ? "fill-ink font-semibold"
                            : sub.subcategory
                            ? "fill-ink font-medium"
                            : "fill-muted italic"
                        }`}
                        opacity={isDimmed ? 0.4 : 1}
                      >
                        {sub.label} · {sub.count} · {formatMoney(sub.value, currency)} ({sub.pct}%)
                      </text>
                    )}
                  </g>
                );
              })}
            </>
          ) : (
            <>
              {/* Level 0 -> Level 1 Ribbons (Categories -> Subcategories) */}
              {catLayouts.map((cat) =>
                cat.subs.map((sub) => {
                  const isSubActive = hoveredSub === sub.key;
                  const isCatOnlyActive = hoveredSub === null && hoveredCat === cat.category;
                  const isActive = isSubActive || isCatOnlyActive;
                  const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;
                  return (
                    <path
                      key={`sub-ribbon-${sub.key}`}
                      d={sankeyRibbon(
                        x0 + leftBarW,
                        sub.catYTop,
                        sub.catYBot,
                        x2,
                        sub.yTop,
                        sub.yBot
                      )}
                      fill={sub.color}
                      fillOpacity={isActive ? 0.52 : isDimmed ? 0.1 : 0.32}
                      stroke={sub.color}
                      strokeOpacity={isActive ? 0.75 : 0.3}
                      strokeWidth="0.75"
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => {
                        setHoveredCat(cat.category);
                        setHoveredSub(sub.key);
                      }}
                      onClick={() => router.push(sub.href)}
                    />
                  );
                })
              )}

              {/* Left Column: Category Node Bars & Labels */}
              {catLayouts.map((cat) => {
                const h = cat.yBot - cat.yTop;
                const midY = cat.yTop + h / 2;
                const isActive = hoveredCat === cat.category;
                const isDimmed = hoveredCat !== null && !isActive;

                return (
                  <g
                    key={`cat-node-${cat.category}`}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setHoveredCat(cat.category);
                      setHoveredSub(null);
                    }}
                    onClick={() => handleDrillCategory(cat.category, midY)}
                  >
                    <rect
                      x={x0}
                      y={cat.yTop}
                      width={leftBarW}
                      height={h}
                      rx={2}
                      fill={cat.color}
                      fillOpacity={isDimmed ? 0.35 : 0.9}
                      className="stroke-card transition-opacity duration-200"
                      strokeWidth="1"
                    />
                    {h >= 12 && (
                      <text
                        x={x0 + leftBarW + 10}
                        y={midY}
                        textAnchor="start"
                        dominantBaseline="middle"
                        className={`text-[11px] transition-opacity duration-200 ${
                          isActive ? "fill-ink font-semibold" : "fill-ink font-medium"
                        }`}
                        opacity={isDimmed ? 0.45 : 1}
                      >
                        {cat.label} · {cat.count} · {formatMoney(cat.value, currency)} ({cat.pct}%)
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Right Column: Subcategory Node Bars & Labels */}
              {catLayouts.map((cat) =>
                cat.subs.map((sub) => {
                  const h = sub.yBot - sub.yTop;
                  const midY = sub.yTop + h / 2;
                  const isSubActive = hoveredSub === sub.key;
                  const isCatOnlyActive = hoveredSub === null && hoveredCat === cat.category;
                  const isActive = isSubActive || isCatOnlyActive;
                  const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;

                  return (
                    <g
                      key={`sub-node-${sub.key}`}
                      className="cursor-pointer"
                      onMouseEnter={() => {
                        setHoveredCat(cat.category);
                        setHoveredSub(sub.key);
                      }}
                      onClick={() => router.push(sub.href)}
                    >
                      <rect
                        x={x2}
                        y={sub.yTop}
                        width={barW}
                        height={h}
                        rx={2}
                        fill={sub.color}
                        fillOpacity={isDimmed ? 0.35 : 0.9}
                        className="stroke-card transition-opacity duration-200"
                        strokeWidth="1"
                      />
                      {h >= 11 && (
                        <text
                          x={x2 - 8}
                          y={midY}
                          textAnchor="end"
                          dominantBaseline="middle"
                          className={`text-[10.5px] pointer-events-none transition-opacity duration-200 ${
                            isActive
                              ? "fill-ink font-semibold"
                              : sub.subcategory
                              ? "fill-ink font-medium"
                              : "fill-muted italic"
                          }`}
                          opacity={isDimmed ? 0.4 : 1}
                        >
                          {sub.label} · {sub.count} · {formatMoney(sub.value, currency)} ({sub.pct}%)
                        </text>
                      )}
                    </g>
                  );
                })
              )}
            </>
          )}
          </g>
        </svg>
      </div>
    </div>
  );
}


/** Mobile: proportional horizontal bars with tap-to-drill into subcategories. */
function CategoryBarsMobile({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const { totalCount, totalValue, categories } = hierarchy;
  const [mode, setMode] = useState<MetricMode>("count");
  const [selected, setSelected] = useState<string | null>(null);
  const router = useRouter();

  if (totalCount === 0 || categories.length === 0) {
    return <div className="flex h-28 items-center justify-center text-sm text-muted">No items tracked yet.</div>;
  }
  const byValue = mode === "value" && totalValue > 0;
  const metric = (n: { count: number; value: number }) => (byValue ? n.value : n.count);
  const fmt = (n: { count: number; value: number }) =>
    byValue ? formatMoney(n.value, currency) : `${n.count} ${n.count === 1 ? "item" : "items"}`;
  const cat = selected ? categories.find((c) => c.category === selected) ?? null : null;
  const rows = cat
    ? cat.subcategories.map((s) => ({ key: s.subcategory || "none", label: s.subcategory || "No subcategory", n: s }))
    : categories.map((c) => ({ key: c.category, label: formatCategory(c.category), n: c }));
  const parent = cat ? cat : { count: totalCount, value: totalValue };
  const denom = Math.max(1, metric(parent));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-xs text-muted">
          {cat ? (
            <button type="button" className="inline-flex items-center gap-1 font-medium text-accent" onClick={() => setSelected(null)}>
              <IconArrowLeft aria-hidden="true" />
              All categories
            </button>
          ) : (
            "Tap a category to drill in"
          )}
          <div className="mt-0.5 text-ink font-medium truncate">
            {cat ? formatCategory(cat.category) : "All items"} · {fmt(parent)}
          </div>
        </div>
        <div className="inline-flex rounded-lg border border-line p-0.5 text-xs shrink-0" role="group" aria-label="Metric">
          {(["count", "value"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-md px-2 py-1 ${mode === m ? "bg-accent-soft text-accent" : "text-muted"}`}
            >
              {m === "count" ? "Count" : "Value"}
            </button>
          ))}
        </div>
      </div>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const pct = Math.max(2, Math.round((metric(r.n) / denom) * 100));
          const inner = (
            <>
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium text-ink">{r.label}</span>
                <span className="tabular shrink-0 text-xs text-muted">{fmt(r.n)}</span>
              </span>
              <span className="mt-1 block h-2.5 rounded-full bg-wash">
                <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: getColor(i) }} />
              </span>
            </>
          );
          return (
            <li key={r.key}>
              {cat ? (
                <button
                  type="button"
                  className="block w-full text-left"
                  onClick={() => router.push(`/items?category=${encodeURIComponent(cat.category)}${r.key === "none" ? "" : `&subcategory=${encodeURIComponent(r.key)}`}`)}
                >
                  {inner}
                </button>
              ) : (
                <button type="button" className="block w-full text-left" onClick={() => setSelected(r.key)}>
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CategoryHierarchyChart(props: CategoryHierarchyChartProps) {
  return (
    <>
      <div className="sm:hidden">
        <CategoryBarsMobile {...props} />
      </div>
      <div className="hidden sm:flex sm:flex-1 sm:flex-col sm:min-h-0">
        <CategorySankey {...props} />
      </div>
    </>
  );
}
