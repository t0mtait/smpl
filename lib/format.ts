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
 * Return conditional color styling for a year string / date.
 * Different colors depending on the year (Q value doesn't matter).
 */
export function getYearStyle(value: string | null | undefined): string {
  if (!value) return "";
  const m = /(\d{4})/.exec(value);
  if (!m) return "";
  const year = parseInt(m[1], 10);
  const styles: Record<number, string> = {
    2026: "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
    2025: "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
    2024: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
    2023: "bg-amber-700/10 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200",
    2022: "bg-rose-700/10 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200",
    2021: "bg-teal-700/10 text-teal-800 dark:bg-teal-400/15 dark:text-teal-200",
    2020: "bg-orange-700/10 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200",
    2019: "bg-indigo-700/10 text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-200",
    2018: "bg-fuchsia-700/10 text-fuchsia-800 dark:bg-fuchsia-400/15 dark:text-fuchsia-200",
  };
  if (styles[year]) return styles[year];
  const palette = [
    "bg-lime-700/10 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
    "bg-cyan-700/10 text-cyan-800 dark:bg-cyan-400/15 dark:text-cyan-200",
    "bg-pink-700/10 text-pink-800 dark:bg-pink-400/15 dark:text-pink-200",
    "bg-yellow-700/10 text-yellow-800 dark:bg-yellow-400/15 dark:text-yellow-200",
  ];
  return palette[Math.abs(year) % palette.length];
}

export function relativeDays(days: number | null): string {
  if (days === null) return "—";
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} mo ago`;
  const years = days / 365;
  return `${years.toFixed(1)} yr ago`;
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
  clothing: "bg-rose-700/10 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200",
  electronics: "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
  home: "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
  kitchen: "bg-amber-700/10 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200",
  sports: "bg-lime-700/10 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
  hobbies: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
  tools: "bg-orange-700/10 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200",
  misc: "bg-stone-700/10 text-stone-800 dark:bg-stone-400/15 dark:text-stone-200",
  // Legacy aliases
  furniture: "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
  appliance: "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
  computer: "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
  phone: "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
  console: "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
  hobby: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
  toys: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
  books: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
  entertainment: "bg-purple-700/10 text-purple-800 dark:bg-purple-400/15 dark:text-purple-200",
  camping: "bg-lime-700/10 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
  health: "bg-lime-700/10 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
  vehicle: "bg-orange-700/10 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200",
  documents: "bg-stone-700/10 text-stone-800 dark:bg-stone-400/15 dark:text-stone-200",
  jewelry: "bg-stone-700/10 text-stone-800 dark:bg-stone-400/15 dark:text-stone-200",
  christmas: "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
  uncategorized: "bg-stone-700/10 text-stone-800 dark:bg-stone-400/15 dark:text-stone-200",
};

const CATEGORY_PALETTE = [
  "bg-sky-700/10 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
  "bg-amber-700/10 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200",
  "bg-emerald-700/10 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
  "bg-rose-700/10 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200",
  "bg-violet-700/10 text-violet-800 dark:bg-violet-400/15 dark:text-violet-200",
  "bg-orange-700/10 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200",
  "bg-cyan-700/10 text-cyan-800 dark:bg-cyan-400/15 dark:text-cyan-200",
  "bg-fuchsia-700/10 text-fuchsia-800 dark:bg-fuchsia-400/15 dark:text-fuchsia-200",
  "bg-lime-700/10 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
  "bg-indigo-700/10 text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-200",
  "bg-yellow-700/10 text-yellow-800 dark:bg-yellow-400/15 dark:text-yellow-200",
  "bg-pink-700/10 text-pink-800 dark:bg-pink-400/15 dark:text-pink-200",
  "bg-teal-700/10 text-teal-800 dark:bg-teal-400/15 dark:text-teal-200",
  "bg-blue-700/10 text-blue-800 dark:bg-blue-400/15 dark:text-blue-200",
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
