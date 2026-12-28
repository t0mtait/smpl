# Dashboard charts, a darker dark mode, and tests for late saves (GOSMPL-45, GOSMPL-46, GOSMPL-47, GOSMPL-48, GOSMPL-49, GOSMPL-44)

Goal: the dashboard is two charts side by side in the middle of the screen, the flow chart has fewer controls, dark mode is darker, and the failure paths of late saves in the editors have tests.

| Ticket | Result |
|---|---|
| GOSMPL-49 | One quarterly chart with two views, Count and Value. It sits next to the category chart, in the middle of the screen |
| GOSMPL-46 | The flow chart has no "By count / By value ($)" switch. It is always sized by count |
| GOSMPL-47 | No "View all" link on the category chart |
| GOSMPL-48 | The "Hover to inspect" text is in the header, where "View all" was |
| GOSMPL-45 | Darker surfaces in dark mode |
| GOSMPL-44 | Smoke steps for failed and late duplicates, removals and uploads, and a fix for a removal answered without an item |

Left out:

- GOSMPL-34 (semantic releases): CI and release tooling, unrelated.
- GOSMPL-22: the owner's.
- GOSMPL-39, 42, 43: finished in pull request #8, now in `master`. The auditor closes them once the deploy succeeded.
- The bar list (phones and narrow tiles) keeps its Count / Value switch: GOSMPL-46 names the flow chart only.
- The iPhone app has its own copy of the colours in `ios/Smpl/Theme/Theme.swift`. It is released separately, so it is not changed here.

No migration, no SQL change, no API change, no new setting, no new package, no new file in `lib/` or `tests/`.

## Behaviour

### Dashboard layout

- From `lg` (1024px): two tiles of equal width and height side by side, quarterly chart left, category chart right. They are at most 560px tall, shrink on short screens, and are centred between the top bar and the bottom of the screen.
- Below `lg`: one column, quarterly chart first. Nothing scrolls sideways at 1440, 1024 or 390px.

### Quarterly chart

- Title "Possessions by quarter". At its right a switch, "Count" and "Value". Count is chosen on every page load; the choice is not remembered.
- Count shows items owned per quarter, in the accent colour. Value shows the total value per quarter, in clay. The numbers do not change.
- The line under the title reads "Latest: 12 items" or "Latest: $1,234", and "Q3 2026: 12 items" while a quarter is pointed at or touched. The old legend (dot and "Total owned" / "Total value") goes, because the switch says it.
- Switching keeps the size of the tile and the place of the points across.
- Nothing to show: "No possession history yet." in Count, "No valuation history yet." in Value. The title and the switch stay.

### Category chart

- Title "Items by category" in both views.
- Flow chart, header right, at most two lines, aligned right:
  - At rest: "Hover to inspect · Click a category to drill down or a subcategory to filter".
  - Inside a category, at rest: "Click **Kitchen** to view all or a subcategory to filter".
  - Pointing at a category or subcategory: line 1 is its colour dot and "Kitchen" or "Kitchen › Cookware"; line 2 is "12 items · $1,234 (23%)". Long names are cut with an ellipsis.
  - The header has the same height in all of these, so the chart never moves under the pointer.
- "All categories" (back) is on its own row above the flow, only inside a category.
- Bars, ribbons, order and percentages are always by count. The money figure stays in the details.
- Bar list: unchanged except that the title belongs to it now and stays in place while the list scrolls.
- No items: the title and "No items tracked yet."

## 1. `app/globals.css`: dark surfaces

In `.dark` only, replace these values. Nothing in `:root` changes.

| Token | Now | New |
|---|---|---|
| `--c-paper` | `26 25 23` | `16 15 14` |
| `--c-card` | `35 34 32` | `25 24 22` |
| `--c-shell` | `31 30 27` | `21 20 18` |
| `--c-wash` | `44 43 39` | `34 33 30` |
| `--c-line` | `61 60 54` | `51 50 45` |
| `--c-line-soft` | `46 45 41` | `36 35 32` |
| `--c-line-strong` | `78 76 69` | `68 66 60` |
| `--c-chip-8-soft` | `44 43 39` | `34 33 30` |

