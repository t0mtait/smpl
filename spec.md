# smpl. — Spec (`spec.md`)

Written against commit `e299323`. This replaces the previous spec, whose tasks are all finished. The old text is in git; Task 18 archives it.

- **Stack:** Next.js 15 App Router, React 19, TypeScript 5, Node 22 `node:sqlite`, Tailwind 3, Cloudflare R2, Stripe.
- Line numbers drift. Find code by function name or quoted text.
- If this file conflicts with `specs.md`, this file wins.

## How to work

Do the tasks in number order. Later tasks rely on earlier ones.

| Phase | Tasks | Branch | Schema version |
|---|---|---|---|
| A. CI | 1 | `ci` | – |
| B. Billing and accounts | 2–6 | `billing-accounts` | 6 |
| C. Launch readiness | 7–10 | `launch-readiness` | 7 |
| D. Dates | 11 | `user-timezone` | 8 |
| E. Wishlist and data features | 12–15 | `decisions-restore-undo` | 9, 10 |
| F. Photo backups | 16 | `photo-backups` | – |
| G. Next.js 16 | 17 | `next-16` | – |
| H. Cleanup | 18 | `cleanup` | – |

For each phase: create the branch from the previous phase's branch, commit once per task, and pass every check before moving on. **Do not push, merge, deploy, run `railway config apply`, or change anything in Stripe, Railway, Cloudflare or Plane.** Pushing `master` deploys production.

### Rules

1. Never modify `data/` or `.env.local`. Never print or commit secrets.
2. Never contact real Stripe, R2, Resend, Google or Openverse, including from tests. Use fakes.
3. Migrations must not lose data. Add new versions in `lib/db/migrations.ts` following `migrateV5`; never edit versions 1–5. Mirror every new table and column in `lib/schema.sql`.
4. A fresh database runs `schema.sql` and then every migration. An old one may start at any version, including 0. Every migration must work in both cases, so use `ensureColumn`, `IF NOT EXISTS` and `tableExists`.
5. Money: `null` means "never recorded" and `0` means "free". Never turn one into the other.
6. Calendar dates are `YYYY-MM-DD` strings. Never build one with `toISOString().slice(0, 10)`. Backup stamps are UTC on purpose.
7. Every query on user data filters by owner. Never trust an ID, owner or photo path sent by a client.
8. Add no npm dependencies. Task 17 only upgrades existing ones.
9. Relative imports in `lib/` keep their `.ts` extension. `lib/db.ts` stays the barrel for `lib/db/*`.
10. When you add a `lib/*.ts` file, add it to the `tsc` list in `scripts/run-tests.mjs`. If `lib/db/*`, `lib/storage.ts`, `lib/backup.ts` or a shipped script imports it, also add a `COPY` line to the `Dockerfile`. New test files need both a `tsc` entry and a `runSuite` line.
11. The iPhone app uses the endpoints below. Do not remove them, or remove response fields it reads: `/api/auth/{session,login,register}`, `/api/user/profile`, `/api/stats`, `/api/wishlist`, `/api/wishlist/[id]`, `/api/wishlist/[id]/convert`, `/api/items`, `/api/items/[id]/{purgatory,offload}`, `/api/photos/[name]`.
12. Use the existing design tokens and components. Keep UI copy short and plain.

### Checks (every phase)

```bash
npm run lint
npm run smoke     # builds, then drives a browser on a throwaway database
npm run check     # types, unit tests, contrast, tokens
docker build -t smpl-check .
```

If Docker or the smoke test browser is unavailable, say so in the report. Do not claim the check passed.

### Not in this spec

Do not do these, even if they look related:

- Changing the Free category limits (5 categories, 2 subcategories).
- A cooldown-finished badge, filter, email or push notification.
- Money not spent on the dashboard.
- Adding Apple sign-in, or any iPhone feature.

---

# Phase A — CI

## Task 1 — Run checks before deploying

**Problem:** Railway deploys every push to `master` without running any check.

1. Add `.github/workflows/ci.yml`:
   - Triggers: `push` to `master`, and `pull_request`. Railway only offers "Wait for CI" when a workflow runs on push.
   - `permissions: contents: read`.
   - Job `test` on `ubuntu-latest`: `actions/checkout`, `actions/setup-node` with Node 22 and npm cache, `npm ci`, `npx playwright install --with-deps chromium`, `npm run lint`, `npm run smoke`, `npm run check`. Keep smoke before check: the build generates `next-env.d.ts`, which is ignored by git and needed by `tsc`.
   - Job `docker`: build the image, then confirm that every hand-copied `lib/` file is present:
     ```bash
     docker build -t smpl-ci .
     docker run --rm --entrypoint node smpl-ci -e "import('./lib/db.ts').then(() => import('./lib/backup.ts')).then(() => console.log('ok'))"
     ```
   - No secrets are needed. Do not cancel in-progress runs on `master`.
