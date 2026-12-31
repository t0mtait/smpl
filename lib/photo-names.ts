/**
 * Names of item photos and of the small copies that lists show. No imports:
 * the browser, the server and the shipped scripts all use it.
 */
export const THUMB_SIZE = 96;
export const THUMB_MAX_BYTES = 20 * 1024;

/** An item's id, a wish's id with a "w" in front, or a category icon's random number with a "c". */
export type PhotoSubject = number | `w${number}` | `c${number}`;

const WITH_THUMB = /^u\d+-item-[wc]?\d+-\d+-t\.[a-z0-9]+$/;
const WITH_WEBP_THUMB = /^u\d+-item-[wc]?\d+-\d+-tw\.[a-z0-9]+$/;
const THUMB_SUFFIX = ".thumb.jpg";
const WEBP_THUMB_SUFFIX = ".thumb.webp";

/** The name for a new photo. The owner's id comes first, so accounts never collide. */
export function itemPhotoName(
  ownerId: number,
  subject: PhotoSubject,
  ext: string,
  hasThumb: boolean | "webp",
  now = Date.now()
): string {
  const suffix = hasThumb === "webp" ? "-tw" : hasThumb ? "-t" : "";
  return `u${ownerId}-item-${subject}-${now}${suffix}.${ext}`;
}

/** The name of a photo's small copy, or null when it has none. */
export function thumbName(photoPath: string): string | null {
  if (WITH_THUMB.test(photoPath)) return `${photoPath}${THUMB_SUFFIX}`;
  if (WITH_WEBP_THUMB.test(photoPath)) return `${photoPath}${WEBP_THUMB_SUFFIX}`;
  return null;
}

/** The photo a stored file belongs to: itself, unless it is a small copy. */
export function photoOf(name: string): string {
  if (name.endsWith(THUMB_SUFFIX)) return name.slice(0, -THUMB_SUFFIX.length);
  if (name.endsWith(WEBP_THUMB_SUFFIX)) return name.slice(0, -WEBP_THUMB_SUFFIX.length);
  return name;
}

/** Where a list gets an item's photo: the small copy if there is one. */
export function listPhotoSrc(photoPath: string | null | undefined): string | null {
  if (!photoPath) return null;
  return thumbName(photoPath) ? `/api/photos/${photoPath}/thumb` : `/api/photos/${photoPath}`;
}

/** A JPEG of an acceptable size. The browser that made it is not trusted. */
export function isThumb(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes.length <= THUMB_MAX_BYTES &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}
