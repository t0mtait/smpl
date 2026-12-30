/**
 * Calendar-date helpers.
 *
 * The app stores dates as plain "YYYY-MM-DD" strings — a purchase date, a
 * sale date. Those are *calendar* dates, not instants:
 * "I sold this on the 13th" means the 13th where the person is, not the
 * 13th in Greenwich.
 *
 * The bug this module exists to prevent: writing those strings with
 * `new Date().toISOString().slice(0, 10)` produces a UTC date, while
 * reading them back with `new Date("YYYY-MM-DD")` parses local midnight.
 * The two disagree by a day for part of every day, so late in the evening
 * the app would record "tomorrow" as "today", and reading it back would
 * give a negative age.
 *
 * "Today" is the person's today, not the server's: the helpers ending in `In`
 * take their timezone explicitly. There is deliberately no module-level
 * "current timezone" -- on the server it would leak between users.
 */

const MS_PER_DAY = 86400000;

/** "2026-11-11" for the given instant, in local calendar terms. */
export function toDateOnly(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parse a "YYYY-MM-DD" string as local midnight. Returns null for
 * anything unparseable so callers can decide what that means.
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  // Legacy SQLite rows are "YYYY-MM-DD HH:MM:SS"; keep just the date part.
  const iso = value.includes("T") ? value : `${value.slice(0, 10)}T00:00:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The local calendar date `days` days from now (negative goes backwards).
 *
 * Calendar arithmetic via setDate, not milliseconds: adding 30 * 86400000
 * crosses a DST boundary and lands an hour early, which can drop the
 * result back to the previous day.
 */
export function daysFromNow(days: number, from: Date = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  d.setDate(d.getDate() + days);
  return toDateOnly(d);
}

/* ------------------------------------------------- in a person's timezone */

/** An empty or unknown timezone behaves as UTC. */
function dateFormatter(tz: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: tz || "UTC" });
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
  }
}

export function isValidTimezone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Today's calendar date in `tz`, as "YYYY-MM-DD". */
export function todayIn(tz: string, now: Date = new Date()): string {
  const parts = dateFormatter(tz).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * The calendar date of a UTC timestamp in `tz`. SQLite's
 * "YYYY-MM-DD HH:MM:SS" carries no zone marker, so it is read as UTC here.
 * A value that is only a date is already a calendar date.
 */
export function instantToDateIn(value: string, tz: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const iso = value.replace(" ", "T");
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : todayIn(tz, date);
}

/**
 * Whole calendar days from a date to today in `tz`. Both ends are counted as
 * UTC midnights, so a DST change cannot shift the result.
 */
export function daysSinceDateIn(
  dateOnly: string | null | undefined,
  tz: string,
  now: Date = new Date()
): number | null {
  const then = dayNumber(dateOnly);
  return then === null ? null : dayNumber(todayIn(tz, now))! - then;
}

function dayNumber(value: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY : null;
}

/** Add `days` calendar days to a "YYYY-MM-DD" string without using local TZ or toISOString(). */
export function addDaysToDate(dateOnly: string, days: number): string | null {
  if (!Number.isFinite(days)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const base = new Date(Date.UTC(y, month - 1, day));
  if (
    base.getUTCFullYear() !== y ||
    base.getUTCMonth() !== month - 1 ||
    base.getUTCDate() !== day
  ) {
    return null;
  }
  const dt = new Date(Date.UTC(y, month - 1, day + Math.trunc(days)));
  const ry = String(dt.getUTCFullYear()).padStart(4, "0");
  const rm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const rd = String(dt.getUTCDate()).padStart(2, "0");
  return `${ry}-${rm}-${rd}`;
}

/** Whole calendar days from `b` to `a` (`dayNumber(a) - dayNumber(b)`). */
export function dayDiff(a: string, b: string): number | null {
  const da = dayNumber(a);
  const db = dayNumber(b);
  return da === null || db === null ? null : da - db;
}

/** The current calendar quarter in `tz`, e.g. "Q4 2026". */
export function currentQuarterIn(tz: string, now: Date = new Date()): string {
  const [year, month] = todayIn(tz, now).split("-").map(Number);
  return `Q${Math.ceil(month / 3)} ${year}`;
}

/** Convert a quarter string like "Q4 2026" or "2026 Q4" to ISO date "2026-10-01". */
export function quarterToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const m1 = /^Q([1-4])\s*(\d{4})$/i.exec(trimmed);
  if (m1) {
    const q = Number(m1[1]);
    const y = Number(m1[2]);
    const m = String((q - 1) * 3 + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  }
  const m2 = /^(\d{4})[-\s]*Q([1-4])$/i.exec(trimmed);
  if (m2) {
    const y = Number(m2[1]);
    const q = Number(m2[2]);
    const m = String((q - 1) * 3 + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Convert a quarter string or ISO date string to a monotonic quarter order number:
 * year * 4 + quarter.
 * e.g. "Q4 2026" or "2026-10-01" -> 2026 * 4 + 4 = 8108.
 * Returns null for unparseable dates.
 */
export function quarterToOrder(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const qy = /^Q([1-4])\s*(\d{4})$/i.exec(trimmed);
  if (qy) return Number(qy[2]) * 4 + Number(qy[1]);

  const yq = /^(\d{4})[-\s]*Q([1-4])$/i.exec(trimmed);
  if (yq) return Number(yq[1]) * 4 + Number(yq[2]);

  const iso = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(trimmed);
  if (iso) {
    const year = Number(iso[1]);
    const month = parseInt(iso[2], 10);
    if (month >= 1 && month <= 12) {
      const q = Math.ceil(month / 3);
      return year * 4 + q;
    }
  }

  const d = new Date(trimmed.includes("T") ? trimmed : `${trimmed}T00:00:00`);
  if (!Number.isNaN(d.getTime())) {
    return d.getFullYear() * 4 + Math.ceil((d.getMonth() + 1) / 3);
  }

  return null;
}

/**
 * Convert a quarter order number back to "QN YYYY".
 * e.g. 8108 -> "Q4 2026".
 */
export function orderToQuarter(order: number): string {
  const year = Math.floor((order - 1) / 4);
  const q = ((order - 1) % 4) + 1;
  return `Q${q} ${year}`;
}
