# Small photos in lists (GOSMPL-26, GOSMPL-20, GOSMPL-35, GOSMPL-36)

Goal: lists download small photos instead of the originals, and the checks missing from the last two slices exist.

| Ticket | Result |
|---|---|
| GOSMPL-26 | A new photo gets a 96px copy, and lists load that copy |
| GOSMPL-20 | Return on Offloaded lines up with its values. Text edges and header dividers are tested, also in WebKit |
| GOSMPL-35 | The palette step fails if an old name could show |
| GOSMPL-36 | The paths left untested by `docs/lighter-pages.md` have steps |

GOSMPL-20, 35 and 36 are tests, apart from one column width. They are here because `audit.md` carries them over.

Left out:

- GOSMPL-34 (semantic releases): release tooling, unrelated to this slice.
- GOSMPL-22: the owner's.
- GOSMPL-25, 27, 28, 29, 30, 31: finished in pull request #5, now in `master`. The auditor closes them.

No migration, no new setting, no new package. `GET /api/photos/[name]` and every response field the iPhone app reads stay as they are.

## How a small photo is found

The photo's own name says whether it has a small copy, so there is no new column and lists need no extra request.

| | Name |
|---|---|
| Photo without a small copy (every photo today) | `u1-item-5-1735400000000.webp` |
| Photo with a small copy | `u1-item-5-1735400000000-t.webp` |
| Its small copy | `u1-item-5-1735400000000-t.webp.thumb.jpg` |

`items.photo_path` holds the photo's name only. The small copy has no row anywhere: it is kept, trashed, copied to the backup bucket and deleted with its photo. Undo, the 30-day trash and an older database therefore keep working without knowing about it. Its name matches `PHOTO_KEY`, so the restore scripts already copy it.

Losing a small copy loses nothing: the app shows the original.

## 1. Names: `lib/photo-names.ts` (new, no imports)

```ts
/**
 * Names of item photos and of the small copies that lists show. No imports:
 * the browser, the server and the shipped scripts all use it.
 */
export const THUMB_SIZE = 96;
export const THUMB_MAX_BYTES = 20 * 1024;

/** The name for a new photo. The owner's id comes first, so accounts never collide. */
export function itemPhotoName(ownerId: number, itemId: number, ext: string, hasThumb: boolean, now?: number): string;

/** The name of a photo's small copy, or null when it has none. */
export function thumbName(photoPath: string): string | null;

/** The photo a stored file belongs to: itself, unless it is a small copy. */
export function photoOf(name: string): string;

/** Where a list gets an item's photo: the small copy if there is one. */
export function listPhotoSrc(photoPath: string | null | undefined): string | null;

/** A JPEG of an acceptable size. The browser that made it is not trusted. */
export function isThumb(bytes: Uint8Array): boolean;
```

- `itemPhotoName` returns `` `u${ownerId}-item-${itemId}-${now}${hasThumb ? "-t" : ""}.${ext}` ``; `now` defaults to `Date.now()`.
- `thumbName` returns `` `${photoPath}.thumb.jpg` `` when `photoPath` matches `/^u\d+-item-\d+-\d+-t\.[a-z0-9]+$/`, else `null`. So the name of a small copy, an avatar and a path with a slash all give `null`.
- `photoOf` removes one trailing `.thumb.jpg`. Any other name comes back unchanged.
- `listPhotoSrc` returns `null` for an empty value, `` `/api/photos/${photoPath}/thumb` `` when `thumbName(photoPath)` is not null, else `` `/api/photos/${photoPath}` ``.
- `isThumb` is true when the length is from 4 to `THUMB_MAX_BYTES` and the first three bytes are `FF D8 FF`.

Add it to the `tsc` list in `scripts/run-tests.mjs`. `lib/storage.ts` imports it, so add to the Dockerfile, next to the `bucket-config.ts` line:

```dockerfile
COPY --from=builder --chown=node:node /app/lib/photo-names.ts ./lib/photo-names.ts
```

## 2. Storage: `lib/storage.ts`

New function. Both routes that write item photos the user added go through it.

