# Slice: Dashboard updates, UI polish, and auth hardening (GOSMPL-82 to GOSMPL-90)

**Tickets:** GOSMPL-82, GOSMPL-83, GOSMPL-84, GOSMPL-85, GOSMPL-86, GOSMPL-87, GOSMPL-88, GOSMPL-89, GOSMPL-90.
**Left out:** GOSMPL-71–81 (already merged to `origin/master` in PR #16; auditor verifies deploy and moves to Done), GOSMPL-32 (awaiting user decision per `audit.md`), GOSMPL-22 (`{owner}`), GOSMPL-33 (Backlog).
**Open `audit.md` items:** All 5 findings are resolved directly by GOSMPL-82, GOSMPL-83, and GOSMPL-84 below.
**Checks:** `ios/scripts/check.sh`, `npm run smoke` (no `AREAS` on `origin/master`), `npm run lint`, `npm run check`, `docker build -t smpl-check .`. Do not run `ios/scripts/preview.sh` (conserve Revyl minutes).

## 1. GOSMPL-82 — Require JWT nonce when `opts.nonce` is provided + mobile OAuth route tests
- `lib/apple-auth.ts`: in `verifyAppleIdentityToken`, when `opts.nonce` is truthy and `payload.nonce === undefined || payload.nonce === null || (typeof payload.nonce === "string" && !payload.nonce.trim())`, throw `new Error("Apple identity token missing nonce")`. Keep the existing check rejecting tokens that carry `payload.nonce` when `opts.nonce` is omitted, and keep constant-time SHA-256 comparison when both are present.
- `tests/mobile-auth.test.ts`: add `apple jwt rejects missing nonce when opts.nonce is provided` (valid RS256 token omitting `nonce`, called with `opts.nonce`, must reject).
- `scripts/smoke.mjs`: add step `mobile OAuth HTTP routes validate and exchange codes` (never contact real Apple or Google):
  - Against `main`: `POST /api/auth/oauth/apple` returns `400` when Apple is unconfigured; `POST /api/auth/oauth/exchange` returns `400` on missing code, `401` on invalid code, `200` with `Set-Cookie: smpl_session` and `{ user }` for a freshly inserted SHA-256-hashed code in `mobile_auth_codes` (and `GET /api/auth/session` with that cookie returns the user), then `401` on replay; `GET /api/auth/oauth/google/callback?error=access_denied` with `oauth_state` cookie carrying `client: "ios"` redirects (`307`) to `smpl://auth/callback?error=access_denied`, mismatched state redirects to `smpl://auth/callback?error=...`, unsupported provider with matching iOS state redirects to `smpl://auth/callback?error=Unsupported%20provider`, and web state (`client` omitted) redirects to `/auth/login?error=...`.
  - Against a temporary `startServer(dir, { APPLE_BUNDLE_ID: "app.smpl.ios", GOOGLE_CLIENT_ID: "smoke-google-id", GOOGLE_CLIENT_SECRET: "smoke-google-secret" })`: `GET /api/auth/providers` returns `{ google: true, apple: true }`; `POST /api/auth/oauth/apple` returns `400` on missing `identityToken` and `401` on malformed token `"not-a-jwt"`; `GET /api/auth/oauth/google?client=ios` (`redirect: "manual"`) returns `307` to `accounts.google.com` and sets `oauth_state` cookie whose decoded JSON has `client === "ios"`. Stop and delete the temp dir in `finally`.

## 2. GOSMPL-83 — Node test for `DELETE /api/user/account` password rejection & omission
- `lib/account-privacy.ts`: export `verifyDeletePassword(password: unknown, passwordHash: string | null | undefined, verify: (pw: string, hash: string) => boolean): boolean`. Returns `true` unless `typeof password === "string" && Boolean(passwordHash)`, in which case it returns `verify(password, passwordHash)`.
- `app/api/user/account/route.ts`: call `verifyDeletePassword(body.password, fullUser?.passwordHash, verifyPassword)` and return `400 { error: "Current password is incorrect" }` when false.
- `tests/account.test.ts`: add `deleteAccount rejects wrong password when provided and allows omission` testing wrong password (`false`), correct password (`true`), omitted/`undefined` password (`true`), and empty `passwordHash` (`true`) with `hashPassword`/`verifyPassword`.
- `scripts/smoke.mjs`: add step `DELETE /api/user/account rejects wrong password and allows omission` registering a throwaway user, sending `DELETE /api/user/account` with `{ confirmation: "delete my account", password: "wrong" }` -> `400`, then `{ confirmation: "delete my account" }` (password omitted) -> `200`, then verifying `GET /api/auth/session` returns `{ user: null }`.

## 3. GOSMPL-84 — `KeychainSessionStore` runtime test & clear stale Profile email error
- `ios/Smpl/Views/ProfileView.swift`: in `saveProfile()`, set `error = nil` right before `showEmailPasswordSheet = true` so a prior error banner (e.g. from the Password card) does not appear inside `emailPasswordSheet`.
- `ios/Core/SessionKeychain.swift`: under `#if canImport(Security)`, define internal `KeychainOps` struct wrapping `copyMatching`, `add`, and `delete` closures with static `.live` defaulting to `SecItemCopyMatching`/`SecItemAdd`/`SecItemDelete`. Add `ops: KeychainOps = .live` parameter to `KeychainSessionStore.init(accessGroup: String? = nil, ops: KeychainOps = .live)` and route `read`/`write`/`clear` through `ops`. Keep all existing public/internal behavior identical.
- `ios/Tests/CoreTests.swift`: inside `SessionKeychainTests`, under `#if canImport(Security)`, add:
  - `testKeychainSessionStoreEntitlementFallbackAndRoundTrip`: uses a fake in-memory `KeychainOps` that returns `errSecMissingEntitlement` whenever `kSecAttrAccessGroup` is set; proves `KeychainSessionStore(accessGroup: "group.test", ops: fakeOps)` falls back on `-34018`, round-trips `save`/`load`, returns `nil` for expired records, and removes on `clear`.
  - `testKeychainSessionStoreLiveSecItem`: exercises real `KeychainSessionStore()` with a unique server URL (`defer { store.clear(server: server) }`); if the host simulator allows keychain writes (probe does not return `errSecMissingEntitlement`), asserts `load == record` and `nil` after `clear`; otherwise asserts `load` safely returns `nil` without crashing.

## 4. GOSMPL-85 & GOSMPL-86 — Directional red/green segment fills & strokes on quarterly chart
- `lib/stats.ts`: export `type QuarterlySegmentTone = "green" | "red" | "flat"` and `quarterlySegmentTone(prev: number, next: number, metric: "count" | "value"): QuarterlySegmentTone`:
  - `next === prev` -> `"flat"`
  - `metric === "count"` (GOSMPL-85): `next > prev ? "red" : "green"` (up = red, down = green)
  - `metric === "value"` (GOSMPL-86): `next > prev ? "green" : "red"` (up = green, down = red)
- `components/PossessionsOverTimeChart.tsx`:
  - Define 3 `linearGradient` defs per metric (`possessionsSegmentFill-${metric}-green`, `-red`, `-flat`) using `text-accent`, `text-danger`, and `text-chart-ink` (`stopOpacity` `0.24` -> `0.02`).
  - For each consecutive pair `(i, i + 1)` where `0 <= i < data.length - 1`, compute `tone = quarterlySegmentTone(getVal(data[i]), getVal(data[i + 1]), metric)` and render:
    - Area trapezoid `<path>` (`M x(i) y(v0) L x(i+1) y(v1) L x(i+1) baselineY L x(i) baselineY Z`) filled with `url(#possessionsSegmentFill-${metric}-${tone})` and `data-segment-tone={tone}`.
    - Segment `<line>` from `(x(i), y(v0))` to `(x(i+1), y(v1))` with `stroke-accent` / `stroke-danger` / `stroke-chart-ink`, `strokeWidth="2.5"`, `strokeLinecap="round"`, and `data-segment-line={tone}`.
  - Data point circles: point `i` uses incoming segment `i - 1`'s tone (or segment `0`'s tone for `i === 0`, or `"flat"` when `data.length === 1`). Hovered value text uses the same tone (`text-accent` / `text-danger` / `text-ink`). Empty state, hover crosshair, tile height, and ARIA labels stay unchanged.

