# Lighter pages (GOSMPL-25, GOSMPL-27, GOSMPL-28, GOSMPL-29, GOSMPL-30, GOSMPL-31)

Goal: pages ask for less, load less code and use less battery, and every action in Purgatory is in the editor.

| Ticket | Result |
|---|---|
| GOSMPL-25 | No page calls `GET /api/user/categories` |
| GOSMPL-27 | The command palette keeps its item list and shows it at once |
| GOSMPL-28 | The palette, import and share dialogs load after the page |
| GOSMPL-29 | The snow costs under 5% of the main thread |
| GOSMPL-30 | The category chart never scrolls sideways |
| GOSMPL-31 | Offload is in the editor for items in Purgatory |

Left out:

- GOSMPL-26 (photo thumbnails): it changes storage, the photo trash and backups. It needs its own slice.
- GOSMPL-34 (semantic releases): release tooling, and the ticket has no description yet.
- GOSMPL-22: the owner's.

There is no `audit.md` yet, so nothing is carried over. There is no migration, no new setting and no new package. `GET /api/items` and every other route the iPhone app uses stay as they are.

## Measured before this slice

Production build, 1280px, 25 items, compressed script per page. "Categories" counts requests to `/api/user/categories`.

| Page | Script | Categories |
|---|---|---|
| `/` | 165.4 KB | 0 |
| `/items` | 183.3 KB | 1 |
| `/purgatory` | 178.5 KB | 2 |
| `/offloaded` | 177.3 KB | 2 |
| `/wishlist` | 178.8 KB | 1 |
| `/account` | 180.7 KB | 0 |
| `/items/[id]` | 166.1 KB | 0 |
| `/items/new` | 171.0 KB | 1 |
| `/share` | 163.9 KB | 0 |

159.5 KB is shared by every page. About 135 KB of that is React and Next, which we cannot remove, so expect a gain of a few KB per page.

Snow, idle Account page, 4x slower CPU: 50% of the main thread at 1280px, 92% at 390px with a 3x screen. 0% with reduced motion.

Category chart: phones already fit, because they get the bar list. The sideways scroll is on small laptops and landscape tablets, where the tile is narrower than the chart's 480px minimum:

| Screen | Space in the tile | Chart |
|---|---|---|
| 1024px | 302px | 480px, scrolls |
| 1180px | 380px | 480px, scrolls |
| 1280px | 430px | 480px, scrolls |
| 1366px | 473px | 480px, scrolls |
| 1440px | 510px | fits |

## 1. Categories come with the page (GOSMPL-25)

### `components/useUserCategories.ts`

The hook stops fetching and stops keeping state. The page's data is the answer, even when it is empty.

```ts
export type UserCategoryGroup = { category: string; subcategories: string[] };

export function useUserCategories(userCategories: UserCategoryGroup[]): {
  userCategories: UserCategoryGroup[];
  subOptions: (cat: string, current?: string | null) => string[];
};
```

- `subOptions` keeps its present body, memoised on `userCategories`.
- Remove `useState`, `useEffect` and the `fetch`.
- Rewrite the comment: the categories come from the server with the page, and `router.refresh()` brings new ones.

### Pages

Each page passes `listUserCategories(user.id)` (from `@/lib/db`, already filtered by owner) as `initialCategories`. Inventory and Wishlist pages already do.

| File | Change |
|---|---|
| `app/(app)/purgatory/page.tsx` | Pass `initialCategories` to `PurgatoryClient` |
| `app/(app)/offloaded/page.tsx` | Pass `initialCategories` to `OffloadedClient` |
| `PurgatoryClient.tsx`, `OffloadedClient.tsx` | New required prop `initialCategories: UserCategoryGroup[]`; give it to the hook and to `ItemEditorDrawer` |
| `ItemsClient.tsx` (both components) | Make `initialCategories` required; also give it to `ItemEditorDrawer`, which is missing today |
| `WishlistClient.tsx` | `initialCategories?: unknown` becomes `initialCategories: UserCategoryGroup[]`; destructure it and give it to the hook |
| `ItemEditorDrawer.tsx` | Make `initialCategories` required |
| `ItemForm.tsx` | Delete the effect that fetches categories. Replace the `userCategories` state with `const userCategories = initialCategories;`. Make the prop required: both callers pass it |
| `AccountClient.tsx` | In the effect that syncs `initialCategories`, drop the length check, so an empty list is accepted |

