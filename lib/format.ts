import { TERMINAL_STATUSES, isOffloadedItem } from "./domain.ts";

export const SUPPORTED_CURRENCIES = [
  { code: "USD", symbol: "$", label: "USD ($) - US Dollar" },
  { code: "EUR", symbol: "€", label: "EUR (€) - Euro" },
  { code: "GBP", symbol: "£", label: "GBP (£) - British Pound" },
  { code: "CAD", symbol: "CA$", label: "CAD ($) - Canadian Dollar" },
  { code: "AUD", symbol: "A$", label: "AUD ($) - Australian Dollar" },
  { code: "JPY", symbol: "¥", label: "JPY (¥) - Japanese Yen" },
  { code: "CNY", symbol: "¥", label: "CNY (¥) - Chinese Yuan" },
  { code: "INR", symbol: "₹", label: "INR (₹) - Indian Rupee" },
  { code: "CHF", symbol: "CHF", label: "CHF - Swiss Franc" },
  { code: "NZD", symbol: "NZ$", label: "NZD ($) - New Zealand Dollar" },
  { code: "SGD", symbol: "SG$", label: "SGD ($) - Singapore Dollar" },
  { code: "HKD", symbol: "HK$", label: "HKD ($) - Hong Kong Dollar" },
  { code: "SEK", symbol: "kr", label: "SEK (kr) - Swedish Krona" },
  { code: "NOK", symbol: "kr", label: "NOK (kr) - Norwegian Krone" },
  { code: "DKK", symbol: "kr", label: "DKK (kr) - Danish Krone" },
  { code: "BRL", symbol: "R$", label: "BRL (R$) - Brazilian Real" },
  { code: "MXN", symbol: "MX$", label: "MXN ($) - Mexican Peso" },
] as const;

let clientCurrency = "USD";

export function setClientCurrency(code: string): void {
  if (code && typeof code === "string") {
    clientCurrency = code.toUpperCase();
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.dataset.currency = clientCurrency;
    }
  }
}

export function getClientCurrency(): string {
  if (typeof document !== "undefined" && document.documentElement?.dataset?.currency) {
    return document.documentElement.dataset.currency;
  }
  return clientCurrency;
}

export function getCurrencySymbol(currency?: string): string {
  const code = (currency || getClientCurrency()).toUpperCase();
  const match = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  if (match) return match.symbol;
  try {
    const formatted = (0).toLocaleString("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    return formatted.replace(/[\d\s,.]/g, "") || "$";
  } catch {
    return "$";
  }
}

/**
 * Money formatter. `null` means "never recorded" and renders as an em dash —
 * never as $0, which would be a claim we cannot back up.
 */
export function formatMoney(value: number | null | undefined, currency?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const curr = (currency || getClientCurrency()).toUpperCase();
  try {
    return value.toLocaleString("en-US", {
      style: "currency",
      currency: curr,
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    });
  } catch {
    return value.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    });
  }
}

/** True when a monetary value was never recorded. */
export function isUnknownMoney(value: number | null | undefined): boolean {
  return value === null || value === undefined || !Number.isFinite(value);
}

/** "Today", "1 day", "42 days", or a dash when the date is unknown. */
export function formatDays(days: number | null): string {
  return days === null ? "—" : days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const trimmed = value.trim();
  if (!trimmed) return "—";

  // Check for leading date part YYYY-MM-DD (e.g. from ISO or SQLite 'YYYY-MM-DD HH:MM:SS')
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (dateMatch) {
    const y = parseInt(dateMatch[1], 10);
    const m = parseInt(dateMatch[2], 10) - 1;
    const d = parseInt(dateMatch[3], 10);
    const dateObj = new Date(y, m, d);
    return dateObj.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }

  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }
  return trimmed;
}

/** Runs of quarters in the same year, in order: where each starts, and how many it has. */
export function quarterYears(quarters: string[]): { year: string; start: number; count: number }[] {
  const years: { year: string; start: number; count: number }[] = [];
  quarters.forEach((quarter, start) => {
    const year = formatQuarter(quarter).split(" ")[0];
    const last = years.at(-1);
    if (last?.year === year) last.count += 1;
    else years.push({ year, start, count: 1 });
  });
  return years;
}

/**
 * Format a calendar date or quarter string as "QN YYYY" (e.g. "Q3 2024").
 * Returns an em dash for missing values.
 */
