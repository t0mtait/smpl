import {
  buildCategoryHierarchy,
  computeDashboardTiles,
  computeStats,
  quarterlySegmentTone,
} from "../lib/stats.ts";
import { quarterlySegmentTone as domainQuarterlySegmentTone } from "../lib/domain.ts";
import type { Item, Disposal, WishlistItem } from "../lib/db.ts";

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function eq(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 1,
    ownerId: 1,
    name: "Test item",
    brand: "",
    category: "misc",
    subcategory: "",
    quality: "",
    description: "",
    location: "",
    purchaseDate: "2026-10-15",
    purchasePrice: 100,
    currentValue: 50,
    status: "owned",
    lastUsedAt: "2026-11-01",
    useFrequency: "daily",
    photoPath: null,
    photoSource: "",
    photoCredit: "",
    photoCreditUrl: "",
    priority: "auto",
    createdAt: "2026-10-15 00:00:00",
    updatedAt: "2026-10-15 00:00:00",
    ...overrides,
  };
}

// Fixed reference date: 2026-11-23 (Q4 2026)
const now = new Date(2026, 10, 23);

/* --------------------------------------------------- Empty items --------------------------------------------------- */
{
  const stats = computeStats([], [], "UTC", now);
  eq("empty stats currentQuarter", stats.currentQuarter, "Q4 2026");
  eq("empty stats has 8 quarters", stats.quarterlyChange.length, 8);
  eq("empty stats last quarter is Q4 2026", stats.quarterlyChange[7].quarter, "Q4 2026");
  eq("empty stats last quarter count is 0", stats.quarterlyChange[7].itemsCount, 0);
}

/* --------------------------------------------------- Possessions per quarter --------------------------------------------------- */
{
  const items: Item[] = [
    // 3 items bought in Q4 2026
    makeItem({ id: 1, name: "Item 1", purchaseDate: "2026-10-01", status: "owned" }),
    makeItem({ id: 2, name: "Item 2", purchaseDate: "2026-11-10", status: "owned" }),
    makeItem({ id: 3, name: "Item 3", purchaseDate: "Q4 2026", status: "sold", offloadedDate: "2026-11-15" }),
    // 2 items bought in Q3 2026: 1 owned, 1 offloaded in Q4 2026
    makeItem({ id: 4, name: "Item 4", purchaseDate: "2026-07-15", status: "owned" }),
    makeItem({ id: 5, name: "Item 5", purchaseDate: "2026-08-01", status: "donated", offloadedDate: "2026-10-20" }),
    // 1 item bought in Q1 2025: owned
    makeItem({ id: 6, name: "Item 6", purchaseDate: "2025-02-01", status: "owned" }),
  ];

  const disposals: Disposal[] = [
    { id: 1, itemId: 3, disposition: "sold", disposedAt: "2026-11-15", amount: 50, channel: "", notes: "" },
    { id: 2, itemId: 5, disposition: "donated", disposedAt: "2026-10-20", amount: 0, channel: "", notes: "" },
  ];

  const stats = computeStats(items, disposals, "UTC", now);

  eq("currentQuarter is Q4 2026", stats.currentQuarter, "Q4 2026");
  // Possessions timeline (last 8 quarters: Q1 2025 to Q4 2026)
  const timeline = stats.quarterlyChange;
  eq("possessions timeline length", timeline.length, 8);
  eq("first quarter is Q1 2025", timeline[0].quarter, "Q1 2025");
  eq("first quarter count is 1 (Item 6)", timeline[0].itemsCount, 1);

  // In Q2 2025: still 1
  eq("Q2 2025 count is 1", timeline[1].itemsCount, 1);
  // In Q3 2025: still 1
  eq("Q3 2025 count is 1", timeline[2].itemsCount, 1);
  // In Q4 2025: still 1
  eq("Q4 2025 count is 1", timeline[3].itemsCount, 1);
  // In Q1 2026: still 1
  eq("Q1 2026 count is 1", timeline[4].itemsCount, 1);
  // In Q2 2026: still 1
  eq("Q2 2026 count is 1", timeline[5].itemsCount, 1);
  // In Q3 2026: Items 4 & 5 acquired => 1 + 2 = 3
  eq("Q3 2026 count is 3", timeline[6].itemsCount, 3);
  // In Q4 2026: Net items is +1 => 3 + 1 = 4 (Items 1, 2, 4, 6 active)
  eq("Q4 2026 count is 4", timeline[7].itemsCount, 4);
}