Keep the `CATEGORIES` fallback for an empty list where it is used today. Keep the `GET` route.

`mutateCategories` in `AccountClient` already calls `router.refresh()`, which drops reused pages, so an edit shows on the other pages. Do not change it; test it.

## 2. The palette keeps its item list (GOSMPL-27)

### `lib/db/types.ts` and `lib/db/items.ts`

```ts
/** What the command palette needs to find an owned item. */
export interface SearchItem {
  id: number;
  name: string;
  brand: string;
  category: string;
  currentValue: number | null;
  location: string;
}

export function listSearchItems(ownerId: number): SearchItem[];
```

```sql
SELECT id, name, brand, category, current_value, location,
       CASE WHEN TRIM(COALESCE(brand, '')) = '' THEN description ELSE '' END AS description
FROM items
WHERE owner_id = ? AND status = 'owned'
ORDER BY created_at DESC, id DESC
```

Map each row exactly as `toItem` does, so results do not change:

- `brand`: the trimmed column, or `extractTag(description, "Brand")` when it is blank
- `category`: `normalizeCategory(String(row.category))`
- `currentValue`: `null` stays `null`; never `0`
- `location`: `String(row.location ?? "")`
- Do not return `description`.

Export it through `lib/db.ts` the way the other item functions are.

### `app/api/items/search/route.ts` (new)

`GET` only. Same shape as `app/api/items/route.ts`: `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `apiUser()`, `401 {"error":"Not signed in"}` when signed out, otherwise `{ items: listSearchItems(user.id) }`. It takes no parameters. It wins over `/api/items/[id]` because a fixed path beats a dynamic one.

### `lib/optimistic.ts`

Add to `WriteQueue`. No other change.

```ts
/** Changes whenever something was written, so data read before that can be told apart. */
get dataVersion(): number { return this.version; }
```

### `lib/kept-data.ts` (new, no imports)

```ts
/**
 * One piece of server data kept in memory, with a key that says which state of
 * the server it belongs to.
 */
