import { getUserById, listDisposals, listItems } from "./db.ts";
import type { Item, Disposal } from "./db/types.ts";
import { TERMINAL_STATUSES, isActiveOwnedItem } from "./domain.ts";
import { currentQuarterIn, daysSinceDateIn, quarterToOrder, orderToQuarter, todayIn } from "./dates.ts";

export interface Stats {
  totalItems: number;
  ownedItems: number;
  soldItems: number;
  donatedItems: number;
  disposedItems: number;
  /** Items that left the inventory without a recorded outcome. */
  closedItems: number;
  /** Sum of the values we actually know. Items with an unknown value are excluded. */
  totalValueOwned: number;
  /** Sum of the prices we actually know. Items with an unknown price are excluded. */
  totalSpent: number;
  lifetimeSalesEarnings: number;
  lifetimeDonationValue: number;
  itemsDisposed: number;
  declutterRate: number;
  averageOwnedValue: number;
  /** How many owned items have no recorded value — the totals above are partial. */
  ownedWithoutValue: number;
  /** How many items have no recorded purchase price. */
  itemsWithoutPrice: number;
  /** How many disposals have no recorded amount (gifted away, or never written down). */
  disposalsWithoutAmount: number;
  /** Sales with no recorded proceeds. The earnings total covers only the rest. */
  soldWithoutAmount: number;
  byCategory: { category: string; count: number; value: number }[];
  earningsByMonth: { month: string; amount: number }[];
  disposalBreakdown: { disposition: string; count: number; amount: number }[];
  topCategories: { category: string; count: number }[];
  neverUsed: number;
  idleOver90Days: number;
  currentQuarter: string;
  currentQuarterNet: number;
  currentQuarterAcquired: number;
  currentQuarterOffloaded: number;
  possessionsOverTime: { quarter: string; count: number }[];
  quarterlyChange: {
    quarter: string;
    itemsCount: number;
    itemsChangePct: number;
    totalValue: number;
    valueChangePct: number;
  }[];
}

