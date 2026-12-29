# This quarter's end of life items in Inventory, and tests for the tile labels

Work items: GOSMPL-56, GOSMPL-57.

Branch `end-of-life-filter`, from `origin/master` (b76611b).

| Ticket | Result |
|---|---|
| GOSMPL-56 | The count on "End of life this quarter" opens Inventory with exactly the items it counted |
| GOSMPL-57 | "Today", "1 day", "—" and the singular "1 item" on the dashboard tiles are tested |

Left out:

- **GOSMPL-55, 54, 53, 52, 51, 50, 34**: merged in b76611b. No work left. The auditor closes them after a green deploy.
- **GOSMPL-32**: production memory was measured, with no sign of a leak. It waits for the user's decision.
- **GOSMPL-33**: its text says not to do it yet, and in a separate repository. It waits for the user's decision.
- **GOSMPL-22**: the owner's.

No migration, no new SQL, no API change, no new setting, no new package.

## Decision for GOSMPL-56

The link sorted Inventory by Est. EOL, so overdue items came before this quarter's. The link now also filters. The filter has no control of its own in the toolbar: it comes from the link, and shows as the same "Active filter" bar that the acquired filter has, with "Clear filter ×".

## 1. GOSMPL-56

### 1.1 `lib/sort.ts`

- `InventoryFilters` gets a field after `acquired`:

```ts
  /** "this_quarter" keeps items whose Est. EOL is in the current quarter. Anything else keeps all. */
  endOfLife?: string;
```

- `filterItems` gets a fourth parameter, used for every "current quarter" in the function:

```ts
export function filterItems(
  items: readonly Item[],
  filters: InventoryFilters,
  tz: string = "UTC",
  now: Date = new Date()
): Item[];
```

- Compute once, before `items.filter`: `const dueOrder = filters.endOfLife === "this_quarter" ? quarterToOrder(currentQuarterIn(tz, now)) : null;`
- In the callback, after the acquired check: `if (dueOrder !== null && quarterToOrder(item.offloadedDate) !== dueOrder) return false;`

This is the comparison `computeDashboardTiles` makes. Earlier quarters, later quarters and items without a date do not match. The filter does not look at the status: Inventory already holds only owned items.

### 1.2 `app/(app)/items/ItemsClient.tsx`

```tsx
const eolParam = params.get("eol") === "this_quarter" ? "this_quarter" : "all";
const [endOfLife, setEndOfLife] = useState(eolParam);
```

```tsx
// Follows the address both ways: Inventory in the menu shows everything again.
useEffect(() => setEndOfLife(eolParam), [eolParam]);
```