2. In `.railway/railway.ts`, change `checkSuites: false` to `checkSuites: true`. Tom applies it (see Owner steps).

**Done when:** the workflow file is valid YAML, and each command in it passes locally.

---

# Phase B — Billing and accounts

Tasks 3 and 4 share one migration, `migrateV6`:

```sql
-- users, via ensureColumn
email_verified_at TEXT
trial_used_at     TEXT
```

Backfill `trial_used_at = datetime('now')` where `subscription_interval = 'trial'`. Leave `email_verified_at` NULL for everyone: we have no proof for existing accounts. Neither column goes into the client-facing `User` type.

## Task 2 — Switching plans must not double-bill

**Problem:** `POST /api/stripe/checkout` always creates a new subscription, even for a subscriber. When the old one is cancelled, the webhook sets the user to Free without checking which subscription ended.

### 2.1 Pure helpers: new `lib/billing.ts`

No Stripe SDK import, so tests can use it. Define a minimal `SubscriptionLike` type (`id`, `status`, `created`, `trial_start`, `trial_end`, `items`).

- `isBillingEnabled(): boolean` returns `Boolean(process.env.STRIPE_SECRET_KEY)`, read at call time. `isStripeConfigured` in `lib/stripe.ts` returns this.
- `LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "paused"]`.
- `liveSubscriptions(subs)`: those with a live status.
- `pickSubscription(subs)`: the one that decides the plan. Prefer `active` or `trialing`, then `past_due`; the newest `created` wins a tie. Otherwise `null`.
- `hasUsedTrial(subs, legacyTrialPriceId)`: true if any subscription has a `trial_start`, or an item with the legacy trial price.

Move `parseStripeSubscriptionState` here, re-export it from `lib/stripe.ts`, and change two things:

- `past_due` counts as `premium`. This keeps today's behaviour, where a failed payment does not remove Pro while Stripe retries it.
- `status === "trialing"` gives `interval: "trial"` and uses `trial_end` for `renewsAt`. Keep the weekly-price rule for legacy trials.

### 2.2 Checkout route

After finding or creating the customer:

1. List the customer's subscriptions (`status: "all"`, `limit: 100`).
2. **If any is live, do not create a checkout session.** Return a billing portal URL in the same `{ url }` shape:
   - Exactly one live subscription, one item, and a different target price: use a `subscription_update_confirm` flow.
     ```ts
     flow_data: {
       type: "subscription_update_confirm",
       subscription_update_confirm: {
         subscription: sub.id,
         items: [{ id: sub.items.data[0].id, price: targetPriceId, quantity: 1 }],
       },
     }
     ```
   - Anything else, or if Stripe rejects the flow: a plain portal session. Log the rejection.
3. If none is live, first expire the customer's open checkout sessions (`checkout.sessions.list({ customer, status: "open" })`, then `expire`). This stops two tabs from creating two subscriptions. Then continue to checkout.

If the subscription list cannot be read, return an error. Never fall through to checkout.

### 2.3 Webhook

Replace the per-event logic with one function, `syncCustomerSubscriptions(user, customerId)`, in a new server file `lib/stripe-sync.ts`. Use it for `checkout.session.completed` and `customer.subscription.{created,updated,deleted}`. Keep the existing ways of finding the user.

1. List all the customer's subscriptions from Stripe and call `pickSubscription`.
2. If one is found, save its parsed state and ID.
3. If none is found and the user has a stored `stripeSubscriptionId`, set the plan to Free.
4. If none is found and there is no stored ID, change nothing. This protects Pro accounts granted by hand.
5. If more than one is live, log a warning with the customer ID.

Reading the current state from Stripe also makes late or out-of-order events harmless. Let Stripe errors propagate so the route returns 500 and Stripe retries.

The return page (`app/(app)/account/page.tsx`) keeps its ownership check, then calls the same function.

### 2.4 Cancel button

"Cancel subscription" currently opens a second dialog that says the account "will be moved to the Free tier", then opens the portal. Change its text to say that cancellation finishes on Stripe's page.

**Tests** (new `tests/billing.test.ts`): `pickSubscription` with an old cancelled and a new active subscription, in both orders; `past_due` stays Pro; no live subscription gives `null`. Make the Stripe client injectable in `syncCustomerSubscriptions`, then test steps 2–4 with a fake.

## Task 3 — A real 14-day trial, once per account

**Problem:** the UI promises "$0 for 2 weeks, then $4.29/mo", but checkout subscribes to a separate trial price with no trial period or later price change. Trials can also be repeated.

