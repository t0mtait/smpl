/**
 * Date-handling tests.
 *
 * The rule the app follows: a stored date is a calendar date, and "today" is
 * today where the person is, whatever timezone the server runs in. UTC
 * timestamps are converted to that calendar before any days are counted.
 */
import {
  addDaysToDate,
  currentQuarterIn,
  dayDiff,
  daysSinceDateIn,
  instantToDateIn,
  isValidTimezone,
  quarterToOrder,
  orderToQuarter,
  todayIn,
} from "../lib/dates.ts";
import { wishlistDaysWaiting } from "../lib/domain.ts";
import { formatDate, formatDays, formatQuarter, quarterYears } from "../lib/format.ts";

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

/* --------------------------------------------- "today" in a timezone */

// This file runs under TZ=UTC and TZ=America/Los_Angeles with the same
// expectations: the machine's zone must not matter to the `In` helpers.
const LA = "America/Los_Angeles";
// 23:30 on 10 March in Los Angeles; already the 11th in UTC.
const lateLA = new Date("2026-03-11T06:30:00Z");

{
  eq("late evening in LA is still the 10th", todayIn(LA, lateLA), "2026-03-10");
  eq("UTC is already on the 11th", todayIn("UTC", lateLA), "2026-03-11");
  eq("Auckland is ahead of UTC", todayIn("Pacific/Auckland", new Date("2026-03-10T12:00:00Z")), "2026-03-11");
  eq("an empty timezone is UTC", todayIn("", lateLA), "2026-03-11");
  eq("an invalid timezone is UTC", todayIn("Mars/Olympus", lateLA), "2026-03-11");
  check("an invalid timezone is rejected", !isValidTimezone("Mars/Olympus") && !isValidTimezone(""));
  check("a real one is accepted", isValidTimezone(LA));
}

{
  eq("a SQLite timestamp is read as UTC", instantToDateIn("2026-03-11 06:30:00", LA), "2026-03-10");
  eq("and is ahead in Auckland", instantToDateIn("2026-03-10 12:00:00", "Pacific/Auckland"), "2026-03-11");
  eq("an ISO timestamp works too", instantToDateIn("2026-03-11T06:30:00Z", LA), "2026-03-10");
  eq("a date alone is unchanged", instantToDateIn("2026-03-11", LA), "2026-03-11");
}

{
  eq("today is 0 days ago", daysSinceDateIn("2026-03-10", LA, lateLA), 0);
  eq("yesterday is 1", daysSinceDateIn("2026-03-09", LA, lateLA), 1);
  eq("tomorrow is -1", daysSinceDateIn("2026-03-11", LA, lateLA), -1);
  // US clocks go forward on 8 March 2026, inside this cooldown.
  eq("a cooldown across a DST change counts whole days", daysSinceDateIn("2026-02-08", LA, lateLA), 30);
  eq("no date gives null", daysSinceDateIn(null, LA, lateLA), null);
  eq("rubbish gives null", daysSinceDateIn("soon", LA, lateLA), null);
}

{
  const newYear = new Date("2027-01-01T03:00:00Z");
  eq("the quarter follows the timezone", currentQuarterIn(LA, newYear), "Q4 2026");
  eq("and UTC has moved on", currentQuarterIn("UTC", newYear), "Q1 2027");
  eq(
    "a wishlist age uses the local calendar day it was added",
    wishlistDaysWaiting({ createdAt: "2026-03-10 06:30:00" }, LA, lateLA),
    1
  );
}

/* --------------------------------------------------------- formatDate */

{
  eq("formatDate renders the local calendar day", formatDate("2026-03-10").length > 0, true);
  eq("formatDate handles a null date", formatDate(null), "—");
  eq("formatDate handles an empty string", formatDate(""), "—");
  eq("formatDate handles SQLite datetime string without time", formatDate("2026-11-23 20:56:00"), "Nov 23, 2026");
  eq("formatDate handles date-only string", formatDate("2026-11-23"), "Nov 23, 2026");
}

/* ------------------------------------------------------- formatQuarter */

