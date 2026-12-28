# Wishlist photos and longer lists (GOSMPL-37, GOSMPL-38, GOSMPL-39, GOSMPL-41, GOSMPL-40)

Goal: lists show more rows and larger photos, and a wish can have a photo like an item can.

| Ticket | Result |
|---|---|
| GOSMPL-37 | Every list shows 15 rows a page |
| GOSMPL-38 | The quick-add bar is gone from Wishlist. "Add to wishlist" opens one form |
| GOSMPL-39 | Wishlist rows show a photo, added in the form or the editor |
| GOSMPL-41 | Table photos are 42px instead of 28px from 1280px up |
| GOSMPL-40 | The untested paths of small photos have tests |

Left out:

- GOSMPL-34 (semantic releases): release tooling, unrelated.
- GOSMPL-22: the owner's.
- GOSMPL-32, GOSMPL-33: backlog, unrelated.
- GOSMPL-20, 26, 35, 36: finished in pull request #6, now in `master` and deployed. The auditor closes them.
- Automatic photos for wishes. They would send the names of wishes to Openverse, which nobody agreed to. A wish's photo is always the person's own upload.
- Fetching a picture from the store link. The server would have to open addresses that people type in.

One migration (v11, adds a column). No new setting, no new package. Every route and field the iPhone app reads stays; `/api/wishlist` items gain `photoPath`, which the app ignores.

## Behaviour

### Lists (37, 41)

- Inventory, Purgatory, Offloaded and Wishlist show 15 rows a page, in the table and in the phone list. The footer reads "Showing 1–15 of 16 items". Skeletons show 15 rows.
- From a 1280px window up, the photo box in a table row is 42px (28 + 50%). Below that it stays 28px. Phone lists keep their sizes.
- The 96px small copy is sharp at 42px on a 2x screen, so no new copy size is needed.

### Adding a wish (38)

- The bar with "Quick add…", "Price", "More details" and "Add" is removed, also from the skeleton.
- "Add to wishlist" in the toolbar (or "Add something to wishlist" on an empty list) opens the form as a card under the toolbar. The toolbar button then reads "Close form".
- Field order: Photo, Item name \*, Price, Category, Subcategory, Cooldown, Priority, Store link, Notes. Buttons: "Cancel" and "Save to wishlist".
- Closing the form keeps what was typed. A saved wish clears and closes it.
- An empty price saves `null`, `0` saves `0`.
- Enter in a one-line field and Ctrl/⌘+Enter anywhere save.
- Sharing a page to the installed app (`/wishlist?title&text&url`) and `/wishlist?add=1&name&price&url&notes` still open the form filled in, and the address becomes `/wishlist`.
- While saving, the submit button reads "Adding…" and is disabled. That includes the photo upload.
- If the wish is saved but its photo is not, the wish is listed, the form closes and the page shows: `“Name” was added without its photo: <reason>`.

### Photos on wishes (39)

- A wishlist row starts with its photo: 42px / 28px in the table, 36px in the phone list. Without a photo it shows the same grey placeholder as the other lists.
- The editor starts with the same photo block as the item editor: 80px preview, "Add photo" / "Replace photo", "Paste image", "Remove", "or paste an image". Uploading and removing happen at once and do not wait for "Save changes".
- Skipping or removing a wish moves its photo to the 30-day trash. Undo brings the wish back with its photo.
- Buying a wish gives its photo to the new item.
- Deleting the account deletes wish photos too.
- Only the owner can open a wish's photo.

## 1. Names: `lib/photo-names.ts`

A wish's photo is named like an item's, with a `w` before the id, so a wish and an item with the same id never collide:

| | Name |
|---|---|
| Photo of item 12 | `u1-item-12-1735400000000-t.webp` |
| Photo of wish 12 | `u1-item-w12-1735400000000-t.webp` |

Keeping `-item-` means `PHOTO_KEY`, the backup bucket and the restore scripts already accept it. Do not change `lib/bucket-config.ts`.

```ts
/** An item's id, or a wish's id with a "w" in front. */
export type PhotoSubject = number | `w${number}`;

const WITH_THUMB = /^u\d+-item-w?\d+-\d+-t\.[a-z0-9]+$/;

export function itemPhotoName(ownerId: number, subject: PhotoSubject, ext: string, hasThumb: boolean, now = Date.now()): string;
```