1. In checkout, `interval: "trial"` now uses `STRIPE_PRICES.monthly` with `subscription_data.trial_period_days: 14`. Leave `payment_method_collection` at its default, so a card is collected and the monthly charge follows automatically.
2. A trial is allowed only when `trial_used_at` is NULL and `hasUsedTrial(subs)` is false. Otherwise return 409: "You have already used your free trial. Choose monthly or yearly."
3. In `syncCustomerSubscriptions`, set `trial_used_at` (if NULL) whenever `hasUsedTrial` is true.
4. Keep `STRIPE_PRICE_TRIAL` and its fallback ID, only to recognise legacy trials. Name it `LEGACY_TRIAL_PRICE` in code and never sell it. Update `.env.example`.
5. UI, in `SubscriptionSection` and `AccountClient`. Pass a `trialAvailable` boolean from the account page (`trial_used_at` is NULL and there is no stored subscription):
   - Hide the trial option when it is unavailable, and default to monthly.
   - During a trial, show "Free trial until {date}, then $4.29/mo" instead of "renews on".
   - Trial card text: "$0 for 14 days, then $4.29/mo. Card required. Cancel anytime."
6. Landing page: wherever the Pro trial is mentioned, say that a card is required. "No credit card required" stays only where it clearly describes the Free plan.

**Tests:** `hasUsedTrial` with a real trial, a legacy price and neither. Migration backfill. Parsing a trialing subscription gives `trial` and the trial end date.

## Task 4 — Google sign-in must not join an attacker's account

**Problem:** email addresses are never verified. An attacker can register a victim's address, or change their own account's address to it. When the victim signs in with Google, they are joined to the attacker's account, and the attacker keeps access.

1. Set `email_verified_at` when control of the address is proven:
   - Google creates or links the account with `emailVerified === true`.
   - A password reset token is used.
2. Set it back to NULL when the email changes (`updateUserProfile`), and delete that user's `password_resets` rows.
3. Add `linkVerifiedOAuthAccount(userId, provider, providerId, email): { accessReset: boolean }` in `lib/db/users.ts`. In one transaction:
   - If `email_verified_at` is NULL, the account's existing access is untrusted: clear `password_hash`, delete all its sessions and reset tokens, delete all its **other** `oauth_accounts` rows, and set its `share_token` to NULL.
   - Insert the new link and set `email_verified_at`.
   - `accessReset` is true if a password or another sign-in method was removed.
4. In the Google callback, use this function when an existing account matches by email. An existing link found by provider ID works as before.
5. Refuse to create a new account from an unverified Google email, using the existing "Please verify your Google email first" message.
6. If `accessReset` is true, redirect to `/account?notice=google-linked` and show: "Google sign-in is now linked. We removed the old password because this email had never been verified. You can set a new one below."

The account's items are kept. Only ways to get into it are removed.

**Tests:** unverified with a password: password, sessions, other Google links and share token are gone, and items remain. Verified: the password still works. Changing the email clears verification and reset tokens.

## Task 5 — A password change signs out other devices

1. In `lib/db/users.ts`, replace the unused `deleteSessionsForUser` with `deleteOtherSessions(userId, keepTokenHash: string | null)`.
2. In `lib/auth.ts`, export `currentSessionHash()`, reading the current or legacy cookie.
3. In `PATCH /api/user/profile`, when a password is set or changed, do the update, `deleteOtherSessions` and deletion of the user's reset tokens in one transaction.
4. Success message: "Password updated. Other devices were signed out."

**Tests:** two sessions; after a change only the kept one resolves. Another user's session is untouched.

## Task 6 — Self-hosted installs get everything

**Problem:** without Stripe nobody can upgrade, so self-hosters are stuck on Free limits.

1. In `toUser` (`lib/db/users.ts`), return `plan: "premium"` when `isBillingEnabled()` is false. This one place covers the API, pages and exports. Do not write the plan to the database, so enabling Stripe later restores the stored plans.
2. In `scripts/run-tests.mjs`, set `STRIPE_SECRET_KEY: "sk_test_fake"` in the suite environment so existing plan tests keep testing the hosted case. No test may call Stripe.
3. When billing is off:
   - `SubscriptionSection` keeps the "Membership & plan" heading (the smoke test needs it) and shows only: "Everything is included on your own server." No prices, trial or cancel button.
   - Hide the PRO/FREE badges in `app/(app)/layout.tsx` and `TopNavbar`. Pass a `billingEnabled` prop from the layout.
4. Add a line to the README: without `STRIPE_SECRET_KEY`, every account has all features.

**Tests:** with the variable removed, a Free user reads as premium and may export CSV; with it restored, they read as Free. Add a smoke step that a sixth category can be added.

---

# Phase C — Launch readiness

## Task 7 — Licence

1. Add `LICENSE` with the standard MIT text and `Copyright (c) 2026 the smpl. authors`.
2. Add `"license": "MIT"` to `package.json`, and link the file from the README. Mention that the Lora font is under the OFL (`fonts/Lora-OFL.txt`).

## Task 8 — Privacy, terms, and opt-in photos

### 8.1 Pages

Add `app/privacy/page.tsx` and `app/terms/page.tsx`, both public. Add both paths to the public list in `middleware.ts`. Link them from the landing footer, the register form and the account page.

Put the operator's name, contact email and governing law in `lib/legal.ts` as constants, empty for now. **Do not invent them.** Leave out any line whose value is empty, and list the empty values in your report.

