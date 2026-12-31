/**
 * Reading a JSON export back. Pure and client-safe: the account page uses it
 * to show what a file holds, and the API uses it to validate that file.
 *
 * Nothing from the file is trusted. Owner ids, user details and photo paths
 * are never read; old item ids only connect rows within the same file.
 */
import { sanitizeExternalUrl } from "./domain.ts";
import { EXPORT_FORMAT, EXPORT_VERSION } from "./export-format.ts";
import { isIconPreset, type IconPreset } from "./category-icons.ts";
import { normalizeCategory } from "./format.ts";
import {
  cleanText,
  normalizeDateInput,
  parseImportRow,
  parseMoneyInput,
  parsePositiveIntId,
  type ImportRow,
} from "./validation.ts";

export const MAX_RESTORE_BYTES = 10 * 1024 * 1024;
export const MAX_RESTORE_ROWS = 10_000;

export interface RestoreItem extends Omit<ImportRow, "status" | "saleProceeds"> {
  /** The id in the file, used only to connect disposals and decisions. */
  sourceId: number | null;
  status: string;
  purgatoryDate: string | null;
  /** null = not usable, so the time of the restore is recorded instead. */
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RestoreWish {
  name: string;
  category: string;
  subcategory: string;
  price: number | null;
  url: string;
  notes: string;
  priority: number | string | undefined;
  cooldownDays: number | string | undefined;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RestoreDisposal {
  sourceItemId: number | null;
  disposition: "sold" | "donated" | "disposed" | "closed";
  disposedAt: string;
  amount: number | null;
  channel: string;
  notes: string;
}

export interface RestoreDecision {
  outcome: "skipped" | "bought";
  name: string;
  category: string;
  subcategory: string;
  price: number | null;
  paidPrice: number | null;
  cooldownDays: number | null;
  daysWaited: number | null;
  sourceItemId: number | null;
  decidedAt: string | null;
}

export interface RestoreData {
  items: RestoreItem[];
  wishlist: RestoreWish[];
  disposals: RestoreDisposal[];
  decisions: RestoreDecision[];
  categories: { category: string; subcategory: string }[];
  /** Ready-made icons only. Uploaded images, like photos, are not restored. */
  categoryIcons: { category: string; subcategory: string; preset: IconPreset }[];
  /** Rows that could not be used, such as those without a name. */
  invalid: { items: number; wishlist: number; disposals: number; decisions: number };
}

export type ParseBackupResult = { ok: true; data: RestoreData } | { ok: false; error: string };

/** Statuses older databases still hold. Turning them into "owned" would bring items back. */
const LEGACY_STATUSES = ["offloaded", "heavy_use", "occasional_use", "rare_use"];
const DISPOSITIONS = ["sold", "donated", "disposed", "closed"] as const;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** "YYYY-MM-DD HH:MM:SS" (UTC), real and not in the future; otherwise null. */
export function parseTimestamp(v: unknown, now: Date = new Date()): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) return null;
  const date = new Date(`${v.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > now.getTime()) return null;
  // Rejects 31 February and the like, which Date would roll over.
  return date.toISOString().slice(0, 19).replace("T", " ") === v ? v : null;
}

const wholeNumber = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;

export function parseBackup(json: unknown, now: Date = new Date()): ParseBackupResult {
  const bad = (error: string): ParseBackupResult => ({ ok: false, error });
  if (!isRow(json)) return bad("This is not a smpl export.");
  const current = json.format === EXPORT_FORMAT && json.version === EXPORT_VERSION;
  // Exports made before the format was named.
  const legacy =
    json.format === undefined && json.version === undefined && typeof json.exportedAt === "string" && Array.isArray(json.items);
  if (!current && !legacy) return bad("This is not a smpl export, or it is from a newer version.");

  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const items = list(json.items);
  const wishlist = list(json.wishlist);
  const disposals = list(json.disposals);
  const usingDecisions = Array.isArray(json.decisions);
  const decisions = list(usingDecisions ? json.decisions : json.wishlistAvoided);
  const categories = list(json.categories);
  const categoryIcons = list(json.categoryIcons);
  const categoryRows = categories.reduce<number>(
    (n, c) => n + 1 + (isRow(c) ? list(c.subcategories).length : 0),
    0
  );
  if (
    Math.max(items.length, wishlist.length, disposals.length, decisions.length, categoryRows, categoryIcons.length) > MAX_RESTORE_ROWS
  ) {
    return bad(`Too many rows (max ${MAX_RESTORE_ROWS} per list).`);
  }

  const data: RestoreData = {
    items: [],
    wishlist: [],
    disposals: [],
    decisions: [],
    categories: [],
    categoryIcons: [],
    invalid: { items: 0, wishlist: 0, disposals: 0, decisions: 0 },
  };

  for (const raw of items) {
    const row = isRow(raw) ? parseImportRow(raw) : null;
    if (!isRow(raw) || !row) {
      data.invalid.items++;
      continue;
    }
    data.items.push({
      ...row,
      status: LEGACY_STATUSES.includes(raw.status as string) ? (raw.status as string) : row.status,
      sourceId: parsePositiveIntId(raw.id),
      purgatoryDate: normalizeDateInput(raw.purgatoryDate),
      createdAt: parseTimestamp(raw.createdAt, now),
      updatedAt: parseTimestamp(raw.updatedAt, now),
    });
  }

  for (const raw of wishlist) {
    const name = isRow(raw) ? cleanText(raw.name, "", 200) : "";
    if (!isRow(raw) || !name) {
      data.invalid.wishlist++;
      continue;
    }
    const numberOrText = (v: unknown) => (typeof v === "number" || typeof v === "string" ? v : undefined);
    data.wishlist.push({
      name,
      category: normalizeCategory(cleanText(raw.category, "misc", 80)),
      subcategory: cleanText(raw.subcategory, "", 80),
      price: parseMoneyInput(raw.price),
      url: sanitizeExternalUrl(typeof raw.url === "string" ? raw.url : ""),
      notes: cleanText(raw.notes, "", 5000),
      priority: numberOrText(raw.priority),
      cooldownDays: numberOrText(raw.cooldownDays),
      createdAt: parseTimestamp(raw.createdAt, now),
      updatedAt: parseTimestamp(raw.updatedAt, now),
    });
  }

  for (const raw of disposals) {
    const disposedAt = isRow(raw) ? normalizeDateInput(raw.disposedAt) : null;
    const disposition = isRow(raw) ? DISPOSITIONS.find((d) => d === raw.disposition) : undefined;
    if (!isRow(raw) || !disposedAt || !disposition) {
      data.invalid.disposals++;
      continue;
    }
    data.disposals.push({
      sourceItemId: parsePositiveIntId(raw.itemId),
      disposition,
      disposedAt,
      amount: parseMoneyInput(raw.amount),
      channel: cleanText(raw.channel, "", 200),
      notes: cleanText(raw.notes, "", 5000),
    });
  }

  for (const raw of decisions) {
    const name = isRow(raw) ? cleanText(raw.name, "", 200) : "";
    if (!isRow(raw) || !name) {
      data.invalid.decisions++;
      continue;
    }
    // The old "money not spent" list holds skips with a name, price and date.
    const outcome = !usingDecisions || raw.outcome === "skipped" ? "skipped" : raw.outcome === "bought" ? "bought" : null;
    if (!outcome) {
      data.invalid.decisions++;
      continue;
    }
    const category = cleanText(raw.category, "", 80);
    data.decisions.push({
      outcome,
      name,
      category: category ? normalizeCategory(category) : "",
      subcategory: cleanText(raw.subcategory, "", 80),
      price: parseMoneyInput(raw.price),
      paidPrice: parseMoneyInput(raw.paidPrice),
      cooldownDays: wholeNumber(raw.cooldownDays),
      daysWaited: wholeNumber(raw.daysWaited),
      sourceItemId: parsePositiveIntId(raw.itemId),
      decidedAt: parseTimestamp(usingDecisions ? raw.decidedAt : raw.createdAt, now),
    });
  }

  for (const raw of categories) {
    if (!isRow(raw)) continue;
    const category = cleanText(raw.category, "", 80).toLowerCase();
    if (!category) continue;
    data.categories.push({ category, subcategory: "" });
    for (const sub of list(raw.subcategories)) {
      const subcategory = cleanText(sub, "", 80);
      if (subcategory) data.categories.push({ category, subcategory });
    }
  }

  for (const raw of categoryIcons) {
    if (!isRow(raw) || !isIconPreset(raw.preset)) continue;
    const category = cleanText(raw.category, "", 80).toLowerCase();
    if (category) data.categoryIcons.push({ category, subcategory: cleanText(raw.subcategory, "", 80), preset: raw.preset });
  }

  return { ok: true, data };
}

/**
 * Read a request body, counting the bytes that actually arrive. Returns null
 * once they pass `limit`; a Content-Length over it is refused unread.
 */
export async function readLimitedText(req: Request, limit: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") || 0) > limit) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}