A bought wish keeps its photo's name. Nothing reads the id out of a name, and nothing may start to.

In `lib/storage.ts`, `ItemPhoto.itemId: number` becomes `subject: PhotoSubject`, passed on to `itemPhotoName`. Update the callers: `app/api/items/[id]/photo/route.ts`, `app/api/items/[id]/duplicate/route.ts` and tests.

## 2. Database

### Migration v11 (`lib/db/migrations.ts`)

Same shape as `migrateV10` (BEGIN, work, `PRAGMA user_version = 11;`, COMMIT, ROLLBACK on error), registered as `{ version: 11, run: migrateV11 }`:

```ts
/** Photos on wishlist items. */
ensureColumn(d, "wishlist_items", "photo_path", "photo_path TEXT");
d.exec("CREATE INDEX IF NOT EXISTS idx_wishlist_photo ON wishlist_items(photo_path) WHERE photo_path IS NOT NULL;");
```

Mirror the column in `lib/schema.sql`, in `wishlist_items` after `cooldown_reminded_at`:

```sql
  photo_path  TEXT,
```

Do **not** put the index in `schema.sql`: that file also runs on version 0 databases whose table has no such column yet. `idx_items_photo` is handled the same way.

### Types (`lib/db/types.ts`)

`WishlistItem` gains `photoPath: string | null`. `WishlistInput` does **not** change, so creating a wish cannot set a photo.

### `lib/db/wishlist.ts`

- `toWishlistItem`: `photoPath: (row.photo_path as string) ?? null`.
- `updateWishlistItem(ownerId, id, input: Partial<WishlistInput> & { photoPath?: string | null })`: `undefined` keeps the photo. Add `photo_path = ?` to the existing `UPDATE … WHERE id = ? AND owner_id = ?`.
- `convertWishlistItemToInventory`: pass `photoPath: wish.photoPath` to `createItem`.
- `restoreWishlistItem`: the item parameter gains `photoPath?: string | null`. The client sends it, so it is only believed when this owner's trash holds that photo. Inside the existing transaction:

```sql
SELECT 1 FROM photo_trash WHERE path = ? AND owner_id = ?      -- before the insert; no row means photo_path is NULL
INSERT INTO wishlist_items (…, created_at, photo_path) VALUES (…)
DELETE FROM photo_trash WHERE path = ? AND owner_id = ?        -- only when the photo was taken back
```

  A second restore of the same wish finds no trash row and gets no photo. That is intended.

### `lib/db/items.ts`

Replace `getItemByPhotoPath` and `countItemsByPhotoPath` (delete both) with:

```ts
/** Whether this account has an item or a wish with this photo. */
export function ownsPhoto(ownerId: number, photoPath: string): boolean;
/** Every photo in use, of all accounts: items, wishes and avatars. For storage upkeep only. */
export function listReferencedPhotos(): string[];
```

```sql
-- ownsPhoto
SELECT 1 FROM items WHERE photo_path = ? AND owner_id = ?
UNION ALL SELECT 1 FROM wishlist_items WHERE photo_path = ? AND owner_id = ? LIMIT 1

-- listReferencedPhotos
SELECT photo_path AS p FROM items WHERE photo_path IS NOT NULL
UNION SELECT photo_path FROM wishlist_items WHERE photo_path IS NOT NULL
UNION SELECT avatar_path FROM users WHERE avatar_path IS NOT NULL

-- isPhotoReferenced (existing, any owner)
SELECT 1 FROM items WHERE photo_path = ?
UNION ALL SELECT 1 FROM wishlist_items WHERE photo_path = ?
UNION ALL SELECT 1 FROM users WHERE avatar_path = ? LIMIT 1
```

### `lib/db/users.ts`

In `deleteUserAccount`, the first query also collects wish photos:

```sql
SELECT photo_path FROM items WHERE owner_id = ? AND photo_path IS NOT NULL AND photo_path != ''
UNION SELECT photo_path FROM wishlist_items WHERE owner_id = ? AND photo_path IS NOT NULL AND photo_path != ''
```

## 3. Storage and scripts

