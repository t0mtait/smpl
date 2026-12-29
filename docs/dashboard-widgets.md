# Dashboard tiles, flow chart labels, collapsed deleted items, and a smoke test that waits for its saves

Work items: GOSMPL-55, GOSMPL-52, GOSMPL-53, GOSMPL-54, GOSMPL-51.

Branch `dashboard-widgets`, from `origin/master` (55c20cb).

| Ticket | Result |
|---|---|
| GOSMPL-55 | The smoke test waits for a save before it reloads, keeps its request hold until the follow-up request is answered, and prints its last requests when it fails |
| GOSMPL-52 | Three small tiles above the charts: end of life this quarter, wishlist, longest in Purgatory |
| GOSMPL-53 | Category names to the left of the flow chart, always 11px |
| GOSMPL-54 | "Recently deleted" on Account is a closed dropdown |
| GOSMPL-51 | Three test gaps closed |

Left out:

- **GOSMPL-34, GOSMPL-50**: merged, but not deployed or released because of GOSMPL-55. No work left. The auditor closes them after a green deploy.
- **GOSMPL-32**: production memory was measured and commented on the ticket. No sign of a leak, so there is nothing to build.
- **GOSMPL-33**: its text says not to do it yet, and in a separate repository.
- **GOSMPL-22**: the owner's.

No migration, no new SQL, no API change, no new setting, no new package. `/api/stats` does not change (the iPhone app reads it).

## 1. GOSMPL-55: why CI failed

Both merges to `master` failed in `npm run smoke`, so **neither was deployed**, and `release` was skipped. Production still runs 3ce5df7.

**Run 52544833800, "undo: money-not-spent goes back down". Cause proven.** The page shows an undone skip at once and saves it in the background. The step reloads as soon as the row shows, so the reload can read the database before `POST /api/wishlist/restore` has run. The row is then missing until the next load. Reproduced locally in 1 of 28 and 1 of 33 rounds; after a miss, a second reload shows the row, so nothing is lost. The app is right, the test is wrong.

**Run 52532321789, "Undo works before the move is saved". Cause not proven.** The step waited 10s for the undo's `DELETE` response. It could not be reproduced in more than 500 local rounds. The likely cause is that `holdSaves` takes its route away right after the `POST` is answered, which is when the page sends the `DELETE`. Section 1.3 removes that overlap, and 1.4 makes another failure explain itself. Do not claim in the pull request that this one is proven.

Do **not** add retries or longer timeouts, and do not change app code for this ticket.

All changes are in `scripts/smoke.mjs`.

### 1.1 Shared helper

Directly after `const row = …`, add these. Move the existing `ONE_ITEM` and `STAGE` constants here too (they are declared later, and the early steps need `STAGE`).

```js
/**
 * Does `act` and waits until the save it causes is answered. The page shows a
 * change before it is saved, so loading a page earlier than that can show old data.
 */
const savedBy = async (method, url, act) => {
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === method && url.test(r.url())),
    act(),
  ]);
  assert(answer.ok(), `${method} ${answer.url()} returned ${answer.status()}`);
};
```

### 1.2 Steps that load a page right after a change

Wrap only the click in `savedBy`. Everything else in the steps stays.

| Step | Click | Waits for |
|---|---|---|
| "stage it to Purgatory with the flame action" | Move to Purgatory | `POST`, `STAGE` |
| "restore it to Inventory" | Restore back to inventory | `DELETE`, `STAGE` |
| "undo: money-not-spent goes back down" | Undo | `POST`, `/\/api\/wishlist\/restore$/` |

Then read every other `page.reload()` and `page.goto()` in the file. If one directly follows a click whose save is not waited for, treat it the same way and list it in the report. Leave steps alone that already wait for a response, use `page.request`, or move with the page's own links.

### 1.3 `holdSaves`

The function it returns becomes `async (outcome, until)`:

