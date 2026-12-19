# smpl. — Engineering & Product Remediation Spec (`specs.md`)

> **Target implementer:** Claude Sonnet 5.5 (autonomous coding agent)  
> **Repository:** `/home/tom/Repositories/smpl`  
> **Stack:** Next.js 15 (App Router), React 19, TypeScript 5, Node.js 22 built-in `node:sqlite`, Tailwind CSS v3 (Warm Paper CSS-variable token system), Stripe SDK, AWS S3 SDK (Cloudflare R2).

---

## 0. Agent Instructions & Hard Invariants

Read this entire specification before modifying code. Execute in the **Phased Execution Order** below so foundational refactors (`lib/db/*`, `lib/domain.ts`, `lib/validation.ts`) happen before route and UI edits, avoiding double work.

### Non-Negotiable Invariants
1. **Preserve existing SQLite databases:** Migrations must upgrade existing `declutter.db` / `smpl.db` files non-destructively without data loss. Never delete or modify anything in `data/` or `.env.local`.
2. **Nullable money contract:** `null` means *"never recorded"* (renders as `—`), while `0` means *"genuinely free"*. Never coerce blank inputs to `0`.
3. **Calendar-date contract:** Dates (`purchase_date`, `purgatory_date`, `disposed_at`, etc.) are local calendar strings (`YYYY-MM-DD`), never UTC-shifted via `new Date().toISOString().slice(0, 10)`. Always use helpers from `lib/dates.ts`.
4. **Barrel compatibility:** When splitting `lib/db.ts` into `lib/db/*.ts`, keep `lib/db.ts` as a barrel re-exporting the full public API so existing imports (`@/lib/db`, `../lib/db.ts` in scripts & tests) keep working.
5. **Keep Docker & test runner in sync:** `Dockerfile` (lines 45–50) explicitly copies `lib/*.ts` files for container CLI scripts, and `scripts/run-tests.mjs` explicitly compiles a list of `.ts` files via `tsc`. Update both whenever files in `lib/` are added, moved, split, or deleted.
6. **Zero unnecessary dependencies:** Prefer small, typed, zero-dependency utilities in `lib/validation.ts` rather than adding heavy npm dependencies (keep `package.json` lean and compatible with `scripts/run-tests.mjs` + `node --experimental-strip-types`).
7. **Warm Paper WCAG AA compliance:** Both `node scripts/contrast-check-css.mjs app/globals.css templates/contrast-pairs.json` and `node scripts/token-coverage.mjs` must pass with 0 failures after styling changes.
8. **Verification gate:** Before finishing, every check in **Section 9 (Verification Checklist)** must pass with exit code `0`.

### Explicitly Out of Scope (Do NOT Implement)
- Cooldown email opt-out, the daily reminder call, password reset, and account deletion shipped with GOSMPL-1, GOSMPL-2, and GOSMPL-3. Do not remove them. Still do **not** build Purgatory email reminders.
- Do **not** remove the JSON download that every plan can use, or the typed account-deletion confirmation.
- Do **not** remove or alter existing Stripe price IDs (`STRIPE_PRICES`) or remove the 3 billing interval options on `/account` (except removing `"Coming Soon!"` filler and hiding *"Switch to Free Trial"* for already-Pro users).
- Do **not** drop the `offloaded_date` DB column or delete user data stored in it (clarify its label/semantics instead).
- Do **not** introduce an external database, ORM, or third-party component library.

---

## Execution Roadmap

Execute phases sequentially, running `npm test` and `npx tsc --noEmit` at the end of each phase:

1. **Phase 1 — Backend Foundation:** Versioned SQLite migrations + `busy_timeout`, split `lib/db.ts` into `lib/db/*`, centralize `lib/domain.ts` & `lib/validation.ts` & `lib/stripe.ts`, serialize & prune R2 backups, wrap multi-statement DB writes in transactions, cut dead libs (`lib/share-image.ts`, `lib/scoring.ts`).
2. **Phase 2 — Security & Critical API Fixes:** Lock down subscription self-upgrade, Stripe webhook secret & `session_id` ownership, cross-tenant `photoPath` IDOR, admin-only `/api/backup` & `/api/storage/cleanup`, OAuth open redirect & `verified_email`, wishlist URL sanitization, IP-scoped rate limiting.
3. **Phase 3 — Functional & Data-Integrity Fixes + Query Deduplication:** Dashboard/stats consistency, duplicate-item photo safety, `disposeItem`/`offloadItem` parity, export fixes, Share currency support, wishlist skip vs. delete + undo restoration, OAuth password setup & email validation, React `cache()` query dedup, Wishlist SSR `initialItems`, ESLint flat config + `npm run check`.
4. **Phase 4 — Styling & Design System:** Local self-hosted fonts (`Inter` + `Instrument Serif` or `Fraunces`), fix broken Tailwind classes, replace hardcoded Tailwind palette colors with Warm Paper semantic tokens, align Share canvas fonts, remove `.rainbow-gradient`, add mobile `ThemeToggle`.
5. **Phase 5 — Wording, Copy, Positioning & Feature Cuts:** Reconcile `/welcome` and logged-in app narrative, fix all copy contradictions & stale references, cut dead components/exports, cut `/share` from desktop sidebar nav, cut invisible `"Mark Keep"` bulk action.
6. **Phase 6 — UI Decomposition, Layout/UX Overhaul, Photo/Location Rendering & 5-Second Undo Toast:** Build `UndoToastProvider`, shared table hooks/components, unified `ItemEditorDrawer` (with photos & location), refactor the 5 client mega-files (`ItemsClient`, `PurgatoryClient`, `OffloadedClient`, `WishlistClient`, `AccountClient`), upgrade Dashboard with actionable "Needs your decision" strip, mobile card list, configurable page sizes, Wishlist quick-add bar, Sankey mobile/touch improvements, `ImportModal` drag-and-drop, `/` shortcut fix, and `/items/[id]` photo/location/single-edit cleanup.
7. **Phase 7 — Test Updates & Full Verification.**

---

## Phase 1: Backend Foundation, Architecture & Dead Lib Cuts

### 1.1 Versioned SQLite Migrations & `PRAGMA busy_timeout`
**Current files:** `lib/db.ts` (lines 159–316), `lib/schema.sql`  
**Problems:**
- `getDb()` never sets `PRAGMA busy_timeout`, so concurrent writes or `VACUUM INTO` backups can immediately fail with `SQLITE_BUSY`.
- Every cold start runs 18 `ensureColumn()` calls + 7 full-table backfill/consolidation `UPDATE` passes, swallowing errors with empty `catch {}` blocks.
- Multi-statement mutations (`deleteItem`, `disposeItem`, `offloadItem`, `restoreItem`, `convertWishlistItemToInventory`, `renameUserCategory`, `deleteUserCategory`, `items/bulk`) run without transactions.

**Requirements:**
1. Immediately after opening `DatabaseSync` in connection setup, set:
   ```sql
   PRAGMA journal_mode = WAL;
   PRAGMA foreign_keys = ON;
   PRAGMA busy_timeout = 5000;
   ```
2. Implement versioned migrations via `PRAGMA user_version` in `lib/db/migrations.ts`:
   - Read current `user_version` (`SELECT user_version` via `PRAGMA user_version`).
   - Run `lib/schema.sql` (`CREATE TABLE IF NOT EXISTS ...`) on fresh DBs (`version === 0`), then execute ordered migration steps `v1`, `v2`, ... inside explicit transactions (`BEGIN` / `COMMIT` / `ROLLBACK`), updating `PRAGMA user_version = N` after each migration.
   - **Migration v1 (Legacy consolidation):** Wrap all existing idempotent upgrades (`ensureColumn` checks, `migrateMoneyColumns`, `adoptOrphans`, `backfillBrandAndQuality`, `migrateWishlistPriority`, `consolidateTopQuality`, `consolidateCategories`, `backfillPurgatoryDates`, `idx_users_share_token`) into v1 so existing production databases upgrade cleanly once and never re-run full-table scans on subsequent starts. Do not swallow unexpected SQL errors silently—log warnings with context or fail loudly for schema corruption.
   - **Migration v2 (Optional cleanup/indexes):** Ensure any missing indexes (e.g., `CREATE INDEX IF NOT EXISTS idx_items_photo ON items(photo_path) WHERE photo_path IS NOT NULL;` to support photo reference counting).