The privacy page must match the code. Re-check each point before writing it:

- **Stored:** email, name, password hash, avatar, currency, timezone (Task 11), items, photos, wishlist and decisions, and subscription IDs. Card details stay with Stripe.
- **Browser storage:** the session cookie, a 10-minute Google sign-in cookie, theme, and the guest wishlist.
- **Usage events:** first-party only, tied to the account when signed in, kept 180 days (Task 18). No advertising trackers.
- **IP addresses:** used for short-lived rate limits.
- **Services:** Railway (hosting, EU region), Cloudflare R2 (photos and backups), Stripe (payments), Resend (password reset email), Google (only if used to sign in), and Openverse (only if automatic photos are turned on).
- **Deletion:** deleting an account removes its live data and photos at once. Database backups can contain it for up to 30 days. Deleted items and photos are kept 30 days so they can be restored.
- **Your rights:** JSON download and account deletion, both in Account.

The terms page covers: acceptable use, Pro billing, trial, renewal and cancellation, no warranty, and ending an account. Note at the top of your report that neither page is legal advice and Tom must review both.

The pages describe gosmpl.app. State that a self-hosted copy is run by its own operator.

### 8.2 Automatic photos become opt-in

They send item names and brands to Openverse, and are on by default today.

1. `migrateV7`: `UPDATE users SET auto_photos = 0`. Existing "on" values are defaults, not choices, so they are reset too.
2. Change the default to 0 in `schema.sql`. SQLite cannot change the default on existing databases, so `createUser` must insert `auto_photos` as 0 explicitly. `toUser` treats a missing value as false.
3. The setting's text already explains what is sent. Keep it.

**Tests:** a new user has automatic photos off, on both a fresh and a migrated database. The migration turns off existing accounts.

## Task 9 — Correct the claims

| Where | Change |
|---|---|
| `app/welcome/page.tsx`, Data Ownership row | "1-click JSON export on every plan, CSV on Pro. Downgrades never delete your data" |
| `LandingInteractive.tsx`, privacy FAQ | Remove the absolute "Completely". Say that data is never sold and there are no ad trackers, that automatic photos are optional and send the item's name and brand to Openverse, and link `/privacy`. |
| `LandingInteractive.tsx`, trial FAQ | A card is required. Cancel anytime from Account. Drop "single click". |
| README, social sign-in | Remove the Apple section |
| `lib/email.ts` | Fallback text says "Google", not "Google or Apple". Remove the Apple label. |
| README, tech stack | Remove "Server Actions" (none exist). Replace "WCAG AA certified" with "contrast checked against WCAG AA". |

FAQ answers are plain strings, so allow a `ReactNode` answer for the link. Search `docs/` for the same claims and fix them.

## Task 10 — Security headers

In `next.config.ts`, extend the config with `headers()` for `/:path*`:

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | below |

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- `'unsafe-inline'` stays for scripts because the theme script and Next's own scripts are inline. A nonce-based policy is out of scope.
- In development only, add `'unsafe-eval'` to `script-src` and `ws:` to `connect-src`.
- Send `Strict-Transport-Security: max-age=31536000` only when `x-forwarded-proto` is `https`, using a `has` condition. Self-hosters on plain HTTP must not receive it.
- `camera=()` does not affect choosing a photo through a file input.
- Remove the unused `experimental.serverActions` block.

**Tests:** in the smoke test, assert the headers on `/welcome` and on an API response, and fail on any console message containing "Content Security Policy". By hand, check photo preview, paste, CSV template download, theme switching, and the Google and Stripe redirects as far as possible without real credentials.

---

# Phase D — Dates

## Task 11 — Use each person's timezone

**Problem:** the server uses its own timezone (UTC in production), and wishlist ages slice the date out of a UTC timestamp. Cooldowns, Purgatory days and "today" can be off by one.

### 11.1 Data

`migrateV8`: add `users.timezone TEXT NOT NULL DEFAULT ''`. Empty means unknown and behaves as UTC. Add `timezone` to `User`, and accept it in `PATCH /api/user/profile` only when `Intl.DateTimeFormat` accepts it (otherwise 400).

Add a client component `TimezoneSync`, next to `CurrencySync` in the app layout. When the browser's timezone differs from the saved one, it saves it once and calls `router.refresh()`. There is no setting: the app follows the browser.

### 11.2 Helpers in `lib/dates.ts`

Add these. Each takes an explicit `tz` and an optional `now`:

- `todayIn(tz, now?)` → `YYYY-MM-DD`, from `Intl.DateTimeFormat(...).formatToParts`.
- `instantToDateIn(value, tz)` → the calendar date of a UTC timestamp. SQLite's `YYYY-MM-DD HH:MM:SS` has no zone marker, so parse it explicitly as UTC. A value that is only a date is returned unchanged.
- `daysSinceDateIn(dateOnly, tz, now?)` → whole calendar days, computed with `Date.UTC` on the date parts, so DST cannot affect it.
- `currentQuarterIn(tz, now?)`.

