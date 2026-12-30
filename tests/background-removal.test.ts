/**
 * Automatic white-background removal: cutout quality, edge-case guards, and
 * transparent WebP thumbnail generation.
 */
import sharp from "sharp";
import { removeWhiteBackground } from "../lib/background-removal.ts";
import { THUMB_SIZE } from "../lib/photo-names.ts";

let passed = 0;
let failed = 0;

function check(label: string, cond: boolean, detail = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.error(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function fillRect(
  buf: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  r: number,
  g: number,
  b: number,
  a = 255
): void {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      const o = (y * w + x) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = a;
    }
  }
}

async function rawPixels(buffer: Buffer): Promise<{ data: Buffer; width: number; height: number; format?: string }> {
  const meta = await sharp(buffer).metadata();
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, format: meta.format };
}

function pixelAt(data: Buffer, w: number, x: number, y: number): [number, number, number, number] {
  const o = (y * w + x) * 4;
  return [data[o], data[o + 1], data[o + 2], data[o + 3]];
}

async function run(): Promise<void> {
  const W = 200;
  const H = 200;

  // 1. Pure white (#FFFFFF) JPEG background with centered colored subject
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 255, 255, 255, 255);
    fillRect(raw, W, 60, 60, 80, 80, 40, 110, 190, 255);
    const jpeg = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).jpeg({ quality: 95 }).toBuffer();

    const res = await removeWhiteBackground(jpeg, "jpg", "image/jpeg");
    check("white JPEG background is removed", res.changed && res.reason === "removed");
    check(
      "white JPEG output metadata is webp with thumb",
      res.ext === "webp" && res.contentType === "image/webp" && res.thumb !== null
    );

    const out = await rawPixels(res.buffer);
    check("white JPEG cutout is webp 200x200", out.format === "webp" && out.width === W && out.height === H);
    const cornerAlphas = [
      pixelAt(out.data, W, 2, 2)[3],
      pixelAt(out.data, W, W - 3, 2)[3],
      pixelAt(out.data, W, 2, H - 3)[3],
      pixelAt(out.data, W, W - 3, H - 3)[3],
    ];
    check("white JPEG cutout corners are transparent", cornerAlphas.every((a) => a === 0));
    check("white JPEG cutout center is opaque", pixelAt(out.data, W, 100, 100)[3] === 255);

    const thumb = await rawPixels(res.thumb!);
    check(
      "white JPEG thumb is 96x96 webp with transparent corners and opaque center",
      thumb.format === "webp" &&
        thumb.width === THUMB_SIZE &&
        thumb.height === THUMB_SIZE &&
        pixelAt(thumb.data, THUMB_SIZE, 1, 1)[3] === 0 &&
        pixelAt(thumb.data, THUMB_SIZE, 48, 48)[3] === 255
    );

    // Re-running on removed output must be idempotent
    const second = await removeWhiteBackground(res.buffer, res.ext, res.contentType);
    check(
      "re-running on removed output returns already_transparent",
      !second.changed && second.reason === "already_transparent" && second.buffer.equals(res.buffer)
    );
  }

  // 2. Off-white (#F5F5F5) PNG background with centered subject
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 0xf5, 0xf5, 0xf5, 255);
    fillRect(raw, W, 50, 50, 100, 100, 180, 60, 40, 255);
    const png = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(png, "png", "image/png");
    check("off-white PNG background is removed", res.changed && res.reason === "removed");
    const out = await rawPixels(res.buffer);
    check(
      "off-white PNG cutout has transparent corners and opaque center",
      pixelAt(out.data, W, 0, 0)[3] === 0 &&
        pixelAt(out.data, W, W - 1, H - 1)[3] === 0 &&
        pixelAt(out.data, W, 100, 100)[3] === 255
    );
  }

  // 3. Interior white inside a closed dark ring is preserved (alpha === 255)
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 255, 255, 255, 255);
    fillRect(raw, W, 50, 50, 100, 100, 30, 30, 30, 255);
    fillRect(raw, W, 70, 70, 60, 60, 255, 255, 255, 255);
    const png = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(png, "png", "image/png");
    check("ring image has outer white removed", res.changed && res.reason === "removed");
    const out = await rawPixels(res.buffer);
    check(
      "interior white inside closed dark ring stays opaque (alpha === 255)",
      pixelAt(out.data, W, 0, 0)[3] === 0 &&
        pixelAt(out.data, W, 55, 55)[3] === 255 &&
        pixelAt(out.data, W, 100, 100)[3] === 255
    );
  }

  // 4. Colored scene stays unchanged (not_white_background)
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 90, 140, 80, 255);
    fillRect(raw, W, 60, 60, 80, 80, 200, 120, 40, 255);
    const jpeg = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).jpeg().toBuffer();

    const res = await removeWhiteBackground(jpeg, "jpg", "image/jpeg");
    check(
      "colored scene stays unchanged (not_white_background)",
      !res.changed && res.reason === "not_white_background" && res.buffer.equals(jpeg) && res.thumb === null
    );
  }

  // 5. Top-white-sky-only photo stays unchanged (not_white_background)
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, 60, 255, 255, 255, 255);
    fillRect(raw, W, 0, 60, W, H - 60, 40, 90, 50, 255);
    const png = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(png, "png", "image/png");
    check(
      "top-white-sky-only photo stays unchanged (not_white_background)",
      !res.changed && res.reason === "not_white_background" && res.buffer.equals(png)
    );
  }

  // 6. Already-transparent PNG stays unchanged (already_transparent)
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 0, 0, 0, 0);
    fillRect(raw, W, 60, 60, 80, 80, 20, 130, 180, 255);
    const png = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(png, "png", "image/png");
    check(
      "already-transparent PNG stays unchanged (already_transparent)",
      !res.changed && res.reason === "already_transparent" && res.buffer.equals(png)
    );
  }

  // 7. All-white image stays unchanged (all_white)
  {
    const raw = new Uint8Array(W * H * 4);
    fillRect(raw, W, 0, 0, W, H, 255, 255, 255, 255);
    const png = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(png, "png", "image/png");
    check(
      "all-white image stays unchanged (all_white)",
      !res.changed && res.reason === "all_white" && res.buffer.equals(png)
    );
  }

  // 8. Corrupt bytes return unsupported without throwing
  {
    const corrupt = Buffer.from("not-a-valid-image-buffer");
    const res = await removeWhiteBackground(corrupt, "jpg", "image/jpeg");
    check(
      "corrupt bytes return unsupported without throwing",
      !res.changed &&
        res.reason === "unsupported" &&
        res.ext === "jpg" &&
        res.contentType === "image/jpeg" &&
        res.buffer.equals(corrupt) &&
        res.thumb === null
    );
  }

  // 9. Tiny image (< 16px) returns too_small unchanged
  {
    const tinyRaw = new Uint8Array(10 * 10 * 4);
    fillRect(tinyRaw, 10, 0, 0, 10, 10, 255, 255, 255, 255);
    const tinyPng = await sharp(tinyRaw, { raw: { width: 10, height: 10, channels: 4 } }).png().toBuffer();

    const res = await removeWhiteBackground(tinyPng, "png", "image/png");
    check(
      "10x10 white PNG returns too_small unchanged",
      !res.changed &&
        res.reason === "too_small" &&
        res.ext === "png" &&
        res.contentType === "image/png" &&
        res.buffer.equals(tinyPng) &&
        res.thumb === null
    );
  }

  // 10. Animated 2-frame WebP returns animated unchanged
  {
    const frame1 = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const frame2 = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 245, g: 245, b: 245, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const animWebp = await sharp([frame1, frame2], { join: { animated: true } }).webp().toBuffer();
    const meta = await sharp(animWebp).metadata();
    check("animated WebP fixture has meta.pages > 1", (meta.pages ?? 1) > 1);

    const res = await removeWhiteBackground(animWebp, "webp", "image/webp");
    check(
      "animated WebP returns animated unchanged",
      !res.changed &&
        res.reason === "animated" &&
        res.ext === "webp" &&
        res.contentType === "image/webp" &&
        res.buffer.equals(animWebp) &&
        res.thumb === null
    );
  }

  // 11. A soft shadow turns into see-through black; a pale subject stays solid
  {
    const scene = (subject: string) =>
      sharp(
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><filter id="f" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="10"/></filter></defs><rect width="600" height="600" fill="#fff"/>${subject}</svg>`
        )
      )
        .jpeg({ quality: 90 })
        .toBuffer();

    const box = await scene(
      '<ellipse cx="300" cy="455" rx="170" ry="20" fill="#000" opacity=".5" filter="url(#f)"/><rect x="180" y="200" width="240" height="250" fill="#2060a0"/>'
    );
    const cut = await rawPixels((await removeWhiteBackground(box, "jpg", "image/jpeg")).buffer);
    const [r, g, b, a] = pixelAt(cut.data, 600, 300, 462);
    check("shadow under a subject is translucent black", Math.max(r, g, b) < 40 && a > 20 && a < 200, `${r},${g},${b},${a}`);
    check("the subject above its shadow stays opaque", pixelAt(cut.data, 600, 300, 440)[3] === 255);

    const pale = await scene('<rect x="180" y="150" width="240" height="320" rx="30" fill="#dcdcdc" filter="url(#f)"/>');
    const solid = await rawPixels((await removeWhiteBackground(pale, "jpg", "image/jpeg")).buffer);
    check(
      "a pale subject with soft edges is not mistaken for shadow",
      pixelAt(solid.data, 600, 300, 440)[3] === 255 && pixelAt(solid.data, 600, 300, 300)[3] === 255
    );
  }

  console.log(`\nBackground removal tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
