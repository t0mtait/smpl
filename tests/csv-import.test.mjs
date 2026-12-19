import { parseRawCsv, parseCurrency, parseFrequency, parseStatus, parseInventoryCsv } from "../lib/csv-import.ts";

let passed = 0;
let failed = 0;

function check(name, condition, detail = "") {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function eq(name, actual, expected) {
  check(name, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

// 1. parseRawCsv handles commas, quotes, and newlines
const sampleCsv = `Name,Brand,Category,Price
"Sony WH-1000XM4",Sony,tech,350
"Vintage, Lamp",IKEA,home,"45.50"
"Multiline
Item",BrandX,misc,10
`;

const table = parseRawCsv(sampleCsv);
eq("table length is 4", table.length, 4);
eq("first row has 4 columns", table[0].length, 4);
eq("row 1 name is unquoted", table[1][0], "Sony WH-1000XM4");
eq("row 2 handles comma in quotes", table[2][0], "Vintage, Lamp");
eq("row 3 handles multiline", table[3][0], "Multiline\nItem");

// 2. parseCurrency
eq("parseCurrency with dollar", parseCurrency("$1,240.50"), 1240.50);
eq("parseCurrency with euro", parseCurrency("€ 45"), 45);
eq("parseCurrency zero string", parseCurrency("0"), 0);
eq("parseCurrency free string", parseCurrency("free"), 0);
eq("parseCurrency empty string", parseCurrency(""), null);

// 3. parseFrequency
eq("frequency daily", parseFrequency("Daily"), "daily");
eq("frequency heavy", parseFrequency("Heavy Use"), "daily");
eq("frequency weekly", parseFrequency("once a week"), "weekly");
eq("frequency rare", parseFrequency("Rare"), "rare");

// 4. parseStatus
eq("status sold", parseStatus("Sold on eBay"), "sold");
eq("status donated", parseStatus("Donated to Goodwill"), "donated");
eq("status purgatory", parseStatus("Purgatory"), "purgatory");
eq("status owned default", parseStatus("Active"), "owned");

// 5. parseInventoryCsv end-to-end
const parsed = parseInventoryCsv(sampleCsv);
eq("parsed has 3 valid items", parsed.rows.length, 3);
eq("item 0 name matches", parsed.rows[0].name, "Sony WH-1000XM4");
eq("item 0 price matches", parsed.rows[0].currentValue, 350);
eq("item 1 name matches", parsed.rows[1].name, "Vintage, Lamp");
eq("item 1 category normalized", parsed.rows[1].category, "home");

// A blank value is unknown. It is not copied from the purchase price.
const valueRules = parseInventoryCsv(`Name,Purchase Price,Value
Lamp,40,
Freebie,0,0
Gift,25,
`);
eq("blank value stays null", valueRules.rows[0].currentValue, null);
eq("blank value keeps the purchase price", valueRules.rows[0].purchasePrice, 40);
eq("explicit zero value stays zero", valueRules.rows[1].currentValue, 0);
eq("explicit zero purchase price stays zero", valueRules.rows[1].purchasePrice, 0);
eq("empty value cell stays null", valueRules.rows[2].currentValue, null);

const noValueColumn = parseInventoryCsv(`Name,Purchase Price
Chair,80
`);
eq("a missing value column stays null", noValueColumn.rows[0].currentValue, null);
eq("a missing value column keeps the purchase price", noValueColumn.rows[0].purchasePrice, 80);

console.log(`CSV import tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