An empty or invalid `tz` falls back to `"UTC"`. Do not keep a module-level "current timezone": on the server it would leak between users.

### 11.3 Use them

- **Database layer:** add `todayFor(ownerId)` in `lib/db/users.ts`. Use it in `items.ts` (`createItem`, `updateItem`, `moveItemToPurgatory`, `offloadItem`) and `wishlist.ts` (`convertWishlistItemToInventory`).
- **API routes:** `items/bulk`, `items/import`, `items/[id]/dispose`, `items/[id]/offload` and `export` use `user.timezone`.
- **Stats:** `computeStats` gets a `tz` parameter. It must also use its `now` argument for idle days, which it ignores today.
- **`lib/sort.ts` and `lib/domain.ts`:** pass `tz` through. `wishlistDaysWaiting(item, tz, now?)` uses `instantToDateIn(createdAt)`. Delete the unused `isWishlistReady`.
- **Client components:** add a `TimezoneProvider` and `useTimezone()` hook, filled from the saved timezone in the app layout. This keeps server and browser output identical and avoids hydration errors. Convert `ItemForm`, `ItemActions`, `ItemsFilterBar`, `OffloadModal`, the Purgatory files and the wishlist files. All wishlist ages go through `wishlistDaysWaiting`.

Afterwards, `grep -rnE "\btoday\(|daysSinceDate\(|currentQuarter\(" app components lib` may only find the definitions in `lib/dates.ts`. Delete any old helper that no longer has a caller, and port its tests.

**Tests:** run the date suite under `TZ=UTC` and `TZ=America/Los_Angeles` with the same expectations. Cover: 23:30 in Los Angeles when it is already tomorrow in UTC; Auckland, ahead of UTC; a cooldown across a DST change; an invalid timezone.

---

# Phase E — Wishlist and data features

## Task 12 — Separate Skip and Remove in the wishlist bulk bar

**Problem:** the bulk "Delete" button adds to money not spent.

1. `POST /api/wishlist/bulk`: replace `delete` with `skip` (counts) and `remove` (does not count). Track `wishlist_skip` only for `skip`. Return `removed: [{ item, avoidedId }]`. An old `delete` request gets 400.
2. `WishlistDialogs`: two buttons. "Skip" says "Counts as money not spent." "Remove" says "For typos and duplicates. Not counted."
3. Both show an undo toast. Undo calls `/api/wishlist/restore` for each entry in `removed`, then reloads the list.
4. In `WishlistTable`, the row action already skips, so change its label from "Remove from wishlist" to "Skip". Update the smoke test to match.

**Tests:** skip two and remove one: the total rises only for the two. Undo returns it to zero and keeps the original `createdAt`.

## Task 13 — Keep decision history

**Problem:** skipping saves only the name and price, and buying leaves no wishlist record.

### 13.1 Table (`migrateV9`)

```sql
CREATE TABLE IF NOT EXISTS wishlist_decisions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outcome       TEXT    NOT NULL,            -- 'skipped' | 'bought'
  name          TEXT    NOT NULL,
  category      TEXT    NOT NULL DEFAULT '', -- '' = unknown (older rows)
  subcategory   TEXT    NOT NULL DEFAULT '',
  price         REAL,                        -- listed price
  paid_price    REAL,                        -- bought only
  cooldown_days INTEGER,                     -- NULL = unknown
  days_waited   INTEGER,                     -- NULL = unknown
  item_id       INTEGER REFERENCES items(id) ON DELETE SET NULL,
  decided_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_owner ON wishlist_decisions(owner_id, outcome);
CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_item ON wishlist_decisions(item_id);
```

If `wishlist_avoided` exists, copy its rows as `skipped`, keeping `id`, `owner_id`, `name`, `price` and `created_at` (as `decided_at`). Check that the counts match, then drop it, all in one transaction. Remove it from `schema.sql`.

### 13.2 Writes and reads

- `removeWishlistItem` with `avoided: true` writes a full `skipped` row. `days_waited` comes from `wishlistDaysWaiting`.
- `convertWishlistItemToInventory` writes a `bought` row with `item_id` and `paid_price`, in its existing transaction. This also covers the bulk action.
- `recordAvoidedWishlistItem` (guest items) writes `skipped` with unknown details.
- Keep the names and response shapes of `getAvoidedTotals`, `listAvoidedWishlistItems` and `/api/wishlist/avoided`. They now filter on `outcome = 'skipped'`.
- Deleting an avoided entry must also filter on `skipped`.
- Account deletion removes the user's decisions.

### 13.3 Show it

Add a pure function `decisionInsights(rows)` in `lib/decisions.ts`, and return its result as `insights` from `GET /api/wishlist/avoided`:

- **Overall:** number decided, skip rate, and purchases made before the cooldown ended out of those where the wait is known.
- **By category:** decided count and skip rate, only for known categories with **at least 5** decisions, most decisions first, at most 5.

In `WishlistAvoidedModal`, show a "Your pattern" block above the list, for example "You skip 70% of electronics (7 of 10)" and "Bought before the wait ended: 2 of 6". Hide the block when fewer than 5 decisions exist overall.

Add `decisions` to the JSON export. Keep `wishlistAvoided` and `avoidedTotals` there for compatibility.

**Tests:** the migration keeps rows, IDs and totals; it works on a fresh database and on one starting at version 0. Skip and buy write the right rows. Undoing a skip removes its row. Insights hide categories below 5 and unknown ones. Deleting a bought item keeps the decision with a null `item_id`.

## Task 14 — Restore from a JSON export

**Problem:** everyone can download JSON, but nothing can read it back.

### 14.1 Export format

Add `format: "smpl-export"` and `version: 2` to `buildJson`. Restore must also accept older files, which have neither: recognise them by `exportedAt` plus an `items` array.

### 14.2 Endpoint: `POST /api/import/backup`

Put validation in `lib/restore.ts` (pure) and writing in `lib/db/restore.ts`. It **adds to** the account and never deletes or changes existing rows.

- **Limits:** 10 MB body, checked against the bytes actually read. At most 10,000 rows per list. Over either limit: 413 or 400, and nothing is written.
- **Validate** with the existing parsers. Extract the shared row parser from `parseImportItemsPayload` instead of copying it. Unlike CSV import, keep `purgatoryDate`, `lastUsedAt` and `createdAt`. Rows without a name are skipped and counted.
- **Ignore** file-supplied IDs, owner IDs, user details and photo paths. Use old item IDs only to connect disposals and decisions to their new items. Skip disposals whose item is missing.
- **Timestamps:** accept `createdAt` and `decidedAt` only as valid `YYYY-MM-DD HH:MM:SS` that are not in the future. Otherwise use now.
- **Store links** go through `sanitizeExternalUrl`.
- **Categories** are restored even above the Free limit, because a downgrade never deletes data.
- **Decisions:** use `decisions` when present, otherwise `wishlistAvoided`.
- **Running it twice must add nothing.** Match on name + `createdAt` for items and wishlist, and outcome + name + `decidedAt` for decisions. Compare **counts**, not just existence: four identical chairs imported in the same second are four real rows. For each key, add only as many rows as the file has beyond what the account already holds. Do not add disposals to an item that was skipped as already present.
- One transaction: everything or nothing.
- Return counts of rows added and skipped for each type.

### 14.3 UI

In "Your data" on the account page, add "Restore from JSON" beside the download button. After choosing a file, show what it contains and "This adds to your account. Nothing is replaced. Photos are not included." Then a Restore button, and the counts afterwards.

If someone picks a `.json` file in the CSV import window, point them to this button.

**Tests:** export, restore into an empty account, and compare every field except IDs and photos. Restore twice: the second adds nothing. Four identical rows survive. A hostile file with another owner's ID, a photo path and a `javascript:` link is made harmless. A failure midway leaves nothing behind. An old-format file works.

## Task 15 — Undo for deleted items

**Problem:** photos are kept for 30 days after deletion, but the items are gone at once.

### 15.1 Data (`migrateV10`)

```sql
CREATE TABLE IF NOT EXISTS deleted_items (
  item_id    INTEGER PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  payload    TEXT    NOT NULL,  -- JSON: { item, disposals, decisionIds }
  deleted_at INTEGER NOT NULL   -- Unix milliseconds
);
CREATE INDEX IF NOT EXISTS idx_deleted_items_owner ON deleted_items(owner_id, deleted_at);
```

A separate table means no existing query has to learn to skip deleted rows.

### 15.2 Behaviour

- `deleteItem` saves the raw item row, its disposals and linked decision IDs, then deletes, in one transaction. The bulk route must call the same function rather than its own SQL. Photos still go through `trashPhoto`.
- `restoreDeletedItems(ownerId, ids)`: in one transaction, re-insert each item with its **original ID** (`AUTOINCREMENT` never reuses IDs), its disposals and decision links, then remove the saved row and any `photo_trash` row for its photo. Take column names from `PRAGMA table_info(items)`, never from the payload, so a payload saved before a schema change still restores.
- `listDeletedItems(ownerId)`: ID, name and deletion date, newest first.
- `purgeDeletedItems(now)`: removes rows older than `PHOTO_TRASH_DAYS`. Call it at the end of `deleteItem`, and from daily maintenance (Task 18). Restoring an expired row returns 404.
- Account deletion removes `deleted_items` rows and collects the photo paths in them.
- Endpoints: `GET /api/items/deleted`, and `POST /api/items/deleted` with `{ itemIds }` to restore. `DELETE /api/items/[id]` keeps its current response.

### 15.3 UI