export class KeptData<T> {
  constructor(
    /** Resolves to null when there is nothing to keep, such as after sign-out. Rejects when offline. */
    private load: () => Promise<T | null>,
    private changed: (data: T | null) => void
  );
  /** True once `refresh` has been called. */
  get used(): boolean;
  /** The kept data, or null when it was loaded under another key. */
  read(key: string): T | null;
  /** Loads again and keeps the answer under `key`. Never rejects. */
  refresh(key: string): Promise<void>;
}
```

Rules for `refresh`:

1. Number each call. When an answer arrives and a later call has started, ignore it.
2. If `load` rejects, keep what is there and do not call `changed`.
3. If `load` resolves to `null`, drop the kept data and call `changed(null)`.
4. Otherwise keep `{ key, data }` and call `changed(data)`.

### `components/CommandPaletteHost.tsx` (new, `"use client"`)

Small, and on every page. It owns the shortcut, the open state and the list. It lives in the app layout, so sign-out unmounts it and the list is gone.

```tsx
export function CommandPaletteHost({ renderedAt }: { renderedAt: number }): JSX.Element;
```

- `renderedAt` changes each time the server renders the layout, which is on a full load and on every `router.refresh()`. Moving between pages does not render it again. So it covers changes that skip the write queue: the item form, the item page, imports and restores.
- `writes = useWrites()`. The key is `` `${renderedAt}:${writes.dataVersion}` ``, read at the moment it is needed (hold `renderedAt` in a ref that an effect updates).
- State: `open: boolean`, `items: SearchItem[]`.
- `KeptData<SearchItem[]>` is created once with `useState(() => new KeptData(load, (data) => setItems(data ?? [])))`.
- `load`: `fetch("/api/items/search")`. `401` gives `null`. Any other failure throws. Otherwise return `data.items`.
- Move here from `CommandPalette`: the Cmd/Ctrl+K toggle, Escape to close, and the `open-command-palette` listener.
- When `open` turns true: `setItems(kept.read(key) ?? [])`, then `void kept.refresh(key)`. Kept items show at once and are refreshed in the background. After a change the key differs, so old names are never shown.
- When `renderedAt` changes (not on first render) and `kept.used` is true: `void kept.refresh(key)`. The list is ready again before the next opening.
- Render `<CommandPalette open={open} onClose={() => setOpen(false)} inventoryItems={items} />` from `components/dialogs.tsx` (section 3).

### `components/CommandPalette.tsx`

```tsx
export function CommandPalette(props: {
  open: boolean;
  onClose: () => void;
  inventoryItems: SearchItem[];
}): JSX.Element | null;
```

- Remove the open state, both window listeners, the fetch, the `inventoryItems` state, the local `InventorySearchItem` type and `openCommandPalette`. Replace `setOpen(false)` with `onClose()`.
- Keep the effect on `open` that clears the query, resets the selection and focuses the input. Use `useLayoutEffect` for it, and for the one in the host that sets the kept items. With `useEffect`, reopening shows the last list for a frame and can wipe the first letters typed.
- Everything else, including the look, stays.

### `components/CommandPaletteTrigger.tsx`

`openCommandPalette` moves here from `CommandPalette.tsx`, unchanged. Otherwise the button would pull the palette back into every page.

### `app/(app)/layout.tsx`

```tsx
/** A new value each time the server renders the layout. */
const renderStamp = () => Date.now();
// …
<CommandPaletteHost key={user.id} renderedAt={renderStamp()} />
```

`key={user.id}` drops the list if another account signs in from another tab. Import types only from `@/lib/db` in client files.

## 3. Rarely used dialogs load after the page (GOSMPL-28)

`next/dynamic` is not used, although the ticket suggests it. It shows its fallback first and React may hold back what follows for up to 300 ms, so dialogs would open more slowly than today. Without a boundary of its own it would swap the whole page for its skeleton. A failed download would also crash the page, because the app has no error screen. The helper below has none of these problems.

### `components/lazyDialog.tsx` (new, `"use client"`)

```tsx
export function lazyDialog<P extends object>(options: {
  load: () => Promise<ComponentType<P>>;
  isOpen: (props: P) => boolean;
  close: (props: P) => void;
}): ComponentType<P>;
```

- Module-level per dialog: the loaded component, and one shared promise so it is downloaded once. If the download fails, forget the promise so the next opening tries again.
- The returned component keeps the loaded component in state, starting from the module-level value. Store it as `setDialog(() => Component)`.
- Not loaded and closed: render `null`, and load when the browser is idle.
- Not loaded and open: load now, then show it. The first press of Cmd/Ctrl+K therefore always works.
- Loaded: render it with the same props at all times, open or closed. This is what the pages do today, so text pasted into the import dialog survives closing it, and opening does not wait.
- Failed while open: call `close(props)` and show the toast `Couldn't open that. Reload the page and try again.` with `useUndoToast()`. Failed while idle: do nothing.
- Ignore an answer that arrives after unmounting.

Idle helper, in the same file:

```ts
/** Runs `run` when the browser has nothing better to do. Returns a cancel function. */
function whenIdle(run: () => void): () => void;
```

Use `requestIdleCallback(run, { timeout: 4000 })` when it exists, otherwise `setTimeout(run, 1500)` (Safari). Read `window.requestIdleCallback` when called, not at import, because a test replaces it.

### `components/dialogs.tsx` (new, `"use client"`)