```ts
export interface ItemPhoto {
  ownerId: number;
  itemId: number;
  ext: string;
  buffer: Buffer | Uint8Array;
  contentType: string;
  /** The small copy, already checked. */
  thumb: Buffer | Uint8Array | null;
}

/** Saves a photo and its small copy. Returns the photo's name. */
export async function saveItemPhoto(photo: ItemPhoto): Promise<string>;
```

1. Take `now = Date.now()` once.
2. With a `thumb`: `saved = itemPhotoName(ownerId, itemId, ext, true, now)`, then `saveFile({ filename: thumbName(saved)!, buffer: thumb, contentType: "image/jpeg" })`. If that throws, log `[storage] Failed to save a small photo:` with `console.warn` and go on as if there were no `thumb`.
3. `saveFile` the photo under `saved`, or under the name without `-t`. An error here is thrown, as today.
4. Return that name.

The small copy goes first, so a name with `-t` is only used once the copy exists.

Changes to existing functions:

- `deleteFile(filename)`: after its own work, `const thumb = thumbName(key); if (thumb && !(await deleteFile(thumb))) ok = false;`. It still never throws. This covers the trash, account deletion and automatic photos.
- `runPhotoBackupSync`: `wanted` checks `photoOf(key)` instead of `key`, in both calls. Everything else there keeps using `key`.
- `cleanupOrphanedPhotos`: both `found.add(...)` calls add `photoOf(...)`. A small copy then counts as its photo, and a lone one is trashed under the photo's name, which deletes it after 30 days. Say so in the comment.

`saveFile`, `getFile`, `trashPhoto` and `purgeExpiredPhotos` do not change.

## 3. Routes

### `app/api/items/[id]/photo/route.ts`

- Read an optional second form field, `thumb`. Use it only when it is a `File`, its `size` is at most `THUMB_MAX_BYTES`, and `isThumb(bytes)` is true. Anything else is ignored without an error: `thumb = null`.
- Replace the name and `saveFile` lines with `saveItemPhoto`.
- All checks on `photo`, the status codes and the response `{ item, photoPath, bytes }` stay the same. `bytes` stays the photo's size.

An upload without `thumb` (iPhone app, a tab opened before the deploy) works as today.

### `app/api/items/[id]/duplicate/route.ts`

Inside the existing `try`, after the photo was read:

- `const thumbKey = thumbName(source)`, where `source = path.basename(original.photoPath)`.
- `const thumb = thumbKey ? await getFile(thumbKey).catch(() => null) : null`.
- `const filename = await saveItemPhoto({ ownerId: user.id, itemId: item.id, ext, buffer: file.buffer, contentType: file.contentType || "application/octet-stream", thumb: thumb?.buffer ?? null })`.
- Then `setItemPhotoFile` as today.

### `app/api/photos/[name]/thumb/route.ts` (new)

`GET` only, `runtime = "nodejs"`, `dynamic = "force-dynamic"`. `[name]` is the photo's name, not the small copy's.

| Case | Answer |
|---|---|
| Signed out | `401 {"error":"Not signed in"}` |
| `safe = path.basename(name)` starts with another account's `u<id>-` | `404 {"error":"Not found"}` |
| `thumbName(safe)` is null | `404` |
| `getItemByPhotoPath(user.id, safe)` is null (already filters by `owner_id`) | `404` |
| Small copy found | `200`, `Content-Type: image/jpeg`, `Cache-Control: private, max-age=31536000, immutable` |
| Small copy missing or unreadable | The original with its own type (`contentType`, else by extension as in the photo route), `Cache-Control: private, max-age=3600` |
| Original missing too | `404` |
| Original unreadable (`StorageUnavailableError`) | `503 {"error":"Storage unavailable"}`, `Cache-Control: no-store` |

Do not edit `app/api/photos/[name]/route.ts`. Repeating its six-line `MIME` table is fine.

`app/api/items/[id]/auto-photo/route.ts` and `app/api/user/avatar/route.ts` do not change. Automatic photos and avatars have no small copy.

## 4. Making the small copy: `lib/image-compression.ts`