3. Add a reusable `withTransaction<T>(fn: (db: DatabaseSync) => T): T` helper in `lib/db/connection.ts` (handling nested calls cleanly via `SAVEPOINT` or top-level `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`) and wrap all multi-statement DB writes in it:
   - `createUser` (insert user + seed default categories)
   - `claimBootstrapData`
   - `deleteItem`
   - `disposeItem`
   - `offloadItem`
   - `restoreItem`
   - `deleteWishlistItem` (delete + insert `wishlist_avoided`)
   - `convertWishlistItemToInventory` (insert item + delete wishlist item)
   - `restoreWishlistItem` (re-insert wishlist item + delete `wishlist_avoided` row for Undo)
   - `renameUserCategory`, `deleteUserCategory`, `renameUserSubcategory`, `deleteUserSubcategory`
   - Bulk mutations in `app/api/items/bulk/route.ts` and `app/api/wishlist/bulk/route.ts`

### 1.2 Split `lib/db.ts` (1,613 lines) into Modular Repositories
Create `lib/db/` directory and split cleanly:
- `lib/db/connection.ts` — `DATA_DIR`, `UPLOAD_DIR`, `getDbPath()`, `getDb()`, `withTransaction()`, `closeDb()` (optional for tests).
- `lib/db/migrations.ts` — `runMigrations(db)` using `PRAGMA user_version`.
- `lib/db/types.ts` — `ItemStatus`, `Priority`, `Disposition`, `UseFrequency`, `Item`, `ItemInput`, `Disposal`, `User`, `OAuthAccount`, `WishlistItem`, `WishlistInput`, `UserCategoryRow`, `DueWishlistReminder`, `AnalyticsSummary`.
- `lib/db/users.ts` — `createUser`, `getUserById`, `getUserByEmail`, `getUserByStripeCustomer`, `updateUserProfile`, `updateUserSubscription`, `setStripeCustomerId`, `getOrCreateShareToken`, `regenerateShareToken`, `getUserByShareToken`, `countUsers`, `claimBootstrapData`, `findOAuthAccount`, `linkOAuthAccount`, `createSession`, `findSessionUser`, `deleteSession`, `purgeExpiredSessions`, `checkRateLimit`.
- `lib/db/items.ts` — `listItems`, `getItem`, `getItemByPhotoPath`, `countItemsByPhotoPath`, `createItem`, `duplicateItem`, `updateItem`, `deleteItem`, `disposeItem`, `moveItemToPurgatory`, `offloadItem`, `restoreItem`, `listDisposals`.
- `lib/db/wishlist.ts` — `DEFAULT_COOLDOWN_DAYS`, `parseCooldownDays`, `parseWishlistPriority`, `listWishlist`, `getWishlistItem`, `createWishlistItem`, `updateWishlistItem`, `deleteWishlistItem`, `restoreWishlistItem`, `recordAvoidedWishlistItem`, `listAvoidedWishlistItems`, `deleteAvoidedWishlistItem`, `getAvoidedTotals`, `convertWishlistItemToInventory`, `listDueWishlistReminders`, `markWishlistReminded`.
- `lib/db/categories.ts` — `listUserCategories`, `addUserCategory`, `renameUserCategory`, `deleteUserCategory`, `addUserSubcategory`, `renameUserSubcategory`, `deleteUserSubcategory`.
- `lib/db/analytics.ts` — `ALLOWED_ANALYTICS_EVENTS`, `trackEvent`, `getAnalyticsSummary`.
- `lib/db.ts` — Barrel file re-exporting everything from `./db/*` and `normalizeCategory` from `./format.ts`.

**Important:**
- Use explicit `.ts` relative extensions inside `lib/db/*.ts` (e.g., `import { getDb } from "./connection.ts";`) to match the rest of `lib/` so Node's native TS stripping and `scripts/run-tests.mjs` (`--rewriteRelativeImportExtensions`) work seamlessly.
- Update `Dockerfile` to copy `/app/lib/db` (`COPY --from=builder --chown=node:node /app/lib/db ./lib/db`), `/app/lib/domain.ts`, and `/app/lib/validation.ts` alongside `/app/lib/db.ts`.
- Update `scripts/run-tests.mjs` to include all `lib/db/*.ts`, `lib/domain.ts`, and `lib/validation.ts` in the `tsc` compile list.

### 1.3 Centralize Shared Domain Helpers & Runtime Validation
1. **Create `lib/domain.ts`** (pure, client-safe — NO `node:sqlite` or server imports):
   - `TERMINAL_STATUSES = ["sold", "donated", "disposed", "closed"] as const`
   - `VALID_ITEM_STATUSES = ["owned", "purgatory", "sold", "donated", "disposed", "closed"] as const`
   - `VALID_USE_FREQUENCIES = ["daily", "weekly", "monthly", "seasonal", "rare", "never", "unknown"] as const`
   - `VALID_PRIORITIES = ["auto", "keep", "get_rid"] as const`
   - `isOffloadedItem(item: { status: string; offloadedDate?: string | null }): boolean` — single canonical predicate replacing the 5 diverging copies across `app/(app)/items/page.tsx`, `ItemsClient.tsx`, `items/[id]/page.tsx`, `items/[id]/edit/page.tsx`, `lib/format.ts`, and `lib/sort.ts`. Note: An item is offloaded iff `TERMINAL_STATUSES.includes(item.status)` or `item.status === "offloaded"`. (Do **not** treat an `"owned"` item with a planned `offloadedDate` as offloaded!)
   - `isPurgatoryItem(item: { status: string }): boolean` — `item.status === "purgatory"`.
   - `isActiveOwnedItem(item: { status: string }): boolean` — `item.status === "owned"`.
   - `sanitizeExternalUrl(raw: string | null | undefined): string` — trims input; returns `""` if empty; if no scheme is present and it looks like a hostname (`example.com/...`), prepends `https://`; parses via `new URL(...)` and **only allows `http:` and `https:` protocols**; rejects `javascript:`, `data:`, `vbscript:`, `file:`, etc., returning `""`.
   - `safeReturnTo(raw: string | null | undefined, fallback = "/"): string` — allows only single-leading-slash relative paths (`raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\")`).