- This is an effect of its own, not part of the existing one. It depends on the string, so a page refresh after "Clear filter ×" does not bring the filter back. Leave the existing effect as it is.
- Pass `endOfLife` to `filterItems` and add it to that `useMemo`'s dependencies.
- Add it to the dependencies of the effect that goes back to page 1.
- Pass `endOfLife={endOfLife} onEndOfLifeChange={setEndOfLife}` to `ItemsFilterBar`.
- Clearing does not change the address, like the acquired filter.
- No items left (for example after editing the last one's Est. EOL): the existing "No matches" card. An edited item that is no longer due leaves the list, as with the other filters.

### 1.3 `app/(app)/items/ItemsFilterBar.tsx`

- New props `endOfLife: string` and `onEndOfLifeChange: (value: string) => void`.
- Move the acquired bar's markup into an unexported component in the same file, with unchanged classes:

```tsx
function ActiveFilter({ children, onClear }: { children: ReactNode; onClear: () => void })
```

  `children` is what goes inside `<span className="text-ink-soft">`. The acquired bar uses it and looks the same as now.
- After the acquired bar, when `endOfLife !== "all"`, a second one:

```tsx
<ActiveFilter onClear={() => onEndOfLifeChange("all")}>
  Showing items with end of life{" "}
  <strong className="text-ink font-semibold">this quarter ({currentQuarterIn(tz)})</strong>
</ActiveFilter>
```

- Both bars can show at once. No new `select`.

### 1.4 `components/DashboardTiles.tsx`

The end of life count's `href` becomes `/items?eol=this_quarter&sort=offloaded&direction=asc`. The label stays "4 items, show in Inventory". The sort stays: it is the tile's own order (date, name, id).

## 2. GOSMPL-57

### 2.1 `lib/format.ts`

Move `daysLabel` out of `components/DashboardTiles.tsx`, with the same result, so that a unit test can reach it. Put it after `isUnknownMoney`:

```ts
/** "Today", "1 day", "42 days", or a dash when the date is unknown. */
export function formatDays(days: number | null): string;
```

`null` gives `"—"`, `0` gives `"Today"`, `1` gives `"1 day"`, anything else `` `${days} days` ``. `components/DashboardTiles.tsx` imports it and drops `daysLabel`. Do not change other components that write days.

The singular "1 item" stays where it is; smoke step 1 covers it.

## 3. Open items in `audit.md`

| Finding | Task |
|---|---|
| Gap, low: the count link lists overdue items first (GOSMPL-56) | Section 1 |
| Missed, low: the day labels and "1 item" have no test (GOSMPL-57) | Section 2, smoke 1 |
| Missed, not tracked: the request log covers only the main `page` | No task: the audit asks for none |
| Carried over: the deploy and first release | No task: the auditor checks the `master` run of b76611b |

## 4. Files, in order

1. `lib/sort.ts`
2. `lib/format.ts`
3. `app/(app)/items/ItemsClient.tsx`
4. `app/(app)/items/ItemsFilterBar.tsx`
5. `components/DashboardTiles.tsx`
6. `tests/sort.test.ts`, `tests/dates.test.ts`
7. `scripts/smoke.mjs`

Touch nothing else. No `tsc` or `runSuite` entry is needed: no new file in `lib/` or `tests/`.

## 5. Tests

### `tests/sort.test.ts`

After the acquired tests, in the same block, with `const now = new Date("2026-11-23T12:00:00Z")` (Q4 2026), a query of `""`, and `"all"` for status and category:

- `end of life filter: only this quarter`: dates `2026-10-01`, `2026-12-31`, `2026-09-30`, `2027-01-01`, `2025-11-15` and `null`. Only the first two.
- `end of life filter: all keeps everything`: the same items with `endOfLife: "all"`, and with no `endOfLife`, both give all six.
- `end of life filter: the quarter is the account's own`: at `new Date("2027-01-01T03:00:00Z")` an item with `2026-12-31` is kept in `America/Halifax` and not in `UTC`.
- `end of life filter: combines with the search`: two items due this quarter, the query matches one, one is left.
- `end of life filter: the same items as the dashboard tile`: `computeDashboardTiles(items, [], "UTC", now).endOfLife` for the six items has the `total` of the filtered list, and its item ids are the ids of `sortItems(filtered, { key: "offloaded", direction: "asc" })`. Import it from `../lib/stats.ts`.

### `tests/dates.test.ts`

Next to the tests of `formatDate` and `formatQuarter`, one `eq` each:

- `formatDays: an unknown date is a dash`: `null`, `"—"`
- `formatDays: 0 is today`: `"Today"`
- `formatDays: one day`: `1`, `"1 day"`
- `formatDays: more days`: `2`, `"2 days"`

### `scripts/smoke.mjs`: existing steps

- Move the first three lines of "the dashboard tiles show what needs attention" (the current quarter from `/api/stats`) to a helper before it, `const quarterStart = async () => ({ year, month, due })`, with `year` a number. That step and the two new ones use it.
- Move the wishlist figures' `evaluate` in the same step to a helper `const figures = async () => …` that returns the JSON string.
- "the dashboard tiles lead to their items": the address is now `${base}/items?eol=this_quarter&sort=offloaded&direction=asc`. Nothing else in the step changes.

### `scripts/smoke.mjs`: new steps

Both use the fifth account. "All widths" is 1440, 1024 and 390px (`WIDTHS`).

1. **"the dashboard tiles count one of each"**, directly before "the dashboard tiles show what needs attention". Add through the API: one owned item "Only due" (furniture, value 5, due on `quarterStart()`'s day), one wish "Only wish" at 20, and one item "Only staged" (furniture) moved with `POST /api/items/<id>/purgatory`.
   - At all widths: `rows(eol)` is `[["Only due", "$5"]]`; the link named exactly "1 item, show in Inventory" reads "1"; `figures()` is `[["1", "item"], ["$20", "total"]]`; `rows(purgatory)` is `[["Only staged", "Today"]]`; the link named exactly "1 item, show in Purgatory" reads "1". `notCut` at each.
   - Then delete the two items (`DELETE /api/items/<id>`) and the wish (`DELETE /api/wishlist/<id>`), and assert each answer is ok. The next step needs exact figures.
2. **"the end of life count opens only this quarter's items"**, directly after "the flow chart names its categories". Move `await five.close();` from the end of that step to the end of this one.
   - Add 16 owned items through the API, "Overdue 01" to "Overdue 16" (furniture), due the same day one year earlier (`${year - 1}-${month}-01`). That is more than one page of 15.
   - Helper for the names in the list at any width: the visible `input[aria-label^="Select "]` boxes' `aria-label` without "Select ", leaving out "Select all items on this page".
   - At all widths, from a fresh `dashboard(width)`, click the count in tile 1 and wait for the address. Then:
     - the names are exactly Due A, Due B, Due C, Due D, in that order (use `until`);
     - the bar's text "Showing items with end of life this quarter (Q… …)" shows, with `currentQuarter` from `/api/stats` in the brackets;
     - `sideways` is at most 0;
     - click "Clear filter ×": the bar goes, and the list has 15 names, the first "Overdue 01".
   - At 1440px, once more from a fresh dashboard: click the count, wait for the four names, then click the visible "Inventory" link in the menu. The address is `${base}/items`, the bar goes, and the list has 15 names.

### Check once, and say so in the report

Smoke step 2 fails with the old `href` (put it back). It needs a new build.

## 6. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| 1 | The count opens Inventory with exactly the items it counted, in the tile's order, also with more than a page of overdue items, at 1440, 1024 and 390px | `end of life filter: only this quarter`, `end of life filter: the same items as the dashboard tile`; smoke 2 |
| 2 | "This quarter" is the account's own quarter | `end of life filter: the quarter is the account's own` |
| 3 | The active filter is named, and can be cleared. Inventory in the menu shows everything again | Smoke 2 |
| 4 | The filter works together with the others, and does nothing when it is not set | `end of life filter: combines with the search`, `end of life filter: all keeps everything` |
| 5 | Day labels are right for unknown, 0, 1 and more days | the four `formatDays` tests; smoke 1 ("Today") |
| 6 | One item is "1 item" in both count labels and the wishlist caption, at 1440, 1024 and 390px | Smoke 1 |
| 7 | Nothing else changes | "the dashboard tiles show what needs attention", "the dashboard tiles lead to their items", `acquired filter narrows to this quarter`, all other steps and suites |

The acquired bar has no smoke step, now or before. Check in the diff that its text and classes are the same.

## 7. Before the pull request

`npm run lint`, `npm run smoke`, `npm run check`, `docker build -t smpl-check .`. Each must pass. Run the smoke test on its own: it is sensitive to a busy machine.

Commit: `feat: the end of life tile opens only this quarter's items, with tests for the tile labels (GOSMPL-56, GOSMPL-57)`.

The pull request goes to `master`.