```js
return async (outcome, until) => {
  const answered = page.waitForResponse((r) => r.request().method() === method && url.test(r.url()));
  open(outcome);
  // Keep the route until what follows the save is answered too: taking it away
  // while a request is starting can lose that request's answer.
  const [answer] = await Promise.all([answered, until]);
  if (outcome === "save") assert(answer.ok(), `${method} ${answer.url()} returned ${answer.status()}`);
  await page.unroute(url, handler);
};
```

`Promise.all` matters: a promise that fails while nothing waits for it ends the process without the failure report.

- "Undo works before the move is saved": `await release("save", undone);`, then the existing assertion on `undone`.
- "two quick edits to one cell: the last one is saved": `await release("save", last);`, and drop the separate `await last`.
- Other callers do not change.

### 1.4 A failure shows its requests

After `page` is created, keep the last 40 lines of its API traffic, and print them in the `catch` block after the server log, under `last requests:`. Declare the array outside the `try`, next to `current`.

- Only URLs whose path starts with `/api/`. Write the path and query, never headers or bodies.
- On `request`: `<seconds since start, 3 decimals> > POST /api/items/3/purgatory`. On `response`: the same with `<` and the status at the end. On `requestfailed`: `x` and the failure text.

## 2. GOSMPL-52: three tiles

### 2.1 Data: `lib/stats.ts`

Add at the end of the file. Import `WishlistItem` as a type from `./db/types.ts`, and `isPurgatoryItem` from `./domain.ts`.

```ts
export interface DashboardTiles {
  /** Owned items whose Est. EOL is in the current quarter: the first 3, and how many there are. */
  endOfLife: { total: number; items: { id: number; name: string; currentValue: number | null }[] };
  /** `value` adds up the known prices. It is null when no price is known: that is not $0. */
  wishlist: { count: number; value: number | null; unpriced: number };
  /** The 3 items longest in Purgatory, and how many are there. */
  purgatory: { total: number; items: { id: number; name: string; days: number | null }[] };
}

export function computeDashboardTiles(
  items: Item[],
  wishlist: WishlistItem[],
  tz: string = "UTC",
  now: Date = new Date()
): DashboardTiles;
```

- **endOfLife**: `isActiveOwnedItem(item)` and `quarterToOrder(item.offloadedDate) === quarterToOrder(currentQuarterIn(tz, now))`. Exactly this quarter: earlier and later quarters and items without a date do not count. Order: `offloadedDate` ascending, then `name` with `localeCompare`, then `id`. `total` is counted before taking 3.
- **wishlist**: `count` is all wishes, `unpriced` those with `price === null`. `value` is the sum of the prices that are not null, or `null` if there are none. A price of `0` is known: one free wish gives `value: 0, unpriced: 0`.
- **purgatory**: `isPurgatoryItem(item)`. Order: `purgatoryDate` ascending with `null` last, then `id`. `days` is `daysSinceDateIn(item.purgatoryDate, tz, now)`, never below 0; `null` stays `null`.
- Do not change the arrays passed in (copy before sorting).

Both lists come from the existing cached reads, which filter by owner: `getCachedItems(user.id)` (`WHERE i.owner_id = ?`) and `getCachedWishlist(user.id)` (`WHERE owner_id = ?`).

### 2.2 `components/DashboardTiles.tsx` (new, a server component)

```tsx
export function DashboardTiles({ tiles, currency }: { tiles: DashboardTilesData; currency: string }): ReactNode
```

Import the interface as `import type { DashboardTiles as DashboardTilesData } from "@/lib/stats"`. No `"use client"`, no state.

Wrapper: `<div className="grid gap-4 md:grid-cols-3">`. Three tiles, in this order. Each is:

```tsx
<section className="card p-4">
  <div className="mb-2 flex items-baseline justify-between gap-3">
    <h2 className="display truncate text-[15px] leading-6">{title}</h2>
    {right}
  </div>
  <div className="md:min-h-[72px]">{body}</div>
</section>
```

