/**
 * Public database API. The implementation lives in lib/db/*; this barrel
 * keeps `@/lib/db` (and the scripts/tests that import `lib/db.ts`) working.
 */
export * from "./db/connection.ts";
export * from "./db/migrations.ts";
export * from "./db/types.ts";
export * from "./db/users.ts";
export * from "./db/items.ts";
export * from "./db/wishlist.ts";
export * from "./db/categories.ts";
export * from "./db/analytics.ts";
export * from "./db/restore.ts";
export * from "./db/deleted.ts";
export { normalizeCategory } from "./format.ts";
