import sharp from "sharp";
import { THUMB_SIZE } from "./photo-names.ts";

export type BackgroundRemovalReason =
  | "removed"
  | "already_transparent"
  | "not_white_background"
  | "animated"
  | "too_small"
  | "all_white"
  | "unsupported";

export interface BackgroundRemovalResult {
  changed: boolean;
  reason: BackgroundRemovalReason;
  buffer: Buffer;
  ext: string;
  contentType: string;
  thumb: Buffer | null;
}

const MAX_DIM = 1600;
const MIN_DIM = 16;

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function isNearWhite(r: number, g: number, b: number, a: number): boolean {
  if (a < 250) return false;
  const mn = Math.min(r, g, b);
  const mx = Math.max(r, g, b);
  return mn >= 238 && mx - mn <= 15;
}

function passesBorderGate(data: Uint8Array, w: number, h: number): boolean {
  const nw = (x: number, y: number): boolean => {
    const o = (y * w + x) * 4;
    return isNearWhite(data[o], data[o + 1], data[o + 2], data[o + 3]);
  };

  const corners =
    (nw(0, 0) ? 1 : 0) +
    (nw(w - 1, 0) ? 1 : 0) +
    (nw(0, h - 1) ? 1 : 0) +
    (nw(w - 1, h - 1) ? 1 : 0);
  if (corners < 3) return false;

  let top = 0;
  let bottom = 0;
  for (let x = 0; x < w; x++) {
    if (nw(x, 0)) top++;
    if (nw(x, h - 1)) bottom++;
  }

  let left = 0;
  let right = 0;
  for (let y = 0; y < h; y++) {
    if (nw(0, y)) left++;
    if (nw(w - 1, y)) right++;
  }

  const edgesPassing =
    (top / w >= 0.5 ? 1 : 0) +
    (bottom / w >= 0.5 ? 1 : 0) +
    (left / h >= 0.5 ? 1 : 0) +
    (right / h >= 0.5 ? 1 : 0);
  if (edgesPassing < 3) return false;

  // Count unique perimeter pixels without double-counting the four corners.
  const cornerNW =
    (nw(0, 0) ? 1 : 0) +
    (nw(w - 1, 0) ? 1 : 0) +
    (nw(0, h - 1) ? 1 : 0) +
    (nw(w - 1, h - 1) ? 1 : 0);
  const perimeterCount = 2 * w + 2 * (h - 2);
  const perimeterNearWhite = top + bottom + left + right - cornerNW;
  return perimeterNearWhite / perimeterCount >= 0.7;
}

/** Below this a neutral pixel is background. Matches `isNearWhite`. */
const WHITE_FLOOR = 238;

/**
 * Turn the soft grey shadow under a subject into transparent black, so it
 * darkens whatever is behind the cutout instead of showing as a pale patch.
 *
 * The shadow is grown from the background below the subject, through neutral
 * pixels that change gradually. A pale subject looks much the same, so nothing
 * is changed when the growth climbs into it.
 */
function softenShadow(data: Uint8Array, w: number, h: number, bgMask: Uint8Array): Uint8Array {
  const shadow = new Uint8Array(w * h);
  let top = h;
  let bottom = -1;
  for (let p = 0; p < w * h; p++) {
    if (bgMask[p] === 1) continue;
    const y = (p - (p % w)) / w;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  const highest = bottom - Math.round((bottom - top) * 0.25);

  const queue: number[] = [];
  const level = (p: number): number => {
    const o = p * 4;
    return Math.min(data[o], data[o + 1], data[o + 2]);
  };
  const grow = (p: number, from: number) => {
    if (bgMask[p] === 1 || shadow[p] === 1) return;
    const o = p * 4;
    const mn = level(p);
    const mx = Math.max(data[o], data[o + 1], data[o + 2]);
    if (mn < 60 || mx - mn > 18) return;
    const step = Math.min(from, WHITE_FLOOR) - mn;
    if (step > 14 || step < -10) return;
    shadow[p] = 1;
    queue.push(p);
  };

  // Background with nothing but background under it.
  for (let x = 0; x < w; x++) {
    for (let y = h - 1; y >= Math.max(1, highest); y--) {
      const p = y * w + x;
      if (bgMask[p] !== 1) break;
      grow(p - w, WHITE_FLOOR);
      if (x > 0) grow(p - 1, WHITE_FLOOR);
      if (x + 1 < w) grow(p + 1, WHITE_FLOOR);
    }
  }

  let climbed = 0;
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head];
    const x = p % w;
    const y = (p - x) / w;
    if (y <= highest) {
      climbed++;
      continue;
    }
    const from = level(p);
    if (x > 0) grow(p - 1, from);
    if (x + 1 < w) grow(p + 1, from);
    grow(p - w, from);
    if (y + 1 < h) grow(p + w, from);
  }
  // A few pixels can slip up the side of a subject; a whole front of them is the subject.
  if (climbed > w * 0.02) return new Uint8Array(w * h);

  for (const p of queue) {
    const o = p * 4;
    const alpha = clampByte(Math.round(((WHITE_FLOOR - level(p)) / WHITE_FLOOR) * 255));
    data[o] = data[o + 1] = data[o + 2] = 0;
    data[o + 3] = alpha;
  }
  return shadow;
}