export function formatQuarter(value: string | null | undefined): string {
  if (!value) return "—";
  const trimmed = value.trim();
  if (!trimmed) return "—";

  // Check for "QN YYYY"
  const qy = /^Q([1-4])\s*(\d{4})$/i.exec(trimmed);
  if (qy) return `${qy[2]} Q${qy[1]}`;

  // Check for already in "YYYY QN" or "YYYY-QN"
  const yq = /^(\d{4})[-\s]*Q([1-4])$/i.exec(trimmed);
  if (yq) return `${yq[1]} Q${yq[2]}`;

  // Check for ISO date "YYYY-MM-DD" or "YYYY-MM"
  const iso = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(trimmed);
  if (iso) {
    const year = iso[1];
    const month = parseInt(iso[2], 10);
    if (month >= 1 && month <= 12) {
      const q = Math.ceil(month / 3);
      return `${year} Q${q}`;
    }
  }

  // Fallback to Date object parsing
  const d = new Date(trimmed.includes("T") ? trimmed : `${trimmed}T00:00:00`);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const q = Math.ceil(month / 3);
    return `Q${q} ${year}`;
  }

  return trimmed;
}

/**
 * The chip palette: eight muted Warm Paper pairs, each a text colour with
 * a matching soft surface. Chips are labels, not signals, so they stay
 * low-saturation and never use a stock Tailwind colour.
 *
 * Written out in full on purpose. Tailwind only generates classes it can
 * find as complete strings, so building these from a number drops them all.
 */
const CHIP_STYLES = [
  "bg-chip-1-soft text-chip-1",
  "bg-chip-2-soft text-chip-2",
  "bg-chip-3-soft text-chip-3",
  "bg-chip-4-soft text-chip-4",
  "bg-chip-5-soft text-chip-5",
  "bg-chip-6-soft text-chip-6",
  "bg-chip-7-soft text-chip-7",
  "bg-chip-8-soft text-chip-8",
] as const;

export function chipStyle(n: number): string {
  return CHIP_STYLES[(n - 1) % CHIP_STYLES.length];
}

/**
 * Return conditional color styling for a year string / date.
 * Different colors depending on the year (Q value doesn't matter).
 */
export function getYearStyle(value: string | null | undefined): string {
  if (!value) return "";
  const m = /(\d{4})/.exec(value);
  if (!m) return "";
  const year = parseInt(m[1], 10);
  // Recent years walk the palette in order; older ones wrap around.
  const offset = 2026 - year;
  if (offset >= 0) return chipStyle(offset + 1);
  return chipStyle((Math.abs(year) % 8) + 1);
}

export const STATUS_LABELS: Record<string, string> = {
  heavy_use: "Heavy",
  occasional_use: "Occasional",
  rare_use: "Rare",
  purgatory: "Purgatory",
  offloaded_sold: "Offloaded ($)",
  offloaded: "Offloaded",
  listed: "Listed",
  owned: "Owned",
  sold: "Sold",
  donated: "Donated",
  disposed: "Disposed",
  closed: "Closed",
};

export const STATUS_STYLES: Record<string, string> = {
  heavy_use: "bg-accent-soft text-accent",
  occasional_use: "bg-warn-soft text-warn",
  rare_use: "bg-danger-soft text-danger",
  purgatory: "bg-clay-soft text-clay",
  offloaded_sold: "bg-accent-soft text-accent",
  offloaded: "bg-wash text-muted",
  listed: "bg-warn-soft text-warn",
  owned: "bg-warn-soft text-warn",
  sold: "bg-accent-soft text-accent",
  donated: "bg-wash text-muted",
  disposed: "bg-wash text-muted",
  closed: "bg-wash text-muted",
};

