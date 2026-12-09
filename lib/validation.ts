import { parseDateOnly, quarterToIso } from "./dates.ts";

/**
 * Parse a monetary field from an API payload.
 * Returns null for absent/empty/null ("I don't know") and rejects negative
 * numbers by returning null (or returning undefined if the field wasn't sent).
 */
export function parseMoneyInput(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Normalize a date input (quarter like "Q4 2026" or ISO "YYYY-MM-DD") to
 * "YYYY-MM-DD", or null if empty/invalid.
 */
export function normalizeDateInput(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  const fromQuarter = quarterToIso(trimmed);
  if (fromQuarter) return fromQuarter;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const isoDate = trimmed.slice(0, 10);
    if (parseDateOnly(isoDate)) return isoDate;
  }
  return null;
}

/**
 * Trim a string field from an API payload, returning fallback if not a non-empty string.
 */
export function cleanText(v: unknown, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  const trimmed = v.trim();
  return trimmed || fallback;
}
