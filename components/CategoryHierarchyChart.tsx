"use client";

import { useState } from "react";
import Link from "next/link";
import { formatCategory, formatMoney, getCategoryStyle } from "@/lib/format";
import type { CategoryHierarchy } from "@/lib/stats";

interface CategoryHierarchyChartProps {
  hierarchy: CategoryHierarchy;
  currency: string;
}

function itemCountLabel(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

/**
 * Interactive 3-level hierarchical tree chart:
 * All Items -> Categories -> Subcategories, showing item count and value ($) on every node.
 */
export function CategoryHierarchyChart({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const { totalCount, totalValue, categories } = hierarchy;

  // Start with all categories expanded so the full hierarchy is immediately visible.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);

  if (totalCount === 0 || categories.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-sm text-muted">
        No items tracked yet.
      </div>
    );
  }

  const allCollapsed = collapsed.size === categories.length;
  const toggleCategory = (cat: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleAll = () => {
    if (allCollapsed) {
      setCollapsed(new Set());
    } else {
      setCollapsed(new Set(categories.map((c) => c.category)));
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {categories.length} {categories.length === 1 ? "category" : "categories"} ·{" "}
          {categories.reduce((sum, c) => sum + c.subcategories.length, 0)} subcategories
        </span>
        <button
          type="button"
          onClick={toggleAll}
          className="rounded-md border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink-soft hover:bg-wash hover:text-ink transition-colors"
        >
          {allCollapsed ? "Expand all" : "Collapse all"}
        </button>
      </div>

      {/* Desktop / Tablet: 3-column horizontal node tree with crisp connector lines */}
      <div className="hidden md:block overflow-x-auto pb-1">
        <div className="flex items-center min-w-[680px]">
          {/* Level 0: Root node ("All Items") */}
          <div className="shrink-0 flex items-center">
            <Link
              href="/items"
              className={`group block w-44 rounded-xl border p-3.5 shadow-card transition-all ${
                hoveredCat !== null
                  ? "border-accent/50 bg-accent-soft/20"
                  : "border-line-strong bg-paper hover:border-accent/60 hover:bg-wash/60"
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Root
              </div>
              <div className="mt-0.5 font-semibold text-sm text-ink group-hover:text-accent transition-colors">
                All items
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-line-soft pt-2">
                <span className="tabular text-xs font-medium text-ink-soft">
                  {itemCountLabel(totalCount)}
                </span>
                <span className="tabular text-xs font-semibold text-accent">
                  {formatMoney(totalValue, currency)}
                </span>
              </div>
            </Link>
            {/* Stem from Root to Categories spine */}
            <div className="h-px w-6 bg-line-strong shrink-0" />
          </div>

          {/* Level 1 & 2: Categories -> Subcategories */}
          <div className="flex flex-col flex-1">
            {categories.map((cat, catIdx) => {
              const isFirstCat = catIdx === 0;
              const isLastCat = catIdx === categories.length - 1;
              const isExpanded = !collapsed.has(cat.category);
              const isCatHovered = hoveredCat === cat.category;
              const catShare =
                totalValue > 0
                  ? Math.round((cat.value / totalValue) * 100)
                  : Math.round((cat.count / totalCount) * 100);

              return (
                <div key={cat.category} className="flex items-stretch">
                  {/* Connector from root spine to category node */}
                  <div className="relative w-6 shrink-0">
                    {!isFirstCat && (
                      <div className="absolute left-0 top-0 bottom-1/2 border-l border-line-strong" />
                    )}
                    {!isLastCat && (
                      <div className="absolute left-0 top-1/2 bottom-0 border-l border-line-strong" />
                    )}
                    <div
                      className={`absolute left-0 right-0 top-1/2 border-t transition-colors ${
                        isCatHovered ? "border-accent" : "border-line-strong"
                      }`}
                    />
                  </div>

                  {/* Category row: Category node + Subcategories */}
                  <div className="flex items-center py-1.5 flex-1 min-w-0">
                    {/* Level 1: Category Node */}
                    <div
                      onMouseEnter={() => setHoveredCat(cat.category)}
                      onMouseLeave={() => {
                        setHoveredCat(null);
                        setHoveredSub(null);
                      }}
                      className={`w-56 shrink-0 rounded-xl border p-3 transition-all ${
                        isCatHovered
                          ? "border-accent/60 bg-accent-soft/25 shadow-card"
                          : "border-line bg-card hover:border-line-strong"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/items?category=${encodeURIComponent(cat.category)}`}
                          className="min-w-0 flex items-center gap-1.5 group/link"
                          title={`View ${formatCategory(cat.category)} items`}
                        >
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium truncate ${getCategoryStyle(
                              cat.category
                            )}`}
                          >
                            {formatCategory(cat.category)}
                          </span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleCategory(cat.category)}
                          className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-wash hover:text-ink transition-colors"
                          aria-expanded={isExpanded}
                          title={isExpanded ? "Collapse subcategories" : "Expand subcategories"}
                        >
                          {isExpanded ? "−" : `+ ${cat.subcategories.length}`}
                        </button>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
                        <span className="tabular font-medium text-ink">
                          {itemCountLabel(cat.count)}
                        </span>
                        <span className="tabular font-semibold text-accent">
                          {formatMoney(cat.value, currency)}
                        </span>
                      </div>
                      {/* Subtle share bar */}
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-wash">
                        <div
                          className="h-full rounded-full bg-accent-mark/70 transition-all"
                          style={{ width: `${Math.max(4, catShare)}%` }}
                        />
                      </div>
                    </div>

                    {/* Level 2: Subcategory Nodes */}
                    {isExpanded && cat.subcategories.length > 0 && (
                      <>
                        {/* Stem from Category node to Subcategory spine */}
                        <div
                          className={`h-px w-5 shrink-0 transition-colors ${
                            isCatHovered ? "bg-accent" : "bg-line-strong"
                          }`}
                        />
                        <div className="flex flex-col flex-1 min-w-0">
                          {cat.subcategories.map((sub, subIdx) => {
                            const isFirstSub = subIdx === 0;
                            const isLastSub = subIdx === cat.subcategories.length - 1;
                            const subKey = `${cat.category}::${sub.subcategory}`;
                            const isSubHovered = hoveredSub === subKey;
                            const subLabel = sub.subcategory || "No subcategory";
                            const href = sub.subcategory
                              ? `/items?category=${encodeURIComponent(
                                  cat.category
                                )}&subcategory=${encodeURIComponent(sub.subcategory)}`
                              : `/items?category=${encodeURIComponent(cat.category)}`;

                            return (
                              <div key={subKey} className="flex items-stretch">
                                {/* Connector from category stem to subcategory node */}
                                <div className="relative w-5 shrink-0">
                                  {!isFirstSub && (
                                    <div className="absolute left-0 top-0 bottom-1/2 border-l border-line-strong" />
                                  )}
                                  {!isLastSub && (
                                    <div className="absolute left-0 top-1/2 bottom-0 border-l border-line-strong" />
                                  )}
                                  <div
                                    className={`absolute left-0 right-0 top-1/2 border-t transition-colors ${
                                      isSubHovered ? "border-accent" : "border-line-strong"
                                    }`}
                                  />
                                </div>

                                <div className="py-1 flex-1 min-w-0">
                                  <Link
                                    href={href}
                                    onMouseEnter={() => {
                                      setHoveredCat(cat.category);
                                      setHoveredSub(subKey);
                                    }}
                                    onMouseLeave={() => {
                                      setHoveredCat(null);
                                      setHoveredSub(null);
                                    }}
                                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition-all ${
                                      isSubHovered
                                        ? "border-accent/60 bg-accent-soft/25"
                                        : "border-line-soft bg-paper/50 hover:border-line-strong hover:bg-wash/60"
                                    }`}
                                    title={`View ${formatCategory(cat.category)} › ${subLabel}`}
                                  >
                                    <span
                                      className={`truncate font-medium ${
                                        sub.subcategory ? "text-ink" : "text-muted italic"
                                      }`}
                                    >
                                      {subLabel}
                                    </span>
                                    <span className="shrink-0 flex items-center gap-2.5 tabular">
                                      <span className="text-muted">{itemCountLabel(sub.count)}</span>
                                      <span className="font-semibold text-ink">
                                        {formatMoney(sub.value, currency)}
                                      </span>
                                    </span>
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile: Clean indented vertical tree */}
      <div className="md:hidden space-y-2.5">
        <Link
          href="/items"
          className="flex items-center justify-between rounded-xl border border-line-strong bg-paper px-3.5 py-2.5"
        >
          <span className="text-sm font-semibold text-ink">All items</span>
          <span className="tabular text-xs flex items-center gap-2.5">
            <span className="text-muted">{itemCountLabel(totalCount)}</span>
            <span className="font-semibold text-accent">{formatMoney(totalValue, currency)}</span>
          </span>
        </Link>

        <div className="ml-3 border-l-2 border-line pl-3 space-y-2.5">
          {categories.map((cat) => {
            const isExpanded = !collapsed.has(cat.category);
            return (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.category)}
                      className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted bg-wash hover:text-ink"
                      aria-expanded={isExpanded}
                    >
                      {isExpanded ? "−" : "+"}
                    </button>
                    <Link
                      href={`/items?category=${encodeURIComponent(cat.category)}`}
                      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium truncate ${getCategoryStyle(
                        cat.category
                      )}`}
                    >
                      {formatCategory(cat.category)}
                    </Link>
                  </div>
                  <div className="shrink-0 tabular text-xs flex items-center gap-2">
                    <span className="text-muted">{cat.count}</span>
                    <span className="font-semibold text-accent">
                      {formatMoney(cat.value, currency)}
                    </span>
                  </div>
                </div>

                {isExpanded && cat.subcategories.length > 0 && (
                  <div className="ml-3 border-l border-line-soft pl-3 space-y-1">
                    {cat.subcategories.map((sub) => {
                      const subLabel = sub.subcategory || "No subcategory";
                      const href = sub.subcategory
                        ? `/items?category=${encodeURIComponent(
                            cat.category
                          )}&subcategory=${encodeURIComponent(sub.subcategory)}`
                        : `/items?category=${encodeURIComponent(cat.category)}`;
                      return (
                        <Link
                          key={`${cat.category}::${sub.subcategory}`}
                          href={href}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line-soft bg-paper/50 px-2.5 py-1.5 text-xs"
                        >
                          <span
                            className={`truncate ${
                              sub.subcategory ? "text-ink font-medium" : "text-muted italic"
                            }`}
                          >
                            {subLabel}
                          </span>
                          <span className="shrink-0 tabular flex items-center gap-2">
                            <span className="text-muted">{sub.count}</span>
                            <span className="font-semibold text-ink">
                              {formatMoney(sub.value, currency)}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