export function getItemStatusInfo(item: {
  status: string;
  useFrequency?: string;
  priority?: string;
  currentValue?: number | null;
  offloadedDate?: string | null;
  disposalAmount?: number | null;
}): { key: string; label: string; style: string; isSold?: boolean } {
  if (item.status === "purgatory") {
    return {
      key: "purgatory",
      label: "Purgatory",
      style: STATUS_STYLES.purgatory,
    };
  }

  const isOffloaded = isOffloadedItem(item);

  if (isOffloaded) {
    const hasDollar =
      item.status === "sold" ||
      (item.disposalAmount !== null && item.disposalAmount !== undefined && item.disposalAmount > 0);
    if (hasDollar) {
      return {
        key: "offloaded_sold",
        label: "Offloaded ($)",
        style: STATUS_STYLES.offloaded_sold,
        isSold: true,
      };
    }
    return {
      key: "offloaded",
      label: "Offloaded",
      style: STATUS_STYLES.offloaded,
      isSold: false,
    };
  }

  const freq = item.useFrequency || "";
  if (freq === "daily" || freq === "weekly" || item.status === "heavy_use") {
    return {
      key: "heavy_use",
      label: "Heavy",
      style: STATUS_STYLES.heavy_use,
    };
  }
  if (freq === "rare" || freq === "never" || item.status === "rare_use") {
    return {
      key: "rare_use",
      label: "Rare",
      style: STATUS_STYLES.rare_use,
    };
  }

  return {
    key: "occasional_use",
    label: "Occasional",
    style: STATUS_STYLES.occasional_use,
  };
}

/**
 * Terminal states: the item is no longer in the inventory. "closed" means it
 * went away without a recorded outcome — not a sale, not a donation.
 */
export { TERMINAL_STATUSES };

export const FREQUENCY_LABELS: Record<string, string> = {
  daily: "Heavy",
  monthly: "Occasional",
  rare: "Rare",
  weekly: "Weekly",
  seasonal: "Seasonal",
  never: "Never used",
  unknown: "Unknown",
};

export const CATEGORIES = [
  "clothing",
  "electronics",
  "home",
  "kitchen",
  "sports",
  "hobbies",
  "tools",
  "misc",
];

export function normalizeCategory(cat: string | null | undefined): string {
  if (!cat || !cat.trim()) return "misc";
  const c = cat.trim().toLowerCase();
  if (c === "computer" || c === "phone" || c === "console" || c === "tech") return "electronics";
  if (c === "furniture" || c === "appliance" || c === "christmas") return "home";
  if (c === "hobby" || c === "toys" || c === "books" || c === "entertainment") return "hobbies";
  if (c === "camping" || c === "health" || c === "outdoor" || c === "fitness") return "sports";
  if (c === "vehicle") return "tools";
  if (c === "documents" || c === "jewelry" || c === "uncategorized") return "misc";
  return c;
}

/** Capitalize the first letter of each word in a category string. */
export function formatCategory(category: string | null | undefined): string {
  if (!category) return "Uncategorized";
  return category
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export const CATEGORY_STYLES: Record<string, string> = {
  clothing: chipStyle(7),
  electronics: chipStyle(3),
  home: chipStyle(1),
  kitchen: chipStyle(4),
  sports: chipStyle(6),
  hobbies: chipStyle(5),
  tools: chipStyle(2),
  misc: chipStyle(8),
  // Legacy aliases
  furniture: chipStyle(1),
  appliance: chipStyle(1),
  computer: chipStyle(3),
  phone: chipStyle(3),
  console: chipStyle(3),
  hobby: chipStyle(5),
  toys: chipStyle(5),
  books: chipStyle(5),
  entertainment: chipStyle(5),
  camping: chipStyle(6),
  health: chipStyle(6),
  vehicle: chipStyle(2),
  documents: chipStyle(8),
  jewelry: chipStyle(8),
  christmas: chipStyle(1),
  uncategorized: chipStyle(8),
};

const CATEGORY_PALETTE = [
  chipStyle(3),
  chipStyle(4),
  chipStyle(1),
  chipStyle(7),
  chipStyle(5),
  chipStyle(2),
  chipStyle(6),
  chipStyle(8),
];

export function getCategoryStyle(category: string | null | undefined): string {
  if (!category) return CATEGORY_STYLES.uncategorized;
  const key = category.trim().toLowerCase();
  if (CATEGORY_STYLES[key]) return CATEGORY_STYLES[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i);
    hash |= 0;
  }
  return CATEGORY_PALETTE[Math.abs(hash) % CATEGORY_PALETTE.length];
}

export function getSubcategoryStyle(
  subcategory: string | null | undefined,
  category: string | null | undefined
): string {
  if (!subcategory || !subcategory.trim()) {
    return "bg-wash text-muted";
  }
  const catStyle = getCategoryStyle(category);
  const key = subcategory.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i);
    hash |= 0;
  }
  let idx = Math.abs(hash) % CATEGORY_PALETTE.length;
  if (CATEGORY_PALETTE[idx] === catStyle) {
    idx = (idx + 1) % CATEGORY_PALETTE.length;
  }
  return CATEGORY_PALETTE[idx];
}
