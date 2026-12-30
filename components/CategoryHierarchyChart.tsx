"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatCategory, formatMoney } from "@/lib/format";
import type { CategoryHierarchy } from "@/lib/stats";
import { IconArrowLeft } from "@/components/icons";
import { MetricToggle, type Metric } from "@/components/MetricToggle";

interface CategoryHierarchyChartProps {
  hierarchy: CategoryHierarchy;
  currency: string;
}

// Warm editorial palette for category & subcategory flows (works in light & dark mode)
const FLOW_COLORS = [
  "#3f6b43", // moss / accent
  "#a84f30", // clay / terracotta
  "#355e87", // slate blue
  "#a67119", // ochre / amber
  "#65518c", // muted plum
  "#2d706b", // sage teal
  "#914155", // dusty rose
  "#53613c", // olive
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

function TileHeader({ children }: { children?: ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-4">
      <h2 className="display shrink-0 text-lg">Items by category</h2>
      {children}
    </div>
  );
}

/** Screen pixels per chart unit, so labels can keep one size. */
function useChartScale(width: number, height: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.75);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect;
      // Hidden in narrow tiles, where the size is 0.
      if (box.width > 0 && box.height > 0) setScale(Math.min(box.width / width, box.height / height));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);

  return [ref, scale];
}

const shortLabel = (label: string) => (label.length > 14 ? `${label.slice(0, 13).trimEnd()}…` : label);

/**
 * 2-level Sankey distribution chart:
 * Categories -> Subcategories, with proportional node/ribbon sizes,
 * all sized by count, and smooth zoom drill-down into a category.
 */