```tsx
export const CommandPalette = lazyDialog({ load: () => import("@/components/CommandPalette").then((m) => m.CommandPalette), isOpen: (p) => p.open, close: (p) => p.onClose() });
export const ImportModal = lazyDialog({ load: () => import("@/components/ImportModal").then((m) => m.ImportModal), isOpen: (p) => p.isOpen, close: (p) => p.onClose() });
export const ShareWinModal = lazyDialog({ load: () => import("@/components/ShareWinModal").then((m) => m.ShareWinModal), isOpen: (p) => p.isOpen, close: (p) => p.onClose() });
```

Import from `@/components/dialogs` in `CommandPaletteHost.tsx`, `ItemsClient.tsx`, `items/new/ImportButton.tsx` and `account/ShareSection.tsx`. `ShareSection` and `AccountClient` keep `import type { ShareWinStats } from "@/components/ShareWinModal"`. If one module makes a page load wrappers it does not use, that is fine: they are a few bytes.

Not loaded this way:

- `BulkCategoryModal` and the confirm dialogs: about 1 KB each. Next's guide says to import small components normally, because each one adds a request.
- The item editor: it opens on most visits, and it holds what was typed after a failed save.
- `/share`: the share card is the page.

## 4. Snow without a canvas (GOSMPL-29)

The ticket suggests a slower canvas. Measured in the same test (4x slower CPU):

| Design | 1280px | 390px |
|---|---|---|
| Today | 50% | 92% |
| Canvas, 24 frames a second, normal resolution | 24% | 14% |
| Canvas, 12 frames a second, half the flakes | 8% | 5% |
| Moving layers | 0.3% | 0.3% |

So the snow becomes flat layers that the browser's compositor moves. It does not run on the main thread, so it does not compete with scrolling or typing and needs no pausing. Browsers stop it in background tabs.

### `components/Snowfall.tsx`

A server component: remove `"use client"` and all scripts. Three layers, each an SVG whose pattern repeats, falling by exactly one pattern height, inside a wrapper that sways.

```ts
interface SnowLayer {
  /** Size of the repeating tile, in px. The layer falls by `height`. */
  width: number;
  height: number;
  /** Seconds to fall one tile, and to sway one way. */
  fall: number;
  sway: number;
  /** x, y, radius, opacity */
  flakes: [number, number, number, number][];
}
```

| width | height | fall | sway | flakes |
|---|---|---|---|---|
| 420 | 320 | 27 | 11 | `[58,42,1,0.2] [232,188,1.3,0.28] [361,97,1.1,0.24]` |
| 560 | 384 | 20 | 13 | `[77,301,1.6,0.3] [190,66,1.9,0.24] [318,226,1.5,0.36] [431,121,2,0.28] [512,344,1.7,0.32]` |
| 700 | 448 | 17 | 9 | `[49,130,2.2,0.3] [151,379,2.6,0.36] [262,38,2.3,0.42] [367,268,2.8,0.28] [455,412,2.1,0.44] [571,177,2.5,0.34] [655,316,2.4,0.4]` |

Markup:

```tsx
<div aria-hidden="true" data-snow className="pointer-events-none fixed inset-0 -z-10 overflow-hidden text-muted motion-reduce:hidden">
  {/* one per layer; the third has className "snow-sway hidden sm:block" */}
  <div className="snow-sway" style={{ "--snow-sway": "11s" }}>
    <div className="snow-fall" style={{ "--snow-fall": "27s", "--snow-tile": "320px" }}>
      <svg width="100%" height="100%">
        <defs><pattern id="snow-0" width={420} height={320} patternUnits="userSpaceOnUse">{/* circles, fill="currentColor" fillOpacity */}</pattern></defs>
        <rect width="100%" height="100%" fill="url(#snow-0)" />
      </svg>
    </div>
  </div>
</div>
```

Cast the style objects to `CSSProperties`. `text-muted` gives the same colour as today and follows the theme. Phones get two layers, so fewer flakes and less memory.

### `app/globals.css`

