/**
 * Shared domain constants and predicates.
 *
 * Pure and client-safe: no database, no server-only imports.
 */

import { daysSinceDateIn, instantToDateIn } from "./dates.ts";

export const TERMINAL_STATUSES = ["sold", "donated", "disposed", "closed"] as const;
export const VALID_ITEM_STATUSES = [
  "owned",
  "purgatory",
  "sold",
  "donated",
  "disposed",
  "closed",
] as const;
export const VALID_USE_FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
  "seasonal",
  "rare",
  "never",
  "unknown",
] as const;
export const VALID_PRIORITIES = ["auto", "keep", "get_rid"] as const;

/**
 * The one definition of "offloaded": the item has reached a terminal status
 * (or the legacy "offloaded" status). An owned item that merely has a planned
 * offload date (an estimated end of life) is NOT offloaded.
 */
export function isOffloadedItem(item: { status: string; offloadedDate?: string | null }): boolean {
  return (
    (TERMINAL_STATUSES as readonly string[]).includes(item.status) || item.status === "offloaded"
  );
}

export function isPurgatoryItem(item: { status: string }): boolean {
  return item.status === "purgatory";
}

export function isActiveOwnedItem(item: { status: string }): boolean {
  return item.status === "owned";
}

/**
 * Make a user-entered link safe to put in an href. Only http(s) survives;
 * `javascript:`, `data:`, `file:` and friends become "". A bare hostname like
 * "example.com/x" gets https:// prepended.
 */
export function sanitizeExternalUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  let candidate = trimmed;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(candidate);
  if (!hasScheme || /^[^/\s:]+:\d+(\/|$)/.test(candidate)) {
    // "example.com/path" or "host:8080/path" (a port, not a scheme)
    if (/^[^\s/:]+\.[^\s/:]+/.test(candidate) || /^[^/\s:]+:\d+(\/|$)/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else if (!hasScheme) {
      return "";
    }
  }
  if (/^\/\//.test(trimmed)) return "";
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (!url.hostname) return "";
    return candidate;
  } catch {
    return "";
  }
}

/**
 * Only allow same-site, single-slash relative paths as redirect targets.
 * Rejects "//evil.com", "/\evil.com" and absolute URLs.
 */
export function safeReturnTo(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\")) return raw;
  return fallback;
}

/** Whole days a wishlist item has been waiting in `tz` (never negative). */
export function wishlistDaysWaiting(item: { createdAt: string }, tz: string, now?: Date): number {
  return Math.max(0, daysSinceDateIn(instantToDateIn(item.createdAt, tz), tz, now) ?? 0);
}

/** How long a deleted item or photo can still be brought back. */
export const PHOTO_TRASH_DAYS = 30;

export type QuarterlySegmentTone = "green" | "red" | "flat";

/**
 * Tone for a quarterly chart segment between consecutive quarters:
 * - count: up = red, down = green, equal = flat
 * - value: up = green, down = red, equal = flat
 */
export function quarterlySegmentTone(
  prev: number,
  next: number,
  metric: "count" | "value"
): QuarterlySegmentTone {
  if (next === prev) return "flat";
  if (metric === "count") return next > prev ? "red" : "green";
  return next > prev ? "green" : "red";
}
