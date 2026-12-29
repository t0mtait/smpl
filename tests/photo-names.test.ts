/** Names of item photos and their small copies. */
import { PHOTO_KEY } from "../lib/bucket-config.ts";
import { isThumb, itemPhotoName, listPhotoSrc, photoOf, THUMB_MAX_BYTES, thumbName } from "../lib/photo-names.ts";

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}`);
  }
}

const old = itemPhotoName(1, 5, "webp", false, 1735400000000);
const small = itemPhotoName(1, 5, "webp", true, 1735400000000);
const copy = thumbName(small)!;

check(
  "a photo with a small copy says so in its name",
  old === "u1-item-5-1735400000000.webp" && small === "u1-item-5-1735400000000-t.webp"
);
check(
  "only such a photo has a small copy",
  copy === `${small}.thumb.jpg` &&
    [old, "u1-avatar-1-t.jpg", copy, "a/u1-item-1-1-t.jpg", ""].every((name) => thumbName(name) === null)
);
check(
  "a small copy leads back to its photo",
  photoOf(copy) === small && [old, small, "u1-avatar-1.jpg", ""].every((name) => photoOf(name) === name)
);
check("a small copy's name is a photo key", PHOTO_KEY.test(copy));
check(
  "lists ask for the small copy, else the photo",
  listPhotoSrc(null) === null &&
    listPhotoSrc("") === null &&
    listPhotoSrc(old) === `/api/photos/${old}` &&
    listPhotoSrc(small) === `/api/photos/${small}/thumb`
);

const jpeg = (length: number) => {
  const bytes = new Uint8Array(length);
  bytes.set([0xff, 0xd8, 0xff, 0xe0].slice(0, length));
  return bytes;
};
check(
  "only a small JPEG is accepted",
  isThumb(jpeg(4)) &&
    !isThumb(new Uint8Array([0x89, 0x50, 0x4e, 0x47])) &&
    !isThumb(new Uint8Array(0)) &&
    isThumb(jpeg(THUMB_MAX_BYTES)) &&
    !isThumb(jpeg(THUMB_MAX_BYTES + 1))
);

const wish = itemPhotoName(1, "w5", "webp", true, 1735400000000);
check(
  "a wish's photo has its own name, and a small copy",
  wish === "u1-item-w5-1735400000000-t.webp" &&
    PHOTO_KEY.test(wish) &&
    thumbName(wish) === `${wish}.thumb.jpg` &&
    PHOTO_KEY.test(thumbName(wish)!) &&
    listPhotoSrc(wish) === `/api/photos/${wish}/thumb`
);

const webpCutout = itemPhotoName(1, 5, "webp", "webp", 1735400000000);
const webpThumb = thumbName(webpCutout)!;
const wishWebpCutout = itemPhotoName(1, "w5", "webp", "webp", 1735400000000);
check(
  "a transparent webp cutout uses -tw and .thumb.webp",
  webpCutout === "u1-item-5-1735400000000-tw.webp" &&
    webpThumb === `${webpCutout}.thumb.webp` &&
    photoOf(webpThumb) === webpCutout &&
    PHOTO_KEY.test(webpCutout) &&
    PHOTO_KEY.test(webpThumb) &&
    listPhotoSrc(webpCutout) === `/api/photos/${webpCutout}/thumb` &&
    wishWebpCutout === "u1-item-w5-1735400000000-tw.webp" &&
    thumbName(wishWebpCutout) === `${wishWebpCutout}.thumb.webp` &&
    photoOf(thumbName(wishWebpCutout)!) === wishWebpCutout &&
    photoOf(`${webpThumb}.thumb.webp`) === webpThumb
);

console.log(`\nPhoto name tests: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
