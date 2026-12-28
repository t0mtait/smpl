import { parseDateOnly, quarterToIso } from "./dates.ts";
import { normalizeCategory } from "./format.ts";
import { VALID_ITEM_STATUSES, VALID_PRIORITIES, VALID_USE_FREQUENCIES } from "./domain.ts";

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

/** A price from a link, as text for a price field: in cents, or "" if it is not a price. */
export function priceFieldText(raw: string | null): string {
  const text = raw?.trim();
  if (!text) return "";
  const price = Number(text);
  if (!Number.isFinite(price) || price < 0) return "";
  const rounded = Number(price.toFixed(2));
  // A tiny price must not become "free".
  if (rounded === 0 && price > 0) return "";
  return String(rounded);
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
 * Optionally clamps the result to `maxLength` characters.
 */
export function cleanText(v: unknown, fallback = "", maxLength?: number): string {
  if (typeof v !== "string") return fallback;
  let trimmed = v.trim();
  if (maxLength !== undefined && trimmed.length > maxLength) trimmed = trimmed.slice(0, maxLength);
  return trimmed || fallback;
}

/** A positive integer id (route params, JSON ids), or null. */
export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

/** A trimmed, lower-cased, plausibly valid email address, or null. */
export function parseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** The caller's IP: first x-forwarded-for hop, x-real-ip, cf-connecting-ip, else "unknown". */
export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0].trim();
    if (first) return first.slice(0, 64);
  }
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf.slice(0, 64);
  return "unknown";
}

/* ------------------------------------------------------------ item payloads */

export const MAX_IMPORT_ROWS = 2000;

type Status = (typeof VALID_ITEM_STATUSES)[number];
type Frequency = (typeof VALID_USE_FREQUENCIES)[number];
type PriorityValue = (typeof VALID_PRIORITIES)[number];

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

export interface ParsedItemFields {
  name?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  quality?: string;
  description?: string;
  location?: string;
  purchaseDate?: string | null;
  offloadedDate?: string | null;
  purgatoryDate?: string | null;
  purchasePrice?: number | null;
  currentValue?: number | null;
  status?: Status;
  lastUsedAt?: string | null;
  useFrequency?: Frequency;
  priority?: PriorityValue;
}

/** Pull the recognised, validated fields out of a body. Only keys present are returned. */
function parseItemFields(body: Record<string, unknown>): ParsedItemFields {
  const out: ParsedItemFields = {};
  if ("name" in body) out.name = cleanText(body.name, "", 200);
  if ("brand" in body) out.brand = cleanText(body.brand, "", 120);
  if ("category" in body) out.category = normalizeCategory(cleanText(body.category, "misc", 80));
  if ("subcategory" in body) out.subcategory = cleanText(body.subcategory, "", 80);
  if ("quality" in body) out.quality = cleanText(body.quality, "", 40);
  if ("description" in body) out.description = cleanText(body.description, "", 5000);
  if ("location" in body) out.location = cleanText(body.location, "", 200);
  if ("purchaseDate" in body) out.purchaseDate = normalizeDateInput(body.purchaseDate);
  if ("offloadedDate" in body) out.offloadedDate = normalizeDateInput(body.offloadedDate);
  if ("purgatoryDate" in body) out.purgatoryDate = normalizeDateInput(body.purgatoryDate);
  // Blank / null money means "unknown" (null). A malformed value is ignored
  // rather than silently wiped to unknown, and is never coerced to 0.
  for (const key of ["purchasePrice", "currentValue"] as const) {
    if (!(key in body)) continue;
    const raw = body[key];
    if (raw === null || raw === undefined || raw === "") {
      out[key] = null;
    } else {
      const parsed = parseMoneyInput(raw);
      if (parsed !== null) out[key] = parsed;
    }
  }
  if ("lastUsedAt" in body) out.lastUsedAt = normalizeDateInput(body.lastUsedAt);
  const status = oneOf(body.status, VALID_ITEM_STATUSES);
  if (status) out.status = status;
  const freq = oneOf(body.useFrequency, VALID_USE_FREQUENCIES);
  if (freq) out.useFrequency = freq;
  const priority = oneOf(body.priority, VALID_PRIORITIES);
  if (priority) out.priority = priority;
  return out;
}