function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function computeStats(
  items: Item[],
  disposals: Disposal[],
  tz: string = "UTC",
  now: Date = new Date()
): Stats {
  const owned = items.filter(isActiveOwnedItem);
  const sold = items.filter((i) => i.status === "sold");
  const donated = items.filter((i) => i.status === "donated");
  const disposed = items.filter((i) => i.status === "disposed");
  const closed = items.filter((i) => i.status === "closed");

  // Only known amounts count towards a total. An unknown value is not $0 —
  // folding it in would quietly understate what the inventory is worth.
  const totalValueOwned = owned.reduce((sum, i) => sum + (i.currentValue ?? 0), 0);
  const totalSpent = items.reduce((sum, i) => sum + (i.purchasePrice ?? 0), 0);
  const ownedWithoutValue = owned.filter((i) => i.currentValue === null).length;
  const itemsWithoutPrice = items.filter((i) => i.purchasePrice === null).length;

  const lifetimeSalesEarnings = disposals
    .filter((d) => d.disposition === "sold")
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
  const lifetimeDonationValue = disposals
    .filter((d) => d.disposition === "donated")
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
  const disposalsWithoutAmount = disposals.filter((d) => d.amount === null).length;
  const soldWithoutAmount = disposals.filter(
    (d) => d.disposition === "sold" && d.amount === null
  ).length;

  // Only items that actually left count as decluttered. Purgatory items are
  // still in the house, so they are not "gone" yet.
  const offloadedCount = sold.length + donated.length + disposed.length + closed.length;
  const declutterRate = items.length === 0 ? 0 : Math.round((offloadedCount / items.length) * 100);

  // Categories
  const catMap = new Map<string, { count: number; value: number }>();
  for (const item of owned) {
    const key = item.category || "uncategorized";
    const entry = catMap.get(key) ?? { count: 0, value: 0 };
    entry.count += 1;
    entry.value += item.currentValue ?? 0;
    catMap.set(key, entry);
  }
  const byCategory = [...catMap.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.value - a.value || b.count - a.count);

  // Earnings by month, last 12 months
  const monthKeys: string[] = [];
  const [thisYear, thisMonth] = todayIn(tz, now).split("-").map(Number);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(thisYear, thisMonth - 1 - i, 1);
    monthKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const earnMap = new Map<string, number>();
  for (const key of monthKeys) earnMap.set(key, 0);
  for (const d of disposals) {
    if (d.disposition !== "sold") continue;
    const key = monthKey(d.disposedAt);
    if (earnMap.has(key)) earnMap.set(key, (earnMap.get(key) ?? 0) + (d.amount ?? 0));
  }
  const earningsByMonth = monthKeys.map((month) => ({ month, amount: earnMap.get(month) ?? 0 }));

  // Net items & possessions over time
  const curQuarter = currentQuarterIn(tz, now);
  const curOrder = quarterToOrder(curQuarter)!;

  const dispMap = new Map<number, string>();
  for (const d of disposals) {
    if (!dispMap.has(d.itemId)) {
      dispMap.set(d.itemId, d.disposedAt);
    }
  }

  const TERMINAL_SET = new Set<string>(TERMINAL_STATUSES);

  const timeline = items.map((item) => {
    // An item acquired "in the future" is still owned now: clamp to this quarter.
    const rawAcq = quarterToOrder(item.purchaseDate);
    const acqOrder = rawAcq === null ? null : Math.min(rawAcq, curOrder);
    let offloadOrder: number | null = null;
    if (TERMINAL_SET.has(item.status)) {
      const dispDate = dispMap.get(item.id);
      // A terminal item with no recorded date is treated as gone as of now.
      offloadOrder =
        quarterToOrder(item.offloadedDate) ?? (dispDate ? quarterToOrder(dispDate) : null) ?? curOrder;
    }
    // Items in purgatory leave the "possessions" count from the quarter they
    // entered purgatory, so the latest quarter equals the Owned figure.
    let purgatoryOrder: number | null = null;
    if (item.status === "purgatory") {
      purgatoryOrder = quarterToOrder(item.purgatoryDate) ?? curOrder;
      purgatoryOrder = Math.min(purgatoryOrder, curOrder);
    }
    // Unknown value is not fabricated: it counts as 0, like totalValueOwned.
    const val = item.currentValue ?? 0;
    return { acqOrder, offloadOrder, purgatoryOrder, val };
  });

  let currentQuarterAcquired = 0;
  let currentQuarterOffloaded = 0;
  for (const t of timeline) {
    if (t.acqOrder === curOrder) {
      currentQuarterAcquired++;
    }
    if (t.offloadOrder === curOrder) {
      currentQuarterOffloaded++;
    }
  }
  const currentQuarterNet = currentQuarterAcquired - currentQuarterOffloaded;

  const possessionsOverTime: { quarter: string; count: number }[] = [];
  const rawQuarterSeries: { quarter: string; count: number; value: number }[] = [];
  for (let i = 7; i >= 0; i--) {
    const ord = curOrder - i;
    const quarterLabel = orderToQuarter(ord);
    const active = timeline.filter((t) => {
      if (t.acqOrder !== null && t.acqOrder > ord) return false;
      if (t.offloadOrder !== null) {
        const effectiveOffload = Math.min(t.offloadOrder, curOrder);
        if (effectiveOffload <= ord) return false;
      }
      if (t.purgatoryOrder !== null && t.purgatoryOrder <= ord) return false;
      return true;
    });
    const count = active.length;
    const value = active.reduce((acc, cur) => acc + cur.val, 0);
    possessionsOverTime.push({ quarter: quarterLabel, count });
    rawQuarterSeries.push({ quarter: quarterLabel, count, value });
  }

  const quarterlyChange = rawQuarterSeries.map((curr, idx) => {
    if (idx === 0) {
      return {
        quarter: curr.quarter,
        itemsCount: curr.count,
        itemsChangePct: 0,
        totalValue: curr.value,
        valueChangePct: 0,
      };
    }
    const prev = rawQuarterSeries[idx - 1];
    const itemsChangePct =
      prev.count === 0
        ? curr.count > 0 ? 100 : 0
        : Math.round(((curr.count - prev.count) / prev.count) * 1000) / 10;
    const valueChangePct =
      prev.value === 0
        ? curr.value > 0 ? 100 : 0
        : Math.round(((curr.value - prev.value) / prev.value) * 1000) / 10;
    return {
      quarter: curr.quarter,
      itemsCount: curr.count,
      itemsChangePct,
      totalValue: curr.value,
      valueChangePct,
    };
  });

  const breakdownMap = new Map<string, { count: number; amount: number }>();
  for (const d of disposals) {
    const entry = breakdownMap.get(d.disposition) ?? { count: 0, amount: 0 };
    entry.count += 1;
    entry.amount += d.amount ?? 0;
    breakdownMap.set(d.disposition, entry);
  }
  const disposalBreakdown = ["sold", "donated", "disposed", "closed"].map((disposition) => ({
    disposition,
    count: breakdownMap.get(disposition)?.count ?? 0,
    amount: breakdownMap.get(disposition)?.amount ?? 0,
  }));

  const allCatCounts = new Map<string, number>();
  for (const item of owned) {
    const key = item.category || "uncategorized";
    allCatCounts.set(key, (allCatCounts.get(key) ?? 0) + 1);
  }
  const topCategories = [...allCatCounts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    .slice(0, 8);

  const neverUsed = owned.filter((i) => !i.lastUsedAt).length;
  const idleOver90Days = owned.filter((i) => {
    const ref = i.lastUsedAt ?? i.purchaseDate;
    if (!ref) return false;
    // Calendar days, not elapsed milliseconds: an item last used on the
    // 90th day is idle once the 90 days are up, not a few hours early.
    const days = daysSinceDateIn(ref, tz, now);
    return days !== null && days > 90;
  }).length;

  return {
    totalItems: items.length,
    ownedItems: owned.length,
    soldItems: sold.length,
    soldWithoutAmount,
    donatedItems: donated.length,
    disposedItems: disposed.length,
    closedItems: closed.length,
    totalValueOwned,
    totalSpent,
    lifetimeSalesEarnings,
    lifetimeDonationValue,
    itemsDisposed: disposed.length,
    declutterRate,
    averageOwnedValue:
      owned.length - ownedWithoutValue === 0
        ? 0
        : totalValueOwned / (owned.length - ownedWithoutValue),
    ownedWithoutValue,
    itemsWithoutPrice,
    disposalsWithoutAmount,
    byCategory,
    earningsByMonth,
    disposalBreakdown,
    topCategories,
    neverUsed,
    idleOver90Days,
    currentQuarter: curQuarter,
    currentQuarterNet,
    currentQuarterAcquired,
    currentQuarterOffloaded,
    possessionsOverTime,
    quarterlyChange,
  };
}

export function getStats(ownerId: number): Stats {
  return computeStats(listItems(ownerId), listDisposals(ownerId), getUserById(ownerId)?.timezone);
}

export interface SubcategoryHierarchyNode {
  subcategory: string;
  count: number;
  value: number;
}

export interface CategoryHierarchyNode {
  category: string;
  count: number;
  value: number;
  subcategories: SubcategoryHierarchyNode[];
}

export interface CategoryHierarchy {
  totalCount: number;
  totalValue: number;
  categories: CategoryHierarchyNode[];
}

/**
 * Group all items into a 3-level hierarchy: All Items -> Category -> Subcategory,
 * tracking item count and total estimated value ($) at every node.
 */
export function buildCategoryHierarchy(items: Item[]): CategoryHierarchy {
  let totalCount = 0;
  let totalValue = 0;

  const catMap = new Map<
    string,
    {
      count: number;
      value: number;
      subs: Map<string, { count: number; value: number }>;
    }
  >();

  for (const item of items) {
    const catKey = item.category?.trim() || "uncategorized";
    const subKey = item.subcategory?.trim() || "";
    const val = item.currentValue ?? 0;

    totalCount += 1;
    totalValue += val;

    let catEntry = catMap.get(catKey);
    if (!catEntry) {
      catEntry = { count: 0, value: 0, subs: new Map() };
      catMap.set(catKey, catEntry);
    }
    catEntry.count += 1;
    catEntry.value += val;

    const subEntry = catEntry.subs.get(subKey) ?? { count: 0, value: 0 };
    subEntry.count += 1;
    subEntry.value += val;
    catEntry.subs.set(subKey, subEntry);
  }

  const categories: CategoryHierarchyNode[] = [...catMap.entries()]
    .map(([category, data]) => {
      const subcategories: SubcategoryHierarchyNode[] = [...data.subs.entries()]
        .map(([subcategory, subData]) => ({
          subcategory,
          count: subData.count,
          value: subData.value,
        }))
        .sort((a, b) => {
          // Keep empty/unspecified subcategory after named ones unless it's larger by value/count?
          // Sorting by value desc, then count desc, then name asc keeps the most significant nodes first.
          if (b.value !== a.value) return b.value - a.value;
          if (b.count !== a.count) return b.count - a.count;
          if (a.subcategory === "" && b.subcategory !== "") return 1;
          if (b.subcategory === "" && a.subcategory !== "") return -1;
          return a.subcategory.localeCompare(b.subcategory);
        });

      return {
        category,
        count: data.count,
        value: data.value,
        subcategories,
      };
    })
    .sort((a, b) => b.value - a.value || b.count - a.count || a.category.localeCompare(b.category));

  return {
    totalCount,
    totalValue,
    categories,
  };
}