- `lib/storage.ts`: `runPhotoBackupSync` and `cleanupOrphanedPhotos` both use `listReferencedPhotos()` instead of their own SQL. **Without this, the daily cleanup would trash every wish photo.** Drop the `getDb` import if nothing else uses it.
- `scripts/restore-drill.mjs`: add `["wishlist_items", "photo_path"]` to the list of tables and columns. Older snapshots without the column are already skipped by the `table_info` check.

Backups and the JSON export carry `photo_path` / `photoPath` without a change. Restoring a JSON export still brings back no photos, as for items.

## 4. API

### Shared upload check: `lib/photo-upload.ts` (new)

Move the checks out of `app/api/items/[id]/photo/route.ts` unchanged: `MAX_BYTES`, `ALLOWED`, the `photo` field, the optional `thumb`, and every message.

```ts
import { isThumb, THUMB_MAX_BYTES } from "./photo-names.ts";

export interface PhotoUpload {
  ext: string;
  buffer: Buffer;
  contentType: string;
  /** The small copy, already checked, or null. */
  thumb: Buffer | null;
}

/** Reads the form fields "photo" and, optionally, "thumb". */
export async function readPhotoUpload(
  req: Request
): Promise<{ ok: true; photo: PhotoUpload } | { ok: false; status: 400 | 413 | 415; error: string }>;
```

It must not import `next/server`, so the test build can load it. Add it to the `tsc` list in `scripts/run-tests.mjs`. No Dockerfile line: only routes import it. The item route uses it and keeps its order (401, 400 id, 404, then the form) and its response `{ item, photoPath, bytes }`. The avatar route stays as it is.

### `POST /api/wishlist/[id]/photo` (new: `app/api/wishlist/[id]/photo/route.ts`)

Same `runtime` and `dynamic` exports as the item route.

1. No session: 401 `Not signed in`. Bad id: 400 `Invalid ID`. `getWishlistItem(user.id, id)` is null: 404 `Not found`.
2. `readPhotoUpload(req)`; on failure answer its status and error.
3. `saveItemPhoto({ ownerId: user.id, subject: `w${id}`, … })`.
4. Read the wish **again** (`previous`), because the upload took time, then `updateWishlistItem(user.id, id, { photoPath: filename })`, with no `await` between the two.
5. If the wish is gone by now: `trashPhoto(filename, user.id)` and 404 `Not found`.
6. If `previous.photoPath` is set, `trashPhoto(previous.photoPath, user.id)`.
7. 200 `{ item, photoPath: filename, bytes }`.

### Changed routes

| Route | Change |
|---|---|
| `PATCH /api/wishlist/[id]` | `body.photoPath === null` removes the photo, then `trashPhoto(existing.photoPath, user.id)` after the update. Any other value is ignored, as for items |
| `DELETE /api/wishlist/[id]` | After the row is gone, `await trashPhoto(removed.item.photoPath, user.id)` before answering, so an Undo finds the trash row |
| `POST /api/wishlist/bulk` (`skip`, `remove`) | The same for every removed wish, after the transaction |
| `POST /api/wishlist/restore` | Pass `photoPath: typeof item.photoPath === "string" ? item.photoPath : null` |
| `GET /api/photos/[name]` and `…/thumb` | `ownsPhoto(user.id, safe)` instead of `getItemByPhotoPath` |
| `DELETE /api/user/account` | `isPhotoReferenced(photoPath)` instead of `countItemsByPhotoPath(photoPath) > 0` |

`convert` (single and bulk) needs no route change and must not trash anything: the photo is now the item's.

### Logged failures (audit nits)

- `app/api/photos/[name]/thumb/route.ts`: when reading the small copy fails, `console.warn("[photos] Could not read a small copy:", err)`, then fall back as now.
- `app/api/items/[id]/duplicate/route.ts`: when reading the small copy fails, `console.warn("[photos] Could not copy a small copy:", err)`, then go on without it.

## 5. UI

### `components/ui.tsx`

- `PAGE_SIZE = 15`. Update both comments; the "what fits on screen at once" reason no longer holds.
- New, used by `ItemNameContent` and `WishlistTable`:

```tsx
/** The small photo in a table row: 28px, and 42px from a 1280px window up. */
export function RowPhoto({ photoPath }: { photoPath?: string | null }) 
```

  The box is today's box in `ItemNameContent` with `xl:h-[42px] xl:w-[42px]` and `xl:[&_svg]:h-6 xl:[&_svg]:w-6` added; inside, `<ItemPhoto src={listPhotoSrc(photoPath)} alt="" size={42} />`. Correct the comment on `ItemNameContent`.

