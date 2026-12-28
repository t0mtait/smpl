/**
 * Money semantics and terminal-state tests.
 *
 * The distinction this suite protects:
 *
 *   NULL money means "we never recorded it". 0 means "genuinely free" or
 *   "genuinely worth nothing". Collapsing the two would make every
 *   unpriced item look worthless and push it to the top of the declutter
 *   list, and would report a lifetime earnings figure we cannot back up.
 *
 *   "closed" is a terminal state of its own: the item left the inventory
 *   without a sale, a donation or a throw-out. It must be counted as
 *   gone without pretending an outcome happened.
 */
import {
  formatMoney,
  isUnknownMoney,
  setClientCurrency,
  getCurrencySymbol,
  STATUS_LABELS,
  TERMINAL_STATUSES,
} from "../lib/format.ts";
import { computeStats } from "../lib/stats.ts";
import { priceFieldText } from "../lib/validation.ts";
import * as db from "../lib/db.ts";
import type { Item, Disposal } from "../lib/db.ts";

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
    purchaseDate: "2024-01-01",
    purchasePrice: 100,
    currentValue: 50,
    status: "owned",
    lastUsedAt: "2024-02-01",
    useFrequency: "monthly",
    photoPath: null,
    photoSource: "",
    photoCredit: "",
    photoCreditUrl: "",
    priority: "auto",
    createdAt: "2024-01-01 00:00:00",
    updatedAt: "2024-01-01 00:00:00",
    ...overrides,
  };
}

function makeDisposal(overrides: Partial<Disposal> = {}): Disposal {
  return {
    id: 1,
    itemId: 1,
    disposition: "sold",
    disposedAt: "2024-06-01",
    amount: 25,
    channel: "",
    notes: "",
    ...overrides,
  };
}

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

/* ------------------------------------------------------- money formatting */

eq("null money renders as an em dash", formatMoney(null), "—");
eq("undefined money renders as an em dash", formatMoney(undefined), "—");
eq("zero money renders as zero, not a dash", formatMoney(0), "$0");
eq("a known amount renders normally", formatMoney(1234.5), "$1,234.50");
eq("explicit EUR currency formats with euro", formatMoney(1234, "EUR"), "€1,234");
eq("explicit GBP currency formats with pound", formatMoney(1234, "GBP"), "£1,234");
eq("explicit JPY currency formats with yen", formatMoney(1234, "JPY"), "¥1,234");

setClientCurrency("EUR");
eq("setting client currency formats default money with euro", formatMoney(50), "€50");
eq("getCurrencySymbol returns euro symbol", getCurrencySymbol(), "€");
setClientCurrency("USD");
eq("resetting client currency formats with USD", formatMoney(50), "$50");
eq("getCurrencySymbol returns dollar symbol", getCurrencySymbol("USD"), "$");
eq("getCurrencySymbol returns pound for GBP", getCurrencySymbol("GBP"), "£");

check("null money is unknown", isUnknownMoney(null));
check("undefined money is unknown", isUnknownMoney(undefined));
check("zero money is known", !isUnknownMoney(0));
check("a real amount is known", !isUnknownMoney(5));

/* ----------------------------------------------------------- closed is terminal */

{
  eq("closed is a terminal status", TERMINAL_STATUSES.includes("closed" as never), true);
  eq("closed has a label", STATUS_LABELS.closed, "Closed");
}

/* ------------------------------------------------------------------- stats */

{
  const items = [
    makeItem({ id: 1, name: "Owned known", currentValue: 100 }),
    makeItem({ id: 2, name: "Owned unknown", currentValue: null }),
    makeItem({ id: 3, name: "Sold", status: "sold", currentValue: null, purchasePrice: 40 }),
    makeItem({ id: 4, name: "Donated", status: "donated", currentValue: null, purchasePrice: null }),
    makeItem({ id: 5, name: "Closed", status: "closed", currentValue: null, purchasePrice: null }),
    makeItem({ id: 6, name: "Sold unknown", status: "sold", currentValue: null, purchasePrice: null }),
  ];
  const disposals = [
    makeDisposal({ id: 1, itemId: 3, disposition: "sold", amount: 40 }),
    makeDisposal({ id: 2, itemId: 4, disposition: "donated", amount: null }),
    makeDisposal({ id: 3, itemId: 5, disposition: "closed", amount: null }),
    // A sale whose proceeds were never written down.
    makeDisposal({ id: 4, itemId: 6, disposition: "sold", amount: null }),
  ];

  const stats = computeStats(items, disposals);

  eq("owned count", stats.ownedItems, 2);
  eq("sold count", stats.soldItems, 2);
  eq("donated count", stats.donatedItems, 1);
  eq("closed count", stats.closedItems, 1);
  eq("closed is counted as gone", stats.totalItems - stats.ownedItems, 4);

  eq("only known values are summed", stats.totalValueOwned, 100);
  eq("only known sale proceeds are summed", stats.lifetimeSalesEarnings, 40);

}

/* ------------------------------------------------------- a price from a link */

{
  for (const raw of [null, "", "abc", "Infinity", "-5", "0.001"]) {
    eq(`a price from a link: ${JSON.stringify(raw)} is not one`, priceFieldText(raw), "");
  }
  eq("a price from a link: 0 stays 0", priceFieldText("0"), "0");
  eq("a price from a link: spaces are trimmed", priceFieldText(" 12.5 "), "12.5");
  eq("a price from a link: rounded to cents", priceFieldText("12.999"), "13");
}

/* ------------------------------------------------------------------ search */

{
  const user = db.createUser("search.money@example.com", "Search", "unused-hash");
  for (const [name, currentValue] of [["Unknown value", null], ["Free", 0]] as const) {
    db.createItem(user.id, { ...makeItem(), name, currentValue });
  }
  const values = new Map(db.listSearchItems(user.id).map((i) => [i.name, i.currentValue]));
  eq("search keeps an unknown value null and a free one 0", JSON.stringify([values.get("Unknown value"), values.get("Free")]), "[null,0]");
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
