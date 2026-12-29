# Automatic White Background Removal (GOSMPL-91)

Left out: `GOSMPL-32`, `GOSMPL-33` (awaiting user decision), `GOSMPL-22` (`{owner}`), `GOSMPL-82..90` (already merged to `master` in PR #17; auditor closes them). Production backfill execution for `mail@tomjt.com` touches live DB/R2 and is left to the user via the shipped CLI script after merge.

Smoke areas: `scripts/smoke.mjs` on `origin/master` has no `AREAS` split; run `npm run smoke`. No new npm dependencies (`sharp` 0.35.6 is already installed via `next`). No DB migration; all API response shapes (`{ item, photoPath, bytes }`, `/api/photos/[name]`, `/api/photos/[name]/thumb`) stay intact for web and iOS.

## 1. GOSMPL-91 — White-background removal + transparent WebP thumbnails + backfill script

### `lib/photo-names.ts`
- Keep `-t.` -> `.thumb.jpg` unchanged (pinned by `tests/photo-names.test.ts`, `tests/storage-r2.test.ts`, `tests/wishlist-photos.test.ts`, `tests/restore-drill.test.mjs`).
- Extend `itemPhotoName(ownerId: number, subject: PhotoSubject, ext: string, hasThumb: boolean | "webp", now = Date.now()): string`: `hasThumb === "webp"` appends `"-tw"`, `true` appends `"-t"`, `false` appends `""`.
- `thumbName(photoPath)`: match `/^u\d+-item-w?\d+-\d+-t\.[a-z0-9]+$/` -> `${photoPath}.thumb.jpg`; match `/^u\d+-item-w?\d+-\d+-tw\.[a-z0-9]+$/` -> `${photoPath}.thumb.webp`; else `null`.
- `photoOf(name)`: strip one trailing `.thumb.jpg` or `.thumb.webp`. (`PHOTO_KEY` already matches `.thumb.webp`; `listPhotoSrc` already routes through `thumbName`.)

### `lib/storage.ts`, `app/api/photos/[name]/thumb/route.ts`, `app/api/items/[id]/duplicate/route.ts`
- `ItemPhoto`: add optional `thumbContentType?: "image/jpeg" | "image/webp"` (default `"image/jpeg"`).
- `saveItemPhoto`: when `thumb` is present, pass `thumbContentType === "image/webp" ? "webp" : true` to `itemPhotoName`, and save `thumbName(saved)!` with `contentType: thumbContentType ?? "image/jpeg"`.
- `app/api/photos/[name]/thumb/route.ts`: return `thumb.endsWith(".thumb.webp") ? "image/webp" : "image/jpeg"` for `small`.
- `app/api/items/[id]/duplicate/route.ts`: pass `thumbContentType: thumbKey?.endsWith(".thumb.webp") ? "image/webp" : "image/jpeg"` to `saveItemPhoto`.

### `lib/background-removal.ts` (new, server-only, imports `sharp` and `THUMB_SIZE` from `./photo-names.ts`)
- Export:
  ```ts
  export type BackgroundRemovalReason = "removed" | "already_transparent" | "not_white_background" | "animated" | "too_small" | "all_white" | "unsupported";
  export interface BackgroundRemovalResult { changed: boolean; reason: BackgroundRemovalReason; buffer: Buffer; ext: string; contentType: string; thumb: Buffer | null; }
  export async function removeWhiteBackground(input: Buffer | Uint8Array, origExt: string, origContentType: string): Promise<BackgroundRemovalResult>;
  ```
- Pipeline (wrap in `try/catch`; any error returns `{ changed: false, reason: "unsupported", buffer: Buffer.from(input), ext: origExt, contentType: origContentType, thumb: null }`):
  1. `sharp(input).metadata()`: if `!width || !height` -> `unsupported`; if `(pages ?? 1) > 1` -> `animated`; if `width < 16 || height < 16` -> `too_small`.
  2. Decode: `sharp(input).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })`.
  3. Idempotency: if `meta.hasAlpha` and fraction of pixels with `a < 250` is `>= 0.02` -> return original with `already_transparent`.
  4. `isNearWhite(r,g,b,a)`: `a >= 250 && Math.min(r,g,b) >= 238 && Math.max(r,g,b) - Math.min(r,g,b) <= 15`.
  5. Border gate: check 4 corners (`>= 3` near-white), full perimeter near-white ratio `>= 0.70`, and `>= 3` of the 4 edges with near-white ratio `>= 0.50`; else return original with `not_white_background`.
  6. 4-connected BFS using `Int32Array(w * h)` queue + `Uint8Array(w * h)` `bgMask`, seeded from all near-white border pixels, expanding only into `isNearWhite` pixels (interior white inside closed subjects is untouched). If `bgRatio < 0.05` -> `not_white_background`; if `bgRatio > 0.98` -> `all_white`.
  7. Set `alpha = 0` for `bgMask === 1`. For foreground pixels adjacent (4-connected) to `bgMask === 1` where `mn = min(r,g,b) >= 220 && max(r,g,b) - mn <= 20`: set `alpha = clamp(round(((255 - mn) / 40) * 255), 0, 255)` and un-premultiply RGB against white when `alpha > 0`: `c' = clamp(round((c - 255 * (1 - a)) / a), 0, 255)` where `a = alpha / 255`.
  8. Encode cutout `buffer` as WebP (`quality: 82, alphaQuality: 90`) and `thumb` as `THUMB_SIZE x THUMB_SIZE` (`fit: "contain"`, transparent background `{ r: 0, g: 0, b: 0, alpha: 0 }`) WebP (`quality: 80, alphaQuality: 90`). Return `{ changed: true, reason: "removed", buffer, ext: "webp", contentType: "image/webp", thumb }`.

### Upload routes: `app/api/items/[id]/photo/route.ts`, `app/api/wishlist/[id]/photo/route.ts`, `app/api/items/[id]/auto-photo/route.ts`
- After reading/downloading the image, call `removeWhiteBackground(buffer, ext, contentType)`.
- When `changed` is true: save via `saveItemPhoto` using `ext: "webp"`, `buffer: processed.buffer`, `contentType: "image/webp"`, `thumb: processed.thumb`, `thumbContentType: "image/webp"`. Otherwise keep existing behavior unchanged (existing client `thumb` and `ext`).
- `bytes` in the JSON response reports the final saved `buffer.length`.

### Backfill script: `scripts/remove-white-backgrounds.mjs` (new) + `Dockerfile`
- Export `backfillUserItemPhotos(email, { apply = false, log = console.log } = {})`:
  - Find user via `getUserByEmail(email)` (throw if not found). Query items via `listItems(user.id)` (owner-filtered `WHERE owner_id = ?`), keeping items with non-empty `photoPath`.
  - For each item (ordered by `id`): read `getFile(path.basename(item.photoPath))` (if missing, increment `skipped.missing`); run `removeWhiteBackground`; if `!res.changed`, increment `skipped[res.reason]`; else increment `processed` and, when `apply`, call `saveItemPhoto` (transparent WebP + WebP thumb), `setItemPhotoFile(user.id, item.id, newFilename)`, and `trashPhoto(oldPhotoPath, user.id)`, incrementing `updated`. Catch per-item errors, log, increment `errors`, continue.
  - Return `{ userId: user.id, email: user.email, total, processed, updated, skipped, errors }`.
- CLI (`--email <addr>` required, `--apply` optional, default dry-run): prints per-item actions and summary; exits `1` on bad args, missing user, or `errors > 0`.
- `Dockerfile`: add `COPY --from=builder --chown=node:node` for `lib/background-removal.ts` and `scripts/remove-white-backgrounds.mjs`. Confirm `sharp` loads in the built Docker image (`docker run --rm smpl-check node -e 'import("sharp").then(m => { if (typeof m.default !== "function") process.exit(1); })'`).

## 2. Open `audit.md` findings
- `lib/domain.ts`, `lib/stats.ts`, `components/PossessionsOverTimeChart.tsx`: move `QuarterlySegmentTone` and `quarterlySegmentTone` into `lib/domain.ts`, re-export both from `lib/stats.ts`, and import `quarterlySegmentTone` / `QuarterlySegmentTone` from `@/lib/domain` in `components/PossessionsOverTimeChart.tsx` (remove duplicate `segmentTone`).
- `ios/Smpl/Views/ProfileView.swift`: in `emailPasswordSheet` Cancel button, clear `emailPassword = ""` before setting `showEmailPasswordSheet = false`.

## Files (in order)
1. `lib/photo-names.ts`, `lib/storage.ts`, `app/api/photos/[name]/thumb/route.ts`, `app/api/items/[id]/duplicate/route.ts`
2. `lib/background-removal.ts` (new)
3. `app/api/items/[id]/photo/route.ts`, `app/api/wishlist/[id]/photo/route.ts`, `app/api/items/[id]/auto-photo/route.ts`
4. `scripts/remove-white-backgrounds.mjs` (new), `Dockerfile`
5. `lib/domain.ts`, `lib/stats.ts`, `components/PossessionsOverTimeChart.tsx`, `ios/Smpl/Views/ProfileView.swift`
6. `scripts/run-tests.mjs`, `tests/photo-names.test.ts`, `tests/stats.test.ts`, `tests/background-removal.test.ts` (new), `tests/background-removal-script.test.mjs` (new), `scripts/smoke.mjs`

## Tests (every criterion covered)
- `tests/photo-names.test.ts`: `-tw.` / `.thumb.webp` naming, `thumbName`, `photoOf`, `PHOTO_KEY`, `listPhotoSrc` (while existing `.thumb.jpg` assertions remain unchanged).
- `tests/background-removal.test.ts` (add `lib/background-removal.ts` and test to `tsc` + `runSuite("background-removal", ...)` in `scripts/run-tests.mjs`):
  - White (`#FFFFFF`) and off-white (`#F5F5F5`) JPEG/PNG backgrounds removed -> `changed: true`, WebP output with `alpha === 0` corners, opaque subject center, 96×96 transparent WebP thumb.
  - Interior white inside a closed dark ring is preserved (`alpha === 255`).
  - Colored scene and top-white-sky-only photo stay unchanged (`reason: "not_white_background"`).
  - Already-transparent image (including re-running on removed output) stays unchanged (`reason: "already_transparent"`).
  - All-white image stays unchanged (`reason: "all_white"`).
  - Corrupt bytes return `reason: "unsupported"` without throwing.
- `tests/background-removal-script.test.mjs` (add `runSuite("background-removal-script", ...)` in `scripts/run-tests.mjs`):
  - `backfillUserItemPhotos` dry-run leaves DB/files unchanged; `--apply` updates only target user's white-background item photo to `-tw.webp` + `.thumb.webp`, leaves non-white photo untouched, trashes replaced file, never touches another user's items, and is idempotent on second run.
- `tests/stats.test.ts`: verify `quarterlySegmentTone` imported from `lib/domain.ts` matches `lib/stats.ts` re-export.
- `scripts/smoke.mjs`: named step `"a white-background item photo gets its background removed on upload"` uploads a 400×400 white-background JPEG with a centered colored subject to `/api/items/${id}/photo`, verifies `-tw.webp` `photoPath`, `image/webp` response on `/api/photos/${photoPath}` and `/api/photos/${photoPath}/thumb`, transparent corners and opaque center.
