"use client";

import { useState } from "react";
import Link from "next/link";
import { formatCategory, formatMoney, getCategoryStyle } from "@/lib/format";
import type { CategoryHierarchy } from "@/lib/stats";

interface CategoryHierarchyChartProps {
  hierarchy: CategoryHierarchy;
  currency: string;
}

/**
 * Compact 3-level hierarchical view:
 * All items -> Categories -> Subcategories, with item count and value ($) on every node.
 */
export function CategoryHierarchyChart({ hierarchy, currency }: CategoryHierarchyChartProps) {
  const { totalCount, totalValue, categories } = hierarchy;

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);

  if (totalCount === 0 || categories.length === 0) {
    return (
      <div className="flex h-20 items-center justify-center text-sm text-muted">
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
    <div className="space-y-2.5">
      {/* Compact top bar: Root node + summary + expand/collapse */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/items"
          className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
            hoveredCat !== null
              ? "border-accent/50 bg-accent-soft/20"
              : "border-line-strong bg-paper hover:border-accent/60 hover:bg-wash/60"
          }`}
        >
          <span className="font-semibold text-ink">All items</span>
          <span className="text-line-strong">·</span>
          <span className="tabular font-medium text-ink-soft">{totalCount}</span>
          <span className="tabular font-semibold text-accent">
            {formatMoney(totalValue, currency)}
          </span>
        </Link>

        <div className="flex items-center gap-2.5 text-[11px] text-muted">
          <span>
            {categories.length} {categories.length === 1 ? "cat" : "cats"} ·{" "}
            {categories.reduce((sum, c) => sum + c.subcategories.length, 0)} sub
          </span>
          <button
            type="button"
            onClick={toggleAll}
            className="rounded border border-line bg-paper px-2 py-0.5 text-[11px] font-medium text-ink-soft hover:bg-wash hover:text-ink transition-colors"
          >
            {allCollapsed ? "Expand all" : "Collapse all"}
          </button>
        </div>
      </div>

      {/* Hierarchical tree: Root spine -> Category rows -> Wrapping subcategory nodes */}
      <div className="ml-3 flex flex-col">
        {categories.map((cat, catIdx) => {
          const isFirstCat = catIdx === 0;
          const isLastCat = catIdx === categories.length - 1;
          const isExpanded = !collapsed.has(cat.category);
          const isCatHovered = hoveredCat === cat.category;

          return (
            <div key={cat.category} className="flex items-stretch">
              {/* Vertical tree spine + horizontal branch */}
              <div className="relative w-4 shrink-0">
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

              {/* Category node + horizontal branch to compact subcategory pills */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-1 flex-1 min-w-0">
                {/* Category Node */}
                <div
                  onMouseEnter={() => setHoveredCat(cat.category)}
                  onMouseLeave={() => {
                    setHoveredCat(null);
                    setHoveredSub(null);
                  }}
                  className={`inline-flex items-center justify-between gap-3 sm:min-w-[240px] shrink-0 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    isCatHovered
                      ? "border-accent/60 bg-accent-soft/25"
                      : "border-line bg-card hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.category)}
                      className="shrink-0 rounded px-1 text-[11px] font-medium text-muted hover:bg-wash hover:text-ink"
                      aria-expanded={isExpanded}
                      title={isExpanded ? "Collapse subcategories" : "Expand subcategories"}
                    >
                      {isExpanded ? "−" : "+"}
                    </button>
                    <Link
                      href={`/items?category=${encodeURIComponent(cat.category)}`}
                      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${getCategoryStyle(
                        cat.category
                      )}`}
                      title={`View ${formatCategory(cat.category)} items`}
                    >
                      {formatCategory(cat.category)}
                    </Link>
                  </div>
                  <div className="shrink-0 tabular flex items-center gap-1.5">
                    <span className="text-ink-soft font-medium">{cat.count}</span>
                    <span className="font-semibold text-accent">
                      {formatMoney(cat.value, currency)}
                    </span>
                  </div>
                </div>

                {/* Subcategory Nodes */}
                {isExpanded && cat.subcategories.length > 0 && (
                  <div className="flex items-center flex-1 min-w-0">
                    <div
                      className={`hidden sm:block h-px w-3 shrink-0 transition-colors ${
                        isCatHovered ? "bg-accent" : "bg-line-strong"
                      }`}
                    />
                    <div className="ml-3 sm:ml-0 border-l sm:border-l-0 border-line pl-2.5 sm:pl-0 flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                      {cat.subcategories.map((sub) => {
                        const subKey = `${cat.category}::${sub.subcategory}`;
                        const isSubHovered = hoveredSub === subKey;
                        const subLabel = sub.subcategory || "No subcategory";
                        const href = sub.subcategory
                          ? `/items?category=${encodeURIComponent(
                              cat.category
                            )}&subcategory=${encodeURIComponent(sub.subcategory)}`
                          : `/items?category=${encodeURIComponent(cat.category)}`;

                        return (
                          <Link
                            key={subKey}
                            href={href}
                            onMouseEnter={() => {
                              setHoveredCat(cat.category);
                              setHoveredSub(subKey);
                            }}
                            onMouseLeave={() => {
                              setHoveredCat(null);
                              setHoveredSub(null);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                              isSubHovered
                                ? "border-accent/60 bg-accent-soft/25"
                                : "border-line-soft bg-paper/60 hover:border-line-strong hover:bg-wash/60"
                            }`}
                            title={`View ${formatCategory(cat.category)} › ${subLabel}`}
                          >
                            <span
                              className={`truncate max-w-[140px] ${
                                sub.subcategory ? "font-medium text-ink" : "text-muted italic"
                              }`}
                            >
                              {subLabel}
                            </span>
                            <span className="tabular text-muted">{sub.count}</span>
                            <span className="tabular font-semibold text-ink">
                              {formatMoney(sub.value, currency)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