### `components/Skeletons.tsx`

- `RowsBone` table rows: `h-12 xl:h-[51px]`. 51px is the expected height of a real row (42 + 8 padding + 1 border). Measure a real Offloaded row at 1440px and use what you measure.
- `WishlistSkeleton`: remove the row of four bones for the bar.

### `components/PhotoField.tsx` (new, client)

The photo block of `ItemEditorDrawer.tsx`, moved as it is, with its own file input ref:

```tsx
/** The photo block of the editors: preview, add or replace, paste, remove. */
export function PhotoField(props: {
  src: string | null;
  alt: string;
  busy: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  onError: (message: string) => void;
}): JSX.Element
```

"Remove" shows only with a `src`. All buttons are `type="button"` and disabled while `busy`. Page-wide pasting (`useImagePaste`) stays with the callers. `ItemEditorDrawer` uses it with no visible change; its `PhotoCredit` line stays in the drawer.

### Wishlist files

- **`wish-photo.ts`** (new):

```ts
/** Compress and upload a wish's photo. Never throws. */
export async function uploadWishPhoto(id: number, file: File): Promise<{ item: WishlistItem } | { error: string }>;
```

  Uses `itemPhotoForm(file)`. Errors: preparing the image throws → "Could not process that image."; `fetch` throws → "Network error. Try again."; not ok → the server's `error`, else "Photo upload failed.".

- **`WishlistAddForm.tsx`** replaces `WishlistQuickAdd.tsx`, and **`useWishlistAdd.ts`** replaces `useWishlistQuickAdd.ts` (use `git mv`). Rename `WishlistQuickAddDetails` to `WishlistAddDetails`.
  - `WishlistClient` renders `{showAddForm && <WishlistAddForm … />}`, so `expanded` and the collapsible part go.
  - The form is `<form aria-label="Add to wishlist" className="card animate-rise space-y-4 border-line-soft p-5">` with `onKeyDown={handleFormQuickSave}`.
  - Top: `PhotoField` with a preview of the chosen file. Then `#add-name` (label "Item name \*", `required`, `maxLength={200}`) and `#add-price` (label `Price (${currencySymbol})`, `type="number" min="0" step="0.01"`) side by side from `sm`. The other fields keep their ids, labels and markup.
  - Errors show above the buttons, as now with `role="alert"`.
  - The hook holds `photo: File | null` and its object URL, revoked when replaced and on unmount (as `ItemForm.tsx` does).
  - The form calls `useImagePaste(!busy && pasteEnabled, onPhoto)`. `WishlistClient` passes `pasteEnabled={!editingItem && !convertingItem}`, so an image pasted into the editor does not also land in the form.
  - Saving: `POST /api/wishlist` with all fields; on failure show the error and keep everything. With a photo, then `uploadWishPhoto(item.id, photo)`; call `onAdded` once, with the uploaded item or the plain one. If the upload failed also call `onError` with the message above. Then clear all fields and the photo, and close.
  - Signature: `useWishlistAdd(onAdded: (item: WishlistItem) => void, onError: (message: string) => void)`; pass `actions.add` and `actions.report`.

- **`WishlistToolbar.tsx`**: add `aria-expanded={showAddForm}` to the button.

- **`WishlistTable.tsx`**, name cell:

```tsx
<div className="flex items-center gap-2">
  <RowPhoto photoPath={item.photoPath} />
  <div className="min-w-0 flex-1">{/* the name button and the notes, unchanged */}</div>
</div>
```

- **`WishlistMobileList.tsx`**: inside the clickable area, before the text. The area becomes `flex min-w-0 flex-1 cursor-pointer gap-3`, the text goes in a `min-w-0 flex-1` div. The photo is a `<span>`, not another button, as the name and "Edit" already open the editor: `h-9 w-9 shrink-0 overflow-hidden rounded-md border border-line-soft bg-wash` with the same `.photo-empty` and `svg` rules as `ItemsMobileList`, holding `<ItemPhoto src={listPhotoSrc(item.photoPath)} alt="" size={36} />`.