```ts
/** A square JPEG for lists, or null when this browser cannot read the image. */
export async function createThumbnail(file: Blob): Promise<Blob | null>;

/** The upload form for an item photo: the compressed photo and, if possible, its small copy. */
export async function itemPhotoForm(file: File): Promise<FormData>;
```

`createThumbnail`:

1. `null` when `window` or `document` is undefined, or `file.type` is `image/svg+xml`.
2. `URL.createObjectURL(file)`, `new Image()`, set `src`, `await img.decode()`.
3. `side = Math.min(img.naturalWidth, img.naturalHeight)`; `null` when it is 0.
4. A `THUMB_SIZE` square canvas. Fill it white first, because JPEG has no transparency. `imageSmoothingQuality = "high"`. Draw the centred `side` square of the image over the whole canvas.
5. `toBlob("image/jpeg", 0.8)`. `null` when there is no blob or its type is not `image/jpeg`.
6. Any error gives `null`. Revoke the object URL in `finally`.

Measured at this size and quality on images made of random blocks: at most 5.8 KB in Chromium and 6.9 KB in WebKit.

`itemPhotoForm`: `compressImage(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.82 })`, append it as `photo`; `createThumbnail` of the compressed photo, append it as `thumb` with the name `thumb.jpg` when it is not null.

`ItemForm.tsx` and `ItemEditorDrawer.tsx` both use `const fd = await itemPhotoForm(file)` in place of their own `compressImage` and `FormData` lines. Their busy, error and success handling stays as it is. The avatar upload keeps `compressImage`.

## 5. Showing it

`ItemPhoto` in `components/ui.tsx` gets `size?: number`. Its `<img>` gets `width={size}`, `height={size}`, `loading="lazy"` and `decoding="async"`. The classes stay, so nothing changes size on screen. The empty placeholder does not change.

| Where | `src` | `size` |
|---|---|---|
| `ItemNameContent` in `components/ui.tsx` (all tables) | `listPhotoSrc(item.photoPath)` | 28 |
| `ItemsMobileList.tsx`, `PurgatoryMobileList.tsx` | `listPhotoSrc(item.photoPath)` | 36 |
| `OffloadedMobileList.tsx` | `listPhotoSrc(item.photoPath)` | 48 |
| `ItemEditorDrawer.tsx` | the original, as today | 80 |

The item page, the photo viewer and the item form keep the original.

States: no photo shows the placeholder as today. While a photo loads, its box already has its size and background. After an upload in the editor, the list row changes by itself, because the response's item is merged as today.

## 6. The importer: `scripts/import-stuffdb.mjs`

The loop that unlinks `removedPhotos` also unlinks each photo's small copy, when there is one: `thumbName(path.basename(file))` in the same folder, also best effort. Import `thumbName` from `../lib/photo-names.ts` the way the script imports its other `lib` files. `removedPhotos` and the printed count stay photos only.

## 7. Return on Offloaded (GOSMPL-20)

Measured on `master`, sortable right-aligned columns of all four tables, at 640, 768, 1024, 1280 and 1440px, in Chromium and in WebKit: every value ends where its header text ends, except Return. Its header button is 69px wide in a 67px space, so its text ends 0.9px (Chromium) or 2.4px (WebKit) too far right. Header dividers show everywhere in both engines.

In `app/(app)/offloaded/OffloadedTable.tsx`, `COL.return`: `w-[92px]` becomes `w-[100px]`. Nothing else.

## 8. CI

In `.github/workflows/ci.yml`, job `test`:

- `npx playwright install --with-deps chromium webkit`
- the smoke line gets `env: SMOKE_WEBKIT: "1"`

WebKit does not run directly on every developer's system, so without that variable the smoke test prints `  skip headers line up in WebKit (set SMOKE_WEBKIT=1)` and goes on. Document the variable in the header comment of `scripts/smoke.mjs`.

## Open items from `audit.md`