- After deleting, show an undo toast for 10 seconds. The delete sites are `ItemForm`, `ItemActions`, `ItemsClient`, `PurgatoryClient`, `OffloadedClient` and `ItemEditorDrawer`, plus the bulk actions in the three list clients. Share one helper instead of nine copies.
- After undo, the item must reappear without a manual reload, including when the user has moved to another page.
- Keep the confirmation dialogs, but replace "permanently" and "cannot be undone" with "You can restore it from Account for 30 days."
- In "Your data", add "Recently deleted": a list with a Restore button for each item. Hide it when empty.

**Tests:** delete and restore a sold item with a disposal and photo: same ID, all fields equal, the photo still loads, and stats match. Bulk works the same way. Another user cannot list or restore it. Expired rows are purged. A photo shared with a duplicate survives. Add a smoke step for delete and undo.

---

# Phase F — Photo backups

## Task 16 — A second copy of photos, and a tested restore

**Problem:** photos exist only in the main bucket. Database snapshots are in that same bucket.

### 16.1 Configuration

`BACKUP_S3_BUCKET` turns the feature on. `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` are optional and fall back to the main storage values. If the endpoint and bucket are the same as the main ones, log an error and leave the feature off. Document these in the README and `.env.example`, and recommend a different provider or account.

### 16.2 Behaviour (`lib/storage.ts`)

`PHOTO_KEY` decides what counts as a photo.

- **`saveFile`:** after a photo is saved to the main bucket, copy it to the backup without delaying the response. A failure is logged and never fails the upload.
- **`syncPhotoBackup()`:** list photos in both buckets and copy those missing from the backup, one at a time. Copy only keys that are still referenced or in `photo_trash`, checked just before each write, so it cannot bring back a deleted photo. Return `{ copied, missing, errors }`.
- **`deleteFile`:** for photos, delete from both buckets. Return `false` if either fails, so the existing retry covers it. This keeps account deletion immediate everywhere.
- **`getFile`:** for photos only, if the main bucket fails or has no such object, try the backup. **Never do this for `backups/` keys**: the startup restore depends on a clear error.
- **Database:** once per UTC day, `runBackup` also uploads the snapshot to the backup bucket as `backups/smpl-daily-YYYY-MM-DD.sqlite`, and deletes daily copies older than 30 days. A failure is recorded in the backup status, but does not fail the main backup.
- Run `syncPhotoBackup` daily from maintenance (Task 18), and from `POST /api/backup`. Do not let two runs overlap.
- Show the last sync result in `getBackupStatus()`.

### 16.3 Restore tools

- `scripts/restore-drill.mjs [--from=main|backup]` checks that a restore would work and **changes nothing**. It downloads the newest snapshot into a temporary directory, runs `PRAGMA integrity_check` and `foreign_key_check`, prints row counts and the snapshot's age, and lists every referenced photo or avatar missing from that bucket. It deletes the temporary files and exits non-zero on any problem. It must never open the live database.
- `scripts/restore-photos.mjs` copies photos missing from the main bucket back from the backup. It prints a plan by default and only writes with `--apply`.
- Copy both scripts into the Docker image, and add a short "Restoring" section to the README covering lost database, lost photos and lost main bucket.

**Tests** (extend `tests/storage-r2.test.ts` with a second fake client): upload reaches both; a backup failure does not fail an upload; sync copies only what is missing and does not revive a deleted photo; delete removes both and retries after a failure; reads fall back for photos but not for `backups/`; identical buckets disable the feature. Test the drill's checks against a good snapshot, a corrupt one, and one with a missing photo.

---

# Phase G — Next.js 16

## Task 17 — Upgrade