Use one unexported `Tile` component for this, and one unexported `Row` for the item rows.

| Tile | Title | Right | Body |
|---|---|---|---|
| 1 | End of life this quarter | if `total > 0`, a link with only the number, `aria-label="{total} item(s), show in Inventory"`, to `/items?sort=offloaded&direction=asc` | one row an item: name, `formatMoney(currentValue, currency)` ("—" if unknown) |
| 2 | Wishlist | nothing | see below |
| 3 | Longest in Purgatory | if `total > 0`, a link with only the number, `aria-label="{total} item(s), show in Purgatory"`, to `/purgatory` | one row an item: name, days |

- Write "1 item" and "2 items" in the labels.
- **Right link**: `className="tabular shrink-0 text-xs font-medium text-accent"`. A number, not "5 items": at 1024px the title would be cut.
- **Row**: `<Link href={`/items/${id}`} prefetch={false} className="flex h-11 items-center justify-between gap-3 text-sm text-ink hover:text-accent md:h-6">` with `<span className="truncate">{name}</span>` and `<span className="tabular shrink-0 text-xs text-muted">{figure}</span>`. 44px tall for fingers, 24px from 768px. `prefetch={false}` keeps the dashboard from requesting six more pages.
- **Days**: "Today" for 0, "1 day", "42 days", "—" for `null`.
- **Wishlist body**: one `<Link href="/wishlist" className="flex gap-8 hover:text-accent">` with two blocks. Figure: `<div className="display tabular text-2xl leading-8">`. Caption: `<div className="text-xs text-muted">`.
  - Block 1: `count`, caption "item" or "items".
  - Block 2: `formatMoney(value, currency)` ("—" for `null`), caption "total", or "total · 2 without a price" if `unpriced > 0`.
- **Empty** (`total === 0`, or `count === 0`): `<p className="text-sm text-muted">` with "Nothing due this quarter.", "Nothing on your wishlist." or "Purgatory is empty."

There is no loading or error state of its own: the page is rendered on the server, and the skeleton covers loading.

### 2.3 `app/(app)/(dashboard)/page.tsx`

```tsx
const tiles = computeDashboardTiles(allItems, getCachedWishlist(user.id), user.timezone);
```

Layout (measured in a browser: nothing scrolls at 1440×900, 1440×560, 1280×900 and 1024×768):

```tsx
<div className="grid gap-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-rows-[auto_minmax(0,560px)] lg:content-center">
  <DashboardTiles tiles={tiles} currency={currency} />
  <div className="grid min-h-0 items-stretch gap-4 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
    {/* the two chart sections, unchanged */}
  </div>
</div>
```

### 2.4 `components/Skeletons.tsx`

`DashboardSkeleton` uses the same two grids. Add an unexported `TileBone({ title })`: the tile's `card p-4`, its heading classes and margin with the real title, then `<Bone className="h-[72px]" />`. Three of them with the real titles, above the two `ChartBone`s.

## 3. GOSMPL-53: names beside the flow chart

`components/CategoryHierarchyChart.tsx`, only `CategorySankey`. The bar list for narrow tiles already has names.

- `x0` goes from 10 to **128**, in both the overview and the drilled-down view (they share it). Widths, heights, colours and the right side stay.
- **Text**: the category's `label`, to the left of its bar: `x={x0 - 8}`, `y` at the bar's middle, `textAnchor="end"`, `dominantBaseline="central"`, `className="pointer-events-none fill-chart-ink"`. Longer than 14 characters: the first 13, `trimEnd()`, then "…". The full name stays in the group's `aria-label` and in the header on hover.
- **Size**: always 11px on screen, whatever size the chart is drawn at. With a fixed size in chart units it would be 6px in a low window. Put a `ref` on the `relative flex-1 min-h-0 w-full` wrapper and use this unexported hook:

