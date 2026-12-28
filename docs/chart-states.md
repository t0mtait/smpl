# The quarterly tile keeps its size, and tests for the chart's untested states (GOSMPL-50)

Goal: switching between Count and Value never changes the size of the quarterly tile, and the chart states the last audit found untested have tests.

| Ticket | Result |
|---|---|
| GOSMPL-50 | The empty view takes the same space as the chart. Six new smoke steps |

Left out:

- GOSMPL-34 (semantic releases): CI and release tooling, unrelated to the dashboard.
- GOSMPL-22: the owner's.
- GOSMPL-32, GOSMPL-33: in Backlog, unrelated.
- GOSMPL-44 to 49: finished in pull request #9, now in `master`. The auditor closes them once the deploy succeeded.

No migration, no SQL, no API change, no new setting, no new package, no new file in `lib/` or `tests/`.

## The problem

Measured with one item without a value, before this change:

| Window width | Count | Value (empty) |
|---|---|---|
| 1440, 1024 | 560px | 560px |
| 1023, 768, 640 | 470px | 204px |
| 390 | 318px | 196px |

Below 1024px the category tile jumps up when Value is pressed.

## Behaviour

- The quarterly tile has the same height in Count and in Value at every width, whether or not a view has anything to show.
- The message ("No possession history yet." in Count, "No valuation history yet." in Value) is in the middle of the space the chart would take. The title and the switch stay in place.
- With no items at all, both views are empty and the tile has that same height too. On a phone it is taller than today. This is intended: the tile does not grow when the first item is added.
- The category tile does not change.
- Nothing changes while there is something to show.

## 1. `components/PossessionsOverTimeChart.tsx`

Only the early return for the empty case changes. Its condition, `header`, props and both messages stay as they are.

```tsx
return (
  <div className="flex min-h-0 flex-1 flex-col">
    {header}
    {/* The space of the line and the chart below, so switching views never resizes the tile. */}
    <div className="mb-2 min-h-[18px]" />
    <div className="relative min-h-0 flex-1">
      <div className="flex aspect-[3/2] max-h-[360px] w-full items-center justify-center text-sm text-muted lg:absolute lg:inset-0 lg:aspect-auto lg:h-full lg:max-h-none">
        {isValue ? "No valuation history yet." : "No possession history yet."}
      </div>
    </div>
  </div>
);
```

`3/2` is the chart's `viewBox`, 480 × 320. The other sizes are those of the chart's line and SVG in the same file. `min-h-[120px]` goes.

This layout was tried in a browser: the heights are equal at 1440, 1024, 1023, 768, 640, 390 and 320px.

## 2. `scripts/smoke.mjs`

All new steps go directly after "dark mode is darker, light mode is the same", in this order. Reuse `quarterSection`, `quarterSvg`, `quarters`, `categorySection`, `flowChart`, `listHint`, `until`, `sideways`, `DESKTOP`, `pageErrors`. Existing steps do not change. Each step that uses `page` ends with `await page.setViewportSize(DESKTOP)`. Each new context gets a page with `setDefaultTimeout(10_000)` and the `pageerror` listener the other contexts have, and is closed at the end of its step.

Steps 1 and 2 share one new account. Before step 1, declare:

```js
// An account with nothing in it, for the empty states.
const bare = await browser.newContext({ viewport: DESKTOP });
const barePage = await bare.newPage();
barePage.setDefaultTimeout(10_000);
barePage.on("pageerror", (e) => pageErrors.push(e.message));
const bareTile = (name) => barePage.locator("section", { has: barePage.getByRole("heading", { name }) });
const bareQuarter = bareTile("Possessions by quarter");
const bareCategory = bareTile("Items by category");
const bareButton = (name) => bareQuarter.getByRole("button", { name, exact: true });
```

### Step 1: "an account without items says so in both charts"

Register through `bare.request.post(`${base}/api/auth/register`, { data: { email: "smoke.four@example.com", password: "smoke-test-password-4", name: "Fourth" } })` and assert 201. The cookie is then in the context. At 1440, 1024 and 390px wide (900 tall), load `/` and wait for `networkidle`:

- In the quarterly tile: "No possession history yet." is visible, there is no `svg`, the heading is visible, Count has `aria-pressed="true"`.
- In the category tile: the heading and "No items tracked yet." are visible, each exactly once.
- Remember the quarterly tile's height. Press Value: "No valuation history yet." is visible, "No possession history yet." is gone, the heading and both buttons are visible, Value has `aria-pressed="true"`, and the height is the same (±1).
- Press Count: "No possession history yet." is back.
- `(await sideways(barePage)) <= 0`.

### Step 2: "an empty Value view keeps the size of the tile"

Add one item without a value: `bare.request.post(`${base}/api/items`, { data: { name: "Unpriced chair", category: "furniture" } })`, assert `ok()`. At 1440, 1024, 768 and 390px wide (900 tall), load `/` and wait for `networkidle`:

