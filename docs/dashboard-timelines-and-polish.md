# Dashboard timelines, light-mode polish, pagination, and commercial pivot (GOSMPL-92..102)

Left out: `GOSMPL-32` & `GOSMPL-33` (await user decisions); `GOSMPL-91` (already merged in PR #18, deployed, backfilled — auditor closes).
Smoke areas: all (no `AREAS` on `origin/master`). Also run `ios/scripts/check.sh`. No new npm packages, no DB migrations, no iPhone API contract removals.

## 1. Dashboard tiles: 2× height + Wishlist & EOL timelines (GOSMPL-94, GOSMPL-95, GOSMPL-96)
- **Height (94):** In `components/DashboardTiles.tsx`, double the top tile body height: `md:min-h-[144px] md:max-h-[144px] md:overflow-y-auto` (from `72px`). Update `components/Skeletons.tsx` `TileBone` from `h-[72px]` to `h-[144px]`. At `1440px`, `1024px`, `1440×560` and `390px`: all 3 top tiles keep equal height on `md+`, no vertical overflow at `1440×560`, no horizontal overflow.
- **Dates (`lib/dates.ts`):** Add pure calendar-date helpers (never `toISOString().slice(0, 10)`):
  - `addDaysToDate(dateOnly: string, days: number): string | null` (parses `YYYY-MM-DD`, adds `days` via `Date.UTC(y, m - 1, d + days)` and formats with `getUTCFullYear/Month/Date`).
  - `dayDiff(a: string, b: string): number | null` (`dayNumber(a) - dayNumber(b)`).
- **Stats (`lib/stats.ts`):** Extend `DashboardTiles` (keep `endOfLife.total`, `endOfLife.items`, `wishlist.count`, `wishlist.value`, `wishlist.unpriced`, `purgatory` unchanged):
  - `export interface WishlistTimelinePoint { date: string; daysFromNow: number; count: number; items: { id: number; name: string; price: number | null }[]; }`
  - `export interface EolTimelinePoint { quarter: string; quartersFromNow: number; count: number; items: { id: number; name: string; offloadedDate: string }[]; }`
  - Add `today: string` and `timeline: WishlistTimelinePoint[]` to `DashboardTiles["wishlist"]`: for each wish, `start = instantToDateIn(w.createdAt, tz)`, `rawEnd = addDaysToDate(start, Math.max(0, w.cooldownDays)) ?? today`, `daysFromNow = Math.max(0, dayDiff(rawEnd, today) ?? 0)`, `date = daysFromNow === 0 ? today : rawEnd`. Group by `daysFromNow`, sort points ascending (items by name, id).
  - Add `currentQuarter: string` and `timeline: EolTimelinePoint[]` to `DashboardTiles["endOfLife"]`: for each owned item with valid `quarterToOrder(i.offloadedDate)`, `ord = Math.max(quarterToOrder(i.offloadedDate)!, curOrder)`, `quartersFromNow = ord - curOrder`, `quarter = orderToQuarter(ord)` (overdue + current quarter bucket at `0` = present). Group by `quartersFromNow`, sort ascending.
- **Timeline UI (`components/DashboardTimelineTiles.tsx` client component, rendered by `components/DashboardTiles.tsx`):**
  - Keep exact titles (`"End of life"`, `"Wishlist"`, `"Purgatory Summary"`), exact empty states (`"No end of life estimates."`, `"Nothing on your wishlist."`, `"Purgatory is empty."` with zero links inside empty tiles), and `<Total>` count links on top-right (`End of life` → `/items?sort=offloaded&direction=asc`, `Wishlist` → `/wishlist`, `Purgatory Summary` → `/purgatory`).
  - **Wishlist timeline (95):** Inside the `144px` body, render a 1-line status bar (hovered/focused point's date + item name(s) + count, defaulting to `${count} ${item/items} · ${formatMoney(value, currency)}` or `"Ready now"` / next purchase date) and a responsive SVG (`role="img"`, `aria-label="Wishlist purchase timeline"`, `overflow-visible`). Horizontal axis with `"Now"` at far left (`daysFromNow = 0`) and furthest end-of-cooldown date at far right (short date like `Dec 29` / `2027-01-15`; single `"Now"` label when `maxDays === 0`). Plot each `WishlistTimelinePoint` as a clickable/focusable stem + marker (`accent` color, showing count badge if `> 1`) at proportional x (`padL + (daysFromNow / Math.max(1, maxDays)) * plotW`); clicking navigates to `/wishlist`.
  - **EOL timeline (96):** Inside the `144px` body, render a 1-line status bar (hovered/focused quarter + count + item name(s), defaulting to next/present EOL summary) and a responsive SVG (`role="img"`, `aria-label="End of life timeline"`). Horizontal axis with `"Now"` (`currentQuarter`) at far left (`quartersFromNow = 0`) and furthest EOL quarter at far right. Plot each `EolTimelinePoint` as a vertical bar/column proportional to `count` with numeric count label above it; clicking navigates to `/items?eol=this_quarter&sort=offloaded&direction=asc` for `quartersFromNow === 0`, else `/items?sort=offloaded&direction=asc`.

## 2. Inventory/table thumbnails +50% on large devices (GOSMPL-97)
- In `components/ui.tsx` `RowPhoto`: increase `xl:` (`>= 1280px`) box from `42px` to `63px` (`xl:h-[63px] xl:w-[63px]`, icon `xl:[&_svg]:h-8 xl:[&_svg]:w-8`, `<ItemPhoto ... size={63} />`). Keep `28px` (`h-7 w-7`) below `1280px` and mobile list sizes unchanged.
- In `components/Skeletons.tsx` `RowsBone`: update table row height from `xl:h-[51px]` to `xl:h-[72px]` (63 + 8 padding + 1 border; measure real Offloaded row at `1440px` so skeleton matches within 1px).

## 3. Arrow-key pagination (GOSMPL-98)
- In `lib/keyboard.ts`: export `paginationArrowDelta(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; defaultPrevented?: boolean }, ctx: { isFormField: boolean; dialogOpen: boolean }): -1 | 0 | 1`. Returns `-1` for plain `ArrowLeft`, `1` for plain `ArrowRight`, else `0` when any modifier is held, `defaultPrevented`, `isFormField` (`INPUT`/`TEXTAREA`/`SELECT`/`isContentEditable`), or `dialogOpen` (`[role="dialog"]`).
- In `components/Pagination.tsx` (new, `"use client"`, re-exported from `components/ui.tsx` so `components/ui.tsx` stays server-safe for `PAGE_SIZE`/`StatusTag`/`CategoryTag`): move `Pagination` there and attach a `window` `keydown` listener when `totalPages > 1` using `paginationArrowDelta`; move to `currentPage - 1` (if `> 1`) or `currentPage + 1` (if `< totalPages`) and call `e.preventDefault()`. Covers Inventory, Purgatory, Offloaded, and Wishlist automatically.

## 4. Flow chart light-mode visibility & Light-mode contrast (GOSMPL-99, GOSMPL-100)
- **Flow chart (99):** In `app/globals.css`, add non-`--c-` vars on `:root` (`--flow-ribbon-opacity: 0.62; --flow-ribbon-active-opacity: 0.84; --flow-ribbon-dim-opacity: 0.18; --flow-ribbon-stroke-opacity: 0.82;`) and `.dark` (`--flow-ribbon-opacity: 0.44; --flow-ribbon-active-opacity: 0.72; --flow-ribbon-dim-opacity: 0.14; --flow-ribbon-stroke-opacity: 0.55;`). In `components/CategoryHierarchyChart.tsx`, deepen `FLOW_COLORS` to `["#3f6b43", "#a84f30", "#355e87", "#a67119", "#65518c", "#2d706b", "#914155", "#53613c"]`, use `style={{ fillOpacity: ... , strokeOpacity: ... }}` referencing those CSS vars with `strokeWidth="1"`, and raise node bar `fillOpacity` to `isDimmed ? 0.45 : 0.96`.
- **Light-mode contrast (100):** Update `:root` tokens in `app/globals.css` (leave `.dark` untouched):
  - Surfaces/borders: `--c-paper: 241 238 230; --c-card: 255 255 255; --c-shell: 247 245 240; --c-wash: 232 228 219; --c-line: 206 200 189; --c-line-soft: 222 217 207; --c-line-strong: 176 169 155;`
  - Ink/brand: `--c-ink: 22 21 18; --c-ink-soft: 52 51 45; --c-ink-faint: 112 109 98; --c-muted: 82 79 71; --c-brand: 22 21 18; --c-brand-fg: 247 245 240; --c-brand-hover: 46 44 39; --c-brand-mark: 126 173 120; --c-shadow: 22 21 18;`
  - Semantic/chart: `--c-accent: 53 84 47; --c-accent-soft: 226 237 221; --c-accent-solid: 45 74 40; --c-accent-hover: 35 61 31; --c-accent-mark: 78 122 68; --c-clay: 130 66 40; --c-clay-soft: 248 233 225; --c-clay-solid: 120 60 37; --c-clay-hover: 102 50 30; --c-clay-mark: 174 98 63; --c-clay-line: 214 162 134; --c-info: 3 86 136; --c-info-soft: 231 243 251; --c-warn: 102 78 8; --c-warn-soft: 249 239 210; --c-warn-mark: 162 110 18; --c-danger: 160 20 20; --c-danger-soft: 252 236 234; --c-danger-line: 234 182 178; --c-danger-line-strong: 214 138 133; --c-chart-ink: 78 76 69;`
  - Chips: `--c-chip-1: 53 84 47; --c-chip-1-soft: 226 237 221; --c-chip-2: 130 66 40; --c-chip-2-soft: 248 233 225; --c-chip-3: 48 73 102; --c-chip-3-soft: 228 236 244; --c-chip-4: 102 78 8; --c-chip-4-soft: 249 239 210; --c-chip-5: 94 62 100; --c-chip-5-soft: 238 231 241; --c-chip-6: 29 86 82; --c-chip-6-soft: 224 239 238; --c-chip-7: 118 56 65; --c-chip-7-soft: 245 229 231; --c-chip-8: 82 79 71; --c-chip-8-soft: 232 228 219;`
  - Mirror updated `.light` RGB values in `ios/Core/ThemeTokens.swift` for web/iOS parity. Every light pair passes `scripts/contrast-check-css.mjs` (all text pairs >= 6.4:1, `ink-faint` >= 4.4:1) and `scripts/token-coverage.mjs`.

## 5. Remove open-source / self-hostability (GOSMPL-101)
- `LICENSE`: replace MIT text with proprietary notice (`Copyright (c) 2026 smpl. All rights reserved.`). Keep `fonts/Lora-OFL.txt` untouched (font license).
- `package.json`: `"license": "UNLICENSED"`.
- Delete `docker-compose.yml` and `.env.example` (keep `Dockerfile` and `docker-entrypoint.sh` for Railway deploy & CI `docker` job).
- `README.md`: replace public open-source / Quickstart / Docker Compose / MIT / self-hosting guide with concise proprietary repo overview (tech stack, test/dev scripts, Railway & backup operations, Lora OFL note).
- Remove self-hosting / open-source copy in `app/layout.tsx` & `app/welcome/page.tsx` (metadata `"Private and ad-free."`, remove Docker/MIT hero badge, comparison row, pricing bullet), `components/LegalPage.tsx` (keep `"This page describes gosmpl.app."`), and `app/(app)/account/SubscriptionSection.tsx` (remove Self-Hosting note; if `!stripeEnabled`, show `"Billing is unavailable in this environment."` instead of `"Everything is included on your own server."`).
- **Enforce paid tier without Stripe bypass:** In `lib/db/users.ts` `toUser`, change `plan: !isBillingEnabled() || row.plan === "premium" ? "premium" : "free"` to `plan: row.plan === "premium" ? "premium" : "free"`, and update comment in `lib/billing.ts`. Unconfigured Stripe no longer grants Pro.

## 6. Image export recovered metric overflow (GOSMPL-102)
- In `lib/share-types.ts`: export `fitTextFontSize(measure: (fontPx: number) => number, maxWidth: number, maxPx = 44, minPx = 20): number` — steps down by 2px from `maxPx` until `measure(px) <= maxWidth`, clamping at `minPx`.
- In `components/ShareWinModal.tsx`:
  - `drawStatCard`: compute `const maxW = w - 48;` (194px for `w = 242`), fit `val` font size with `fitTextFontSize((px) => { ctx.font = \`bold \${px}px \${canvasFonts.sans}\`; return ctx.measureText(val).width; }, maxW, 44, 20)`, and pass `maxW` to `ctx.fillText` for `tag`, `val`, and `caption`.
  - HTML preview grid: add `min-w-0` to each of the 4 stat tile `<div>`s and `truncate tabular` on each metric value `<span>` so large numbers never overflow the preview card at `1440px`, `1024px`, or `390px`.

## 7. Audit follow-ups: iOS `-tw` thumbnails & background-removal tests (GOSMPL-92, GOSMPL-93)
- **GOSMPL-92:** In `ios/Core/PhotoPaths.swift`, update `PhotoPath.list` regex to `^u\d+-item-w?\d+-\d+-(t|tw)\.[a-z0-9]+$`. Add `-tw.webp` item and wishlist assertions in `ios/Tests/CoreTests.swift`.
- **GOSMPL-93:**
  - `tests/background-removal.test.ts`: add unit cases for `too_small` (10×10 white PNG) and `animated` (2-frame animated WebP/GIF verified `meta.pages > 1`).
  - `lib/auto-photo.ts`: export `storeAutoPhoto(ownerId: number, itemId: number, file: { buffer: Buffer; ext: string; contentType: string }): Promise<string>` implementing the white-bg-removal + `saveItemPhoto`/`saveFile` logic; call it from `app/api/items/[id]/auto-photo/route.ts`. Test both white-bg (`-tw.webp` + `.thumb.webp`) and colored (`.jpg`, no `-tw`) paths in `tests/auto-photo.test.ts`.
  - `scripts/smoke.mjs`: verify white-background upload on `POST /api/wishlist/[id]/photo` returns `-tw.webp` + transparent 96×96 WebP `/thumb`, and `POST /api/items/[id]/duplicate` on a `-tw.webp` item preserves `-tw.webp` + transparent 96×96 WebP `/thumb`.

## Files (in order)
- Data/helpers: `lib/dates.ts`, `lib/stats.ts`, `lib/keyboard.ts`, `lib/share-types.ts`, `lib/billing.ts`, `lib/db/users.ts`, `lib/auto-photo.ts`, `app/api/items/[id]/auto-photo/route.ts`.
- UI/styles: `app/globals.css`, `components/DashboardTimelineTiles.tsx` (new), `components/DashboardTiles.tsx`, `components/Skeletons.tsx`, `components/Pagination.tsx` (new), `components/ui.tsx`, `components/CategoryHierarchyChart.tsx`, `components/ShareWinModal.tsx`, `components/LegalPage.tsx`, `app/layout.tsx`, `app/welcome/page.tsx`, `app/(app)/account/SubscriptionSection.tsx`.
- Repo/licensing: `LICENSE`, `package.json`, `README.md`, delete `docker-compose.yml` and `.env.example`.
- iOS: `ios/Core/PhotoPaths.swift`, `ios/Core/ThemeTokens.swift`, `ios/Tests/CoreTests.swift`.
- Tests: `tests/dates.test.ts`, `tests/stats.test.ts`, `tests/keyboard.test.ts`, `tests/billing.test.ts`, `tests/background-removal.test.ts`, `tests/auto-photo.test.ts`, `tests/features.test.ts`, `scripts/smoke.mjs`.

## Tests & existing test updates
- **Unit (`npm run check`):**
  - `tests/dates.test.ts`: `addDaysToDate` (month/year/leap-year rollovers) and `dayDiff`.
  - `tests/stats.test.ts`: `computeDashboardTiles` wishlist cooldown timeline (ready-now clamped to `daysFromNow: 0`, future dates ordered ascending, same-day grouping) and EOL timeline (overdue + current quarter at `0`, future quarters counted and sorted).
  - `tests/keyboard.test.ts`: `paginationArrowDelta` (`ArrowLeft`/`ArrowRight`, modifier keys ignored, form field ignored, open dialog ignored, other keys `0`).
  - `tests/features.test.ts`: `fitTextFontSize` (fits short text at `44px`, shrinks long currency strings to fit `194px`, clamps at `minPx`).
  - `tests/billing.test.ts`: replace `selfHostedChecks` — without `STRIPE_SECRET_KEY`, a Free user stays `"free"` and `canDownloadExport("free", "csv")` is `false`.
  - `tests/background-removal.test.ts` & `tests/auto-photo.test.ts`: GOSMPL-93 cases above.
  - `ios/Tests/CoreTests.swift` (`ios/scripts/check.sh`): `-tw.webp` in `testListsUseTheSmallCopyOnlyWhenThereIsOne` + `testLightPaletteMatchesGlobalsCss`.
- **Smoke (`scripts/smoke.mjs`):**
  - Update `"self-hosted: a sixth category can be added"` → verify Free user gets `403` adding a 6th category, then upgrade smoke user to `premium` in SQLite before adding `"smoke-sixth"` so downstream category-rename and `"a new item starts in the first category"` steps keep passing.
  - Update `"dark mode is darker, light mode is the same"` → assert new light-mode surface colors `rgb(241, 238, 230)`, `rgb(255, 255, 255)`, `rgb(247, 245, 240)` and verify higher light-mode ink/muted contrast.
  - Update `"the dashboard tiles count one of each"`, `"the dashboard tiles show what needs attention"`, `"the dashboard tiles lead to their items"` → verify `144px` tile bodies on `md+` (equal heights, no scroll at `1440×560`), Wishlist timeline (`aria-label="Wishlist purchase timeline"`, `"Now"` at left, future cooldown dates plotted, count link to `/wishlist`), EOL timeline (`aria-label="End of life timeline"`, `"Now"` at left, bucket counts across x-axis, count link to `/items?sort=offloaded&direction=asc`), empty states unchanged.
  - Update `"table photos are larger on large screens, on every list"` → expect `63`px at `1440px`/`1280px`, `28`px at `1024px`. `"a skeleton is as tall as its list"` passes at `72px`.
  - Add smoke steps: (1) arrow-key pagination (`ArrowRight` → page 2, `ArrowLeft` → page 1 on Inventory & Wishlist, ignored when `#q` focused or editor dialog open); (2) flow chart ribbons visible in light mode (computed `fillOpacity >= 0.55` and ribbon midpoint pixels differ clearly from white card); (3) `/share` recovered metric does not overflow HTML tile or exported 1200×630 canvas card border with a large sale (`$125,000`); (4) `/welcome`, `/privacy`, `/terms`, `/account` contain no `"open-source"`, `"MIT"`, or `"self-host"` copy; (5) wishlist white-bg upload & `-tw.webp` item duplication (GOSMPL-93).