Next to the other animation classes:

```css
.snow-sway { position: absolute; inset: 0 -16px; animation: snow-sway var(--snow-sway) ease-in-out infinite alternate; }
.snow-fall { position: absolute; inset: calc(-1 * var(--snow-tile)) 0 0; animation: snow-fall var(--snow-fall) linear infinite; }
@keyframes snow-sway { from { transform: translateX(-14px); } to { transform: translateX(14px); } }
@keyframes snow-fall { from { transform: translateY(0); } to { transform: translateY(var(--snow-tile)); } }
```

Reduced motion hides the snow, as today: the canvas drew nothing then. No on/off setting: at this cost it is not worth one.

### `components/SmoothCaret.tsx`

The drawn caret asks for a frame all the time on devices with a mouse, even when no field has focus. Each of those frames also recalculates the snow, which costs 4–8% and misses the target. So it runs only while a text field has focus:

- `tick` sets `frame = 0` first, and asks for the next frame only when `asField(document.activeElement)` is a field.
- `wake()` asks for a frame if none is waiting. It runs once at the start, for a field focused before the effect, and on `focusin` on `document`. Remove the listener on cleanup.
- Following scrolling, value changes and removed fields works as before, because all of that happens while a field has focus.

## 5. The category chart fits its tile (GOSMPL-30)

### `components/CategoryHierarchyChart.tsx`

The choice of view depends on the space in the tile, not on the screen alone. Below 420px of space, or below the `sm` screen width, show the bar list. Otherwise show the flow chart.

```tsx
<div className="flex min-h-0 flex-1 flex-col [container-type:inline-size]">
  <div className="min-h-0 overflow-y-auto sm:[@container(min-width:420px)]:hidden">{/* CategoryBars */}</div>
  <div className="hidden min-h-0 flex-1 flex-col sm:[@container(min-width:420px)]:flex">{/* CategorySankey */}</div>
</div>
```

So 1024 and 1180px get the list, and 1280px and wider keep the flow chart. If Tailwind does not build the stacked variant, put the two rules in `globals.css` as `.chart-list` and `.chart-flow` with the same conditions.

Flow chart: remove `min-w-[480px]` from the `svg` and `overflow-x-auto` from its parent. It scales down to fit.

Bar list, renamed from `CategoryBarsMobile` to `CategoryBars`:

- Each row button is at least 44px tall: add `min-h-[44px]`.
- Sort rows by the chosen measure, largest first, then by count, as the flow chart does. Do not change the prop array.
- Inside a category, the heading line also gets a link, because the flow chart has one and the list does not: `<Link href={/items?category=…}>View items</Link>`, with `encodeURIComponent`, styled `text-xs font-medium text-accent`.
- `By count` / `By value`, drill-down and subcategory links stay. Each view keeps its own state, as today.
- On `lg` screens the tile has a fixed height, so a long list scrolls up and down inside it. It never scrolls sideways.
- Empty state stays: "No items tracked yet."

## 6. Offload in the editor (GOSMPL-31)

### `components/ItemEditorDrawer.tsx`

New optional prop:

```ts
/** Ask how the item left. Shown for items in Purgatory. */
onOffload?: (item: Item) => void;
```

When `isPurgatory && onOffload`, show a button between Restore and Delete: label `Offload`, icon `IconCheck` 14px, class `btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-clay hover:bg-clay-soft`, `disabled={actionBusy}`, `onClick={closeThen(onOffload)}`. The editor closes, then the offload dialog opens. Unsaved edits are dropped, as with Restore.

### `PurgatoryClient.tsx`

Pass `onOffload={setOffloadingItem}`. The dialog, the request and the error handling are the row's own, so totals and failures behave the same. Offloading from the row has no Undo toast today, so the editor has none either.

### `PurgatoryTable.tsx`