## 5. GOSMPL-87 & GOSMPL-88 — EOL displays 10 closest items; rename Purgatory tile
- `lib/stats.ts`: update `DashboardTiles.endOfLife.items` element type to `{ id: number; name: string; currentValue: number | null; offloadedDate: string }`. In `computeDashboardTiles`, select all `isActiveOwnedItem(i)` where `Boolean(i.offloadedDate && quarterToOrder(i.offloadedDate) !== null)` (no longer restricted to `thisQuarter`), sort ascending by `offloadedDate` (`localeCompare`), then `name` (`localeCompare`), then `id`, set `total: due.length`, and take `due.slice(0, 10)`.
- `components/DashboardTiles.tsx`:
  - Tile 1 title: `"End of life"`; empty text: `"No end of life estimates."`; count link: `/items?sort=offloaded&direction=asc`; each row renders `formatQuarter(item.offloadedDate)` as its `figure`.
  - Tile 3 title (GOSMPL-88): `"Purgatory Summary"` (was `"Longest in Purgatory"`).
  - Tile body wrapper: `md:min-h-[72px] md:max-h-[72px] md:overflow-y-auto` so desktop (`1440×560`, `1440×900`, `1024×900`) keeps all 3 top tiles equal height with zero page scroll while scrolling smoothly through up to 10 EOL items; mobile (`< md`, `390px`) has no max-height so all 10 rows keep 44px touch targets.