- **`WishlistEditorSheet.tsx`**: `PhotoField` first, with `src` = `/api/photos/${photoPath}` (the full photo, as in the item editor) and `alt={item.name}`.
  - State: `photoPath`, seeded with the other fields; `photoBusy`.
  - `useImagePaste(Boolean(item) && !photoBusy, …)` must run before the `if (!item) return null` line, through a ref as in `ItemEditorDrawer`.
  - Upload: `uploadWishPhoto`, then `actions.merge(item)`. Remove: `sendJson("PATCH", …, { photoPath: null }, "Could not remove the photo.")`, then `actions.merge(data.item)`.
  - Someone may close the sheet or open another wish meanwhile. Set `photoPath` and `editError` only if `openId.current` is still that wish. Otherwise a success only merges, and an error goes to `actions.report(`“${name}”: ${error}`)`.

- **`useWishlistActions.ts`**:
  - Add `merge: (item: WishlistItem) => commit({ kind: "patch", ids: [item.id], patch: item })`.
  - `skip` gives Undo the server's copy: `(data) => [{ item: data.deletedItem ?? item, avoidedId: data.avoidedId ?? null }]`. The row held by the page may be older than the photo.

## 6. Open items from `audit.md`

| Audit item | Task |
|---|---|
| Gap: old and automatic photos have no small copy | None. The owner has not asked for a backfill |
| Nit: failed small-copy reads are swallowed (two places) | Section 4, "Logged failures" |
| Test: "a small photo follows its item" also passes with the original | Smoke 8 |
| Test: an image the browser cannot read | Smoke 6 |
| Test: `photoOf` in the local-disk cleanup | Unit "cleanup on disk…" |
| Test: thumb route's `Cache-Control`, 503 and own 401 | Smoke 7, 8, 9 |
| Test: small photos on Purgatory and Offloaded | Smoke 4 |
| Could not verify: real R2, Safari, a real phone, the iPhone app's use of photo names | None possible here. Do not claim them |

For the auditor, not for this slice: in `ItemEditorDrawer`, an upload that finishes after another item was opened puts its photo in that item's editor. Wishes avoid it (section 5).

## 7. Files, in order

Backend: `lib/photo-names.ts`, `lib/photo-upload.ts` (new), `lib/schema.sql`, `lib/db/migrations.ts`, `lib/db/types.ts`, `lib/db/items.ts`, `lib/db/wishlist.ts`, `lib/db/users.ts`, `lib/storage.ts`, `scripts/restore-drill.mjs`, `app/api/items/[id]/photo/route.ts`, `app/api/items/[id]/duplicate/route.ts`, `app/api/wishlist/[id]/photo/route.ts` (new), `app/api/wishlist/[id]/route.ts`, `app/api/wishlist/bulk/route.ts`, `app/api/wishlist/restore/route.ts`, `app/api/photos/[name]/route.ts`, `app/api/photos/[name]/thumb/route.ts`, `app/api/user/account/route.ts`.

UI: `components/ui.tsx`, `components/Skeletons.tsx`, `components/PhotoField.tsx` (new), `components/ItemEditorDrawer.tsx`, and in `app/(app)/wishlist/`: `wish-photo.ts` (new), `useWishlistActions.ts`, `useWishlistAdd.ts`, `WishlistAddForm.tsx`, `WishlistToolbar.tsx`, `WishlistTable.tsx`, `WishlistMobileList.tsx`, `WishlistEditorSheet.tsx`, `WishlistClient.tsx`. `app/(app)/items/ItemsMobileList.tsx`, `ItemForm.tsx` and the other tables need no change.

Tests: `tests/wishlist-photos.test.ts` (new), `tests/photo-names.test.ts`, `tests/storage-r2.test.ts`, `tests/restore-drill.test.mjs`, `tests/account.test.ts`, `tests/auth.test.ts`, `tests/permissions.test.ts`, `scripts/run-tests.mjs`, `scripts/smoke.mjs`.

Touch nothing else. If another file must change, say so in the report.

## 8. Tests

### Unit

`tests/wishlist-photos.test.ts` (new; a `tsc` entry and a `runSuite("wishlist-photos", …)` line). Local disk, throwaway database, no storage variables set:

- **migration:** from versions 10 and 0, on a database made from `readSchema()` with the `photo_path` line of `wishlist_items` taken out (check that something was removed, and that `items.photo_path` is still there): "from vN: wishes are kept", "from vN: they have no photo", "from vN: the version is the latest". Use one wish priced `0` and one priced `NULL`, and check both prices are unchanged.
- "a new wish has no photo", "a photo can be set and removed", "other edits keep the photo", "another account cannot set it".
- "only the owner owns a wish's photo" (`ownsPhoto`), "an item's photo too".
- "a photo in use by a wish is not trashed" (`trashPhoto`).
- "undo gives the photo back and empties the trash", "a second undo gets no photo", "undo ignores another account's trashed photo" (whose trash row stays), "undo ignores a photo that is not in the trash".
- "buying moves the photo to the item", and it is neither trashed nor lost after `cleanupOrphanedPhotos()` and `purgeExpiredPhotos` 31 days on.
- "cleanup on disk keeps the photo and small copy of a wish and of an item", "a lone small copy is trashed under its photo's name", and both files of an orphan pair are gone after 31 days.
- `readPhotoUpload`: "a photo and its small copy are read"; "a bad small copy is ignored"; no form → 400; no file → 400; empty → 400; over 10 MB → 413; `text/plain` → 415.

Changed suites:

- `photo-names`: "a wish's photo has its own name, and a small copy" (`u1-item-w5-…-t.webp`, matches `PHOTO_KEY`, `thumbName` and `listPhotoSrc` work).
- `storage-r2`: "cleanup and sync keep a wish's photo" (in both buckets; `missing` counts a lost one).
- `restore-drill`: "a wish's photo is checked" on a second fixture with a `wishlist_items` table. The existing fixture, without that table, must still pass.
- `account`: "delete lists the wish photo", and another account's wish photo is not listed.
- `auth`, `permissions`: `getItemByPhotoPath(…) === null` becomes `ownsPhoto(…) === false`.

### Smoke (`scripts/smoke.mjs`)

Change:

1. **"add a wishlist item"**: open `/wishlist`; no "Quick add wishlist item" field, no "More details" button and no `#add-name` exist. Click "Add to wishlist", fill `#add-name` and `#add-price` (300), press Enter, wait for the row and for the form to close.

Add under `// ---- Wishlist photos and longer lists (docs/list-images.md) ----`, after "a small photo follows its item" unless noted. Search for the fixtures by name; lists are paged.

2. **"every list shows 15 rows a page"**: 16 fixtures named "Paged 01"… on each of Inventory, Purgatory, Offloaded and Wishlist. On each page, search "Paged": at 1440 and 1024, 15 `tbody tr` and "Showing 1–15 of 16 items"; "Next" shows 1 row and "16–16 of 16". At 390, 15 visible phone rows. At all three, no sideways scroll.
3. **"a skeleton is as tall as its list"**: at 1440px, hold the page data as in "a slow page shows its skeleton…", go to Offloaded: the skeleton has 15 table rows. Release, then compare: a skeleton row and a real row differ by at most 1px.
4. **"table photos are larger on large screens, on every list"**: an item, a staged item, a sold item and a wish, each uploaded with `picture` and `small`. On each page at 1440, 1024 and 390, in a fresh context: the photo ends in `/thumb`, is 96px wide naturally, and no original is downloaded. The photo's box (`img.parentElement`) is 42px at 1440 and 1280, 28px at 1024. On Wishlist at 390 it is 36px. No sideways scroll.
5. **"a wish and its photo"**: in the form, choose `picture` and save "Photo wish": its row shows a 96px photo. In the editor: the preview is the full photo; "Remove" brings back the placeholder in the row; choosing a file again brings the photo back. Skip: the small photo answers 404. Undo: the row returns and the same path is the small copy again. Buy it: the new item (from `/api/items`) has the same `photoPath`, still answered as the small copy.
6. **"an image the browser cannot read is saved without a small copy"**: in the item editor, choose `{ name: "photo.heic", mimeType: "image/heic", buffer: Buffer.from("not an image") }`. The item's `photoPath` ends in `.heic` without `-t`, and `/api/photos/<name>` returns the same bytes.
7. **"storage that is down answers 503"**: start a second server, last in this section.
   - Its data directory is new and holds only a copy of the database, made with `VACUUM INTO` through `node:sqlite`. It has no uploads.
   - Its environment is the first server's with `R2_ENDPOINT=http://127.0.0.1:<a free port nobody listens on>`, and `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` set to `smoke`. An IP address keeps the bucket out of the host name, so nothing leaves the machine.
   - Signed in (the cookie also works on this port), a small photo and its original both answer 503 with `Cache-Control: no-store`, and the server's log has "[photos] Could not read a small copy".
   - Stop it and delete its directory in a `finally`. Share the start and stop code with the first server.

