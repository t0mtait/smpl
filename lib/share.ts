import { getUserById } from "./db.ts";
import { getStats } from "./stats.ts";
import { ShareSnapshot } from "./share-types.ts";

export type { ShareSnapshot };
export { formatShareMoney, formatShareNumber } from "./share-types.ts";

/**
 * Build the public report snapshot for one account.
 *
 * SERVER ONLY. This reaches the database, so it must never be imported by
 * a client component -- see `lib/share-types.ts` for the pure parts.
 *
 * Only AGGREGATE counts and money are exposed. Item names, descriptions,
 * locations, photos and prices are deliberately absent: a share card that
 * leaked "Canon EOS R5, $2,400, in the hall closet" would be a privacy
 * disaster, and the aggregate numbers are what makes the card worth
 * sharing anyway.
 */
export function buildShareSnapshot(userId: number): ShareSnapshot {
  const s = getStats(userId);
  return {
    itemsTracked: s.totalItems,
    itemsOwned: s.ownedItems,
    itemsOffloaded:
      s.soldItems + s.donatedItems + s.disposedItems + s.closedItems,
    itemsSold: s.soldItems,
    itemsDonated: s.donatedItems,
    inPurgatory: 0, // the caller has the item list and fills this in
    totalValueOwned: Math.round(s.totalValueOwned),
    lifetimeRecovered: Math.round(s.lifetimeSalesEarnings),
    declutterRate: Math.round(s.declutterRate),
    currency: getUserById(userId)?.currency || "USD",
  };
}