- `components/Skeletons.tsx`: update `<TileBone title="End of life" />` and `<TileBone title="Purgatory Summary" />`.
- Existing tests to update for GOSMPL-87/88:
  - `tests/stats.test.ts`: update `endOfLife` tests to verify all owned items with valid `offloadedDate` (across past, current, and future quarters) are included, sorted soonest first, capped at 10 with `total` counting all, excluding `null`, `purgatory`, and `sold`. Add `quarterlySegmentTone` unit tests for count (up=red, down=green, flat=flat) and value (up=green, down=red, flat=flat).
  - `tests/sort.test.ts`: keep all `endOfLife: "this_quarter"` `filterItems` tests intact; update line 390 to compare `computeDashboardTiles(due, [], "UTC", now).endOfLife` against `sortItems(due.filter((i) => i.offloadedDate !== null), { key: "offloaded", direction: "asc" }).slice(0, 10)`.

## 6. GOSMPL-89 — Larger pagination buttons
- `components/ui.tsx` (`Pagination`): button group container `flex flex-wrap items-center gap-1.5`; `Previous` and `Next` buttons use `min-h-[38px] rounded-lg border border-line bg-paper px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40`; page number buttons use `min-w-[38px] min-h-[38px] rounded-lg px-2.5 text-sm font-medium transition-colors` (active `bg-brand text-brand-fg shadow-sm`, inactive `border border-line bg-paper text-ink hover:bg-wash`); ellipsis `px-1.5 text-sm text-muted`. Must not cause sideways scroll at `1440px`, `1024px`, or `390px`.

## 7. GOSMPL-90 — Remove background from Inventory Add button
- `app/(app)/items/ItemsFilterBar.tsx`: change the `Add` `<Link href="/items/new">` class from `btn-primary self-start sm:ml-auto sm:self-auto` to `btn-ghost text-ink hover:bg-wash self-start sm:ml-auto sm:self-auto` (transparent background at rest, preserves hover/focus ring and light/dark tokens).

## Files allowed to touch (in order)
1. `lib/apple-auth.ts`, `lib/account-privacy.ts`, `lib/stats.ts`
2. `app/api/user/account/route.ts`
3. `components/PossessionsOverTimeChart.tsx`, `components/DashboardTiles.tsx`, `components/Skeletons.tsx`, `components/ui.tsx`, `app/(app)/items/ItemsFilterBar.tsx`
4. `ios/Core/SessionKeychain.swift`, `ios/Smpl/Views/ProfileView.swift`, `ios/Tests/CoreTests.swift`
5. `tests/mobile-auth.test.ts`, `tests/account.test.ts`, `tests/stats.test.ts`, `tests/sort.test.ts`, `scripts/smoke.mjs`

## Named tests (every criterion)
- **Node (`npm run check`):**
  - `tests/mobile-auth.test.ts`: `apple jwt rejects missing nonce when opts.nonce is provided` (GOSMPL-82).
  - `tests/account.test.ts`: `deleteAccount rejects wrong password when provided and allows omission` (GOSMPL-83).
  - `tests/stats.test.ts`: `quarterlySegmentTone` count up=red/down=green/flat & value up=green/down=red/flat (GOSMPL-85, 86); `end of life: all owned items with EOL soonest first, ten at most, all counted` (GOSMPL-87).
  - `tests/sort.test.ts`: updated `end of life filter: the same items as the dashboard tile` (GOSMPL-87).
- **Swift (`ios/scripts/check.sh` + `SmplTests` in `ios.yml`):**
  - `SessionKeychainTests.testKeychainSessionStoreEntitlementFallbackAndRoundTrip` & `SessionKeychainTests.testKeychainSessionStoreLiveSecItem` (GOSMPL-84).
- **Browser smoke (`npm run smoke`, at `1440px`, `1024px`, `390px`):**
  - `mobile OAuth HTTP routes validate and exchange codes` (GOSMPL-82).
  - `DELETE /api/user/account rejects wrong password and allows omission` (GOSMPL-83).
  - `quarterly chart colors upward and downward segments by metric` (GOSMPL-85, 86): seeds multi-quarter items with both up and down count/value deltas, asserts `data-segment-tone` / `data-segment-line` are `red` on up and `green` on down in Count view, and `green` on up and `red` on down in Value view.
  - Updated `an empty dashboard has three quiet tiles`, `the dashboard tiles count one of each`, `the dashboard tiles show what needs attention`, `the dashboard tiles lead to their items`, and `the end of life count opens only this quarter's items` (verifying `"End of life"` 10-item closest list + `"Purgatory Summary"` heading + direct `?eol=this_quarter` filter still working) (GOSMPL-87, 88).
  - `every list shows 15 rows a page`: assert pagination buttons (`Previous`, `Next`, page `1`, `2`) have bounding box height `>= 36` with zero sideways scroll at `1440px`, `1024px`, `390px` (GOSMPL-89).
  - `inventory Add button has transparent background`: assert `main` link `"Add"` has `backgroundColor === "rgba(0, 0, 0, 0)"` at `1440px`, `1024px`, `390px` and navigates to `/items/new` (GOSMPL-90).
