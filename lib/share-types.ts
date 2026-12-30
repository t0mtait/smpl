/**
 * The public shape of a user's declutter report, and its formatters.
 *
 * Kept free of imports on purpose. The share CARD is a client component,
 * and the report BUILDING needs the database -- so the two live apart:
 * this file holds the pure type and formatting, and `lib/share.ts` holds
 * the server-only data access. Importing the database module into a client
 * component fails the build with "Reading from node:sqlite is not handled
 * by plugins".
 */
export interface ShareSnapshot {
  itemsTracked: number;
  itemsOwned: number;
  itemsOffloaded: number;
  itemsSold: number;
  itemsDonated: number;
  inPurgatory: number;
  totalValueOwned: number;
  lifetimeRecovered: number;
  declutterRate: number;
  /** ISO 4217 code of the owner's currency. */
  currency: string;
}

/** Format a number for the card: 2875 -> "2,875". */
export function formatShareNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Format money without cents in the owner's currency: 2875 -> "$2,875" / "€2,875". */
export function formatShareMoney(n: number, currency = "USD"): string {
  const rounded = Math.round(n);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(rounded);
  } catch {
    return `$${rounded.toLocaleString("en-US")}`;
  }
}

/**
 * Pick the largest even font size in `[minPx, maxPx]` whose measured width
 * fits within `maxWidth`, clamping at `minPx`.
 */
export function fitTextFontSize(
  measure: (fontPx: number) => number,
  maxWidth: number,
  maxPx = 44,
  minPx = 20
): number {
  for (let px = maxPx; px > minPx; px -= 2) {
    if (measure(px) <= maxWidth) return px;
  }
  return minPx;
}
