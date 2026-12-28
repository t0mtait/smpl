/**
 * Names of item photos and of the small copies that lists show. No imports:
 * the browser, the server and the shipped scripts all use it.
 */
export const THUMB_SIZE = 96;
export const THUMB_MAX_BYTES = 20 * 1024;

/** An item's id, or a wish's id with a "w" in front. */
export type PhotoSubject = number | `w${number}`;

const WITH_THUMB = /^u\d+-item-w?\d+-\d+-t\.[a-z0-9]+$/;
const THUMB_SUFFIX = ".thumb.jpg";

/** The name for a new photo. The owner's id comes first, so accounts never collide. */
export function itemPhotoName(ownerId: number, subject: PhotoSubject, ext: string, hasThumb: boolean, now = Date.now()): string {
  return `u${ownerId}-item-${subject}-${now}${hasThumb ? "-t" : ""}.${ext}`;
}

/** The name of a photo's small copy, or null when it has none. */
export function thumbName(photoPath: string): string | null {
  return WITH_THUMB.test(photoPath) ? `${photoPath}${THUMB_SUFFIX}` : null;
}

/** The photo a stored file belongs to: itself, unless it is a small copy. */
export function photoOf(name: string): string {
  return name.endsWith(THUMB_SUFFIX) ? name.slice(0, -THUMB_SUFFIX.length) : name;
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