This also clears the PostCSS advisory: Next 16.5.3 ships PostCSS 8.5.23. Read the [official guide](https://nextjs.org/docs/app/guides/upgrading/version-16) first.

1. Upgrade `next`, `react`, `react-dom`, `@types/react`, `@types/react-dom`, `eslint-config-next` and `@next/eslint-plugin-next`. Use the newest stable 16.x.
2. Rename `middleware.ts` to `proxy.ts` and its function to `proxy`. It then runs on Node instead of Edge; it uses nothing Edge-specific. `tests/permissions.test.ts` reads `middleware.ts` by name, so update it.
3. `eslint-config-next` 16 is a flat config. Import `eslint-config-next/core-web-vitals` and `/typescript` directly, and remove `FlatCompat` and `@eslint/eslintrc`. Keep the existing rules and ignores.
4. The new React Hooks rules report errors in existing code. Fix real bugs. Set `react-hooks/set-state-in-effect` and any other noisy new rule to `warn`, with a comment. Do not rewrite working components in this task.
5. Turbopack is now the default for builds. If the build or standalone output fails because of it, use `next build --webpack` and explain why in the report.
6. Accept the changes Next makes to `tsconfig.json`. Check that `.next/dev` is ignored.
7. Do not turn on `cacheComponents` or the React Compiler.
8. Update the version in the README.

**Done when:** all checks pass, `npm audit --omit=dev` no longer reports PostCSS, and the Docker image starts with an empty temporary data directory, serves `/welcome`, returns 401 for a signed-out `/api/items`, and sends the Task 10 headers.

---

# Phase H — Cleanup

## Task 18

### 18.1 Daily maintenance

Add `lib/maintenance.ts` with `runMaintenance()`. Each step catches and logs its own error:

- `purgeExpiredSessions()`, which today only a test calls.
- Delete `password_resets` that expired more than a day ago.
- Delete `analytics_events` older than 180 days (`ANALYTICS_RETENTION_DAYS`).
- `purgeDeletedItems()` and `purgeExpiredPhotos()`.
- `syncPhotoBackup()` when configured.

Start it from `instrumentation.ts` **after** the database restore has finished, because opening the database creates it. Run once shortly after startup, then every 24 hours with an unref'd timer. It must not run during `next build`, and must not start twice.

The 7-day retention figure in `getAnalyticsSummary` now covers only the last 180 days. Say so in its comment.

**Tests:** old rows go and recent rows stay, for each table. One failing step does not stop the others.

### 18.2 Dead code

Check each name again with `grep` before removing it. Remove it only if nothing outside its own definition and tests uses it, and remove those tests too.

- **Icons:** `IconBell`, `IconCamera`, `IconClock`, `IconDatabase`, `IconLeaf`, `IconLock`, `IconRobot`, `IconShoppingCart`, `IconChevronRight`.
- **Helpers:** `daysBefore`, `relativeDays`, `getCachedCurrentUser`, `getPublicUrl`.
- **Stats nothing displays:** `averageOwnedValue`, `ownedWithoutValue`, `itemsWithoutPrice`, `disposalsWithoutAmount`, `soldWithoutAmount`, `byCategory`, `earningsByMonth`, `disposalBreakdown`, `topCategories`, `possessionsOverTime`, `currentQuarterNet`, `currentQuarterAcquired`, `currentQuarterOffloaded`, `lifetimeDonationValue`, `itemsDisposed`. **Keep** `totalSpent`, `neverUsed`, `idleOver90Days`, `lifetimeSalesEarnings`, `ownedItems` and `totalValueOwned`: the iPhone app reads them. If a removed field's test protects the null-versus-zero money rule, move that assertion to a field that stays.
- **Wishlist:** `savedCount` and `initialSavedCount` in `WishlistClient`, if the count they feed can come from `items`.
- **Stale comment:** the "in-process reminder call" note in the `Dockerfile`. Keep `HOSTNAME=0.0.0.0`; the container needs it to accept connections.

### 18.3 Documents

1. Create `docs/archive/`. Move `specs.md` there with `git mv`. Save the previous version of this file with `git show e299323:spec.md > docs/archive/spec-tasks-1-11.md`.
2. Add `CLAUDE.md`, under 60 lines, containing only what the code does not make obvious:
   - the commands to run before finishing;
   - Rules 1–11 above, shortened;
   - that pushing `master` deploys production;
   - where things live: `lib/db`, migrations, storage and backups, billing;
   - a pointer to `spec.md` for current work and `docs/archive/` for finished work.
3. Add `ios`, `docs`, `tests` and `.github` to `.dockerignore`, after confirming the image does not need them.

### 18.4 Pause the iPhone app

Add a note at the top of `ios/README.md`: development is paused until the web app has regular users; the code is kept, and the web API still supports it (list the endpoints from Rule 11). Change no Swift code.

---

# Owner steps (Tom only)

The implementing agent must not do these. Repeat the ones still open in the final report.

**Before merging Phase B**
1. In Stripe, look at the trial price and anyone subscribed to it. If it is $0 and recurring, those people have Pro for free indefinitely. The code will not move them, so decide what to do.
2. Check for customers with more than one live subscription, and refund if needed.
3. In the Stripe customer portal settings, allow switching between the monthly and yearly prices, and allow cancellation. Without this, plan switching falls back to the plain portal page.
4. Make sure the webhook sends `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted`.
5. Consider turning on Stripe's trial-ending reminder email.

**Before launch**

6. Fill in `lib/legal.ts`, then review the privacy and terms pages. Confirm the name in `LICENSE`.
7. After the CI workflow is on `master` and green, run `railway config plan`, read it, and then `railway config apply`. The volume must not appear as removed.
8. Create the backup bucket, ideally with another provider, and set the `BACKUP_S3_*` variables.
9. Run `node scripts/restore-drill.mjs` inside the production container for both `main` and `backup`.

**Deploying**

10. Merge one phase at a time. Take a backup first for B, C, D and E, which change the database. Task 13 drops `wishlist_avoided` after copying it, so rolling back past Phase E means restoring that backup.

---

# Final report

For each task: done, partly done or skipped, with the reason. Include the output summary of each check, any check that could not run, decisions this spec did not cover, empty values in `lib/legal.ts`, and the open owner steps.