| Item | Task |
|---|---|
| GOSMPL-20 text edges and Safari dividers | Section 7, step 1 below |
| `smoke.mjs` palette step proves too little (medium) | Step 2 |
| `search.held() === 1` can run too early | Step 3 |
| `waitForLoadState("networkidle")` proves nothing | Step 13 |
| Category list: By value, sort, subcategory link, scrolling | Step 5 |
| `lazyDialog`: retry after a failure, Safari timer | Step 4 |
| Route's own 401 not exercised | Step 13 |
| New item's default category | Step 6 |
| Snow at 390px without a 3x screen | Step 7 |
| `ItemForm.tsx:74` is a plain alias (nit) | Delete `const userCategories = initialCategories;` and use `initialCategories` in its place |
| Could not verify: refresh then push in the item form | Step 2 covers it |
| Could not verify: the bundler retries a failed chunk | Step 4 covers it. A prototype against `master` passed |
| Palette shows an old list after a change on another device | No task. It corrects itself at once, and the last spec accepted it |
| Keys typed before the palette's code arrives are lost | No task. First opening only, and nobody has reported it |

If step 4, 5, 6 or 7 fails against correct test code, that is a real bug in shipped code: stop and report it, do not weaken the step.

## Order of work, and the only files to touch

1. `lib/photo-names.ts` (new), `Dockerfile`, `scripts/run-tests.mjs`
2. `lib/storage.ts`
3. `app/api/items/[id]/photo/route.ts`, `app/api/items/[id]/duplicate/route.ts`, `app/api/photos/[name]/thumb/route.ts` (new)
4. `scripts/import-stuffdb.mjs`
5. `lib/image-compression.ts`
6. `components/ui.tsx`, `components/ItemEditorDrawer.tsx`, `app/(app)/items/ItemForm.tsx`, `app/(app)/items/ItemsMobileList.tsx`, `app/(app)/purgatory/PurgatoryMobileList.tsx`, `app/(app)/offloaded/OffloadedMobileList.tsx`, `app/(app)/offloaded/OffloadedTable.tsx`
7. `tests/photo-names.test.ts` (new), `tests/storage-r2.test.ts`, `tests/restore-drill.test.mjs`, `tests/import.test.mjs`
8. `scripts/smoke.mjs`, `.github/workflows/ci.yml`
9. `README.md`, under Backups, after "Deleted photos": "**Small copies** of new photos, used in lists, are kept, copied and deleted with their photo. If one is missing, the app shows the photo itself."

## Tests

### Unit

`tests/photo-names.test.ts` (new; `tsc` entry and `runSuite("photo-names", …)`):