All contrast pairs pass with these values (checked).

## 2. `components/MetricToggle.tsx` (new)

```tsx
"use client";

export type Metric = "count" | "value";

/** The Count / Value switch of a chart. */
export function MetricToggle(props: {
  value: Metric;
  onChange: (metric: Metric) => void;
  /** What the switch is for, for screen readers. */
  label: string;
}): React.JSX.Element;
```

Move the markup from `CategoryBars` as it is: the `role="group"` wrapper with `aria-label={label}`, and two buttons with `aria-pressed`, "Count" and "Value", and the same classes.

## 3. `components/PossessionsOverTimeChart.tsx`

```ts
export function PossessionsOverTimeChart(props: {
  data: { quarter: string; itemsCount: number; totalValue: number }[];
  currency: string;
}): React.JSX.Element;
```

- Drop the `metric` prop. `const [metric, setMetric] = useState<Metric>("count")`.
- It now renders the whole inside of the tile, in this order:
  1. Header: `<div className="mb-3 flex items-start justify-between gap-3">` with `<h2 className="display text-lg">Possessions by quarter</h2>` and `<MetricToggle value={metric} onChange={setMetric} label="Quarterly chart" />`.
  2. The empty message (today's markup and condition) or the chart.
- The outer element is `flex min-h-0 flex-1 flex-col`. The `onMouseLeave` that clears the hovered quarter stays on the chart's own wrapper.
- Line under the header: `mb-2 min-h-[18px] text-xs`, contents as today without the legend.
- SVG:
  - `w = 480`, `h = 320`, `pad = { top: 14, right: 24, bottom: 28, left: 60 }` for both views. Axis numbers `fontSize="11"`, quarter labels `fontSize="12"` at `y={h - 8}`. Everything else is computed as today.
  - Wrapper: `relative min-h-0 flex-1`. SVG classes: `block h-auto max-h-[360px] w-full cursor-crosshair select-none lg:absolute lg:inset-0 lg:h-full lg:max-h-none`.
  - `aria-label` stays "Quarterly possession count" / "Quarterly total value".
- The pointer must hit the right quarter when the SVG is wider or taller than its drawing. Replace the arithmetic in both handlers with one function:

```ts
/** The quarter nearest to a point on the screen. */
const nearest = (svg: SVGSVGElement, clientX: number, clientY: number): number => {
  const matrix = svg.getScreenCTM();
  if (!matrix) return data.length - 1;
  const svgX = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()).x;
  const fraction = Math.min(1, Math.max(0, (svgX - pad.left) / innerW));
  return Math.round(fraction * (data.length - 1));
};
```

## 4. `components/CategoryHierarchyChart.tsx`

Shared, in this file:

```tsx
function TileHeader({ children }: { children?: ReactNode }): React.JSX.Element;
```

`<div className="mb-3 flex items-start justify-between gap-4">` with `<h2 className="display shrink-0 text-lg">Items by category</h2>` and `children`.

`CategoryHierarchyChart` (exported, same props):

- If `totalCount === 0 || categories.length === 0`: `TileHeader` and the centred "No items tracked yet." (today's classes). Remove the same check from both views.
- Else the same container and the same two container-query rules as now. The list side becomes `flex min-h-0 flex-1 flex-col sm:[@container(min-width:420px)]:hidden`: `TileHeader`, then `<div className="min-h-0 overflow-y-auto">` around `CategoryBars`. The flow side holds `CategorySankey`, which renders its own `TileHeader`. Only one of the two titles is ever displayed.

`CategorySankey`:

- Remove `mode`, `MetricMode`, `useValueWeights`, `totalMetric`, `getCatMetric`, `getSubMetric`, `totalValue` and the switch. Use `count` and `totalCount`. Drop the branches for a total or category metric of 0: every category and subcategory here has at least one item. Sorting is by `count`, largest first; equal counts keep the order of the props.
- `TileHeader` gets this slot: `<div className="h-8 min-w-0 overflow-hidden text-right text-xs leading-4 text-muted">`.
  - Hints: `<p className="line-clamp-2">`, texts as in Behaviour. The category name keeps `font-medium text-ink`.
  - Details, line 1: `flex items-center justify-end gap-1.5 text-ink`, with the colour dot (`h-2 w-2 shrink-0 rounded-full`) and `<span className="truncate font-semibold">`. Line 2: `<p className="tabular truncate">` with the money in `font-semibold text-accent`. "1 item" when there is one.
- The back button keeps its look and behaviour, with `mb-2 self-start`, between the header and the flow, only when `drilledLayout`.
- Everything about the ribbons, bars, links, zoom and `aria-label`s stays.

`CategoryBars`: use `MetricToggle` with `label="Metric"`. Nothing else changes.

## 5. `app/(app)/(dashboard)/page.tsx`

- Grid: `grid items-stretch gap-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-cols-2 lg:grid-rows-[minmax(0,560px)] lg:content-center`.
- Two `<section className="card flex h-full min-h-0 flex-col p-4 sm:p-5">`: `PossessionsOverTimeChart` with `data={stats.quarterlyChange}` and `currency`, then `CategoryHierarchyChart`. The titles are inside them.
- Remove the "View all" link and the imports it leaves unused.

## 6. `components/Skeletons.tsx`

`DashboardSkeleton` uses the same grid classes and two equal tiles. `ChartBone` becomes `card flex h-full min-h-0 flex-col p-4 sm:p-5` with `<h2 className="display mb-3 text-lg">` and `<Bone className="min-h-[200px] flex-1 lg:min-h-0" />`. Titles: "Possessions by quarter", "Items by category".

## 7. `components/useEditorPhoto.ts`

In `remove`: a 2xx answer without `item` is `{ error: "Could not remove the photo." }`, as `uploadPhoto` does. Today it calls `merge(undefined)`, which throws.

## 8. `app/(app)/wishlist/useWishlistAdd.ts`: focus after a failed save

Disabling the fields during a save drops the focus. Give it back when the save fails:

- `returnFocus = useRef<HTMLElement | null>(null)`. In `handleAddSubmit`, just before `setAddBusy(true)`, set it to `document.activeElement` if that is an `HTMLElement` other than `document.body`, else `null`.
- An effect on `[addBusy]`: if `addBusy` is false, take the element out of the ref (set the ref to `null`) and focus it if it is still connected (`isConnected`) and `document.activeElement` is `document.body` or that element. After a successful save the form is gone, so nothing happens.

It returns to where the person was, a field or the button, so no phone keyboard opens by itself.

## 9. `docs/late-photos.md`

In "Add form (Wishlist)", change "What was typed stays either way." to "What was typed stays as long as the page is open."

## 10. Files

In this order: `app/globals.css`, `components/MetricToggle.tsx` (new), `components/PossessionsOverTimeChart.tsx`, `components/CategoryHierarchyChart.tsx`, `app/(app)/(dashboard)/page.tsx`, `components/Skeletons.tsx`, `components/useEditorPhoto.ts`, `app/(app)/wishlist/useWishlistAdd.ts`, `docs/late-photos.md`, `scripts/smoke.mjs`. No other file.

## 11. Tests: `scripts/smoke.mjs`

### Dashboard

New steps go under `// ---- Dashboard charts (docs/dashboard-charts.md) ----`, right after "the category list sorts by value, links and scrolls" (its "Smoke gem" is used below). Reuse `categorySection`, `flowChart`, `listHint`, `nav`. Add `quarterSection`, found by its heading like `categorySection`. `until` and `sideways` are declared further down the file: move their declarations up, unchanged, to where `api` is declared. Every step ends with the viewport at 1280×900.

1. **"the two charts sit side by side in the middle"**
   - At 1440, 1280 and 1024×900: both sections have the same top and height (±1), the quarterly one ends before the category one starts, and the height is at most 561. The space left of the pair equals the space right of it within `main` (±1). The space between `header` (top bar) and the pair, and between the pair and the bottom of the window, differ by at most 12px. The page scrolls in neither direction.
   - At 1440×560: the page does not scroll down, and both tiles end inside the window.
   - At 390×900: the category section starts below the quarterly one, with the same left edge, and the page does not scroll sideways.
2. **"the quarterly chart has two views"**, at 1440, 1024 and 390px, with `quarterlyChange` from `GET /api/stats`:
   - One heading "Possessions by quarter"; none named "Quarterly possession count" or "Quarterly total value".
   - Count is pressed, one SVG "Quarterly possession count" is there, and the number after "Latest:" is the last `itemsCount`.
   - Press Value: it is pressed and Count is not; the SVG is "Quarterly total value"; the number is the last `totalValue`; the section's height and the first circle's `cx` have not changed. Press Count: the first SVG is back.
3. **"pointing at a quarter shows that quarter"**, at 1440×900, 1440×560 and 768×900 (in the last two the drawing is narrower than its SVG): for the first, fourth and last `circle` in the SVG, move the mouse to its centre; the section shows `quarterlyChange[i].quarter` followed by ":". Move the mouse to 0,0: "Latest:" is back.
4. **"the flow chart has no scale switch and no View all"**
   - At 1440 and 1280px: the flow chart shows; the section has no link "View all" and no button named "By count", "By value ($)", "Count" or "Value" (visible ones; the hidden list has its own).
   - It is sized by count: the node `g[aria-label^="Smoke-rich:"]` in the flow chart says less than 50%, and the first `g[aria-label]` in it is not Smoke-rich.
   - At 1024 and 390px: the list shows, no link "View all", and Count and Value are there.
5. **"the flow chart explains itself in its header"**, at 1440 and 1280px:
   - "Hover to inspect · Click a category to drill down or a subcategory to filter" is to the right of the heading, its top is less than 8px from the heading's, and its text is not cut (`scrollHeight <= clientHeight + 1`).
   - Remember the flow chart's box. Hover the node "Smoke-rich:": the header shows "Smoke-rich", "1 item" and "$9,000,000"; the chart's box has not moved. Hover the node "smoke-sub:": the header shows "Smoke-rich › smoke-sub".
   - Click the Smoke-rich node, then move the mouse to 0,0: "Click Smoke-rich to view all or a subcategory to filter" and the "All categories" button show. Press it: the first hint is back and the button is gone.
6. **"the dashboard skeleton matches the dashboard"**, at 1440px: hold page data as in "a skeleton is as tall as its list", go from Inventory to Dashboard, and compare the two `.card` boxes in the skeleton with the two sections once loaded: x, y, width and height within 1px.
7. **"dark mode is darker, light mode is the same"**, on `/`: set `localStorage["smpl-theme"]` and reload.
   - `dark`: the computed `background-color` of `body` is `rgb(16, 15, 14)`, of the first `.card` in `main` `rgb(25, 24, 22)`, of `aside` `rgb(21, 20, 18)`.
   - `light`: `rgb(246, 244, 239)`, `rgb(255, 255, 255)`, `rgb(251, 250, 247)`.
   - Remove the key and reload.

If the hint in step 5 is cut at 1280px, use `text-[11px]` for the hints and say so in the report. Do not shorten the text.

### Late saves (GOSMPL-44)

New steps go after "late wish photos stay with their wishes". Use the helpers there (`holdSaves`, `sheet`, `sheetButton`, `choose`, `previewShows`, `openWish`, `closeWish`, `dismissError`).

8. **"a duplicate is reported where the person is"**: items "Twin one" and "Twin two"; search "Twin".
   - Hold the duplicate of one, open one, press Duplicate: the button is disabled. Release with "fail": "Simulated failure." is in the dialog, the editor is still open, Duplicate is enabled, and `“Twin one”:` is not on the page.
   - Hold and press again, close, open two, release with "fail": the page has `“Twin one”: Simulated failure.` and the dialog does not. Close, dismiss.
   - Open one and press Duplicate without holding: the editor closes by itself and the row "Twin one (Copy)" appears.
9. **"a failed photo removal keeps the photo"**
   - Item "Keeper item" with `picture` and `small`. Hold its `PATCH`, open it, press Remove, release with "fail": the dialog says "Simulated failure.", the preview is still its photo, Remove is enabled, and the API still has the path.
   - Answer its `PATCH` once with 200 and `{}` (`page.route`, then `unroute`): press Remove; the dialog says "Could not remove the photo." and the preview is still its photo. Close.
   - Wish "Keeper wish" with a photo: the same first part, through `/api/wishlist/<id>`.
10. **"a late photo failure in the wish editor is reported on the page"**: wishes "Late failure one" and "Late failure two". Hold one's upload, choose `picture`, close, open two, release with "fail": the page has `“Late failure one”: Simulated failure.` and the dialog does not. Close, dismiss.
11. **"a photo that arrives while its editor is closed is there when a failed save reopens it"**: once for an item ("Reopened item", `#drawer-name`, `/api/items/<id>`), once for a wish ("Reopened wish", `#edit-name`, `/api/wishlist/<id>`), both without a photo.
    - Hold the upload and the `PATCH`. Open, choose `picture`, wait for "Working…", type "Typed while waiting" as the name, press "Save changes": the editor closes.
    - Release the upload with "save", then wait until the API has a `photoPath`. Release the `PATCH` with "fail".
    - The editor reopens with "Simulated failure.", the typed name, and the new photo in the preview. Close without saving.

12. **"a failed add is always reported"** (change): make its first save with `addNotes.press("Control+Enter")` instead of `saveWish()`. After the failure, `#add-notes` has the focus.

All other steps must pass unchanged. "the chart fits its tile at every width" already covers sideways scrolling in the category tile. Check once that the 200-with-`{}` part of 9, step 12 and the 768px part of 3 fail without their code change, and say so in the report.

## 12. Open items from `audit.md`

| Finding | Task |
|---|---|
| GOSMPL-44: failed and successful duplicate not tested | Smoke 8 |
| GOSMPL-44: failed removal, late failure in the wish editor | Smoke 9, 10 |
| GOSMPL-44: the `fieldsFor` check | Smoke 11 |
| Nit: a removal without `item` throws | Section 7, smoke 9 |
| Nit: a failed add drops the focus | Section 8, smoke 12 |
| Nit: "what was typed stays either way" is not true after leaving | Section 9: the sentence is corrected. Keeping a draft across pages is not wanted |
| Nit: `useBusyIds` forgets when the page is left | No change. A second upload is harmless: the last one wins and the daily cleanup removes the other file |

## 13. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| 1 | Two equal tiles, side by side and centred at 1440 and 1024px, stacked at 390px, no sideways scroll | Smoke 1 |
| 2 | One quarterly chart with a Count and a Value view, with the right numbers | Smoke 2 |
| 3 | Pointing shows the right quarter, whatever the shape of the tile | Smoke 3 |
| 4 | The flow chart has no value switch and is sized by count | Smoke 4 |
| 5 | No "View all" link at any width | Smoke 4 |
| 6 | The "Hover to inspect" text and the details are in the header, uncut, and the chart does not move | Smoke 5 |
| 7 | The skeleton matches the page | Smoke 6 |
| 8 | Dark surfaces are darker, light ones unchanged, and text stays readable | Smoke 7, `contrast-check-css` in `npm run check` |
| 9 | Failed and late duplicates, removals and uploads are reported in the right place | Smoke 8, 9, 10 |
| 10 | A failed save reopens the editor with a photo that arrived meanwhile | Smoke 11 |
| 11 | A failed add gives the focus back | Smoke 12 |
| 12 | Nothing else changes | All existing steps and suites |

## 14. Before the pull request

`npm run lint` (no new warnings in the files above), `npm run smoke`, `npm run check`, `docker build -t smpl-check .`. Say so if one cannot run.

The pull request goes to `master`. Its description says that the bar list keeps its Count / Value switch and that the iPhone app's colours are unchanged.
