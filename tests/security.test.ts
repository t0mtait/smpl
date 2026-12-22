/** Pure-helper checks: URL/redirect sanitising, id/email parsing, item predicates, DB migrations. */
import fs from "node:fs";
import path from "node:path";
import {
  sanitizeExternalUrl,
  safeReturnTo,
  isOffloadedItem,
  isActiveOwnedItem,
  isPurgatoryItem,
} from "../lib/domain.ts";
import { parsePositiveIntId, parseEmail, parseImportItemsPayload, MAX_IMPORT_ROWS } from "../lib/validation.ts";
import { formatShareMoney } from "../lib/share-types.ts";
import { getDb, closeDb, createUser, createItem, getItem } from "../lib/db.ts";
import { getSchemaVersion, runMigrations } from "../lib/db/migrations.ts";

let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (!cond) failed++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}${!cond && detail !== "" ? ` — ${String(detail)}` : ""}`);
}

check("javascript: url rejected", sanitizeExternalUrl("javascript:alert(1)") === "");
check("data: url rejected", sanitizeExternalUrl("data:text/html,x") === "");
check("https url kept", sanitizeExternalUrl("https://a.com/x") === "https://a.com/x");
check("bare host gets https", sanitizeExternalUrl("example.com/x") === "https://example.com/x");
check("amazon host gets https", sanitizeExternalUrl("amazon.com/dp/123") === "https://amazon.com/dp/123");
check("blank url -> empty", sanitizeExternalUrl("  ") === "");

check("safeReturnTo allows path", safeReturnTo("/items?x=1") === "/items?x=1");
check("safeReturnTo allows sort query", safeReturnTo("/items?sort=value") === "/items?sort=value");
check("safeReturnTo blocks //evil", safeReturnTo("//evil.com") === "/");
check("safeReturnTo blocks absolute", safeReturnTo("https://evil.com") === "/");
check("safeReturnTo blocks backslash", safeReturnTo("/\\evil.com") === "/");

check("id parses", parsePositiveIntId("12") === 12);
check("id rejects 0", parsePositiveIntId("0") === null);
check("id rejects junk", parsePositiveIntId("1abc") === null);
check("email lowercases/valid", parseEmail(" A@B.co ") === "a@b.co");
check("email rejects junk", parseEmail("nope") === null);

check("offloaded status", isOffloadedItem({ status: "sold" }));
check("donated is offloaded", isOffloadedItem({ status: "donated" }));
check("disposed is offloaded", isOffloadedItem({ status: "disposed" }));
check("closed is offloaded", isOffloadedItem({ status: "closed" }));
check("owned is not offloaded", !isOffloadedItem({ status: "owned" }));
check(
  "planned EOL is not offloaded",
  !isOffloadedItem({ status: "owned", offloadedDate: "2026-12-01" }),
);
check("owned predicate", isActiveOwnedItem({ status: "owned" }) && !isActiveOwnedItem({ status: "purgatory" }));
check("purgatory predicate", isPurgatoryItem({ status: "purgatory" }));

check("formatShareMoney EUR", formatShareMoney(2875, "EUR") === "€2,875", formatShareMoney(2875, "EUR"));
check("formatShareMoney USD default", formatShareMoney(2875) === "$2,875");

getDb();
check("schema version >= 2", getSchemaVersion(getDb()) >= 2, getSchemaVersion(getDb()));
const bt = getDb().prepare("PRAGMA busy_timeout").get() as { timeout: number };
check("busy_timeout 5000", bt.timeout === 5000, JSON.stringify(bt));

/* -------------------------------------------------- import row validation */
const tooManyRows = parseImportItemsPayload(
  Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => ({ name: `Row ${i}` }))
);
check("import row cap enforced", !tooManyRows.ok, JSON.stringify(tooManyRows).slice(0, 120));

const parsedImport = parseImportItemsPayload([
  { name: "  Desk Lamp  ", category: "TECH", purchasePrice: "40" },
  { name: "Mug", category: "kitchen" },
]);
check("import payload accepted", parsedImport.ok);
if (parsedImport.ok) {
  check("import trims the name", parsedImport.items[0].name === "Desk Lamp", parsedImport.items[0].name);
  check("import normalizes the category", parsedImport.items[0].category === "electronics", parsedImport.items[0].category);
  check("import parses money", parsedImport.items[0].purchasePrice === 40, String(parsedImport.items[0].purchasePrice));
  check("import leaves an unknown value null", parsedImport.items[0].currentValue === null, String(parsedImport.items[0].currentValue));
}

/* --------------------------------------------- migrations are idempotent */
const idemUser = createUser("idem@example.com", "Idem Tester", "hash");
const idemItem = createItem(idemUser.id, {
  name: "Survives a reopen",
  category: "home",
  description: "",
  location: "Shelf",
  purchaseDate: "2026-01-01",
  purchasePrice: 20,
  currentValue: 15,
  status: "owned",
  lastUsedAt: null,
  useFrequency: "monthly",
  photoPath: null,
  priority: "auto",
});
const versionBefore = getSchemaVersion(getDb());
closeDb();
const reopened = getDb();
check("reopen keeps the schema version", getSchemaVersion(reopened) === versionBefore, `${getSchemaVersion(reopened)} vs ${versionBefore}`);
const reopenedTimeout = reopened.prepare("PRAGMA busy_timeout").get() as { timeout: number };
check("reopen keeps busy_timeout 5000", reopenedTimeout.timeout === 5000, JSON.stringify(reopenedTimeout));
check("reopen keeps the data", getItem(idemUser.id, idemItem.id)?.name === "Survives a reopen");
runMigrations(reopened);
check("re-running migrations is a no-op", getSchemaVersion(reopened) === versionBefore, String(getSchemaVersion(reopened)));

const formatSource = fs.readFileSync(path.join(process.cwd(), "lib", "format.ts"), "utf8");
for (let i = 1; i <= 8; i++) {
  check(`chip ${i} is a literal Tailwind class`, formatSource.includes(`"bg-chip-${i}-soft text-chip-${i}"`));
}

if (failed) process.exit(1);
console.log("security: all passed");