export type ItemCreatePayload =
  | { ok: true; value: Required<Pick<ParsedItemFields, "name" | "category" | "description" | "location" | "status" | "useFrequency" | "priority">> & ParsedItemFields & { purchaseDate: string | null; purchasePrice: number | null; currentValue: number | null; lastUsedAt: string | null } }
  | { ok: false; error: string };

/** Validate the body of POST /api/items. photoPath is never accepted here. */
export function parseItemCreatePayload(body: Record<string, unknown>): ItemCreatePayload {
  const f = parseItemFields(body);
  if (!f.name) return { ok: false, error: "Name is required" };
  return {
    ok: true,
    value: {
      ...f,
      name: f.name,
      category: f.category ?? "misc",
      description: f.description ?? "",
      location: f.location ?? "",
      purchaseDate: f.purchaseDate ?? null,
      purchasePrice: f.purchasePrice ?? null,
      currentValue: f.currentValue ?? null,
      lastUsedAt: f.lastUsedAt ?? null,
      status: f.status ?? "owned",
      useFrequency: f.useFrequency ?? "unknown",
      priority: f.priority ?? "auto",
    },
  };
}

export type ItemPatchPayload =
  | { ok: true; value: ParsedItemFields; clearPhoto: boolean }
  | { ok: false; error: string };

/**
 * Validate the body of PATCH /api/items/[id]. Only keys that were sent are
 * returned. `photoPath` may only be `null` (remove the photo); any string is
 * ignored so a caller can never point an item at someone else's file.
 */
export function parseItemPatchPayload(body: Record<string, unknown>): ItemPatchPayload {
  const f = parseItemFields(body);
  if ("name" in body && !f.name) return { ok: false, error: "Name cannot be empty" };
  return { ok: true, value: f, clearPhoto: "photoPath" in body && body.photoPath === null };
}

export interface ImportRow {
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  quality: string;
  description: string;
  location: string;
  purchaseDate: string | null;
  offloadedDate: string | null;
  purchasePrice: number | null;
  currentValue: number | null;
  status: Status;
  lastUsedAt: string | null;
  useFrequency: Frequency;
  priority: PriorityValue;
  /** Present only when the source row carried a proceeds column. */
  saleProceeds?: number | null;
}

/** One row of a CSV import or a restored export, or null if it has no name. */
export function parseImportRow(record: Record<string, unknown>): ImportRow | null {
  const f = parseItemFields(record);
  if (!f.name) return null;
  const item: ImportRow = {
    name: f.name,
    brand: f.brand ?? "",
    category: f.category ?? "misc",
    subcategory: f.subcategory ?? "",
    quality: f.quality ?? "",
    description: f.description ?? "",
    location: f.location ?? "",
    purchaseDate: f.purchaseDate ?? null,
    offloadedDate: f.offloadedDate ?? null,
    purchasePrice: f.purchasePrice ?? null,
    currentValue: f.currentValue ?? null,
    status: f.status ?? "owned",
    lastUsedAt: f.lastUsedAt ?? null,
    useFrequency: f.useFrequency ?? "unknown",
    priority: f.priority ?? "auto",
  };
  // Keep sale proceeds on the row they belong to. A later skip must not
  // slide one item's proceeds onto the next.
  if ("saleProceeds" in record) item.saleProceeds = parseMoneyInput(record.saleProceeds);
  return item;
}

/** Validate and sanitise the `items` array of /api/items/import. */
export function parseImportItemsPayload(
  rawItems: unknown
): { ok: true; items: ImportRow[]; skipped: number } | { ok: false; error: string } {
  if (!Array.isArray(rawItems)) return { ok: false, error: "items must be an array" };
  if (rawItems.length === 0) return { ok: false, error: "No items to import" };
  if (rawItems.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `Too many rows (max ${MAX_IMPORT_ROWS})` };
  }
  const items: ImportRow[] = [];
  let skipped = 0;
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      skipped++;
      continue;
    }
    const item = parseImportRow(raw as Record<string, unknown>);
    if (!item) {
      skipped++;
      continue;
    }
    items.push(item);
  }
  return { ok: true, items, skipped };
}
