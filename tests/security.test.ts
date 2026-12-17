/** Pure-helper checks: URL/redirect sanitising, id/email parsing, item predicates, DB migrations. */
import {
  sanitizeExternalUrl,
  safeReturnTo,
  isOffloadedItem,
  isActiveOwnedItem,
  isPurgatoryItem,
} from "../lib/domain.ts";
import { parsePositiveIntId, parseEmail } from "../lib/validation.ts";
import { formatShareMoney } from "../lib/share-types.ts";
import { getDb } from "../lib/db.ts";
import { getSchemaVersion } from "../lib/db/migrations.ts";

let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (!cond) failed++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}${!cond && detail !== "" ? ` — ${String(detail)}` : ""}`);
}

check("javascript: url rejected", sanitizeExternalUrl("javascript:alert(1)") === "");
check("data: url rejected", sanitizeExternalUrl("data:text/html,x") === "");
check("https url kept", sanitizeExternalUrl("https://a.com/x") === "https://a.com/x");
check("bare host gets https", sanitizeExternalUrl("example.com/x") === "https://example.com/x");
check("blank url -> empty", sanitizeExternalUrl("  ") === "");

check("safeReturnTo allows path", safeReturnTo("/items?x=1") === "/items?x=1");
check("safeReturnTo blocks //evil", safeReturnTo("//evil.com") === "/");
check("safeReturnTo blocks absolute", safeReturnTo("https://evil.com") === "/");
check("safeReturnTo blocks backslash", safeReturnTo("/\\evil.com") === "/");

check("id parses", parsePositiveIntId("12") === 12);
check("id rejects 0", parsePositiveIntId("0") === null);
check("id rejects junk", parsePositiveIntId("1abc") === null);
check("email lowercases/valid", parseEmail(" A@B.co ") === "a@b.co");
check("email rejects junk", parseEmail("nope") === null);

check("offloaded status", isOffloadedItem({ status: "sold" }));
check("owned is not offloaded", !isOffloadedItem({ status: "owned" }));
check("owned predicate", isActiveOwnedItem({ status: "owned" }) && !isActiveOwnedItem({ status: "purgatory" }));
check("purgatory predicate", isPurgatoryItem({ status: "purgatory" }));

check("formatShareMoney EUR", formatShareMoney(2875, "EUR") === "€2,875", formatShareMoney(2875, "EUR"));
check("formatShareMoney USD default", formatShareMoney(2875) === "$2,875");

getDb();
check("schema version >= 2", getSchemaVersion(getDb()) >= 2, getSchemaVersion(getDb()));
const bt = getDb().prepare("PRAGMA busy_timeout").get() as { timeout: number };
check("busy_timeout 5000", bt.timeout === 5000, JSON.stringify(bt));

if (failed) process.exit(1);
console.log("security: all passed");