Change:

8. **"a small photo follows its item"**: a helper `isSmall(url)` asserts 200, `Cache-Control` `private, max-age=31536000, immutable`, and a body equal to `small.buffer`. Use it for the duplicate, after Undo, and for the duplicate after the original's photo is removed. **"a missing small photo falls back to the original"** also asserts `private, max-age=3600`.
9. **"a small photo is only served to its owner"**: with `cookie: smpl_session=invalid` the thumb route answers 401. Then a wish with a photo: for the stranger, its photo and small photo answer 404, and `POST …/photo` and `PATCH` on that wish answer 404. `POST /api/wishlist/restore` by the stranger with that `photoPath` returns a wish with `photoPath: null`. For the owner, `PATCH` with a string `photoPath` changes nothing.
10. **"a shared link opens the add form filled in"** (new, in the new section): open `/wishlist?title=Shared%20kettle&text=For%20tea&url=https%3A%2F%2Fshop.example.com%2Fkettle`. Name, notes and link are filled in and the address is `/wishlist`. Save; the row appears, and the API returns the link, the notes and `price: null`. Then open `/wishlist?add=1&name=Free%20kettle&price=0`, save, and the API returns `price: 0`.
11. **"a failed photo upload keeps the wish"** (new): answer `POST /api/wishlist/<id>/photo` with 500 "Simulated failure."; add a wish with a photo in the form. The row appears, the form closes, and the page shows the message from "Adding a wish".

The existing steps "tables fit every width…" and "headers line up…" cover the larger photos and the Wishlist table; they must pass unchanged, also in WebKit in CI.

## 9. Acceptance criteria

At 1440px, 1024px and 390px where a width matters.

| # | Criterion | Test |
|---|---|---|
| 1 | Every list shows 15 rows a page, with the right counts | Smoke 2 |
| 2 | Skeletons match the longer, taller lists | Smoke 3 |
| 3 | Table photos are 42px at 1440 and 1280, 28px at 1024 | Smoke 4 |
| 4 | Tables still fit from 640 to 1920px, headers over values | "tables fit every width…", "headers line up…" |
| 5 | No quick-add bar; the form adds a wish | Smoke 1 |
| 6 | Shared links and `?add=1` still fill the form; no price stays `null`, `0` stays `0` | Smoke 10 |
| 7 | Wishlist rows show small photos at all three widths | Smoke 4 |
| 8 | A wish's photo can be added in the form and the editor, replaced and removed | Smoke 5 |
| 9 | A failed upload does not lose the wish | Smoke 11 |
| 10 | Skip and Undo keep the photo; buying hands it to the item | Smoke 5, `wishlist-photos` |
| 11 | Cleanup, backup sync, account deletion and the restore drill know wish photos | `wishlist-photos`, `storage-r2`, `account`, `restore-drill` |
| 12 | Another account can neither see, change nor claim a wish's photo | Smoke 9, `wishlist-photos` |
| 13 | v11 keeps every wish, from versions 10 and 0 | `wishlist-photos` |
| 14 | Item uploads answer as before | "a photo without a small copy still shows", `readPhotoUpload` checks |
| 15 | GOSMPL-40: the untested paths are tested | Smoke 4, 6, 7, 8, 9, `wishlist-photos` |

The `console.warn` in the duplicate route has no test: a storage failure there also fails the original first. The auditor reads it in the diff.

## 10. Before the pull request

`npm run lint`, `npm run smoke`, `npm run check`, `docker build -t smpl-check .`, then the import check CI runs on the image. Say so if one cannot run.

For the pull request text: rolling back to the previous version is safe for the database, but that version does not know wish photos, so its daily cleanup would move them to the 30-day trash. Deploying this version again within 30 days saves them, because a photo in use is never purged.