```ts
/** Screen pixels per chart unit, so labels can keep one size. */
function useChartScale(width: number, height: number): [RefObject<HTMLDivElement | null>, number]
```

  A `ResizeObserver` in an effect sets `Math.min(box.width / width, box.height / height)`. Ignore a size of 0 (the chart is hidden in narrow tiles). Start at `0.75`. Disconnect on unmount. `fontSize={11 / scale}`.
- The SVG gets `overflow-visible`: when the window is low, the chart is narrower than its tile, and names may use that space.
- **Which names show** (overview): go through the categories from top to bottom and show a name if its middle is at least `14 / scale` units below the middle of the last one shown. The first always shows. They are ordered by count, so the smallest go first. A hidden name is still in the header on hover.
- **Drilled down**: one name, the selected category, beside the one bar. Always shown.
- **Pointer**: each left group also gets `<rect x={0} y={bar top} width={x0 + leftBarW} height={bar height} fill="transparent" />` as its first child, so the name can be hovered and clicked like the bar. Without it the middle of the group is empty space, and existing smoke steps hover there.

## 4. GOSMPL-54: `app/(app)/account/RecentlyDeleted.tsx`

- New state `open`, starting at `false`. It is not remembered: every load starts closed.
- The heading becomes a button inside the `h3`:

```tsx
<section className="mt-4" aria-labelledby="recently-deleted">
  <h3 className="text-sm font-medium text-ink">
    <button
      type="button"
      id="recently-deleted"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="inline-flex min-h-[44px] items-center gap-1.5 sm:min-h-0"
    >
      <IconChevronDown aria-hidden="true" width={14} height={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      Recently deleted ({items.length})
    </button>
  </h3>
```

- The error and the list render only while `open`. Their markup does not change.
- Restoring an item leaves the list open. With no deleted items the section is not there, as now. Restoring, its error text and the API do not change.

## 5. GOSMPL-51 and the open items in `audit.md`

| Finding | Task |
|---|---|
| Missed, low: `tests/release.test.mjs:91`, the older commit is itself tagged | `HEAD~1` becomes `HEAD~2`, with the comment `// Has no release tag of its own, but v1.1.0 contains it.` The label stays |
| Missed, low: the empty message is not checked for being in the vertical middle | Smoke 5.1 |
| Missed, low: the empty tile's height is not compared with its height once an item is added | Smoke 5.2 |
| Mistake, low: `docs/releases.md:210`, a pushed starting tag is not the next release | In the last section of `docs/releases.md`, replace the sentence about pushing a tag with: "someone who wants another starting version should push the tag one step below it to `master`'s current head before merging (`v0.1.0` gives `v0.2.0` for a `feat:` commit)" |
| Not verified: the first real release | No task: it needs a green push to `master` |

**5.1** In "an empty Value view keeps the size of the tile": remember the chart SVG's `boundingBox()` in Count. In Value, measure the message's own text with a `Range` over its text node (`getBoundingClientRect()`), because the element is a box that fills the space. Its vertical middle is within 2px of the SVG's, at all four widths.

**5.2** In "an account without items says so in both charts", keep the quarterly tile's height for each width in `const emptyHeights = {}`, declared beside `bareButton`. In "an empty Value view…", at 1440, 1024 and 390px, the height in Count, now with an item, is the same (±1).

## 6. Files, in order

1. `lib/stats.ts`
2. `components/DashboardTiles.tsx` (new)
3. `app/(app)/(dashboard)/page.tsx`
4. `components/Skeletons.tsx`
5. `components/CategoryHierarchyChart.tsx`
6. `app/(app)/account/RecentlyDeleted.tsx`
7. `tests/stats.test.ts`, `tests/release.test.mjs`
8. `scripts/smoke.mjs`
9. `docs/releases.md`

Touch nothing else. No `tsc` or `runSuite` entry is needed: no new file in `lib/` or `tests/`.