- "a photo with a small copy says so in its name" (both forms of `itemPhotoName` with a fixed `now`)
- "only such a photo has a small copy" (`thumbName` is null for an old name, an avatar, a small copy's own name, `a/u1-item-1-1-t.jpg` and `""`)
- "a small copy leads back to its photo" (`photoOf(thumbName(x)!) === x`; other names unchanged)
- "a small copy's name is a photo key" (`PHOTO_KEY` matches it)
- "lists ask for the small copy, else the photo" (`listPhotoSrc`: null, `""`, old name, new name)
- "only a small JPEG is accepted" (`isThumb`: JPEG start; PNG start; empty; exactly `THUMB_MAX_BYTES`; one byte more)

`tests/storage-r2.test.ts`, a new block before "pruning". Start and end it with empty `objects` and `copies`. Give the fake client two switches: a put that fails for keys ending in `.thumb.jpg`, and a delete that fails for those keys.

- "a photo and its small copy reach both buckets"
- "a small copy that cannot be saved does not fail the upload" (the returned name has no `-t`, and the photo is stored under it)
- "the trash keeps both for 30 days" (still there at 29 days, both gone from both buckets at 31)
- "a small copy that cannot be deleted keeps the trash row" (`errors` is 1; a retry clears it)
- "cleanup leaves the small copy of a photo in use" (`trashed` is 0)
- "cleanup trashes a lone small copy under its photo's name" (and it is gone after the purge)
- "sync copies the small copy of a photo in use"
- "sync does not revive the small copy of a deleted photo"
- "a lost small copy is read from the backup"

`tests/restore-drill.test.mjs`: "small copies are restored with their photos" (`restorePhotos` with a `-t` photo and its small copy in the backup only).

`tests/import.test.mjs`, in the `applyImport` part: write a photo with a `-t` name and its small copy to `UPLOAD_DIR`, give the "Old photo item" that `photoPath`, and check "the old photo and its small copy are removed" and "one photo is counted" (`removedPhotos.length === 1`).

### Browser: `scripts/smoke.mjs`

Fixtures through the API, viewport back to 1280x900 after each step. Use `Promise.all` for independent API calls, and wait for conditions, not for fixed times, so the run stays short.

**Step 1. "headers line up with their values, and are divided"**, right after "tables fit every width…". A function that takes a page, run with the Chromium page and, when `SMOKE_WEBKIT` is `1`, again as "headers line up in WebKit" with a page from `webkit.launch()` and `storageState: await context.storageState()`. For `/items`, `/purgatory`, `/offloaded` and `/wishlist`, at 640, 768, 1024, 1280 and 1440px:

- Text edges, in the page. For each visible header cell with `aria-sort` and computed `text-align: right`, and each body row: the value's end minus the header text's end is at most 1px either way. Check that at least one column was compared.

  ```js
  const textEnd = (cell) => {
    const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let end = -Infinity;
    while (walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      end = Math.max(end, range.getBoundingClientRect().right);
    }
    return end;
  };
  // A year chip or an age ring ends where its own box ends.
  const valueEnd = (cell) =>
    Math.max(
      textEnd(cell),
      ...[...cell.querySelectorAll("*")]
        .filter((el) => el.tagName === "svg" || getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)")
        .map((el) => el.getBoundingClientRect().right)
    );
  ```

- Dividers. Screenshot the header row (`page.screenshot({ clip })`), load the PNG as a `data:` URL into a canvas in the page, and at the left edge of every visible header cell but the first read the 7 pixels from 3 left to 3 right, 4px below the row's top. The largest and smallest red values differ by at least 8 (measured: 17).

**Step 2. "the palette never shows an old name or a deleted item"** (rewrite). For each of the three changes (rename in the editor, delete, rename in the item form):

1. `holdSearch()` **before** making the change, so the list kept in memory is the only one there is.
2. Make the change and wait for its response as today. For the item form, also wait for the new heading.
3. Wait until the search request has been asked for at least once. For the item form do this before opening the palette: it proves the server render reached the palette host.
4. Open the palette, type "Palette", wait for a held request, and check that the old name is absent.
5. Release. Wait for a name that must be there, and check again that the old one is absent.

Open and close the palette once before the first change, so a list is kept. Getting to the item form still goes through the palette, without a page load.

Prove it: make `key` in `components/CommandPaletteHost.tsx` return a constant, run the smoke test, see this step fail, and undo that edit. Report the failure message.

**Step 3. "the palette finds an item, and reopens without the network"**: give `holdSearch()` a third function, `asked(): Promise<void>`, that polls until `held()` is at least 1 (10 seconds at most, then throws). Await it before the `held() === 1` check. Steps 2 and 13 use it too.

**Step 4. "a dialog that cannot load says so"**, extended: after the toast, `unroute` the chunks and press Control+K again: the palette opens. And a new step, **"dialogs load without requestIdleCallback"**: a page where `window.requestIdleCallback = undefined`; wait for the palette's code to arrive by itself (a script response from `/_next/static/chunks/` at least 1 second after the page's load event), then abort further chunk requests and press Control+K: the palette opens.

**Step 5. "the category list sorts by value, links and scrolls"**, after "each category opens from the list". Fixtures: 14 items in 14 new categories `smoke-cat-0` to `smoke-cat-13`, and one item "Smoke gem" in `smoke-rich`, subcategory `smoke-sub`, value 9000000.

