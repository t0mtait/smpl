/**
 * Backfill script tests: dry-run safety, owner isolation, trash accounting,
 * transparent WebP conversion, and idempotency.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

if (!process.env.SMPL_DATA_DIR && !process.env.DECLUTTER_DATA_DIR) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-bg-script-"));
  process.env.SMPL_DATA_DIR = tmp;
  process.env.DECLUTTER_DATA_DIR = tmp;
  process.on("exit", () => {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  });
}

const db = await import("../lib/db.ts");
const storage = await import("../lib/storage.ts");
const { thumbName } = await import("../lib/photo-names.ts");
const { backfillUserItemPhotos } = await import("../scripts/remove-white-backgrounds.mjs");

let passed = 0;
let failed = 0;

function check(label, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.error(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function makeTestJpeg({ bg, fg }) {
  const w = 160;
  const h = 160;
  const raw = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = x >= 45 && x < 115 && y >= 45 && y < 115;
      const c = inside ? fg : bg;
      const o = (y * w + x) * 4;
      raw[o] = c[0];
      raw[o + 1] = c[1];
      raw[o + 2] = c[2];
      raw[o + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } }).jpeg({ quality: 92 }).toBuffer();
}

function makeItem(ownerId, name, photoPath) {
  return db.createItem(ownerId, {
    name,
    category: "misc",
    description: "",
    location: "",
    purchaseDate: null,
    purchasePrice: null,
    currentValue: null,
    status: "owned",
    lastUsedAt: null,
    useFrequency: "unknown",
    photoPath,
    priority: "auto",
  });
}

async function run() {
  const alice = db.createUser("alice-bg@example.com", "Alice", "hash");
  const bob = db.createUser("bob-bg@example.com", "Bob", "hash");

  const whiteImg = await makeTestJpeg({ bg: [255, 255, 255], fg: [30, 120, 200] });
  const sceneImg = await makeTestJpeg({ bg: [70, 110, 60], fg: [200, 120, 40] });

  const aliceWhitePhoto = await storage.saveItemPhoto({
    ownerId: alice.id,
    subject: 1,
    ext: "jpg",
    buffer: whiteImg,
    contentType: "image/jpeg",
    thumb: null,
  });
  const aliceScenePhoto = await storage.saveItemPhoto({
    ownerId: alice.id,
    subject: 2,
    ext: "jpg",
    buffer: sceneImg,
    contentType: "image/jpeg",
    thumb: null,
  });
  const bobWhitePhoto = await storage.saveItemPhoto({
    ownerId: bob.id,
    subject: 3,
    ext: "jpg",
    buffer: whiteImg,
    contentType: "image/jpeg",
    thumb: null,
  });

  const aliceWhiteItem = makeItem(alice.id, "White lamp", aliceWhitePhoto);
  const aliceSceneItem = makeItem(alice.id, "Forest chair", aliceScenePhoto);
  const bobWhiteItem = makeItem(bob.id, "Bob mug", bobWhitePhoto);

  const trashRow = (p) => db.getDb().prepare("SELECT owner_id FROM photo_trash WHERE path = ?").get(p);

  // 1. Dry-run leaves DB and files unchanged
  const dry = await backfillUserItemPhotos(alice.email, { apply: false, log: () => {} });
  check(
    "dry-run reports 1 convertible out of 2 items without updating",
    dry.total === 2 &&
      dry.processed === 1 &&
      dry.updated === 0 &&
      dry.skipped.not_white_background === 1 &&
      dry.errors === 0
  );
  check(
    "dry-run leaves DB and original files untouched",
    db.getItem(alice.id, aliceWhiteItem.id)?.photoPath === aliceWhitePhoto &&
      db.getItem(alice.id, aliceSceneItem.id)?.photoPath === aliceScenePhoto &&
      fs.existsSync(path.join(db.UPLOAD_DIR, aliceWhitePhoto)) &&
      !trashRow(aliceWhitePhoto)
  );

  // 2. Apply updates only Alice's white-background photo, leaves scene and Bob alone
  const applied = await backfillUserItemPhotos(alice.email, { apply: true, log: () => {} });
  check(
    "apply processes and updates 1 item and skips 1 non-white item",
    applied.total === 2 &&
      applied.processed === 1 &&
      applied.updated === 1 &&
      applied.skipped.not_white_background === 1 &&
      applied.errors === 0
  );

  const updatedWhiteItem = db.getItem(alice.id, aliceWhiteItem.id);
  const newPath = updatedWhiteItem?.photoPath ?? "";
  const newThumb = thumbName(newPath);
  check(
    "updated item uses -tw.webp and has .thumb.webp on disk",
    newPath !== aliceWhitePhoto &&
      /-tw\.webp$/.test(newPath) &&
      newThumb === `${newPath}.thumb.webp` &&
      fs.existsSync(path.join(db.UPLOAD_DIR, newPath)) &&
      fs.existsSync(path.join(db.UPLOAD_DIR, newThumb))
  );
  check("replaced photo is recorded in photo_trash", trashRow(aliceWhitePhoto)?.owner_id === alice.id);
  check("non-white item photo stays unchanged", db.getItem(alice.id, aliceSceneItem.id)?.photoPath === aliceScenePhoto);
  check("another user's white-background photo is never touched", db.getItem(bob.id, bobWhiteItem.id)?.photoPath === bobWhitePhoto);

  // 3. Idempotent on second run
  const second = await backfillUserItemPhotos(alice.email, { apply: true, log: () => {} });
  check(
    "second run is idempotent (already_transparent + not_white_background)",
    second.total === 2 &&
      second.processed === 0 &&
      second.updated === 0 &&
      second.skipped.already_transparent === 1 &&
      second.skipped.not_white_background === 1 &&
      second.errors === 0 &&
      db.getItem(alice.id, aliceWhiteItem.id)?.photoPath === newPath
  );

  // 4. Redo only touches cutouts, and keeps them cut out
  const redone = await backfillUserItemPhotos(alice.email, { apply: true, redo: true, log: () => {} });
  const redonePath = db.getItem(alice.id, aliceWhiteItem.id)?.photoPath ?? "";
  const { data, info } = await sharp(path.join(db.UPLOAD_DIR, redonePath)).raw().toBuffer({ resolveWithObject: true });
  const alphaAt = (x, y) => data[(y * info.width + x) * info.channels + 3];
  check(
    "redo replaces a cutout with a cutout and skips other photos",
    redone.updated === 1 &&
      redone.skipped.not_a_cutout === 1 &&
      redone.errors === 0 &&
      redonePath !== newPath &&
      trashRow(newPath)?.owner_id === alice.id &&
      info.channels === 4 &&
      alphaAt(2, 2) === 0 &&
      alphaAt(80, 80) === 255 &&
      db.getItem(bob.id, bobWhiteItem.id)?.photoPath === bobWhitePhoto
  );

  console.log(`\nBackground removal script tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