## 7. Tests

### `tests/stats.test.ts`

Use the file's `now` (23 November 2026, Q4 2026), `makeItem`, `eq`, and a small `makeWish(overrides)`. Compare lists as `ids.join()`. Names:

- `end of life: only owned items due this quarter`: owned with `2026-10-01`, `2026-12-31`, `2026-09-30`, `2027-01-01` and `null`; one in Purgatory and one sold, both with `2026-11-15`. Only the first two, in that order.
- `end of life: soonest first, three at most, all counted`: five due, given out of order, two on the same date with names out of order. Three ids in the right order, `total` 5.
- `end of life: the quarter is the account's own`: at `new Date("2027-01-01T03:00:00Z")` an item with `2026-12-31` is due in `America/Halifax` and not in `UTC`.
- `wishlist: known prices are added up`: `100`, `null`, `0` give count 3, value 100, unpriced 1.
- `wishlist: no known price is unknown, not zero`: two `null` give value `null`, unpriced 2.
- `wishlist: a free wish is zero, not unknown`: one `0` gives value `0`, unpriced 0.
- `wishlist: empty`: count 0, value `null`, unpriced 0.
- `purgatory: longest first, three at most, all counted`: four items, given out of order; three ids in the right order, `total` 4, `days` 30 for `2026-10-24`.
- `purgatory: an unknown date is last, a future date is 0 days`: `null` gives `days` `null` in last place; `2026-11-25` gives 0.
- `the lists passed in keep their order`.

### `scripts/smoke.mjs`: existing steps

- "the two charts sit side by side in the middle": `main section.card` now finds five. The charts are the last two (`cards.slice(-2)`). `above` is measured from the top of the first card, `below` from the bottom of the charts. Also assert at 1440, 1280 and 1024px that the first three cards are level, equally wide and tall (±1), end above the charts, and that the first starts and the third ends where the charts do (±1). At 390px all five are stacked in order.
- "the dashboard skeleton matches the dashboard": five bones for five tiles. The comparison stays.

### `scripts/smoke.mjs`: new steps

Put these after "the hint fits in the narrowest flow chart", in this order. Steps 1 to 4 share a fifth account, made the way `bare` is (`smoke.five@example.com`, `smoke-test-password-5`, name `Fifth`; 10s timeout, `pageerror` listener), so the figures are exact. Close it after step 4. "All widths" is 1440, 1024 and 390px, 900 tall. `sideways` is at most 0 at each.

1. **"an empty dashboard has three quiet tiles"**: at all widths the three headings and the three empty texts show, there is no link in the tiles, and no heading is cut (`scrollWidth <= clientWidth`).
2. **"the dashboard tiles show what needs attention"**. Take the first day of the quarter from `currentQuarter` in `/api/stats`. Add through the API:
   - four owned items due that day, "Due A" to "Due D" (`currentValue` 80, none, 0, 5), and "Due later", due the same day two years on;
   - wishes of 300 and 0, and one without a price;
   - four items in Purgatory: add each, then `PATCH` it with `{ status: "purgatory", purgatoryDate }`: "Old A" `2024-01-01`, "Old B" `2024-02-01`, "Old C" `2024-03-01`, "Old D" `2024-04-01`.

   At all widths: tile 1 lists exactly Due A `$80`, Due B `—`, Due C `$0`, with the number 4. Tile 2 says 3 items, `$300`, "total · 1 without a price". Tile 3 lists exactly Old A, Old B, Old C, each with its days (the number is above 300 and goes down), with the number 4. No heading is cut. At 390px each row is at least 44px tall.