- 1024x768, `/`: the list's scroll container (closest ancestor with `overflow-y` `auto` or `scroll`) has `scrollHeight > clientHeight`, the page itself does not scroll, and the last row can be scrolled into view and clicked.
- Count: the first row is not "Smoke-rich", and the counts never go up from row to row. Press Value: the first row is "Smoke-rich", and the amounts never go up. Compare the numbers read from the rows.
- Open "Smoke-rich", then its subcategory row: the URL has `category=smoke-rich` and `subcategory=smoke-sub`, and "Smoke gem" is in the table.

**Step 6. "a new item starts in the first category"**: add the category `aaa-smoke-first` through the API, open `/items/new`: `#category` has the value `aaa-smoke-first`.

**Step 7. "the snow is nearly free…"**: measure in two contexts made with `storageState`: 1280x900 at scale 1, and 390x844 with `deviceScaleFactor: 3`. The 5% limit and the repeated samples stay. Measured in a prototype: under 0.2% at 3x.

**Steps 8 to 12**, after "Purgatory without its Actions column". Make one test photo in the browser: a 2400x1600 canvas of random 40px blocks, as JPEG.

8. **"a new photo is small in lists and full on its own page"**
   - Add "Snapshot 01" through the item form with the photo. On its page the photo's `src` does not end in `/thumb`, and its `naturalWidth` is at least 1000.
   - Add the photo to "Snapshot 02" through the editor. Its row then shows a `src` that ends in `/thumb`, without a reload.
   - Add "Snapshot 03" to "Snapshot 10" through the API, with the same photo and the small copy downloaded from the first.
   - In a fresh context (empty cache) each at 1440, 1024 and 390px: `/items`, search "Snapshot", wait until 10 visible photos have `naturalWidth` 96. Every request to `/api/photos/` ends in `/thumb`, and together they are under 100 KB. Each visible photo has `loading="lazy"`, `decoding="async"`, `width` and `height`. The page does not scroll sideways.
9. **"a photo without a small copy still shows"**: upload through the API without `thumb`, and again with a `thumb` that is not a JPEG. Both return 200, the response has exactly the keys `bytes`, `item`, `photoPath`, and `photoPath` has no `-t.`. The row shows the original from `/api/photos/<name>`.
10. **"a small photo is only served to its owner"**: 200 for the owner; 401 without a cookie; 404 for a second account made with `browser.newContext()` and its own `request`; 404 for a photo without a small copy; 404 for the small copy's own name on `/api/photos/[name]`.
11. **"a missing small photo falls back to the original"**: delete one small copy from `path.join(dataDir, "uploads")`. The request returns 200 and as many bytes as the original.
12. **"a small photo follows its item"**: duplicate an item: the copy has another photo name, and its small photo returns 200. Delete the first item: its small photo returns 404. Undo: it returns 200 again. Remove the photo with `PATCH {"photoPath": null}`: 404, while the duplicate's still returns 200.

**Step 13. "another account never sees the last one's items"**: give the second account its own item "Second kettle" once it is signed in (before opening the palette). Hold, open, search "kettle", `await search.asked()`, check that "Palette kettle" is absent. Release, wait for "Second kettle", check again. Then `GET /api/items/search` with `cookie: smpl_session=invalid` returns 401, besides the check without a cookie.

## Accepted when

| Criterion | Test |
|---|---|
| Ten items with new photos download under 100 KB of images, at 1440, 1024 and 390px | Step 8 |
| The item page shows the full photo | Step 8 |
| Old photos, iPhone uploads and unreadable formats still show | Steps 9 and 11 |
| Only the owner gets a small photo | Step 10 |
| Small copies follow deletion, undo, the trash and backups | Step 12, storage suite, restore suite, import suite |
| `/api/photos/[name]` and the upload response are unchanged | Step 9; the route file has no diff |
| The shipped image has every file it imports | CI job `docker` |
| Header text and values end within 1px, dividers show, in Chromium and WebKit | Step 1, both engines in CI |
| The palette step fails with a constant key | Step 2, shown once by the code-pusher |
| Dialogs retry and load in Safari's way | Step 4 |
| The category list sorts, links and scrolls | Step 5 |
| A new item starts in the first category | Step 6 |
| Idle snow under 5% on a 3x phone | Step 7 |
| The search route rejects an invalid session | Step 13 |
