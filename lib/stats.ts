import { getUserById, listDisposals, listItems } from "./db.ts";
import type { Item, Disposal, WishlistItem } from "./db/types.ts";
import { TERMINAL_STATUSES, isActiveOwnedItem, isPurgatoryItem } from "./domain.ts";
export { quarterlySegmentTone, type QuarterlySegmentTone } from "./domain.ts";
import {
  addDaysToDate,
  currentQuarterIn,
  dayDiff,
  daysSinceDateIn,
  instantToDateIn,
  orderToQuarter,
  quarterToOrder,
  todayIn,
} from "./dates.ts";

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
  declutterRate: number;
  neverUsed: number;
  idleOver90Days: number;
  currentQuarter: string;
  quarterlyChange: {
    quarter: string;
    itemsCount: number;
    itemsChangePct: number;
    totalValue: number;
    valueChangePct: number;
  }[];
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
  const lifetimeSalesEarnings = disposals
    .filter((d) => d.disposition === "sold")
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
  // Only items that actually left count as decluttered. Purgatory items are
  // still in the house, so they are not "gone" yet.
  const offloadedCount = sold.length + donated.length + disposed.length + closed.length;
  const declutterRate = items.length === 0 ? 0 : Math.round((offloadedCount / items.length) * 100);

  // Possessions per quarter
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
    donatedItems: donated.length,
    disposedItems: disposed.length,
    closedItems: closed.length,
    totalValueOwned,
    totalSpent,
    lifetimeSalesEarnings,
    declutterRate,
    neverUsed,
    idleOver90Days,
    currentQuarter: curQuarter,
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

export interface WishlistTimelinePoint {
  date: string;
  daysFromNow: number;
  count: number;
  items: { id: number; name: string; price: number | null }[];
}

export interface EolTimelinePoint {
  quarter: string;
  quartersFromNow: number;
  count: number;
  items: { id: number; name: string; offloadedDate: string }[];
}

export interface DashboardTiles {
  /** Owned items with an Est. EOL: the 10 soonest, and how many there are, plus quarterly timeline buckets. */
  endOfLife: {
    total: number;
    currentQuarter: string;
    items: { id: number; name: string; currentValue: number | null; offloadedDate: string }[];
    timeline: EolTimelinePoint[];
  };
  /** `value` adds up the known prices. It is null when no price is known: that is not $0. */
  wishlist: {
    count: number;
    value: number | null;
    unpriced: number;
    today: string;
    timeline: WishlistTimelinePoint[];
  };
  /** The 3 items longest in Purgatory, and how many are there. */
  purgatory: { total: number; items: { id: number; name: string; days: number | null }[] };
}

export function computeDashboardTiles(
  items: Item[],
  wishlist: WishlistItem[],
  tz: string = "UTC",
  now: Date = new Date()
): DashboardTiles {
  // filter() copies, so sorting leaves the arrays passed in alone.
  const due = items
    .filter((i): i is Item & { offloadedDate: string } =>
      isActiveOwnedItem(i) && Boolean(i.offloadedDate && quarterToOrder(i.offloadedDate) !== null)
    )
    .sort(
      (a, b) =>
        a.offloadedDate.localeCompare(b.offloadedDate) || a.name.localeCompare(b.name) || a.id - b.id
    );

  const curQuarter = currentQuarterIn(tz, now);
  const curOrder = quarterToOrder(curQuarter)!;
  const eolBuckets = new Map<
    number,
    { quarter: string; items: { id: number; name: string; offloadedDate: string }[] }
  >();
  for (const item of due) {
    const ord = Math.max(quarterToOrder(item.offloadedDate)!, curOrder);
    const quartersFromNow = ord - curOrder;
    const quarter = orderToQuarter(ord);
    let bucket = eolBuckets.get(quartersFromNow);
    if (!bucket) {
      bucket = { quarter, items: [] };
      eolBuckets.set(quartersFromNow, bucket);
    }
    bucket.items.push({ id: item.id, name: item.name, offloadedDate: item.offloadedDate });
  }
  const eolTimeline: EolTimelinePoint[] = [...eolBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([quartersFromNow, bucket]) => ({
      quarter: bucket.quarter,
      quartersFromNow,
      count: bucket.items.length,
      items: bucket.items,
    }));

  const today = todayIn(tz, now);
  const wishBuckets = new Map<
    number,
    { date: string; items: { id: number; name: string; price: number | null }[] }
  >();
  for (const w of wishlist) {
    const start = instantToDateIn(w.createdAt, tz);
    const rawEnd = addDaysToDate(start, Math.max(0, w.cooldownDays)) ?? today;
    const days = Math.max(0, dayDiff(rawEnd, today) ?? 0);
    const date = days === 0 ? today : rawEnd;
    let bucket = wishBuckets.get(days);
    if (!bucket) {
      bucket = { date, items: [] };
      wishBuckets.set(days, bucket);
    }
    bucket.items.push({ id: w.id, name: w.name, price: w.price });
  }
  const wishlistTimeline: WishlistTimelinePoint[] = [...wishBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([days, bucket]) => ({
      date: bucket.date,
      daysFromNow: days,
      count: bucket.items.length,
      items: bucket.items.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    }));

  const prices = wishlist.map((w) => w.price).filter((price): price is number => price !== null);
  const staged = items.filter(isPurgatoryItem).sort((a, b) => {
    const [x, y] = [a.purgatoryDate ?? null, b.purgatoryDate ?? null];
    if (x === y) return a.id - b.id;
    if (x === null) return 1;
    if (y === null) return -1;
    return x.localeCompare(y) || a.id - b.id;
  });

  return {
    endOfLife: {
      total: due.length,
      currentQuarter: curQuarter,
      items: due.slice(0, 10).map((i) => ({
        id: i.id,
        name: i.name,
        currentValue: i.currentValue,
        offloadedDate: i.offloadedDate,
      })),
      timeline: eolTimeline,
    },
    wishlist: {
      count: wishlist.length,
      value: prices.length === 0 ? null : prices.reduce((sum, price) => sum + price, 0),
      unpriced: wishlist.length - prices.length,
      today,
      timeline: wishlistTimeline,
    },
    purgatory: {
      total: staged.length,
      items: staged.slice(0, 3).map((i) => {
        const days = daysSinceDateIn(i.purgatoryDate, tz, now);
        return { id: i.id, name: i.name, days: days === null ? null : Math.max(0, days) };
      }),
    },
  };
}