/* --------------------------------------------------- Category hierarchy --------------------------------------------------- */
{
  const empty = buildCategoryHierarchy([]);
  eq("empty hierarchy totalCount is 0", empty.totalCount, 0);
  eq("empty hierarchy totalValue is 0", empty.totalValue, 0);
  eq("empty hierarchy categories is empty", empty.categories.length, 0);

  const items: Item[] = [
    makeItem({ id: 1, category: "electronics", subcategory: "cameras", currentValue: 500, status: "owned" }),
    makeItem({ id: 2, category: "electronics", subcategory: "cameras", currentValue: 300, status: "purgatory" }),
    makeItem({ id: 3, category: "electronics", subcategory: "audio", currentValue: 200, status: "sold" }),
    makeItem({ id: 4, category: "electronics", subcategory: "", currentValue: null, status: "owned" }),
    makeItem({ id: 5, category: "clothing", subcategory: "outerwear", currentValue: 150, status: "owned" }),
    makeItem({ id: 6, category: "", subcategory: "", currentValue: 25, status: "donated" }),
  ];

  const hierarchy = buildCategoryHierarchy(items);
  eq("hierarchy totalCount includes all items", hierarchy.totalCount, 6);
  eq("hierarchy totalValue sums all currentValues", hierarchy.totalValue, 1175);
  eq("hierarchy has 3 categories", hierarchy.categories.length, 3);

  // Sorted by value descending: electronics ($1000) -> clothing ($150) -> uncategorized ($25)
  const [elec, cloth, uncat] = hierarchy.categories;
  eq("first category is electronics", elec.category, "electronics");
  eq("electronics count is 4", elec.count, 4);
  eq("electronics value is 1000", elec.value, 1000);
  eq("electronics has 3 subcategories", elec.subcategories.length, 3);
  eq("electronics top subcategory is cameras", elec.subcategories[0].subcategory, "cameras");
  eq("cameras count is 2", elec.subcategories[0].count, 2);
  eq("cameras value is 800", elec.subcategories[0].value, 800);
  eq("electronics second subcategory is audio", elec.subcategories[1].subcategory, "audio");
  eq("audio count is 1", elec.subcategories[1].count, 1);
  eq("audio value is 200", elec.subcategories[1].value, 200);
  eq("electronics third subcategory is empty", elec.subcategories[2].subcategory, "");
  eq("empty subcategory count is 1", elec.subcategories[2].count, 1);
  eq("empty subcategory value is 0", elec.subcategories[2].value, 0);

  eq("second category is clothing", cloth.category, "clothing");
  eq("clothing count is 1", cloth.count, 1);
  eq("clothing value is 150", cloth.value, 150);

  eq("third category is uncategorized", uncat.category, "uncategorized");
  eq("uncategorized count is 1", uncat.count, 1);
  eq("uncategorized value is 25", uncat.value, 25);
}

/* ------------------------------ purgatory & hierarchy semantics ------------------------------ */
{
  const items: Item[] = [
    makeItem({ id: 1, status: "owned", currentValue: 100 }),
    makeItem({ id: 2, status: "owned", currentValue: 50 }),
    makeItem({ id: 3, status: "purgatory", currentValue: 25 }),
    makeItem({ id: 4, status: "sold", offloadedDate: "2026-11-01" }),
  ];
  const st = computeStats(items, [], "UTC", now);
  eq("declutterRate excludes purgatory", st.declutterRate, 25);
  const last = st.quarterlyChange[st.quarterlyChange.length - 1];
  eq("current quarter chart count equals ownedItems", last.itemsCount, st.ownedItems);
  eq("current quarter chart value equals totalValueOwned", last.totalValue, st.totalValueOwned);
  const h = buildCategoryHierarchy(items.filter((i) => i.status === "owned"));
  eq("hierarchy on owned items totals 150", h.totalValue, 150);
}

