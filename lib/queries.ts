/**
 * Per-request memoised reads for server components.
 *
 * React's `cache()` dedupes within one render pass, so the layout and the
 * page can both ask for the same account data and the database is hit once.
 * SERVER ONLY.
 */
import { cache } from "react";
import { currentUser } from "./auth.ts";
import { getAvoidedTotals, listDisposals, listItems, listWishlist } from "./db.ts";
import { computeStats } from "./stats.ts";

export const getCachedCurrentUser = cache(currentUser);
export const getCachedItems = cache((userId: number) => listItems(userId));
export const getCachedDisposals = cache((userId: number) => listDisposals(userId));
export const getCachedStats = cache((userId: number) =>
  computeStats(getCachedItems(userId), getCachedDisposals(userId))
);
export const getCachedWishlist = cache((userId: number) => listWishlist(userId));
export const getCachedAvoided = cache((userId: number) => getAvoidedTotals(userId));
