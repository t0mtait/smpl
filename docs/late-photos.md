# Late photo uploads and their tests (GOSMPL-42, GOSMPL-43, GOSMPL-39)

Goal: a photo that finishes uploading late never touches another item's editor, and its failure is always reported. The untested paths of wish photos and the add form get tests.

| Ticket | Result |
|---|---|
| GOSMPL-42 | A late upload, removal or duplicate only affects the item it was started for |
| GOSMPL-43 | Replace, bulk skip and remove, Ctrl/⌘+Enter, "Adding…" and closing during an upload have tests |
| GOSMPL-39 | Its last missing test (replacing a wish's photo) is step 5 below. No code change |

Left out:

- GOSMPL-34 (semantic releases): release tooling, unrelated.
- GOSMPL-22: the owner's.
- GOSMPL-37, 38, 40, 41: finished in pull request #7, now in `master`. The auditor closes them once the deploy succeeded.
- `POST /api/items/[id]/photo` when the item is deleted during the upload: the file becomes an orphan, which the daily cleanup already moves to the trash.

No migration, no SQL change, no new setting, no new package, no API change.

## Behaviour

"Row" means an item or a wish.

### Editors (Inventory, Purgatory, Offloaded, Wishlist)

- Uploading and removing a photo still happen at once. The person may close the editor or open another row meanwhile.
- When the change is done, the list shows it. The editor shows it only if its fields belong to that row.
- When it fails: the message is in the editor if that row is open, else on the page as `“Name”: <reason>`. If the person has left the page, the same text shows as a toast.
- "Working…" and the disabled photo buttons apply to the rows being saved, each until its own save is done, however many there are.
- Duplicate in the item editor works the same way: it closes the editor only if that item is still open, its failure is reported by the same rule, and the action buttons are disabled only for the item being duplicated.
- Messages: "Could not process that image.", "Network error. Try again.", "Photo upload failed.", "Could not remove the photo.", "Failed to duplicate item.", or the server's own. A removal or duplicate without a connection adds " Check your connection." (from `sendJson`).

### Add form (Wishlist)

- While saving, every field is disabled, not only the submit button. "Cancel" stays enabled. Closing and reopening during a save shows the same disabled form with "Adding…".
- If the wish cannot be saved: with the form open, the message is in the form as now. With the form closed, the page (or a toast, after leaving) shows `“Name” was not added: <reason>`. What was typed stays as long as the page is open.
- `“Name” was added without its photo: <reason>` now also shows as a toast after leaving the page.
- A price from a shared link is rounded to cents: `12.999` fills in `13`. A negative or unreadable price, or one that would round to 0 without being 0, leaves the field empty. `0` stays `0`.

## 1. `lib/save-client.ts`

Add. This replaces `app/(app)/wishlist/wish-photo.ts`, which is deleted; the body and messages are the same, with the address as a parameter.

```ts
export type PhotoResult<T> = { item: T } | { error: string };

/** Compress a photo and upload it to `url`. Never throws. */
export async function uploadPhoto<T>(url: string, file: File): Promise<PhotoResult<T>>;
```

It imports `itemPhotoForm` from `./image-compression.ts`. A 2xx answer without `item` (the item was deleted meanwhile) is "Photo upload failed."

## 2. `lib/validation.ts`

```ts
/** A price from a link, as text for a price field: in cents, or "" if it is not a price. */
export function priceFieldText(raw: string | null): string;
```

Trim. Return `""` for null, empty, non-finite and negative input. `rounded = Number(price.toFixed(2))`. Return `""` if `rounded === 0` and `price > 0`, so a tiny price does not become "free". Else `String(rounded)`.

## 3. `components/useOptimisticList.ts`

Return `report` next to `rows`, `write` and `commit`:

```ts
/** Show an error on the page, or as a toast once the person has left it. */
const report: (message: string) => void;
```

It is a `useCallback` using the existing `mounted` ref: `showUndoToast({ message })` when not mounted, else `onError(message)`. `write` uses it too: `if (failed && mounted.current) failed(result.error); else report(result.error);`. That behaves as before.

`components/useItemActions.ts` and `app/(app)/wishlist/useWishlistActions.ts`: take `report` from `useOptimisticList` and return it in place of `report: onError`.

## 4. `components/useBusyIds.ts` (new)

```ts
/** Which rows wait for a save. Several can at once. */
export function useBusyIds(): {
  isBusy: (id: number | null) => boolean;
  /** Marks `id` busy until `job` is done. */
  whileBusy: <R>(id: number, job: () => Promise<R>) => Promise<R>;
};
```

State is a `ReadonlySet<number>`, changed only through functional updates that copy it. `isBusy(null)` is false. Clear the id in a `finally`.

## 5. `components/useEditorPhoto.ts` (new)

```ts
interface PhotoRow { id: number; name: string; photoPath: string | null }

/**
 * Photo changes in an editor. They are saved at once, and the editor may show
 * another row, or none, by the time one is done.
 */
export function useEditorPhoto<T extends PhotoRow>(options: {
  path: "/api/items" | "/api/wishlist";
  /** The row the editor shows now, or null. */
  openId: RefObject<number | null>;
  /** The row the editor's fields belong to. They outlive closing. */
  fieldsFor: RefObject<number | null>;
  merge: (row: T) => void;
  report: (message: string) => void;
  /** Show the saved row's photo in the editor. */
  onPhoto: (row: T) => void;
  onError: (message: string | null) => void;
}): {
  isBusy: (id: number | null) => boolean;
  upload: (row: T, file: File) => Promise<void>;
  remove: (row: T) => Promise<void>;
};
```

Both go through one `change(row, send)`:

1. `onError(null)`, then `await whileBusy(row.id, send)`.
2. On an error: `onError(error)` if `openId.current === row.id`, else ``report(`“${row.name}”: ${error}`)``. Stop.
3. `merge(result.item)`. Then `onPhoto(result.item)` if `fieldsFor.current === row.id`.

Step 3 uses `fieldsFor`, not `openId`: a failed save reopens the editor with the fields it had, so they must hold the new photo even if it arrived while the editor was closed.

- `upload` sends `uploadPhoto<T>(`${path}/${row.id}/photo`, file)`.
- `remove` sends `sendJson("PATCH", `${path}/${row.id}`, { photoPath: null }, "Could not remove the photo.")`, turned into a `PhotoResult`.

## 6. `components/ItemEditorDrawer.tsx`

- Move `openId.current = itemId` out of the load effect into its own effect just before it. Its cleanup sets `openId.current = null`, so an editor that goes away with its page counts as closed:

```ts
useEffect(() => {
  openId.current = itemId;
  return () => {
    openId.current = null;
  };
}, [itemId]);
```

- Use `useEditorPhoto<Item>` with `path: "/api/items"`, `merge: actions.merge`, `report: actions.report`, `onError: setError`, and an `onPhoto` that sets `photoPath` and empties `photoCredit`.
- `photoBusy` becomes `photo.isBusy(itemId)`. `useImagePaste` calls `photo.upload(item, file)` directly, guarded for a null `item`.
- Delete `uploadPhoto`, `removePhoto`, `uploadRef`, `call`, the `photoBusy` state and the `actionBusy` state.
- `duplicate`: a second `useBusyIds()`, with `actionBusy = duplicating.isBusy(itemId)`. Keep the item in a `const source = item`. Send with `sendJson("POST", `/api/items/${source.id}/duplicate`, undefined, "Failed to duplicate item.")`. After it, `stillOpen = openId.current === source.id`:
  - failed: `setError(error)` if `stillOpen`, else ``actions.report(`“${source.name}”: ${error}`)``.
  - saved: `actions.add(data.item)` if there is one, then `onClose()` only if `stillOpen`.

## 7. `app/(app)/wishlist/WishlistEditorSheet.tsx`

The same `openId` effect. Use `useEditorPhoto<WishlistItem>` with `path: "/api/wishlist"`, `onPhoto: (wish) => setPhotoPath(wish.photoPath)` and `onError: setEditError`. Delete `busyId`, `changePhoto`, `uploadPhoto`, `removePhoto` and `uploadRef`.

## 8. Add form

`app/(app)/wishlist/useWishlistAdd.ts`:

- Prefill the price with `priceFieldText(sp.get("price"))`, if not empty. An empty result still leaves the form open as before.
- `formOpen = useRef(false)`, set to `showAddForm` in an effect on `[showAddForm]` whose cleanup sets it to `false`. That covers both Cancel and leaving the page.
- One helper for the two failures before the wish exists: `setAddError(message)` if `formOpen.current`, else ``onError(`“${name}” was not added: ${message}`)``. Then `setAddBusy(false)`.
- Upload with ``uploadPhoto<WishlistItem>(`/api/wishlist/${item.id}/photo`, photo.file)``.

`app/(app)/wishlist/WishlistAddForm.tsx`: wrap everything from `PhotoField` through the notes in `<fieldset disabled={busy} className="min-w-0 space-y-4">`. The error and the buttons stay outside. `min-w-0` is needed because a fieldset is otherwise at least as wide as its content. No visual change while not saving.

## 9. Files

In this order: `lib/save-client.ts`, `lib/validation.ts`, `components/useOptimisticList.ts`, `components/useItemActions.ts`, `app/(app)/wishlist/useWishlistActions.ts`, `components/useBusyIds.ts` (new), `components/useEditorPhoto.ts` (new), `components/ItemEditorDrawer.tsx`, `app/(app)/wishlist/WishlistEditorSheet.tsx`, `app/(app)/wishlist/useWishlistAdd.ts`, `app/(app)/wishlist/WishlistAddForm.tsx`, `app/(app)/wishlist/wish-photo.ts` (delete), `tests/money.test.ts`, `scripts/smoke.mjs`.

No new file in `lib/` or `tests/`, so `scripts/run-tests.mjs` and the Dockerfile stay as they are.

## 10. Tests

### Unit: `tests/money.test.ts`

"a price from a link": `priceFieldText` of `null`, `""`, `"abc"`, `"Infinity"`, `"-5"` and `"0.001"` is `""`; `"0"` → `"0"`; `" 12.5 "` → `"12.5"`; `"12.999"` → `"13"`.

### Smoke: `scripts/smoke.mjs`

New steps go under `// ---- Late photo uploads (docs/late-photos.md) ----`, after "a failed photo upload keeps the wish" and before "storage that is down answers 503". Hold requests with the existing `holdSaves(method, url)`, one per id, e.g. ``new RegExp(`/api/items/${id}/photo$`)``. Add a helper `inTrash(photoPath)` that opens `smpl.db` in `dataDir` read-only and looks the path up in `photo_trash`.

Fixtures: items "Latecomer one" (no photo) and "Latecomer two" (with `picture` and `small`); wishes "Latecomer wish one" (no photo) and "Latecomer wish two" (with both). Search by name; lists are paged.

1. **"a late photo stays out of another item's editor"**
   - Open one, hold its upload, choose `picture`; the button reads "Working…". Close, open two: the preview is two's photo and "Replace photo" is enabled. Release: one's row shows its small photo, and two's preview has not changed.
   - Hold `PATCH` for two and press "Remove". Close, open one: the preview is one's photo and "Remove" is enabled. Release: two's row shows `.photo-empty`, one's preview has not changed, and the API still has one's `photoPath`.
2. **"a late photo failure is reported on the page"**
   - Hold one's upload, close, open two, release with "fail": the page has `“Latecomer one”: Simulated failure.` and the dialog does not. Close and dismiss the error.
   - Hold one's upload again and leave with the editor still open: `nav("Purgatory").dispatchEvent("click")`, wait for the address. Release with "fail": the toast (`role=status`) has the same text. Dismiss it.
3. **"a late duplicate leaves another item's editor open"**: hold `POST …/duplicate` for one and press Duplicate. Close, open two, type "Typed name" in `#drawer-name`; Duplicate is enabled. Release: the row "Latecomer one (Copy)" appears, and the editor is still open with "Typed name". Close without saving.
4. **"late wish photos stay with their wishes"**
   - Hold wish one's upload, choose `picture`, close, open wish two: its own preview, buttons enabled. Release: wish one's row shows a small photo, wish two's preview has not changed.
   - Two at once: hold and start a replacement on both, one after the other. Open wish one: "Working…". Release wish two: its row shows a new path, and wish one still reads "Working…" and is disabled. Release wish one: its preview shows the new path from the API.
5. **"a wish and its photo"** (change): after the photo is added in the editor and before Skip, replace it. Choose `picture` again and wait until the API has another `photoPath`. The preview shows the new photo and the row its small copy. The old photo and its small copy answer 404, and `inTrash(old)` is true. The rest of the step continues with the new path.
6. **"bulk skip and remove keep wish photos for Undo"**: wishes "Bulk wish one" and "Bulk wish two" with `picture` and `small`. For Skip, then for Remove: search "Bulk wish", select both, use the bulk bar and confirm ("Skip selected" / "Remove selected"). Both rows go, both small photos answer 404 and both paths are in the trash. Undo: the API lists both names with the same paths as before, `isSmall` passes for both, and neither is in the trash. Wait for that before the next round, then load the page again.
7. **"the add form waits for its save"**
   - At 1440, 1024 and 390px the open form does not scroll the page sideways.
   - At 1280px: fill in the name "Patient wish", hold `POST /api/wishlist`, press Control+Enter in `#add-notes`. The button reads "Adding…" and is disabled; `#add-name` and `#add-notes` are disabled. Cancel, open again: still "Adding…", with the name in a disabled field. Release: the form closes, and the API has exactly one "Patient wish".
   - Open the form again: the name is empty and enabled. "Meta wish" with Meta+Enter saves too.
8. **"a failed add is always reported"**
   - Hold the save of "Doomed wish", release with "fail": the form's alert says "Simulated failure.", the fields are enabled and the name is still there.
   - Save again, held, then Cancel and release with "fail": the page says `“Doomed wish” was not added: Simulated failure.` Open the form: the name is still there. Dismiss the error and clear the name.
   - "Left wish" with a photo: hold `POST …/photo`, save, wait until the API lists the wish, go to Inventory, release with "fail": the toast says `“Left wish” was added without its photo: Simulated failure.`
9. **"a duplicate survives an unreadable small copy"**: item "Unreadable copy" with `picture` and `small`. Replace `uploads/<photoPath>.thumb.jpg` in `dataDir` with a directory of that name, then duplicate through the API. The copy has its own photo, whose name has no `-t.`, and it answers 200. `main.log()` has "[photos] Could not copy a small copy". Remove the directory again.
10. **"a shared link opens the add form filled in"** (change): also open `/wishlist?add=1&name=Round%20kettle&price=12.999`. The field shows `13`, and the saved price is `13`.

All other steps must pass unchanged. For steps 1 to 4, check once that they fail against the old code where the old code was wrong (1, 2, 3, and the second half of 4), and say so in the report.

## 11. Open items from `audit.md`

| Finding | Task |
|---|---|
| GOSMPL-42: late upload or removal in `ItemEditorDrawer` | Sections 5 and 6, smoke 1 and 2 |
| GOSMPL-39: "replaced" has no test | Smoke 5 |
| Low: a shared price of `12.999` or below 0 cannot be saved | Sections 2 and 8, unit test, smoke 10 |
| Nit: `busyId` holds one wish | Section 4, smoke 4 |
| Nit: text typed during "Adding…" is cleared | Section 8 (`fieldset`), smoke 7 |
| Nit: a failure after leaving the page is lost | Sections 3 and 8, smoke 2 and 8 |
| Missed test: bulk skip and remove | Smoke 6 |
| Missed test: Ctrl/⌘+Enter, "Adding…" | Smoke 7 |
| Missed test: closing or switching the wish editor during an upload | Smoke 4 |
| Missed test: `console.warn` in the duplicate route | Smoke 9 |

## 12. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| 1 | A late upload or removal never changes another item's editor or photo | Smoke 1 |
| 2 | The same for wishes, also with two uploads at once | Smoke 4 |
| 3 | A late failure is reported with its name: on the page, or as a toast after leaving | Smoke 2, 8 |
| 4 | A late duplicate does not close another item's editor | Smoke 3 |
| 5 | A wish's photo can be replaced, and the old one goes to the trash | Smoke 5 |
| 6 | Bulk skip and remove trash photos, and Undo brings them back | Smoke 6 |
| 7 | Ctrl/⌘+Enter saves once; the form is disabled while it does | Smoke 7 |
| 8 | The add form fits at 1440, 1024 and 390px | Smoke 7 |
| 9 | A failed add keeps what was typed | Smoke 8 |
| 10 | Shared prices are whole cents; `0` stays `0`, no price stays `null` | `money`, smoke 10 |
| 11 | A duplicate works without its small copy | Smoke 9 |
| 12 | Nothing else changes | All existing steps and suites |

## 13. Before the pull request

`npm run lint` (no new warnings in the files above), `npm run smoke`, `npm run check`, `docker build -t smpl-check .`. Say so if one cannot run.