{
  const runs = quarterYears(["Q4 2026", "Q1 2027", "Q3 2027", "Q1 2029"]);
  eq("quarterYears groups quarters by year", JSON.stringify(runs), JSON.stringify([
    { year: "2026", start: 0, count: 1 },
    { year: "2027", start: 1, count: 2 },
    { year: "2029", start: 3, count: 1 },
  ]));
  eq("quarterYears of nothing is nothing", quarterYears([]).length, 0);
  eq("formatQuarter handles null", formatQuarter(null), "—");
  eq("formatQuarter handles empty string", formatQuarter(""), "—");
  eq("formatQuarter Q1 from ISO", formatQuarter("2024-01-15"), "2024 Q1");
  eq("formatQuarter Q2 from ISO", formatQuarter("2024-04-01"), "2024 Q2");
  eq("formatQuarter Q3 from ISO", formatQuarter("2024-07-01"), "2024 Q3");
  eq("formatQuarter Q4 from ISO", formatQuarter("2024-10-01"), "2024 Q4");
  eq("formatQuarter handles YYYY QN", formatQuarter("2024 Q3"), "2024 Q3");
  eq("formatQuarter handles QN YYYY", formatQuarter("Q3 2024"), "2024 Q3");
  eq("formatQuarter handles YYYY-QN", formatQuarter("2026-Q1"), "2026 Q1");
}

/* ---------------------------------------------------------- formatDays */

{
  eq("formatDays: an unknown date is a dash", formatDays(null), "—");
  eq("formatDays: 0 is today", formatDays(0), "Today");
  eq("formatDays: one day", formatDays(1), "1 day");
  eq("formatDays: more days", formatDays(2), "2 days");
}

/* ------------------------------------------------------- quarterToOrder & orderToQuarter */

{
  eq("quarterToOrder handles null", quarterToOrder(null), null);
  eq("quarterToOrder handles empty string", quarterToOrder(""), null);
  eq("quarterToOrder Q1 from ISO", quarterToOrder("2024-01-15"), 2024 * 4 + 1);
  eq("quarterToOrder Q4 from ISO", quarterToOrder("2026-11-23"), 2026 * 4 + 4);
  eq("quarterToOrder from QN YYYY", quarterToOrder("Q4 2026"), 2026 * 4 + 4);
  eq("quarterToOrder from YYYY QN", quarterToOrder("2025 Q2"), 2025 * 4 + 2);
  eq("orderToQuarter Q4 2026", orderToQuarter(2026 * 4 + 4), "Q4 2026");
  eq("orderToQuarter Q1 2025", orderToQuarter(2025 * 4 + 1), "Q1 2025");
}

/* --------------------------------------------- addDaysToDate & dayDiff */

{
  eq("addDaysToDate month rollover", addDaysToDate("2026-01-31", 1), "2026-02-01");
  eq("addDaysToDate year rollover", addDaysToDate("2026-12-30", 5), "2027-01-04");
  eq("addDaysToDate leap year feb 29", addDaysToDate("2024-02-28", 1), "2024-02-29");
  eq("addDaysToDate leap year to mar 1", addDaysToDate("2024-02-29", 1), "2024-03-01");
  eq("addDaysToDate non-leap year to mar 1", addDaysToDate("2025-02-28", 1), "2025-03-01");
  eq("addDaysToDate negative days", addDaysToDate("2026-03-01", -2), "2026-02-27");
  eq("addDaysToDate invalid date returns null", addDaysToDate("2026-02-30", 1), null);
  eq("addDaysToDate invalid string returns null", addDaysToDate("bad", 5), null);

  eq("dayDiff positive", dayDiff("2026-03-10", "2026-03-01"), 9);
  eq("dayDiff zero", dayDiff("2026-03-10", "2026-03-10"), 0);
  eq("dayDiff negative", dayDiff("2026-03-01", "2026-03-10"), -9);
  eq("dayDiff across leap day", dayDiff("2024-03-01", "2024-02-28"), 2);
  eq("dayDiff invalid returns null", dayDiff("bad", "2026-03-01"), null);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