2. **Expand `lib/validation.ts`** (pure, zero-dependency typed parsers):
   - `parsePositiveIntId(raw: unknown): number | null` — returns integer `> 0` or `null` (rejects `NaN`, `0`, negatives, floats, empty strings). Use in all `/api/**/[id]` routes to return `400 Invalid ID` instead of querying with `NaN`.
   - `parseEmail(raw: unknown): string | null` — trims, lowercases, validates against `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, max length 254.
   - `parseMoneyInput(v: unknown): number | null` (existing — keep strict: `null` for blank/invalid/negative).
   - `normalizeDateInput(v: unknown): string | null` (existing).
   - `cleanText(v: unknown, fallback?: string, maxLength?: number): string` — add optional `maxLength` clamping.
   - `parseItemCreatePayload(body: Record<string, unknown>)` & `parseItemPatchPayload(body: Record<string, unknown>)` — centralized validated parsers for `POST /api/items` and `PATCH /api/items/[id]`.
   - `parseImportItemsPayload(rawItems: unknown)` — validates & sanitizes JSON `items` array for `/api/items/import`, enforces max row cap (`MAX_IMPORT_ROWS = 2000`), runs `normalizeCategory()`, validates statuses/frequencies/dates/money.
   - `getClientIp(req: Request): string` — extracts IP cleanly from `x-forwarded-for` (first hop), `x-real-ip`, or `cf-connecting-ip`, falling back to `"unknown"`.
3. **Centralize Stripe subscription normalization in `lib/stripe.ts`:**
   - Export `isStripeConfigured(): boolean` (`Boolean(process.env.STRIPE_SECRET_KEY)`).
   - Export `parseStripeSubscriptionState(sub: Stripe.Subscription): { plan: "free" | "premium"; interval: "monthly" | "yearly" | "trial" | null; renewsAt: string | null }` — replaces the 4 copy-pasted 20-line blocks across `app/api/stripe/webhook/route.ts` and `app/(app)/account/page.tsx`.

### 1.4 Prune & Serialize R2 Backups
**Current file:** `lib/backup.ts`  
**Problems:**
- Concurrent calls to `performDatabaseBackup()` can overlap and race.
- `scheduleAutoBackup()` triggers on every mutation burst (`delayMs = 5000`) and uploads new timestamped files (`backups/smpl-${timestamp}.sqlite` & `.json`) with zero retention/pruning—leading to unbounded R2 bucket growth.

**Requirements:**
1. **In-flight serialization:** Add a module-level `inFlightBackup: Promise<BackupResult> | null` lock and a `rerunRequested: boolean` flag so overlapping calls coalesce instead of running simultaneous `VACUUM INTO` / R2 uploads.
2. **Throttle auto-backups:** Keep `scheduleAutoBackup(delayMs = 5000)` signature intact for tests (`tests/backup.test.ts`), but enforce a minimum cloud-upload cooldown (`AUTO_BACKUP_MIN_INTERVAL_MS = 5 * 60 * 1000`, configurable via `SMPL_BACKUP_MIN_INTERVAL_MS`) so rapid edits don’t hammer R2 every 5 seconds.
3. **Separate latest vs. daily/pruned snapshots:**
   - Always overwrite `backups/smpl-latest.sqlite` and `backups/smpl-latest.json` (drop legacy `backups/declutter-latest.sqlite` write or keep only if `declutter.db` exists).
   - Store timestamped snapshots with a daily/hourly key or retain only the **most recent 14 timestamped backups** (`.sqlite` + `.json` pairs) in R2 by adding a `listFiles(prefix)` helper in `lib/storage.ts` (`ListObjectsV2Command`) and deleting older timestamped objects after a successful upload.
   - Also keep `tests/backup.test.ts` passing (it runs with S3 unconfigured and verifies local `data/backups/smpl-latest.{sqlite,json}` + `getBackupStatus()`).

### 1.5 Cut Dead Libraries (`lib/share-image.ts`, `lib/scoring.ts`)
1. Delete `lib/share-image.ts` (0 references anywhere in the repo).
2. Remove the dead declutter scoring engine `lib/scoring.ts`:
   - In `lib/stats.ts` and `lib/sort.ts`, replace `import { daysSince } from "./scoring.ts"` with `import { daysSinceDate } from "./dates.ts"`.
   - Delete `lib/scoring.ts` and `tests/scoring.test.ts`.
   - Remove `lib/scoring.ts` and `scoring` suite from `scripts/run-tests.mjs`.
   - Cleanly remove the scoring-only test assertions from `tests/money.test.ts`, `tests/lifecycle.test.ts`, and `tests/dates.test.ts` while preserving all non-scoring assertions (money null-vs-zero, lifecycle state transitions, calendar date arithmetic).
   - Remove the *"How Declutter Scoring Works"* section from `README.md`.

---

## Phase 2: Security & Critical Fixes

### 2.1 Remove Free Pro Self-Upgrade (`app/api/user/subscription/route.ts`)
- **Current bug:** `POST /api/user/subscription` lets any logged-in user set `plan = "premium"` directly in SQLite.
- **Fix:**
  - Keep `GET /api/user/subscription` returning `{ plan, subscriptionInterval, subscriptionRenewsAt }`.
  - Remove `POST /api/user/subscription` completely (return `405 Method Not Allowed`, or delete the `POST` export).
  - In `AccountClient.tsx` (`handleSubscribe`), remove the fallback `fetch("/api/user/subscription", { method: "POST" ... })` (lines 306–315). All upgrades must go through `/api/stripe/checkout`, and all cancellations/management must go through `/api/stripe/portal`. If Stripe is not configured (e.g., self-hosted mode), show a clear informational message instead of silently mutating the DB.

### 2.2 Remove Hardcoded Stripe Webhook Secret (`app/api/stripe/webhook/route.ts`)
- **Current bug:** Line 19 has `const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || "whsec_NVySkznYVoIwDoiNvPNDMesvGkwl9o6l";`.
- **Fix:**
  - Change to `const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;`.
  - If `!webhookSecret`, log an error and return `500` (`{ error: "Stripe webhook secret not configured" }`).
  - If `!sig`, return `400` (`{ error: "Missing stripe-signature header" }`).
  - Use `parseStripeSubscriptionState()` from `lib/stripe.ts` across all webhook event handlers.

### 2.3 Verify Checkout `session_id` Ownership & Remove Per-Load Stripe Sync (`app/(app)/account/page.tsx`)
- **Current bugs:**
  1. Lines 19–45 accept any `?session_id=` and upgrade `freshUser.id` without verifying ownership.
  2. Lines 48–93 make outbound `stripe.customers.list` + `stripe.subscriptions.list` API calls on **every** `/account` render for every Free user.
- **Fix:**
  1. Guard Stripe calls with `isStripeConfigured()`.
  2. In the `if (session_id)` block, retrieve the Checkout Session and **verify ownership** before updating the DB:
     ```ts
     const matchesUserId =
       session.client_reference_id === String(freshUser.id) ||
       session.metadata?.userId === String(freshUser.id);
     const matchesCustomer =
       Boolean(freshUser.stripeCustomerId) && session.customer === freshUser.stripeCustomerId;
     if (!matchesUserId && !matchesCustomer) {
       // Reject silently (do not upgrade!)
     }
     ```
  3. **Remove the unconditional Free-tier auto-sync** on lines 48–93! Webhooks + `?session_id=` return handle upgrades. Optionally provide a manual *"Refresh billing status"* POST endpoint (`/api/stripe/sync`, rate-limited, only checking `user.stripeCustomerId` if already linked) if desired, or simply rely on webhooks + verified `session_id`.

### 2.4 Eliminate Cross-Tenant `photoPath` IDOR (`app/api/items/route.ts`, `app/api/items/[id]/route.ts`)
- **Current bug:** Both `POST /api/items` (line 53) and `PATCH /api/items/[id]` (lines 86–92) allow callers to pass arbitrary `photoPath` filenames, enabling cross-tenant reads via `/api/photos/[name]` and cross-tenant file deletion.
- **Fix:**
  - In `POST /api/items`: Always set `photoPath: null`. Photos are only attached through `POST /api/items/[id]/photo` (which generates `u${user.id}-item-${itemId}-${Date.now()}.${ext}`).
  - In `PATCH /api/items/[id]`: Ignore any non-null string in `body.photoPath`. Only honor `body.photoPath === null` (to remove the item's existing photo), and only delete the physical file if `countItemsByPhotoPath(existing.photoPath) <= 1` (see Section 3.2).
  - In `app/api/photos/[name]/route.ts`: Keep `path.basename(name)` + DB ownership verification, AND add an extra defense-in-depth check that filenames starting with `u<otherId>-` can never be served to `user.id` unless `user.id === otherId`.

### 2.5 Restrict Admin-Only Endpoints (`app/api/backup/route.ts`, `app/api/storage/cleanup/route.ts`)
- **Current bug:** Any authenticated user can call `GET/POST /api/backup` or `POST /api/storage/cleanup`.
- **Fix:**
  - Create a shared helper `isAdminRequest(req: Request, user: User | null): boolean` in `lib/auth.ts`:
    - Returns `true` if `CRON_SECRET` env var is set and matches `Authorization: Bearer <secret>` or `x-cron-secret` header (using `crypto.timingSafeEqual` on equal-length buffers to avoid timing leaks).
    - Optionally also allows `ADMIN_USER_ID` (or `user?.id === 1` **only** if `ALLOW_FIRST_USER_ADMIN === "1"`, or strictly `user?.id === Number(process.env.ADMIN_USER_ID || 1)` matching `app/api/analytics/route.ts` line 61—prefer documenting `CRON_SECRET` + `ADMIN_USER_ID` in `.env.example`, defaulting admin user to `id === 1` only for single-owner self-hosted setups and keeping `GET /api/analytics` consistent with the exact same helper!).
  - Apply `isAdminRequest` to `GET/POST /api/backup`, `POST /api/storage/cleanup`, `GET /api/analytics`, and `POST /api/reminders/cooldown` (cron branch). Return `403 Forbidden` (if signed in non-admin) or `401 Unauthorized` (if signed out).
  - Add `/api/backup` and `/api/storage/cleanup` to `PUBLIC_PREFIXES` ONLY if you want `CRON_SECRET` callers without a session cookie to invoke them (note `middleware.ts` currently rejects unauthenticated `/api/*` requests with 401 before the route handler runs!). Adding `CRON_SECRET` header awareness or adding `/api/backup` to `PUBLIC_PREFIXES` while strictly gating inside the route handler ensures external cron jobs work.

### 2.6 Fix OAuth Open Redirect & Verify Google Email (`app/api/auth/oauth/[provider]/callback/route.ts`, `lib/oauth.ts`)
- **Fix:**
  1. In `app/api/auth/oauth/[provider]/callback/route.ts` (line 53) and `app/api/auth/oauth/[provider]/route.ts` (line 18): Use `safeReturnTo(parsedState?.returnTo, "/")` from `lib/domain.ts` so `//evil.com` is rejected and falls back to `"/"`.
  2. In `lib/oauth.ts` (`exchangeGoogleCode`, lines 105–113): Read `verified_email?: boolean` from Google's userinfo payload and include `emailVerified: Boolean(profile.verified_email)` on `OAuthUserInfo`.
  3. In `callback/route.ts` (lines 76–88): When matching an existing user by email (`getUserByEmail(userInfo.email)`), **require `userInfo.emailVerified === true` and `!existingUser.isBootstrap`**. If `emailVerified` is false, redirect to `/auth/login?error=Please+verify+your+Google+email+first`.
  4. In `app/api/auth/oauth/[provider]/route.ts` (line 34): Also pass `secure: await isSecureRequest()` on the `oauth_state` cookie.

### 2.7 Sanitize Wishlist Store URLs (`app/api/wishlist/route.ts`, `app/api/wishlist/[id]/route.ts`, `WishlistClient.tsx`)
- **Fix:**
  - Use `sanitizeExternalUrl()` from `lib/domain.ts` in `POST /api/wishlist` and `PATCH /api/wishlist/[id]` (if user enters a non-empty URL that fails `http:`/`https:` validation, return `400 { error: "Store link must be a valid http(s) URL" }`).
  - Also run `sanitizeExternalUrl(item.url)` at render time in `WishlistClient` before passing to `<a href={safeUrl}>` (if empty/invalid, render plain text rather than an `<a>` tag).
  - Also sanitize `?url=` query param prefill on `/wishlist` mount.

### 2.8 Fix Rate-Limit Keys (`app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`, `app/api/analytics/route.ts`)
- **Fix:**
  - `POST /api/auth/register`: Replace `checkRateLimit("register:global", 20, 600)` with IP-scoped `checkRateLimit(\`register:\${ip}\`, 10, 600)` (10 attempts / 10 min per IP).
  - `POST /api/auth/login`: Apply **both** per-IP (`login:ip:${ip}`, 20 attempts / 60s) and per-IP+email (`login:${ip}:${email}`, 5 attempts / 60s) so an attacker from another IP cannot lock out a legitimate user's email while still blocking brute force.
  - `POST /api/analytics`: Replace `"analytics:post"` with `analytics:${ip}` (120 events / 60s per IP).

---

## Phase 3: Functional & Data-Integrity Bug Fixes + Performance

### 3.1 Fix Dashboard vs. TopNavbar & Inventory Metric Discrepancies
**Current files:** `lib/stats.ts`, `app/(app)/page.tsx`, `app/(app)/layout.tsx`, `tests/stats.test.ts`  
**Fixes:**
1. **Category Hierarchy on Dashboard:** In `app/(app)/page.tsx`, pass **owned items only** (`allItems.filter(isActiveOwnedItem)`) to `buildCategoryHierarchy(...)` so every count, dollar total, and click-through to `/items?category=...` matches Inventory and TopNavbar's "Owned" figure. Keep `buildCategoryHierarchy(items)` itself pure over whatever slice is passed so existing callers/tests stay clean, and update `tests/stats.test.ts` accordingly.
2. **Quarterly Charts (`possessionsOverTime` & `quarterlyChange`) vs. TopNavbar:**
   - In `lib/stats.ts` (`computeStats`, lines 122–164):
     - Define the active-possession value consistently using `item.currentValue ?? 0` (matching `totalValueOwned` in TopNavbar) rather than silently falling back to `purchasePrice` on the chart while TopNavbar does not. (Document clearly: if `currentValue` is unknown, it does not fabricate a value.)
     - Decide and align Purgatory treatment: items in `purgatory` are **still physically owned** until offloaded, OR exclude purgatory from "Owned" consistently. Because Inventory (`status === "owned"`) and TopNavbar (`Owned` vs `Purgatory` are separate buckets!) treat them separately, make `quarterlyChange` exclude currently-in-purgatory items in the current quarter OR label the chart clearly as *"Total possessions (owned + purgatory)"* and ensure `TopNavbar` / chart numbers reconcile visibly. **Preferred clean rule:** `owned` = `status === "owned"`, `purgatory` = `status === "purgatory"`, `offloaded` = `TERMINAL_STATUSES`. In `computeStats`:
       - `declutterRate`: compute `offloadedCount / items.length` where `offloadedCount = sold.length + donated.length + disposed.length + closed.length` (do **NOT** count `purgatory` items as already decluttered!).
       - For `quarterlyChange` / `possessionsOverTime`: exclude `purgatory` items only if they entered purgatory on or before that quarter (`purgatoryOrder <= ord`), so the final quarter (`curOrder`) matches `stats.ownedItems` and `stats.totalValueOwned` **100% identically** with TopNavbar!
     - Update `tests/stats.test.ts` with explicit assertions verifying: (a) purgatory items are NOT counted in `declutterRate`, (b) current-quarter chart count & value equal `stats.ownedItems` and `stats.totalValueOwned`.

### 3.2 Safe Photo Duplication & Reference-Counted Deletion
**Current files:** `lib/db/items.ts`, `app/api/items/[id]/route.ts`, `app/api/items/bulk/route.ts`, `app/api/items/[id]/photo/route.ts`  
**Fix:**
- Add `countItemsByPhotoPath(photoPath: string): number` in `lib/db/items.ts`.
- Create helper `safeDeleteItemPhoto(photoPath: string | null): Promise<void>` in `lib/storage.ts`: deletes the file only if `countItemsByPhotoPath(photoPath) === 0` (call **after** deleting/updating the DB row!).
- In `duplicateItem` (`lib/db/items.ts` & `app/api/items/[id]/duplicate/route.ts`): either keep sharing `photoPath` safely thanks to `safeDeleteItemPhoto` reference counting, **or** copy the photo bytes to a new `u${ownerId}-item-${newId}-${Date.now()}.${ext}` key in `duplicate/route.ts`. Doing **both** (reference-counted `safeDeleteItemPhoto` in all delete/replace paths + copying on duplicate when the file exists) guarantees zero broken images.
- Update `DELETE /api/items/[id]`, `PATCH /api/items/[id]` (when clearing `photoPath`), `POST /api/items/[id]/photo` (when replacing), and `POST /api/items/bulk` (`delete` action) to run the DB mutation first and then call `safeDeleteItemPhoto(oldPath)`.

### 3.3 Stop Wiping `location` and `lastUsedAt` on Item Edit
**Current files:** `ItemForm.tsx` (lines 231, 236), `ItemsClient.tsx` (line 385), `PurgatoryClient.tsx` (line 352), `OffloadedClient.tsx` (line 192)  
**Fix:**
- Never send hardcoded `location: ""` or `lastUsedAt: null`.
- Expose `location` as a real editable input in both `ItemForm` and the unified `ItemEditorDrawer` (see Section 6.3).
- For `lastUsedAt`, omit it from edit payloads unless the user explicitly changed it (preserving existing values in the DB).

### 3.4 Unify `disposeItem` and `offloadItem`
**Current files:** `lib/db/items.ts`, `app/api/items/[id]/dispose/route.ts`, `app/api/items/[id]/offload/route.ts`, `app/api/items/bulk/route.ts`  
**Fixes:**
1. **`disposeItem`:** Inside a transaction, insert the `disposals` row AND update `items` setting `status = disposition`, `offloaded_date = disposedAt`, `purgatory_date = NULL`, `updated_at = datetime('now')`.
2. **`offloadItem`:** Accept optional `disposition?: Disposition` (defaults to `amount > 0 ? "sold" : "disposed"` when omitted, but allows `"donated"` / `"disposed"` / `"closed"` explicitly!). Store `amount: disposition === "sold" ? (amount ?? null) : null` (never fake `$0` for donations/disposals!). Update `items` setting `status = disposition`, `offloaded_date = isoDate`, `purgatory_date = NULL`.
3. **`OffloadModal` (in Purgatory):** Add a quick outcome toggle (`Sold` / `Donated` / `Disposed`) so users offloading from Purgatory can properly mark donations without being forced into `"disposed"`!
4. **`POST /api/items`:** Add `"purgatory"` to `VALID_ITEM_STATUSES` so items can be created directly in purgatory via API.
5. **`restoreItem`:** Also clear `offloaded_date = NULL` when restoring an offloaded item back to `"owned"` (unless it had a planned EOL—actually clearing `offloaded_date = NULL` on restore from a terminal state keeps offloaded filters clean).

### 3.5 Fix Export Bugs (`app/api/export/route.ts`)
- In `buildOffloadedCsv()` (line 180): Output `i.disposalAmount != null ? i.disposalAmount : ""` under the `"Return Amount"` column instead of `i.currentValue`. Also add `"Purchase Price"` or keep columns clean and accurate.
- In `buildWishlistCsv()` (lines 132–152): Include `Subcategory`, `Cooldown Days`, and `Created At` columns.
- In `buildJson()` (lines 49–60): Include `disposals: listDisposals(user.id)` and `wishlistAvoided: listAvoidedWishlistItems(user.id)` so JSON exports are a complete, lossless backup of the user's account.

### 3.6 Respect User Currency Everywhere on Share Cards & Widgets
**Current files:** `lib/share-types.ts`, `lib/share.ts`, `components/PublicShareCard.tsx`, `components/ShareCard.tsx`, `app/(app)/share/page.tsx`, `app/s/[token]/page.tsx`, `app/og/[token]/route.tsx`  
**Fix:**
- Add `currency: string` to `ShareSnapshot` (populated from `user.currency || "USD"` in `buildShareSnapshot(userId)`).
- Update `formatShareMoney(n: number, currency = "USD")` in `lib/share-types.ts` to format with `Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 })` (with safe fallback to `"USD"`).
- Pass `snapshot.currency` everywhere (`PublicShareCard`, `ShareCard`, `app/s/[token]/page.tsx` metadata, `app/og/[token]/route.tsx`, and `ShareWinContent` in `ShareWinModal.tsx`).

### 3.7 Separate Wishlist "Skip & Save" vs. "Remove (Mistake/Typo)" + Undo Support
**Current files:** `app/api/wishlist/[id]/route.ts`, `app/api/wishlist/bulk/route.ts`, `lib/db/wishlist.ts`, `WishlistClient.tsx`  
**Fix:**
1. Update `DELETE /api/wishlist/[id]`:
   - Accept query param `?avoided=false` (default `avoided = true` for backward compatibility).
   - Return `{ ok: true, avoidedId: number | null, deletedItem: WishlistItem, avoided: { total, count } }` so the UI can show a 5-second Undo toast!
2. Add `POST /api/wishlist/restore` (authenticated, owner-scoped) taking `{ item: { name, category, subcategory, price, url, notes, priority, cooldownDays, createdAt }, avoidedId?: number | null }`: inside a transaction, re-inserts the wishlist item preserving `created_at` (so cooldown progress is NOT lost!) and deletes the `wishlist_avoided` row matching `avoidedId` and `owner_id`.
3. In Wishlist UI:
   - Clicking **Skip** (in table row or cooldown banner) immediately skips (`avoided=true`) and triggers the **5-second Undo toast** (no annoying confirmation modal for single-item skip!).
   - Inside the Wishlist item edit modal, provide **both** *"Skip (count as saved)"* and a secondary *"Remove without counting"* (`?avoided=false`) button for typos/duplicates.
   - Add a small collapsible/modal **"Money not spent" history** popover when clicking the `"$X kept by skipping N purchases"` badge so users can inspect or delete erroneous `wishlist_avoided` rows (`GET /api/wishlist/avoided` & `DELETE /api/wishlist/avoided/[id]`).

### 3.8 Fix OAuth Password Setup & Email Update Validation (`app/api/user/profile/route.ts`, `AccountClient.tsx`)
- In `PATCH /api/user/profile`:
  - Validate `body.email` with `parseEmail()` (return `400` if invalid).
  - If changing email on a password-based account (`Boolean(fullUser.passwordHash)`), require valid `currentPassword` (or at least validate cleanly and return a clear error in UI).
  - When setting `newPassword`: if `fullUser.passwordHash` is empty `""` (Google OAuth user setting their first password), **allow setting `newPassword` without requiring `currentPassword`**!
  - Return a boolean `hasPassword: Boolean(row.password_hash)` on the `User` object (never exposing the hash itself!) so `AccountClient` can hide the "Current Password" input and label the field *"Set a password (optional)"* for OAuth-only users.

### 3.9 Fix Small API & UI Bugs
1. **`ItemActions.tsx` (lines 78–109):** Wrap `restore` and `moveToPurgatory` in `try / catch / finally { setBusy(false); }` and display an error banner if `!res.ok`.
2. **Bulk category & CSV import normalization:**
   - In `app/api/items/bulk/route.ts` (`action === "category"`): call `normalizeCategory(category)` before writing to SQLite.
   - In `app/api/items/import/route.ts`: validate/sanitize all rows via `parseImportItemsPayload()`, enforce max 2,000 rows, call `normalizeCategory(row.category)`, and use `today()` safely.
3. **`ImportModal.tsx` (lines 189–209):** Implement real drag-and-drop (`onDragOver`, `onDragEnter`, `onDragLeave`, `onDrop`) with visual active drop-zone border highlighting, validating `.csv` / `.txt` files.
4. **Fix `/` keyboard shortcut collision:**
   - Remove the `/` listener from `components/CommandPalette.tsx` (keep `⌘K` / `Ctrl+K` for Command Palette, and update its footer tip to say `Press ⌘K / Ctrl+K anywhere`).
   - Keep `/` in `components/useTableShortcuts.ts` exclusively for focusing the current page's search bar (and guard against firing when any modal/dialog is open, e.g., `!document.querySelector('[role="dialog"]')`).
5. **Configure ESLint & unified check script:**
   - Replace deprecated `next lint` with ESLint flat config (`eslint.config.mjs` using `@next/eslint-plugin-next` or install minimal `eslint` + `eslint-config-next` if not installed — verify `package.json` first; if installing `eslint`, pin compatible v9 flat config).
   - Add `"check": "tsc --noEmit && npm test && node scripts/contrast-check-css.mjs app/globals.css templates/contrast-pairs.json && node scripts/token-coverage.mjs"` to `package.json`.

### 3.10 Eliminate Redundant DB Queries & Client Waterfalls
1. **Per-request memoization with React `cache()`:**
   - Create `lib/queries.ts` (server-only) wrapping:
     - `getCachedCurrentUser = cache(currentUser)`
     - `getCachedItems = cache((userId: number) => listItems(userId))`
     - `getCachedDisposals = cache((userId: number) => listDisposals(userId))`
     - `getCachedStats = cache((userId: number) => computeStats(getCachedItems(userId), getCachedDisposals(userId)))`
     - `getCachedWishlist = cache((userId: number) => listWishlist(userId))`
     - `getCachedAvoided = cache((userId: number) => getAvoidedTotals(userId))`
   - Use these cached getters in `app/(app)/layout.tsx`, `app/(app)/page.tsx`, `app/(app)/items/page.tsx`, `app/(app)/purgatory/page.tsx`, `app/(app)/offloaded/page.tsx`, `app/(app)/wishlist/page.tsx`, and `app/(app)/share/page.tsx`. Rendering `/` will now execute `listItems` **once** instead of **4 times**.
2. **Eliminate Wishlist loading waterfall:**
   - In `app/(app)/wishlist/page.tsx`, pass `initialItems={wishlistItems}` and `initialCategories={listUserCategories(user.id)}` directly to `WishlistClient`.
   - In `WishlistClient`, initialize `items` state from `initialItems` (`loading` defaults to `false`), eliminating the mount-time `fetch("/api/wishlist")` spinner flash while keeping `load()` for manual refreshes/mutations.

---

## Phase 4: Styling & Design System Overhaul

### 4.1 Local Self-Hosted Typography Pairing (Sans UI + Serif Display)
**Current state:** `app/fonts.ts` loads Google Font `Lora` (network-dependent!) and maps BOTH `font-sans` and `font-display` to Lora. Meanwhile `fonts/` already contains `Inter-Variable.woff2`, `InstrumentSerif-Regular.woff2`, `InstrumentSerif-Italic.woff2`, `Fraunces-latin.woff2`, `Fraunces-latin-ext.woff2`, `InstrumentSans-latin.woff2`, `InstrumentSans-latin-ext.woff2`.  
**Requirements:**
1. Update `app/fonts.ts` to use `next/font/local` (zero external Google Fonts requests, true offline/self-hosted parity!):
   - `sans`: `../fonts/Inter-Variable.woff2` (`variable: "--font-sans"`, `display: "swap"`, weight `"100 900"`).
   - `display`: `../fonts/Fraunces-latin.woff2` (or `InstrumentSerif-Regular.woff2` + `InstrumentSerif-Italic.woff2` — choose **Fraunces** with optical sizing to match `app/globals.css` line 211 comment, OR **Instrument Serif** to match `README.md` and `app/icon.svg`! **Decision:** Use **Inter** (`--font-sans`) + **Fraunces** (`--font-display`, weights `400 700` variable) OR **Instrument Serif** (`--font-display`, regular + italic). Let's standardize on **Inter (`Inter-Variable.woff2`) + Fraunces (`Fraunces-latin.woff2` & `Fraunces-latin-ext.woff2`)** — Fraunces variable supports optical sizing (`font-optical-sizing: auto`) and multiple weights cleanly — and update `README.md` and `app/icon.svg` to match, deleting unused `InstrumentSans-*` and `InstrumentSerif-*` font files from `fonts/`!)
2. Update `app/layout.tsx` to attach `${sans.variable} ${display.variable}` onto `<html>`.
3. Update `tailwind.config.ts`:
   ```ts
   fontFamily: {
     sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
     display: ["var(--font-display)", "ui-serif", "Georgia", "serif"],
   }
   ```
4. Update `app/globals.css`:
   - `body` uses `font-family: var(--font-sans), system-ui, -apple-system, sans-serif;`
   - `.display` uses `font-family: var(--font-display), ui-serif, Georgia, serif;`
   - Delete dead `.rainbow-gradient` and `@keyframes rainbow-shift` (lines 352–371).
5. Update `components/ShareWinModal.tsx` canvas font strings to resolve from computed CSS custom properties (`getComputedStyle(document.documentElement)`) or `"Fraunces, Georgia, serif"` / `"Inter, system-ui, sans-serif"` and await `document.fonts.ready` before drawing so exported PNGs actually render the loaded brand fonts.

### 4.2 Fix All Undefined / Broken Tailwind Classes
Fix every non-existent utility class found in the codebase:
- `AccountClient.tsx` (lines 614, 626, 990): `border-accent-line` → `border-accent/30`
- `ItemActions.tsx` (line 316): `border-moss-fg/25 bg-moss-fg/10` → `border-accent-fg/25 bg-accent-fg/10`
- `AuthForm.tsx` (line 153): `hover:bg-tint` → `hover:bg-wash`
- `AccountClient.tsx` (lines 516, 529, 541, 564, 589): `h-8.5` → `h-9`
- `AccountClient.tsx` (lines 1011, 1036): `py-0.2` → `py-0.5`
- `CommandPalette.tsx` (line 297) & `ConfirmDialog.tsx` (line 42): `animate-fade-in` → `animate-fade`

### 4.3 Harmonize Hardcoded Tailwind Colors with Warm Paper Tokens
**Current problem:** 78 occurrences of bright stock Tailwind colors (`bg-emerald-100`, `text-red-500`, `bg-blue-50`, `bg-sky-100`, etc.) break the Warm Paper palette and violate the design token rule.  
**Requirements:**
- Replace status/action/feedback hardcoded colors with semantic tokens:
  - Usage dots in `ItemsClient`: `bg-emerald-500` → `bg-accent-mark`, `bg-amber-400` → `bg-warn-mark`, `bg-red-500` → `bg-clay-mark` (or `bg-danger`).
  - Action icon buttons in `ItemsClient` (lines 1050, 1062, 1074):
    - Duplicate: `text-info hover:bg-info-soft`
    - Purgatory: `text-clay hover:bg-clay-soft`
    - Delete: `text-danger hover:bg-danger-soft`
  - `STATUS_STYLES` in `lib/format.ts`: `offloaded_sold` / `sold` → `bg-accent-soft text-accent` (instead of raw `emerald-100`/`emerald-950`).
  - `ShareWinModal.tsx` preview stat tiles (lines 186–199): `bg-accent-soft text-accent border-accent/25` (Recovered) and `bg-warn-soft text-warn border-warn/25` (Donated).
  - `QualityIcon` in `components/ui.tsx`: `text-accent`, `text-warn`, `text-danger`.
  - `AccountClient.tsx` Free Trial badge (line 1011): `bg-accent-soft text-accent`.
  - `LandingInteractive.tsx` (lines 249, 381, 400): `bg-accent-soft text-accent`, `stroke-accent`, `bg-warn-soft text-warn`.
- For **Category/Year color chips** in `lib/format.ts` (`CATEGORY_STYLES`, `CATEGORY_PALETTE`, `getYearStyle`), mute saturation so they harmonize with Warm Paper (or map through warm editorial shades with verified contrast in both light and dark modes, keeping all tokens in `globals.css` / `tailwind.config.ts` passing `token-coverage.mjs` and `contrast-check-css.mjs`).

### 4.4 Add Mobile/Tablet Dark Mode Toggle
- Mount `<ThemeToggle variant="icon" />` inside `components/TopNavbar.tsx` (visible on `< lg`, right next to `CommandPaletteIconButton`).
- Optionally also add a clean Appearance toggle row in `/account` so users looking for theme settings in Account find it immediately.

---

## Phase 5: Wording, Copy, Positioning & Feature Cuts

### 5.1 Align Product Narrative Across Landing Page & App
- **Unified positioning:** *"Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own."*
- **Align `manifest.ts`:** Set `start_url: "/"` (matching web sign-in) so users open directly onto the upgraded actionable Dashboard.
- **Align TopNavbar (`components/TopNavbar.tsx`) & `app/(app)/layout.tsx`:**
  - Include `moneyNotSpent` (`avoided.total`) and `wishlistReadyCount` in `TopNavbarMetrics` so the impulse-cooldown loop is visible alongside inventory stats (or surface prominently in the Dashboard "Needs your decision" bar so TopNavbar stays crisp on 4 columns without crowding!). **Recommended:** Keep TopNavbar's 4 clean columns (`Owned`, `Purgatory`, `Offloaded`, `Saved` — or `Owned`, `Purgatory`, `Offloaded`, `Net Q4` on desktop + show **Money Not Spent** prominently in the Dashboard hero bar and Wishlist header). Let's include `avoidedTotal` & `wishlistReadyCount` in `navMetrics` and display a compact pill or 4th/5th indicator cleanly without overflow on `md` screens.

### 5.2 Resolve All Copy Contradictions & Stale References
Apply every copy fix below:
1. **`app/welcome/page.tsx`:**
   - Line 79–82 ("Money not spent"): replace duplicate `<IconRecycle>` with `<IconCash>`.
   - Line 132: change nav link `Stories` → `In practice` (matching the `#stories` / `One real household` section).
   - Line 189, 328, 366, 391: remove *"Self-hosting capabilities coming soon"* contradictions — update to match reality: *"Open-source Docker self-hosting available"* (or if hosted-only SaaS is preferred, update `README.md` consistently; since `Dockerfile` and `docker-compose.yml` already exist and work, state *"Self-hostable with Docker (MIT)"* consistently across `/welcome`, `/account`, and `README.md`!).
   - Line 214 (`$0` reality check bar): change *"and you can export your data anytime"* → *"No card needed. Your data stays private and is never deleted if you downgrade."*
   - `LandingInteractive.tsx` FAQ (line 718): clarify *"Pro members can export their entire inventory, wishlist, and history as CSV or JSON archives anytime."*
   - `LandingInteractive.tsx` (line 644): add a subtle date note (e.g., *"Snapshot from the founder's household"*) so static numbers don't look like fake live counters.
2. **`README.md`:**
   - Fix Docker Compose port `5010` → `5011` (matching `docker-compose.yml` line 15).
   - Update typography line to reflect actual local fonts (`Inter` & `Fraunces`).
   - Remove the *"How Declutter Scoring Works"* section (since `lib/scoring.ts` is cut).
   - Document `CRON_SECRET` and `ADMIN_USER_ID` env vars.
3. **App UI Copy Fixes:**
   - `app/(app)/layout.tsx` line 88: remove `"go_smpl"` dev handle subtitle (or replace with `"calm inventory"`).
   - `app/(app)/wishlist/page.tsx` line 8: change `title: "Wishlist · smpl."` → `title: "Wishlist"` (prevents `"Wishlist · smpl. | smpl."`).
   - `app/auth/AuthForm.tsx` line 73: *"Your wishlist, inventory, and stats belong to you alone."* (removes stale *"suggestions"*).
   - `app/(app)/items/new/page.tsx` line 17: *"Catalog what you own. Add photos, values, and where it lives — you can always fill in details later."* (removes stale *"usage dates"* and *"suggestions"*).
   - `app/(app)/purgatory/PurgatoryClient.tsx` line 657: *"Click the **flame** icon on any item in your inventory to stage it here."* (fixes stale *"X icon"*).
   - `app/(app)/items/[id]/ItemActions.tsx` line 202: replace `<IconX>` with `<IconFlame>` on the *"Move to Purgatory"* button.
   - **Unify disposal vocabulary:** Use **"Offloaded"** consistently across `TopNavbar` (change `"Decluttered"` → `"Offloaded"`), sidebar (`"Offloaded"`), and filter labels; use **"Disposed"** consistently instead of mixing `"Thrown Out"` and `"Disposed"` (`lib/format.ts` line 196 & `OffloadedClient.tsx` line 446).
   - **`Est. EOL` vs `Date offloaded`:** In `ItemForm.tsx` line 461, when editing an **owned** item, label the field `"Planned replacement / Est. EOL"` (and only show `"Date offloaded"` when editing an offloaded item) so the label matches Inventory's `"Est. EOL"` column.
   - `components/ShareCard.tsx` line 118–119: either implement a real **"Regenerate link"** button (`POST /api/share` with `{ regenerate: true }` calling `regenerateShareToken(user.id)` in `lib/db/users.ts`) so the copy is 100% true! (Strongly preferred—tiny 15-line change that makes the privacy promise real.)
   - `AccountClient.tsx` Pro plan card (lines 1081–1106): remove the 4 *"Coming Soon!"* filler bullets (`Multi-photo`, `Automated scheduled backups`, `API Access`, `Self-hosting`). Focus cleanly on what Pro delivers today (unlimited custom categories & subcategories, complete CSV/JSON/ZIP data export, priority support for calm indie software). Also hide the *"Switch to Free Trial"* option when `isPro === true`.

### 5.3 Cut Dead Components & Utilities
Delete these unused files and exports cleanly:
- Delete `components/MonthlyEarningsChart.tsx`
- Delete `components/StatusDonut.tsx`
- Delete `components/SignOutIconButton.tsx`
- Delete `components/QuarterlyChangeChart.tsx`
- In `components/ui.tsx`: remove unused `StatTile`, `BarRow`, `EarningsChart`, `PossessionsChart`, `QuarterlyChangeChart` re-export, `EmptyState`, and `SectionHeading`. **Keep** `PriorityRing`, `ItemPhoto` (now wired up!), `StatusTag`, `CategoryTag`, `QualityIcon`, and `Pagination`.
- In `WishlistClient.tsx`: delete the dead `isPro` prop and `!isPro` paywall block (lines 103, 109, 646, 736–771) since Wishlist is Free.
- Delete `app/(app)/suggestions/page.tsx` ONLY if no external links rely on it — actually keeping a 5-line redirect in `next.config.ts` (`{ source: "/suggestions", destination: "/purgatory", permanent: true }`) lets you delete the `app/(app)/suggestions/` directory cleanly while preserving old bookmarks!

### 5.4 Cut `/share` as a Top-Level Sidebar Route
- Remove `{ href: "/share", label: "Share", ... }` from `NAV` in `app/(app)/layout.tsx` (lines 28–39).
- Keep `/s/[token]` (public card), `/og/[token]` (OG image), and `/api/share` fully functional. Keep `/app/(app)/share/page.tsx` working as a direct URL (or redirect), AND integrate the share-link generator directly into `ShareWinModal` (adding a *"Create & copy public link"* + *"Regenerate link"* section below the PNG copy/download buttons).
- Trigger `ShareWinModal` from a clean **"Share win"** button on Dashboard (or Offloaded & Wishlist) so mobile and desktop users have identical access to sharing without cluttering the sidebar.

### 5.5 Cut Invisible `"Mark Keep"` Bulk Action
- Remove the `"Mark Keep"` button from the floating `BulkActionBar` in Inventory (`ItemsClient.tsx` lines 1400–1409) since `priority` is never displayed anywhere in the UI.
- Keep the `priority` column in SQLite for backward compatibility (do not drop column), but remove `"Mark Keep"` from UI surfaces.

---

## Phase 6: UI Decomposition, Layout/UX Overhaul, Photo/Location & Undo Toast

### 6.1 Global 5-Second Undo Toast (`components/UndoToast.tsx`)
Create a lightweight, accessible toast provider (`UndoToastProvider` + `useUndoToast()` hook) mounted inside `app/(app)/layout.tsx`:
- Renders at bottom-right on desktop (`bottom-5 right-5`) and above `BottomNav` on mobile (`bottom-20 inset-x-4 sm:inset-x-auto`).
- Styled with Warm Paper tokens (`bg-brand text-brand-fg border border-line-strong shadow-lift rounded-xl`), subtle 5-second progress bar, accessible `role="status"` + `aria-live="polite"`.
- API:
  ```ts
  showUndoToast({
    message: string;           // e.g., 'Moved "Espresso machine" to Purgatory'
    onUndo: () => Promise<void> | void;
    durationMs?: number;       // default 5000
  });
  ```
- Supports **Pause on hover/focus** and dismiss button; queuing/replacing gracefully if multiple actions fire quickly.
- **Wire into non-destructive actions:**
  1. **Move to Purgatory** (from Inventory row action, Inventory drawer, or `/items/[id]`): Executes `POST /api/items/[id]/purgatory` immediately → shows 5s toast with **Undo** (`DELETE /api/items/[id]/purgatory`, restores item to list + `router.refresh()`).
  2. **Restore from Purgatory** (from Purgatory row action): Executes `DELETE /api/items/[id]/purgatory` immediately → shows 5s toast with **Undo** (`PATCH /api/items/[id]` restoring `{ status: "purgatory", purgatoryDate: originalPurgatoryDate }`).
  3. **Skip Wishlist Item** (single-item skip from Wishlist row or ready-to-decide banner): Executes `DELETE /api/wishlist/[id]?avoided=true` immediately without confirmation modal → shows 5s toast (`Skipped "Headphones" · +$250 not spent`) with **Undo** (`POST /api/wishlist/restore` restoring the item with its original `createdAt` and removing the `wishlist_avoided` row).
  4. Keep `ConfirmDialog` for **permanent deletions** (irreversible).

### 6.2 Shared Table & Bulk Primitives (`components/table/`)
Extract duplicated code from the 4 table clients into `components/table/`:
- `components/table/useBulkSelection.ts` — `selectedIds`, `toggleOne`, `toggleAllPage`, `clear`, `removeId`.
- `components/table/SortableTh.tsx` — standardized accessible `<th aria-sort=...>` with sort indicator arrow.
- `components/table/BulkCategoryModal.tsx` — shared category picker modal used by Inventory, Purgatory, Offloaded, and Wishlist.
- `components/table/InlineCells.tsx` — shared inline text/number/date/category/select cell editors so Inventory, Purgatory, Offloaded, and Wishlist share identical keyboard handling (`Enter` saves, `Escape` cancels, `onBlur` saves once without double-firing).
- `components/table/PageSizePagination.tsx` (or enhance `Pagination` in `components/ui.tsx`) — add configurable page size selector (`10`, `25`, `50`, `100`, defaulting to `25`, persisted in `localStorage` under `smpl-page-size`).

### 6.3 Unified Item Photo & Location Rendering + Unified Editor
**Goals:** Fix missing photo display, stop maintaining two diverging edit UIs, and surface `location` cleanly.
1. **Create `components/ItemEditorDrawer.tsx`** (slide-over sheet on desktop, full-height sheet on mobile):
   - Used when clicking an item in Inventory, Purgatory, or Offloaded.
   - Displays and edits **every** relevant field including **Photo** (preview + compress/upload/remove via `/api/items/[id]/photo`), **Location** (e.g., `"Hall Closet"`, `"Garage Shelf"`), Name, Brand, Category, Subcategory, Quality, Usage, Paid, Value, Acquisition date, Est. EOL / Offloaded date (contextual by status), Purgatory date (when in purgatory), and Notes.
   - Includes a direct link to `/items/[id]` and contextual quick actions (Duplicate, Move to Purgatory / Offload / Restore, Delete).
   - `ItemForm.tsx` (used by `/items/new` and `/items/[id]/edit`) also adds the **Location** field and stops overwriting `location`/`lastUsedAt`.
2. **Upgrade `app/(app)/items/[id]/page.tsx` & `ItemActions.tsx`:**
   - Render `ItemPhoto` prominently when `item.photoPath` is present (with click-to-zoom lightbox modal or full view; when absent, show a subtle optional placeholder or omit cleanly so un-photographed items stay calm).
   - Display **Location** in the `facts` grid (`{ label: "Location", value: item.location || "—" }`).
   - Remove the duplicate *"Edit details"* button from `ItemActions.tsx` (keep the single button in the page header).
   - When `item.status === "purgatory"`, let the user **Offload directly** from `/items/[id]` (opening the outcome/amount form inline) instead of bouncing them back to `/purgatory`!
3. **Inventory Table & Mobile Cards:**
   - Show a tiny `28×28` rounded thumbnail (`<ItemPhoto>`) beside the item name when `item.photoPath` exists, and show `location` subtly under the item name (or in search matching — update `filterItems` in `lib/sort.ts` to also match `item.location` and `item.description`!).
   - **Mobile card layout (`< sm`):** Replace the stripped-down mobile table in Inventory, Purgatory, Offloaded, and Wishlist with a clean `sm:hidden divide-y divide-line-soft` stacked card list showing: checkbox, optional photo thumbnail, Name + Brand + Location, CategoryTag, Value/Price, Usage/Status or Cooldown/Age ring, and quick action button. Keep the full `<table>` for `hidden sm:block`.

### 6.4 Decompose the 5 Client Mega-Files
Break each oversized client component into clean, cohesive submodules (keeping the top-level `*Client.tsx` concise, ~250–400 lines):
1. `app/(app)/items/` → `ItemsClient.tsx` + `ItemsFilterBar.tsx` + `ItemsMobileList.tsx` (using shared `components/table/*` & `ItemEditorDrawer`).
2. `app/(app)/purgatory/` → `PurgatoryClient.tsx` + `OffloadModal.tsx` (with outcome picker: Sold / Donated / Disposed) + `DaysRing.tsx` + `PurgatoryMobileList.tsx`.
3. `app/(app)/offloaded/` → `OffloadedClient.tsx` + `OffloadedMobileList.tsx` (using shared `components/table/*` & `ItemEditorDrawer`).
4. `app/(app)/wishlist/` → `WishlistClient.tsx` + `WishlistQuickAdd.tsx` (persistent 1-line quick-add bar at top, with collapsible *"More details"* for URL/category/notes/priority) + `WishlistBookmarklet.tsx` + `WishlistConvertModal.tsx` + `WishlistAvoidedModal.tsx` + `WishlistMobileList.tsx`.
5. `app/(app)/account/` → `AccountClient.tsx` + `ProfileSection.tsx` + `CategoriesSection.tsx` + `SubscriptionSection.tsx`.

### 6.5 Dashboard, Sankey & Mobile Nav UX Upgrades
1. **Actionable Dashboard (`app/(app)/page.tsx`):**
   - Query `getCachedWishlist(user.id)` and `getCachedAvoided(user.id)` alongside `getCachedStats(user.id)` and `getCachedItems(user.id)`.
   - Above the 2-column chart grid, render a compact **"Needs your decision"** / **Habit Summary** strip (`components/DashboardActionStrip.tsx`) showing:
     - **Wishlist cooldowns ready** (count + top ready item with quick link/actions to `/wishlist`)
     - **Purgatory items ≥ 30 days** (count + link to `/purgatory`)
     - **Money not spent** (`avoided.total` across `avoided.count` skipped purchases)
     - A **"Share win"** button opening `ShareWinModal` (with public link generation included).
   - Keep the charts fitting comfortably without clutter; when there are zero pending decisions and zero avoided items, show a calm 1-line prompt to add a first impulse item to Wishlist or catalog an item.
2. **Category Sankey mobile & touch usability (`components/CategoryHierarchyChart.tsx`):**
   - On `< sm` (or via a clean responsive fallback), render a clean **horizontal proportional bar breakdown** with drill-down into subcategories so mobile users don't fight a 480px horizontal-scroll SVG or hover-only labels.
   - On desktop SVG, allow tapping/clicking any thin bar (`h < 12`) to drill down, and always show the hovered/selected item's stats in the inspection header.
3. **`BottomNav.tsx`:**
   - Add `pb-[env(safe-area-inset-bottom)]` to `<nav>` for iOS PWA home indicator clearance.

---

## Phase 7: Tests & Verification Gate

### 7.1 Tests to Update & Add
1. **Update existing tests:**
   - Remove `tests/scoring.test.ts` and remove scoring assertions from `tests/money.test.ts`, `tests/lifecycle.test.ts`, `tests/dates.test.ts`, and `scripts/run-tests.mjs`.
   - Update `tests/stats.test.ts`: test `declutterRate` excludes `purgatory`, current-quarter `quarterlyChange` matches `ownedItems` & `totalValueOwned`, and `buildCategoryHierarchy` on owned items.
2. **Add new test assertions (in `tests/security.test.ts` or extending `tests/permissions.test.ts`, `tests/features.test.ts`, `tests/backup.test.ts`):**
   - `sanitizeExternalUrl`: rejects `javascript:alert(1)`, `data:text/html,...`, normalizes `amazon.com/dp/123` → `https://amazon.com/dp/123`, allows valid `https://...`.
   - `safeReturnTo`: rejects `//evil.com`, `/\evil.com`, `https://evil.com`; allows `/items?sort=value`.
   - `parsePositiveIntId`, `parseEmail`, `parseImportItemsPayload` (row limit & category normalization).
   - `isOffloadedItem` / `isActiveOwnedItem` / `isPurgatoryItem`: owned item with `offloadedDate` (planned EOL) is NOT offloaded; `sold`/`donated`/`disposed`/`closed` ARE offloaded.
   - `disposeItem` sets `offloadedDate` & clears `purgatoryDate`; `offloadItem` preserves `donated` disposition and stores `null` (not `0`) for non-sales; `restoreItem` clears `purgatoryDate` & `offloadedDate`.
   - `deleteWishlistItem` with `{ avoided: false }` does NOT increment `wishlist_avoided`; `restoreWishlistItem` restores original `createdAt` and removes the `wishlist_avoided` row.
   - `PRAGMA user_version` migration idempotency: opening DB twice does not re-run migrations or lose data, and `PRAGMA busy_timeout` equals `5000`.
   - `performDatabaseBackup` concurrent calls coalesce cleanly without failing.
   - `formatShareMoney(2875, "EUR")` formats in EUR rather than hardcoded `$`.

### 7.2 Mandatory Verification Commands
Run all of the following before completing the task and verify every command exits `0`:

```bash
npx tsc --noEmit
npm test
npm run lint
npm run build
node scripts/contrast-check-css.mjs app/globals.css templates/contrast-pairs.json
node scripts/token-coverage.mjs
```

Also spot-check:
- No occurrences of `whsec_` in tracked files (`git grep whsec_`).
- No occurrences of broken classes (`git grep -E "accent-line|moss-fg|bg-tint|h-8\.5|py-0\.2|animate-fade-in|rainbow-gradient"`).
- No references to deleted files (`MonthlyEarningsChart`, `StatusDonut`, `SignOutIconButton`, `QuarterlyChangeChart`, `share-image`, `scoring`).
- `Dockerfile` copies `lib/db`, `lib/domain.ts`, and `lib/validation.ts` cleanly alongside `lib/db.ts`.
