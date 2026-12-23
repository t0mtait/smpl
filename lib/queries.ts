/**
 * Per-request memoised reads for server components.
 *
 * React's `cache()` dedupes within one render pass, so the layout and the
 * page can both ask for the same account data and the database is hit once.
 * SERVER ONLY.
 */
import { cache } from "react";
import { currentUser } from "./auth.ts";
import { getAvoidedTotals, getUserById, listDisposals, listItems, listWishlist } from "./db.ts";
import { computeStats } from "./stats.ts";

// These reads pull in node:sqlite, so this module must never reach a client
// bundle. A guard costs nothing and fails loudly instead of mysteriously.
if (typeof window !== "undefined") {
  throw new Error("lib/queries.ts is server-only.");
}

export const getCachedCurrentUser = cache(currentUser);
export const getCachedItems = cache((userId: number) => listItems(userId));
export const getCachedDisposals = cache((userId: number) => listDisposals(userId));
export const getCachedStats = cache((userId: number) =>
  computeStats(getCachedItems(userId), getCachedDisposals(userId), getUserById(userId)?.timezone)
);
export const getCachedWishlist = cache((userId: number) => listWishlist(userId));
export const getCachedAvoided = cache((userId: number) => getAvoidedTotals(userId));