- Count shows `getByRole("img", { name: "Quarterly possession count", exact: true })` in the quarterly tile.
- Remember the `boundingBox()` of both tiles, and of the Value button.
- Press Value: "No valuation history yet." is visible and the heading is visible. For both tiles x, y, width and height are the same (±1). The Value button's x and y are the same (±1).
- The message is in the middle of the chart's space: the centre of the message's own box is within 2px across of the tile's centre, and the message lies inside the tile. Take the box of the element `getByText` finds; at every width it is the full-width centring box.
- Press Count: the chart is back and the tile's height is the same (±1).

Failure messages name the width and both numbers. Then `await bare.close()`.

### Step 3: "a reload chooses Count again"

On `page`, at 1440, 1024 and 390px wide (900 tall): load `/`, press Value in `quarterSection`, wait for `quarterSvg("Quarterly total value")`. Do **not** press Count. `await page.reload()` and wait for `networkidle`. Then Count has `aria-pressed="true"`, Value has `"false"`, `quarterSvg("Quarterly possession count")` is there and `quarterSvg("Quarterly total value")` has count 0.

### Step 4: "touching a quarter shows that quarter"

A tap would prove nothing: the browser also sends mouse events after it. So send the touch alone, and look before it ends.

- `const data = await quarters();`. New context: `{ viewport: { width: 390, height: 844 }, hasTouch: true, storageState: await context.storageState() }`. Load `/`, wait for `networkidle`.
- Count mouse events, to prove none was involved:

```js
await p.evaluate(() => {
  window.mouseMoves = 0;
  document.addEventListener("mousemove", () => window.mouseMoves++, true);
});
const cdp = await touch.newCDPSession(p);
const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
```

- A point is the centre of `circle` number i in the quarterly tile of `p`, as `{ x, y }` from its `boundingBox()`.
- `send("touchStart", [point(1)])`: the tile shows `${data[1].quarter}:` (exact text).
- `send("touchMove", [point(5)])`: the tile shows `${data[5].quarter}:`, and `${data[1].quarter}:` is gone.
- `window.mouseMoves` is 0. Then `send("touchEnd", [])`.

This sequence was tried in Chromium and works as described.

### Step 5: "the list scrolls under its title"

On `page` at 1024×768, load `/`, wait for `listHint`. The account has more than 14 categories by now. (At 390px the page scrolls, not the list; at 1440px the flow chart shows.)

- `heading` is the visible "Items by category" heading in `categorySection`. Remember its box and the box of the first visible `ul li button`.
- Find the scrolling box as "the category list sorts by value, links and scrolls" does, set `scrollTop = scrollHeight`, and return `scrollTop`: it is above 0.
- The first row has moved up. The heading's x and y are the same (±1), and the scrolling box's top is at or below the heading's bottom (−1).
- `document.elementFromPoint` at the heading's centre is the heading or inside it.

### Step 6: "the hint fits in the narrowest flow chart"

On `page` at 1260×900 and 640×900, the narrowest windows where the flow chart shows beside the other tile and alone: load `/`, wait for `flowChart`. The hint `categorySection.getByText("Hover to inspect · Click a category to drill down or a subcategory to filter")` has `scrollHeight <= clientHeight + 1`, and `(await sideways(page)) <= 0`. This was measured: it passes without a code change. If the flow chart does not show at one of these widths, stop and report it.

## 3. Files

In this order: `components/PossessionsOverTimeChart.tsx`, `scripts/smoke.mjs`. No other file.

## 4. Tests

The six smoke steps above. No suite in `tests/` is needed: nothing in `lib/` changes.

Check once, and say so in the report, that:

- step 2 fails at 768 and 390px without the change to the component;
- step 4 fails when `onTouchStart` and `onTouchMove` are taken off the SVG (put them back).

Each needs a new build, since the smoke test runs the built app.

## 5. Open items from `audit.md`

| Finding | Task |
|---|---|
| Gap, low: the tile gets shorter below 1024px when Value is empty | Section 1, smoke 2 |
| Missed: the three empty messages, and that the title and switch stay | Smoke 1, 2 |
| Missed: Count after a reload with Value chosen | Smoke 3 |
| Missed: touching the chart | Smoke 4 |
| Missed: the bar list's title stays while the list scrolls | Smoke 5 |
| Not verified: the hint in the narrowest flow tile | Smoke 6 |
| Not verified: real Safari, a real phone, the iPhone app | No task: they need a device |

## 6. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| 1 | With no items, both charts say so and keep their title, and the quarterly tile its switch, at 1440, 1024 and 390px | Smoke 1 |
| 2 | Switching to an empty Value view moves and resizes nothing at 1440, 1024, 768 and 390px | Smoke 2 |
| 3 | Count is chosen after a reload, whatever was chosen before | Smoke 3 |
| 4 | Touching the chart, and sliding along it, shows the touched quarter | Smoke 4 |
| 5 | The bar list's title stays while the list scrolls | Smoke 5 |
| 6 | The flow chart's hint is uncut in its narrowest tile | Smoke 6 |
| 7 | Nothing else changes | All existing steps and suites |

## 7. Before the pull request

`npm run lint` (no new warnings in the files above), `npm run smoke`, `npm run check`, `docker build -t smpl-check .`. Say so if one cannot run.

The pull request goes to `master`. Its description says that the empty quarterly tile is taller than before on phones, on purpose.