3. **"the dashboard tiles lead to their items"**: at 1440px, each from a fresh dashboard: "Due A" opens that item; the 4 in tile 1 opens `/items?sort=offloaded&direction=asc` with a "Due" item first; the wishlist figures open `/wishlist`; "Old A" opens that item; the 4 in tile 3 opens `/purgatory`.
4. **"the flow chart names its categories"**. Add 6 items in "electronics", 5 in "a very long category name", and 1 in each of `tiny-1` to `tiny-20`. At 1440×900, 1280×900 and 1440×560:
   - the first text is the name of the first group (`aria-label` before the colon), and "A Very Long C…" is there;
   - every text is 9 to 18px tall on screen, inside the tile (±1), and ends left of its bar;
   - no two texts overlap from top to bottom (±1), and there are fewer texts than categories;
   - clicking the text "Electronics" (click its middle with `mouse.click`) drills down: exactly one text, "Electronics". "All categories" brings the names back.
5. **"Recently deleted is closed until it is opened"**, on `page`. Add "Deleted lamp" and "Deleted chair" and delete both through the API. At all widths, load `/account`: the button "Recently deleted (n)" has `aria-expanded="false"`, neither name shows. Click it: `true`, both names show. Press Enter on it: closed again. At 1440px: open it, answer `POST /api/items/deleted` with 500 once, press Restore for "Deleted lamp": "Could not restore this item." shows and the list stays open. Press it again without the fault: the row goes, the list stays open, the number is one lower, and the item is back in `/api/items`. Reload: closed. Find everything inside the section (`getByRole("region", { name: /^Recently deleted/ })`): Account has another "Restore" button. Finish with `setViewportSize(DESKTOP)`.

### Check once, and say so in the report

- Step 4 fails at 1440×560 with a fixed `fontSize={16}` (put it back). It needs a new build.
- After the last change and one `npm run smoke`, run `node scripts/smoke.mjs` three more times at the same time (each has its own port and data folder). All must pass.

## 8. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| 1 | No smoke step loads a page before the change it checks is saved | "stage it to Purgatory with the flame action", "restore it to Inventory", "undo: money-not-spent goes back down" |
| 2 | A held save keeps its route until the follow-up is answered | "Undo works before the move is saved", "two quick edits to one cell: the last one is saved" |
| 3 | The tiles count the right things, and keep unknown and free apart | the `end of life`, `wishlist` and `purgatory` tests; smoke 2 |
| 4 | The tiles show their data, empty texts and links at 1440, 1024 and 390px | Smoke 1, 2, 3 |
| 5 | The dashboard does not scroll at 1440 and 1024px, and the skeleton matches | "the two charts sit side by side in the middle", "the dashboard skeleton matches the dashboard" |
| 6 | Categories are named beside the flow chart, readable, not overlapping, also in a low window. At 1024 and 390px the bar list shows, which already has names | Smoke 4; "the chart fits its tile at every width" |
| 7 | Recently deleted starts closed, opens with mouse and keyboard, and restoring still works, at 1440, 1024 and 390px | Smoke 5 |
| 8 | An older commit inside a later release gets no tag | "an older commit already in a release gets no tag" |
| 9 | The empty message is in the middle, and the first item does not resize the tile | "an account without items says so in both charts", "an empty Value view keeps the size of the tile" |
| 10 | Nothing else changes | all other steps and suites |

The request log of section 1.4 only shows on a failure, so no step covers it. Check it once by hand with a failing assertion (take it out again), and say so in the report.

## 9. Before the pull request

`npm run lint`, `npm run smoke`, `npm run check`, `docker build -t smpl-check .`. Each must pass. Lint and the Docker build do not depend on each other and may run at the same time; run the smoke test on its own, because it is sensitive to a busy machine.

Commit: `feat: dashboard tiles, flow chart labels, collapsed deleted items, steadier smoke test (GOSMPL-55, GOSMPL-52, GOSMPL-53, GOSMPL-54, GOSMPL-51)`.

The pull request goes to `master`. Its description says that production has not been deployed since pull request #9, so merging this one also ships #10 and #11 and creates the first release, `v1.0.0`.