/**
 * Remove a generic white/off-white background connected to the image border,
 * producing a transparent WebP cutout and a 96x96 transparent WebP thumbnail.
 * Non-white scenes, already-transparent images, animated images, tiny images,
 * all-white frames, and unreadable bytes are returned unchanged.
 */
export async function removeWhiteBackground(
  input: Buffer | Uint8Array,
  origExt: string,
  origContentType: string
): Promise<BackgroundRemovalResult> {
  const orig = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const unchanged = (reason: BackgroundRemovalReason): BackgroundRemovalResult => ({
    changed: false,
    reason,
    buffer: orig,
    ext: origExt,
    contentType: origContentType,
    thumb: null,
  });

  try {
    const meta = await sharp(orig).metadata();
    if (!meta.width || !meta.height) return unchanged("unsupported");
    if ((meta.pages ?? 1) > 1) return unchanged("animated");
    if (meta.width < MIN_DIM || meta.height < MIN_DIM) return unchanged("too_small");

    const { data, info } = await sharp(orig)
      .rotate()
      .resize(MAX_DIM, MAX_DIM, { fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const total = w * h;
    if (w < MIN_DIM || h < MIN_DIM || total === 0) return unchanged("too_small");

    if (meta.hasAlpha) {
      let transparent = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 250) transparent++;
      }
      if (transparent / total >= 0.02) return unchanged("already_transparent");
    }

    if (!passesBorderGate(data, w, h)) return unchanged("not_white_background");

    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const trySeed = (p: number) => {
      if (bgMask[p] !== 0) return;
      const o = p * 4;
      if (isNearWhite(data[o], data[o + 1], data[o + 2], data[o + 3])) {
        bgMask[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      trySeed(x);
      trySeed((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      trySeed(y * w);
      trySeed(y * w + (w - 1));
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) trySeed(p - 1);
      if (x + 1 < w) trySeed(p + 1);
      if (y > 0) trySeed(p - w);
      if (y + 1 < h) trySeed(p + w);
    }

    const bgRatio = tail / total;
    if (bgRatio < 0.05) return unchanged("not_white_background");
    if (bgRatio > 0.98) return unchanged("all_white");

    const shadow = softenShadow(data, w, h, bgMask);

    for (let p = 0; p < total; p++) {
      if (shadow[p] === 1) continue;
      const o = p * 4;
      if (bgMask[p] === 1) {
        data[o + 3] = 0;
        continue;
      }
      const x = p % w;
      const y = (p - x) / w;
      const adjacent =
        (x > 0 && bgMask[p - 1] === 1) ||
        (x + 1 < w && bgMask[p + 1] === 1) ||
        (y > 0 && bgMask[p - w] === 1) ||
        (y + 1 < h && bgMask[p + w] === 1);
      if (!adjacent) continue;

      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const mn = Math.min(r, g, b);
      const mx = Math.max(r, g, b);
      if (mn >= 220 && mx - mn <= 20) {
        const alpha = clampByte(Math.round(((255 - mn) / 40) * 255));
        data[o + 3] = alpha;
        if (alpha > 0) {
          const a = alpha / 255;
          data[o] = clampByte(Math.round((r - 255 * (1 - a)) / a));
          data[o + 1] = clampByte(Math.round((g - 255 * (1 - a)) / a));
          data[o + 2] = clampByte(Math.round((b - 255 * (1 - a)) / a));
        }
      }
    }

    const rawOpts = { raw: { width: w, height: h, channels: 4 as const } };
    const buffer = await sharp(data, rawOpts)
      .webp({ quality: 82, alphaQuality: 90 })
      .toBuffer();
    const thumb = await sharp(data, rawOpts)
      .resize(THUMB_SIZE, THUMB_SIZE, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 80, alphaQuality: 90 })
      .toBuffer();

    return {
      changed: true,
      reason: "removed",
      buffer,
      ext: "webp",
      contentType: "image/webp",
      thumb,
    };
  } catch {
    return unchanged("unsupported");
  }
}