- `actions`: `"hidden [@container(min-width:700px)]:table-cell w-[132px]"`, on the header and the cell.
- `value`: `"w-[96px]"`. It now fits at every width.
- Comment: columns go in this order: Category, Brand, Actions. Everything hidden is still in the editor.
- The item name becomes a button like the one in `ItemsTable` (`type="button"`, `title="Click to edit item"`, `stopPropagation`, then `onOpen(item)`). Today it is a `span`, so with Actions hidden a keyboard user could not reach any action. Clicking the row still opens the editor.

The phone list keeps its three row actions.

## Order of work

1. `lib/db/types.ts`, `lib/db/items.ts`, `lib/db.ts` if needed, `app/api/items/search/route.ts`
2. `lib/optimistic.ts`, `lib/kept-data.ts`
3. `tests/kept-data.test.ts`, `tests/optimistic.test.ts`, `tests/permissions.test.ts`, `tests/money.test.ts`, `scripts/run-tests.mjs`
4. `components/useUserCategories.ts`, the pages and clients in section 1, `ItemForm.tsx`, `AccountClient.tsx`
5. `components/lazyDialog.tsx`, `components/dialogs.tsx`, `components/CommandPaletteHost.tsx`, `CommandPalette.tsx`, `CommandPaletteTrigger.tsx`, `ItemsClient.tsx`, `ImportButton.tsx`, `ShareSection.tsx`, `app/(app)/layout.tsx`
6. `components/Snowfall.tsx`, `app/globals.css`, `components/SmoothCaret.tsx`
7. `components/CategoryHierarchyChart.tsx`
8. `components/ItemEditorDrawer.tsx`, `PurgatoryClient.tsx`, `PurgatoryTable.tsx`
9. `scripts/smoke.mjs`
10. `docs/instant-ui.md`: one line under "Pages are reused for 30 seconds" saying the palette's item list follows the same rule, through `renderedAt` and `dataVersion`.

No other file may change. `lib/kept-data.ts` is not imported by `lib/db/*`, storage, backup or a shipped script, so the Dockerfile stays the same.

## Tests

Unit tests:

| File | Named checks |
|---|---|
| `tests/kept-data.test.ts` (new) | "nothing is kept before the first load"; "kept data is read back under its key"; "a new key hides old data"; "a slow old answer does not replace a newer one"; "a failed load keeps what is there"; "a signed-out answer clears it" |
| `tests/optimistic.test.ts` | "a write changes the data version when it starts and when it ends" |
| `tests/permissions.test.ts`, section 3 | "SHOULD NOT list another account's items in search"; "search leaves out Purgatory and offloaded items"; "search returns only the fields the palette needs" (compare sorted keys) |
| `tests/money.test.ts` | "search keeps an unknown value null and a free one 0" |

New suite: add `tests/kept-data.test.ts` and `lib/kept-data.ts` to the `tsc` list, and `runSuite("kept-data", …)`.

Browser steps in `scripts/smoke.mjs`. Put them after "tables fit every width…" and before the two final steps, in this order. Use fixtures made through the API, and leave the viewport at 1280x900.