/* ------------------------------ dashboard tiles ------------------------------ */
{
  const makeWish = (overrides: Partial<WishlistItem> = {}): WishlistItem => ({
    id: 1,
    ownerId: 1,
    name: "Test wish",
    category: "misc",
    subcategory: "",
    price: 100,
    url: "",
    notes: "",
    priority: 0,
    cooldownDays: 0,
    photoPath: null,
    createdAt: "2026-10-15 00:00:00",
    updatedAt: "2026-10-15 00:00:00",
    ...overrides,
  });
  const tiles = (items: Item[], wishes: WishlistItem[] = [], tz = "UTC", at = now) =>
    computeDashboardTiles(items, wishes, tz, at);
  const ids = (list: { id: number }[]) => list.map((entry) => entry.id).join();

  const quarter = tiles([
    makeItem({ id: 1, offloadedDate: "2026-10-01" }),
    makeItem({ id: 2, offloadedDate: "2026-12-31" }),
    makeItem({ id: 3, offloadedDate: "2026-09-30" }),
    makeItem({ id: 4, offloadedDate: "2027-01-01" }),
    makeItem({ id: 5, offloadedDate: null }),
    makeItem({ id: 6, status: "purgatory", offloadedDate: "2026-11-15" }),
    makeItem({ id: 7, status: "sold", offloadedDate: "2026-11-15" }),
    makeItem({ id: 8, offloadedDate: "not-a-date" }),
  ]).endOfLife;
  eq("end of life: owned items with valid EOL across past, current, and future quarters", `${quarter.total}:${ids(quarter.items)}`, "4:3,1,2,4");

  const soonest = tiles([
    makeItem({ id: 1, offloadedDate: "2027-06-01" }),
    makeItem({ id: 2, name: "Beta", offloadedDate: "2026-11-05" }),
    makeItem({ id: 3, offloadedDate: "2026-12-01" }),
    makeItem({ id: 4, name: "Alpha", offloadedDate: "2026-11-05" }),
    makeItem({ id: 5, offloadedDate: "2025-10-02" }),
    makeItem({ id: 6, offloadedDate: "2027-01-15" }),
    makeItem({ id: 7, offloadedDate: "2027-02-15" }),
    makeItem({ id: 8, offloadedDate: "2027-03-15" }),
    makeItem({ id: 9, offloadedDate: "2027-04-15" }),
    makeItem({ id: 10, offloadedDate: "2027-05-15" }),
    makeItem({ id: 11, offloadedDate: "2027-07-15" }),
    makeItem({ id: 12, offloadedDate: "2027-08-15" }),
  ]).endOfLife;
  eq(
    "end of life: all owned items with EOL soonest first, ten at most, all counted",
    `${soonest.total}:${ids(soonest.items)}`,
    "12:5,4,2,3,6,7,8,9,10,1"
  );
  eq("end of life: items carry offloadedDate", soonest.items[0].offloadedDate, "2025-10-02");

  eq("quarterlySegmentTone count up is red", quarterlySegmentTone(1, 2, "count"), "red");
  eq("quarterlySegmentTone count down is green", quarterlySegmentTone(2, 1, "count"), "green");
  eq("quarterlySegmentTone count flat is flat", quarterlySegmentTone(2, 2, "count"), "flat");
  eq("quarterlySegmentTone value up is green", quarterlySegmentTone(100, 200, "value"), "green");
  eq("quarterlySegmentTone value down is red", quarterlySegmentTone(200, 100, "value"), "red");
  eq("quarterlySegmentTone value flat is flat", quarterlySegmentTone(100, 100, "value"), "flat");
  eq(
    "quarterlySegmentTone from lib/domain.ts matches lib/stats.ts re-export",
    domainQuarterlySegmentTone,
    quarterlySegmentTone
  );

  const wished = (...prices: (number | null)[]) => {
    const { count, value, unpriced } = tiles([], prices.map((price, i) => makeWish({ id: i + 1, price }))).wishlist;
    return JSON.stringify([count, value, unpriced]);
  };
  eq("wishlist: known prices are added up", wished(100, null, 0), "[3,100,1]");
  eq("wishlist: no known price is unknown, not zero", wished(null, null), "[2,null,2]");
  eq("wishlist: a free wish is zero, not unknown", wished(0), "[1,0,0]");
  eq("wishlist: empty", wished(), "[0,null,0]");

  const staged = (id: number, purgatoryDate: string | null) => makeItem({ id, status: "purgatory", purgatoryDate });
  const longest = tiles([
    staged(1, "2026-11-20"),
    staged(2, "2026-10-24"),
    staged(3, "2026-09-01"),
    staged(4, "2026-11-01"),
  ]).purgatory;
  eq(
    "purgatory: longest first, three at most, all counted",
    `${longest.total}:${ids(longest.items)}:${longest.items[1].days}`,
    "4:3,2,4:30"
  );

  const odd = tiles([staged(1, null), staged(2, "2026-11-25")]).purgatory;
  eq(
    "purgatory: an unknown date is last, a future date is 0 days",
    JSON.stringify(odd.items.map((i) => [i.id, i.days])),
    "[[2,0],[1,null]]"
  );

  const items = [
    makeItem({ id: 1, offloadedDate: "2026-12-20" }),
    makeItem({ id: 2, offloadedDate: "2026-10-02" }),
    staged(3, "2026-11-01"),
    staged(4, "2026-09-01"),
  ];
  const wishes = [makeWish({ id: 2 }), makeWish({ id: 1 })];
  tiles(items, wishes);
  eq("the lists passed in keep their order", `${ids(items)}|${ids(wishes)}`, "1,2,3,4|2,1");

  // Wishlist cooldown timeline: ready-now clamped to 0, future sorted ascending, same-day grouped
  const wishTimeline = tiles(
    [],
    [
      makeWish({ id: 1, name: "Future B", createdAt: "2026-11-20 00:00:00", cooldownDays: 10 }), // 2026-11-30 (+7d)
      makeWish({ id: 2, name: "Ready Old", createdAt: "2026-10-01 00:00:00", cooldownDays: 30 }), // 2026-10-31 (ready -> 0d)
      makeWish({ id: 3, name: "Future A", createdAt: "2026-11-20 00:00:00", cooldownDays: 10 }), // 2026-11-30 (+7d)
      makeWish({ id: 4, name: "Later", createdAt: "2026-11-23 00:00:00", cooldownDays: 30 }), // 2026-12-23 (+30d)
      makeWish({ id: 5, name: "Ready Today", createdAt: "2026-11-23 00:00:00", cooldownDays: 0 }), // 2026-11-23 (0d)
    ]
  ).wishlist;
  eq("wishlist today is UTC 2026-11-23", wishTimeline.today, "2026-11-23");
  eq(
    "wishlist timeline points sorted ascending",
    wishTimeline.timeline.map((p) => `${p.daysFromNow}:${p.date}:${p.count}`).join(","),
    "0:2026-11-23:2,7:2026-11-30:2,30:2026-12-23:1"
  );
  eq(
    "wishlist ready bucket sorted by name",
    wishTimeline.timeline[0].items.map((i) => i.name).join(","),
    "Ready Old,Ready Today"
  );
  eq(
    "wishlist same-day future bucket sorted by name",
    wishTimeline.timeline[1].items.map((i) => i.name).join(","),
    "Future A,Future B"
  );

  // EOL timeline: overdue + current quarter bucketed at 0, future quarters sorted ascending
  const eolTimeline = tiles([
    makeItem({ id: 1, name: "Overdue", offloadedDate: "2025-10-01" }), // Q4 2025 -> bucket 0
    makeItem({ id: 2, name: "Current", offloadedDate: "2026-11-15" }), // Q4 2026 -> bucket 0
    makeItem({ id: 3, name: "Next Q", offloadedDate: "2027-02-01" }), // Q1 2027 -> bucket 1
    makeItem({ id: 4, name: "Far Q", offloadedDate: "2027-10-01" }), // Q4 2027 -> bucket 4
    makeItem({ id: 5, name: "Next Q 2", offloadedDate: "2027-03-01" }), // Q1 2027 -> bucket 1
  ]).endOfLife;
  eq("eol currentQuarter is Q4 2026", eolTimeline.currentQuarter, "Q4 2026");
  eq(
    "eol timeline buckets sorted ascending",
    eolTimeline.timeline.map((p) => `${p.quartersFromNow}:${p.quarter}:${p.count}`).join(","),
    "0:Q4 2026:2,1:Q1 2027:2,4:Q4 2027:1"
  );
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
