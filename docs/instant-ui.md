# Instant pages and edits (GOSMPL-23, GOSMPL-24)

Goal: a tap shows its result within 100 ms on a connection with 150 ms of delay and a 4x slower CPU.

Left out: category fetching (GOSMPL-25), thumbnails (26), command palette data (27), lazy dialogs (28). They touch different code.

## Changes save in the background

- Every client-side change to items or the wishlist goes through `WritesProvider` (`components/WritesProvider.tsx`).
- `WriteQueue` (`lib/optimistic.ts`) runs writes to the same row in order, so the last edit wins and Undo waits for the save it reverses. Different rows save in parallel.
- `useOptimisticList` shows server rows with the unsaved changes applied on top. A failed save drops its change, so the old value returns by itself, and the page shows the error. If the person has left the page, the error is a toast.
- `useItemActions` is the one set of item actions. The rows, the bulk bar and the editor drawer share it.
- A failed save from the editor reopens it with what was typed, unless another item is open.
- Confirmations stay for deletes and bulk moves. Imports, payments, account changes, photo uploads and Duplicate still wait for the server.

## Pages are reused for 30 seconds

- `experimental.staleTimes.dynamic = 30` in `next.config.ts`.
- The command palette keeps its item list under the same rule: it is loaded again after a server render (`renderedAt`) and never shown once a write has changed `dataVersion`.
- `router.refresh()` drops every reused page, so `WriteQueue` calls it once, shortly after the last write finishes. **A client-side write that bypasses the queue must call `router.refresh()` or `useWrites().invalidate()`**, or other pages can show old data for up to 30 seconds.
- Before going to a new page after a write, call `router.refresh()` first and `router.push()` second. The other order can show the old page.
- Server data that arrives while a write is unfinished is ignored, because another refresh always follows.
- Do not call `history.replaceState` with the address the page already has. Next treats it as a page change, and it can cancel the next tap. Purgatory did this on every visit and could leave the app stuck there.
- Changes made on another device can take up to 30 seconds to show after a page change. A reload shows them at once.

## Skeletons

- `loading.tsx` sits beside each page. Dashboard, Inventory and the item page use route groups, so their skeletons do not cover the pages nested below them.
- They live in `components/Skeletons.tsx` and repeat the real layout, so change both together.
- A missing item page now answers 200 with the not-found screen, because the skeleton has already been sent.
- The command palette loads the highlighted result's skeleton ahead of time.
- The tapped nav item is marked active at once, through `NavigationContext`.

## Tests

| Behaviour | Test |
|---|---|
| Changes apply, stack and roll back | `tests/optimistic.test.ts` |
| Same-row order, one refresh after the last write | `tests/optimistic.test.ts` |
| A failed edit, move, bulk move and editor save are undone on screen | `scripts/smoke.mjs` |
| Undo before the save finishes; two quick edits | `scripts/smoke.mjs` |
| A reused page never shows old data | `scripts/smoke.mjs` |
| Skeletons show while the server is slow | `scripts/smoke.mjs` |
| Changing pages right after a change never gets stuck | `scripts/smoke.mjs` |

## Measured

150 ms delay, 4x slower CPU, 28 items. "Shown" is the page or its skeleton.

| | Before | After |
|---|---|---|
| First visit, shown | 180–520 ms | 28–58 ms |
| Return visit, shown | 180–290 ms | 28–55 ms |
| Inline edit | 174–191 ms | 15–25 ms |
| Move to Purgatory | 184–246 ms | 27–81 ms |
