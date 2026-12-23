import { buildCategoryHierarchy, computeStats } from "../lib/stats.ts";
import type { Item, Disposal } from "../lib/db.ts";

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
  eq("empty stats currentQuarterNet", stats.currentQuarterNet, 0);
  eq("empty stats currentQuarterAcquired", stats.currentQuarterAcquired, 0);
  eq("empty stats currentQuarterOffloaded", stats.currentQuarterOffloaded, 0);
  eq("empty stats possessionsOverTime length is 8", stats.possessionsOverTime.length, 8);
  eq("empty stats last quarter is Q4 2026", stats.possessionsOverTime[7].quarter, "Q4 2026");
  eq("empty stats last quarter count is 0", stats.possessionsOverTime[7].count, 0);
  eq("empty stats topCategories is empty array", stats.topCategories.length, 0);
}

/* --------------------------------------------------- Current quarter net & possessions --------------------------------------------------- */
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
  // Items 1, 2, 3 acquired in Q4 2026 => 3
  eq("currentQuarterAcquired is 3", stats.currentQuarterAcquired, 3);
  // Items 3 and 5 offloaded in Q4 2026 => 2
  eq("currentQuarterOffloaded is 2", stats.currentQuarterOffloaded, 2);
  // Net = 3 - 2 = 1
  eq("currentQuarterNet is 1", stats.currentQuarterNet, 1);

  // Possessions timeline (last 8 quarters: Q1 2025 to Q4 2026)
  const timeline = stats.possessionsOverTime;
  eq("possessions timeline length", timeline.length, 8);
  eq("first quarter is Q1 2025", timeline[0].quarter, "Q1 2025");
  eq("first quarter count is 1 (Item 6)", timeline[0].count, 1);

  // In Q2 2025: still 1
  eq("Q2 2025 count is 1", timeline[1].count, 1);
  // In Q3 2025: still 1
  eq("Q3 2025 count is 1", timeline[2].count, 1);
  // In Q4 2025: still 1
  eq("Q4 2025 count is 1", timeline[3].count, 1);
  // In Q1 2026: still 1
  eq("Q1 2026 count is 1", timeline[4].count, 1);
  // In Q2 2026: still 1
  eq("Q2 2026 count is 1", timeline[5].count, 1);
  // In Q3 2026: Items 4 & 5 acquired => 1 + 2 = 3
  eq("Q3 2026 count is 3", timeline[6].count, 3);
  // In Q4 2026: Net items is +1 => 3 + 1 = 4 (Items 1, 2, 4, 6 active)
  eq("Q4 2026 count is 4", timeline[7].count, 4);
}

/* --------------------------------------------------- Top categories according to item count --------------------------------------------------- */
{
  const items: Item[] = [
    makeItem({ id: 1, category: "electronics", status: "owned" }),
    makeItem({ id: 2, category: "clothing", status: "owned" }),
    makeItem({ id: 3, category: "electronics", status: "owned" }),
    makeItem({ id: 4, category: "books", status: "owned" }),
    makeItem({ id: 5, category: "electronics", status: "owned" }),
    makeItem({ id: 6, category: "clothing", status: "owned" }),
    makeItem({ id: 7, category: "home", status: "owned" }),
    // Offloaded or staged items should NOT be counted in current inventory top categories
    makeItem({ id: 8, category: "books", status: "sold" }),
    makeItem({ id: 9, category: "books", status: "donated" }),
    makeItem({ id: 10, category: "home", status: "purgatory" }),
  ];
  const stats = computeStats(items, [], "UTC", now);
  eq("topCategories length is 4", stats.topCategories.length, 4);
  eq("topCategory #1 is electronics", stats.topCategories[0].category, "electronics");
  eq("topCategory #1 count is 3", stats.topCategories[0].count, 3);
  eq("topCategory #2 is clothing", stats.topCategories[1].category, "clothing");
  eq("topCategory #2 count is 2", stats.topCategories[1].count, 2);
  eq("topCategory #3 count is 1", stats.topCategories[2].count, 1);
  eq("books count remains 1 (sold/donated excluded)", stats.topCategories.find((c) => c.category === "books")?.count, 1);
  eq("home count remains 1 (purgatory excluded)", stats.topCategories.find((c) => c.category === "home")?.count, 1);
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

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