| Step | What it proves |
|---|---|
| "no page asks for categories" | Listen for `GET /api/user/categories`. Visit `/items`, `/purgatory`, `/offloaded` and `/wishlist` at 1280px, open and close the editor on the first three, visit `/items/new`. Zero requests |
| "a category renamed in Account shows on Inventory" | Visit Inventory, go to Account by link, rename `smoke-sixth` to `smoke-renamed`, go back by nav link within 30 seconds, open an item: `#drawer-cat` has the option `smoke-renamed` and not `smoke-sixth` |
| "Ctrl+K works on the first press, before anything is preloaded" | New page in the same context with `requestIdleCallback` replaced by a function that does nothing. Load `/items`, wait for network idle, press Control+K once: the dialog shows and its input has focus |
| "a dialog that cannot load says so" | Same setup, but abort requests for `/_next/static/chunks/` after the page has loaded. Press Control+K: the toast shows, no dialog is left open, and a row can still be opened |
| "import and share still open" | `/items/new`: Import opens, pasted text survives closing and reopening. `/account`: "Share win" opens |
| "the palette finds an item, and reopens without the network" | Open, search a fixture, see it. Close. Hold `/api/items/search`. Reopen and search: the item shows while the request is held. No request goes to `/api/items` itself |
| "the palette never shows an old name or a deleted item" | With the list loaded, rename a fixture in the editor and wait for the save. Open and search: the new name shows and the old one does not. Delete another fixture: it is not found. Then rename one through `/items/[id]/edit`, which skips the write queue: same result |
| "the chart fits its tile at every width" | `/` at 320, 390, 768, 1024, 1180, 1280, 1366, 1440 and 1920px. The page does not scroll sideways, and nothing in the "Items by category" section has `scrollWidth > clientWidth + 1` with `overflow-x` of `auto` or `scroll`. Exactly one view is visible: the list below 1280px except at 768px, the flow chart otherwise |
| "each category opens from the list" | At 390px and 1024px: rows are at least 44px tall, tap one, "All categories" shows, "View items" goes to `/items?category=…` |
| "Offload from the editor" | At 1280px and 390px, a staged fixture each: open the editor, Offload, sold for 25, Confirm. The row goes, Offloaded shows $25, and `lifetimeSalesEarnings` in `/api/stats` goes up by 25 |
| "a failed offload from the editor puts the row back" | Hold and fail `POST …/offload` with `holdSaves` |
| "Purgatory without its Actions column" | At 640px Actions is hidden and Value shows. The editor opens from the keyboard: focus the item name, press Enter |
| "the snow is nearly free, and still with reduced motion" | `/account` at 1280px and at 390px, settled, 4x slower CPU over the DevTools protocol, `TaskDuration` under 5% of the time over 2 seconds. Other programs on the machine can only add to the figure, so take up to 5 samples and pass on the first one under 5%. `[data-snow]` has running animations. In a context with `reducedMotion: "reduce"`, `[data-snow]` is not visible and has none |
| "the caret still follows typing, and rests without a field" | On `/items` at 1280px: focus the search field and type. The drawn caret is visible and moves right. Click elsewhere: it hides. Focus the field again: it is back. With no field focused, a counter around `requestAnimationFrame` stays the same for 500 ms |
| "another account never sees the last one's items" | Last. Load the palette list, use Sign out on Account, sign in as a second fixture account, hold `/api/items/search`, open the palette and search a first-account item: nothing. Also `GET /api/items/search` with no cookie answers 401 |

The existing step "tables fit every width, with headers over their values" covers the new Purgatory columns.

## Accepted when

| Criterion | Test |
|---|---|
| None of the four list pages, nor the item form, requests categories | "no page asks for categories" |
| Category edits show on other pages | "a category renamed in Account shows on Inventory" |
| Reopening the palette does not wait for the network | "the palette finds an item, and reopens without the network" |
| A renamed or deleted item is right the next time | "the palette never shows an old name or a deleted item" |
| The list is gone after sign-out and never crosses accounts | "another account never sees the last one's items", permissions suite |
| Cmd/Ctrl+K works on the first press | "Ctrl+K works on the first press, before anything is preloaded" |
| No dialog opens more slowly | Dialogs are already mounted once loaded; "import and share still open" |
| Script sizes before and after are on GOSMPL-28 | Measured by the code-pusher, see below |
| Idle snow under 5%, none with reduced motion | "the snow is nearly free, and still with reduced motion" |
| Nothing on the dashboard scrolls sideways, at 1440, 1024 and 390px too | "the chart fits its tile at every width" |
| Every category opens by touch | "each category opens from the list" |
| Offload from the editor on desktop and phone, totals right | "Offload from the editor" |
| No table scrolls sideways or cuts off a column | "tables fit every width, with headers over their values" |

## Record on the tickets

The code-pusher measures the same pages again after the change, adds an "after" column to the pull request, and comments the before and after sizes on GOSMPL-28 and the snow figures on GOSMPL-29.