function CategorySankey({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const router = useRouter();
  const { totalCount, categories } = hierarchy;

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [drillOriginY, setDrillOriginY] = useState<number>(50);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);

  // Sort categories & subcategories by count, largest first
  const sortedCats = [...categories]
    .map((c) => ({
      ...c,
      subcategories: [...c.subcategories].sort((a, b) => b.count - a.count),
    }))
    .sort((a, b) => b.count - a.count);

  const totalSubs = sortedCats.reduce((sum, c) => sum + c.subcategories.length, 0);

  // SVG dimensions sized to fill the dashboard tile
  const W = 640;
  const padY = 10;
  const H = Math.max(480, Math.min(680, totalSubs * 26 + sortedCats.length * 14 + padY * 2));
  const barW = 14;
  const leftBarW = 28;
  const x0 = 128; // Left bar x, with room for names beside it (Categories in overview, Selected Category in drill-down)
  const x2 = W - 10 - barW; // Right bar x (Subcategories)

  const catGap = sortedCats.length > 1 ? Math.min(10, Math.max(4, Math.floor(60 / sortedCats.length))) : 0;
  const subGap = 3;

  // Compute Category bar positions (Column 1)
  const availCatH = H - padY * 2 - catGap * Math.max(0, sortedCats.length - 1);
  const catMinH = 6;
  const rawCatHeights = sortedCats.map((c) => (c.count / totalCount) * availCatH);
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
    c.subcategories.map((s) => (s.count / totalCount) * availSubH)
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

    const rootShareH = (cat.count / totalCount) * rootH;
    const rTop = curRootY;
    const rBot = curRootY + rootShareH;
    curRootY = rBot;

    const catPct = Math.round((cat.count / totalCount) * 100);

    let curCatLeftY = catYTop;
    const subs: SubLayout[] = cat.subcategories.map((sub, sIdx) => {
      const sHeight = clampedSubHeights[subFlatIdx++] * subScale;
      const sTop = curSubY;
      const sBot = curSubY + sHeight;
      curSubY = sBot + (sIdx < cat.subcategories.length - 1 ? subGap : 0);

      const subShareInCat = (sub.count / cat.count) * cHeight;
      const cSubTop = curCatLeftY;
      const cSubBot = curCatLeftY + subShareInCat;
      curCatLeftY = cSubBot;

      const subPct = Math.round((sub.count / totalCount) * 100);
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

  const [chartRef, scale] = useChartScale(W, H);

  // Names go top to bottom, and one that would overlap the last one shown is left out.
  const named = new Set<string>();
  let lastNameY = -Infinity;
  for (const cat of catLayouts) {
    const midY = (cat.yTop + cat.yBot) / 2;
    if (midY - lastNameY >= 14 / scale) {
      named.add(cat.category);
      lastNameY = midY;
    }
  }
  const nameBeside = (label: string, y: number) => (
    <text
      x={x0 - 8}
      y={y}
      textAnchor="end"
      dominantBaseline="central"
      fontSize={11 / scale}
      className="cursor-pointer fill-chart-ink"
    >
      {shortLabel(label)}
    </text>
  );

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
    const subsCount = selectedCatData.subcategories.length;
    const drillGap = subsCount > 1 ? Math.min(12, Math.max(4, Math.floor(80 / subsCount))) : 0;
    const availDrillH = H - padY * 2 - drillGap * Math.max(0, subsCount - 1);
    const drillMinH = 10;
    const rawHeights = selectedCatData.subcategories.map((s) => (s.count / selectedCatData.count) * availDrillH);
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

      const leftShareH = (sub.count / selectedCatData.count) * rootH;
      const cTop = curLeftY;
      const cBot = curLeftY + leftShareH;
      curLeftY = cBot;

      const subPct = Math.round((sub.count / selectedCatData.count) * 100);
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

  const inspected = activeSubObj
    ? {
        name: `${activeSubObj.cat.label} › ${activeSubObj.sub.label}`,
        ...activeSubObj.sub,
      }
    : activeCatObj
      ? { ...activeCatObj, name: activeCatObj.label }
      : null;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <TileHeader>
        {/* Two lines at most, so the chart never moves under the pointer. */}
        <div className="h-8 min-w-0 overflow-hidden text-right text-xs leading-4 text-muted">
          {inspected ? (
            <>
              <p className="flex items-center justify-end gap-1.5 text-ink">
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: inspected.color }}
                />
                <span className="truncate font-semibold">{inspected.name}</span>
              </p>
              <p className="tabular truncate">
                {inspected.count} {inspected.count === 1 ? "item" : "items"} ·{" "}
                <span className="font-semibold text-accent">{formatMoney(inspected.value, currency)}</span>{" "}
                ({inspected.pct}%)
              </p>
            </>
          ) : drilledLayout ? (
            <p className="line-clamp-2">
              Click <span className="font-medium text-ink">{drilledLayout.label}</span> to view all or a subcategory to filter
            </p>
          ) : (
            <p className="line-clamp-2">Hover to inspect · Click a category to drill down or a subcategory to filter</p>
          )}
        </div>
      </TileHeader>

      {drilledLayout && (
        <button
          type="button"
          onClick={handleResetDrill}
          className="mb-2 inline-flex shrink-0 items-center gap-1 self-start rounded-md border border-line bg-paper px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent transition-colors"
        >
          <IconArrowLeft aria-hidden="true" />
          All categories
        </button>
      )}

      {/* Responsive Sankey SVG */}
      <div ref={chartRef} className="relative flex-1 min-h-0 w-full">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-full select-none overflow-visible lg:absolute lg:inset-0"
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
                    style={{
                      fillOpacity: isActive
                        ? "var(--flow-ribbon-active-opacity)"
                        : isDimmed
                        ? "var(--flow-ribbon-dim-opacity)"
                        : "var(--flow-ribbon-opacity)",
                      strokeOpacity: isActive
                        ? "var(--flow-ribbon-active-opacity)"
                        : isDimmed
                        ? "var(--flow-ribbon-dim-opacity)"
                        : "var(--flow-ribbon-stroke-opacity)",
                    }}
                    stroke={sub.color}
                    strokeWidth="1"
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
                aria-label={`${drilledLayout.label}: ${drilledLayout.count} ${drilledLayout.count === 1 ? "item" : "items"}, ${formatMoney(drilledLayout.value, currency)} (100%)`}
                onClick={() => router.push(drilledLayout.href)}
                onMouseEnter={() => {
                  setHoveredCat(drilledLayout.category);
                  setHoveredSub(null);
                }}
              >
                <rect x={0} y={rootYTop} width={x0 + leftBarW} height={rootH} fill="transparent" />
                <rect
                  x={x0}
                  y={rootYTop}
                  width={leftBarW}
                  height={rootH}
                  rx={3}
                  fill={drilledLayout.color}
                  fillOpacity={0.96}
                  className="stroke-card"
                  strokeWidth="1"
                />
                {nameBeside(drilledLayout.label, rootYTop + rootH / 2)}
              </g>

              {/* Right Node Bars: Subcategories */}
              {drilledLayout.subs.map((sub) => {
                const h = sub.yBot - sub.yTop;
                const isSubActive = hoveredSub === sub.key;
                const isCatActive = hoveredSub === null && hoveredCat === drilledLayout.category;
                const isActive = isSubActive || isCatActive;
                const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;

                return (
                  <g
                    key={`drill-sub-${sub.key}`}
                    aria-label={`${sub.label}: ${sub.count} ${sub.count === 1 ? "item" : "items"}, ${formatMoney(sub.value, currency)} (${sub.pct}%)`}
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
                      fillOpacity={isDimmed ? 0.45 : 0.96}
                      className="stroke-card transition-opacity duration-150"
                      strokeWidth="1"
                    />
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
                      style={{
                        fillOpacity: isActive
                          ? "var(--flow-ribbon-active-opacity)"
                          : isDimmed
                          ? "var(--flow-ribbon-dim-opacity)"
                          : "var(--flow-ribbon-opacity)",
                        strokeOpacity: isActive
                          ? "var(--flow-ribbon-active-opacity)"
                          : isDimmed
                          ? "var(--flow-ribbon-dim-opacity)"
                          : "var(--flow-ribbon-stroke-opacity)",
                      }}
                      stroke={sub.color}
                      strokeWidth="1"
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
                    aria-label={`${cat.label}: ${cat.count} ${cat.count === 1 ? "item" : "items"}, ${formatMoney(cat.value, currency)} (${cat.pct}%)`}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setHoveredCat(cat.category);
                      setHoveredSub(null);
                    }}
                    onClick={() => handleDrillCategory(cat.category, midY)}
                  >
                    <rect x={0} y={cat.yTop} width={x0 + leftBarW} height={h} fill="transparent" />
                    <rect
                      x={x0}
                      y={cat.yTop}
                      width={leftBarW}
                      height={h}
                      rx={2}
                      fill={cat.color}
                      fillOpacity={isDimmed ? 0.45 : 0.96}
                      className="stroke-card transition-opacity duration-200"
                      strokeWidth="1"
                    />
                    {named.has(cat.category) && nameBeside(cat.label, midY)}
                  </g>
                );
              })}

              {/* Right Column: Subcategory Node Bars & Labels */}
              {catLayouts.map((cat) =>
                cat.subs.map((sub) => {
                  const h = sub.yBot - sub.yTop;
                  const isSubActive = hoveredSub === sub.key;
                  const isCatOnlyActive = hoveredSub === null && hoveredCat === cat.category;
                  const isActive = isSubActive || isCatOnlyActive;
                  const isDimmed = (hoveredCat !== null || hoveredSub !== null) && !isActive;

                  return (
                    <g
                      key={`sub-node-${sub.key}`}
                      aria-label={`${sub.label}: ${sub.count} ${sub.count === 1 ? "item" : "items"}, ${formatMoney(sub.value, currency)} (${sub.pct}%)`}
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
                        fillOpacity={isDimmed ? 0.45 : 0.96}
                        className="stroke-card transition-opacity duration-200"
                        strokeWidth="1"
                      />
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


/** Where space is short: proportional horizontal bars with tap-to-drill into subcategories. */
function CategoryBars({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const { totalCount, totalValue, categories } = hierarchy;
  const [mode, setMode] = useState<Metric>("count");
  const [selected, setSelected] = useState<string | null>(null);
  const router = useRouter();

  const byValue = mode === "value" && totalValue > 0;
  const metric = (n: { count: number; value: number }) => (byValue ? n.value : n.count);
  const fmt = (n: { count: number; value: number }) =>
    byValue ? formatMoney(n.value, currency) : `${n.count} ${n.count === 1 ? "item" : "items"}`;
  const cat = selected ? categories.find((c) => c.category === selected) ?? null : null;
  const rows = (
    cat
      ? cat.subcategories.map((s) => ({ key: s.subcategory || "none", label: s.subcategory || "No subcategory", n: s }))
      : categories.map((c) => ({ key: c.category, label: formatCategory(c.category), n: c }))
  ).sort((a, b) => metric(b.n) - metric(a.n) || b.n.count - a.n.count);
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
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-ink font-medium truncate">
              {cat ? formatCategory(cat.category) : "All items"} · {fmt(parent)}
            </span>
            {cat && (
              <Link href={`/items?category=${encodeURIComponent(cat.category)}`} className="shrink-0 text-xs font-medium text-accent">
                View items
              </Link>
            )}
          </div>
        </div>
        <MetricToggle value={mode} onChange={setMode} label="Metric" />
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
                  className="block min-h-[44px] w-full text-left"
                  onClick={() => router.push(`/items?category=${encodeURIComponent(cat.category)}${r.key === "none" ? "" : `&subcategory=${encodeURIComponent(r.key)}`}`)}
                >
                  {inner}
                </button>
              ) : (
                <button type="button" className="block min-h-[44px] w-full text-left" onClick={() => setSelected(r.key)}>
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
  const { totalCount, categories } = props.hierarchy;
  if (totalCount === 0 || categories.length === 0) {
    return (
      <>
        <TileHeader />
        <div className="flex h-28 items-center justify-center text-sm text-muted">No items tracked yet.</div>
      </>
    );
  }
  // The view depends on the space in the tile, not on the screen alone.
  return (
    <div className="flex min-h-0 flex-1 flex-col [container-type:inline-size]">
      <div className="flex min-h-0 flex-1 flex-col sm:[@container(min-width:420px)]:hidden">
        <TileHeader />
        <div className="min-h-0 overflow-y-auto">
          <CategoryBars {...props} />
        </div>
      </div>
      <div className="hidden min-h-0 flex-1 flex-col sm:[@container(min-width:420px)]:flex">
        <CategorySankey {...props} />
      </div>
    </div>
  );
}
