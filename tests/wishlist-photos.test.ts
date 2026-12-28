/**
 * Photos on wishes: the migration, who owns a photo, undo, buying, cleanup and
 * the upload checks. Local disk and the throwaway database from
 * scripts/run-tests.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as db from "../lib/db.ts";
import * as storage from "../lib/storage.ts";
import { itemPhotoName, thumbName } from "../lib/photo-names.ts";
import { readPhotoUpload } from "../lib/photo-upload.ts";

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

const DAY = 86400000;

/* ----------------------------------------------------------- migration */

function migrationChecks(): void {
  const schema = db.readSchema();
  const table = /CREATE TABLE IF NOT EXISTS wishlist_items \([\s\S]*?\n\);/.exec(schema)![0];
  const without = table.replace(/\n[ \t]*photo_path[^\n]*/, "");
  const before = schema.replace(table, without);
  check("the old schema lacks only the wish photo", without !== table && /photo_path/.test(before));

  for (const from of [10, 0]) {
    const old = new DatabaseSync(":memory:");
    old.exec(before);
    const columns = (name: string) =>
      (old.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).map((c) => c.name);
    check(
      `from v${from}: the fixture has no wish photo column`,
      !columns("wishlist_items").includes("photo_path") && columns("items").includes("photo_path")
    );
    old.exec(`
      INSERT INTO users (id, email, name, password_hash) VALUES (1, 'old@example.com', 'Old', 'hash');
      INSERT INTO wishlist_items (id, owner_id, name, price) VALUES (1, 1, 'Free', 0), (2, 1, 'Unknown', NULL);
      PRAGMA user_version = ${from};
    `);
    db.runMigrations(old);
    const rows = old.prepare("SELECT id, price, photo_path FROM wishlist_items ORDER BY id").all() as {
      price: number | null;
      photo_path: string | null;
    }[];
    check(`from v${from}: wishes are kept`, rows.length === 2 && rows[0].price === 0 && rows[1].price === null);
    check(`from v${from}: they have no photo`, rows.every((row) => row.photo_path === null));
    check(`from v${from}: the version is the latest`, db.getSchemaVersion(old) === db.LATEST_SCHEMA_VERSION);
    old.close();
  }
}

/* --------------------------------------------------------------- photos */

const onDisk = (name: string) => fs.existsSync(path.join(db.UPLOAD_DIR, name));
const put = (name: string) => storage.saveFile({ filename: name, buffer: Buffer.from("x"), contentType: "image/jpeg" });
const trashRow = (name: string) =>
  db.getDb().prepare("SELECT owner_id FROM photo_trash WHERE path = ?").get(name) as { owner_id: number } | undefined;

const item = (ownerId: number, photoPath: string) =>
  db.createItem(ownerId, {
    name: "Lamp",
    category: "home",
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

async function photoChecks(): Promise<void> {
  const alice = db.createUser("wish-alice@example.com", "Alice", "hash");
  const bob = db.createUser("wish-bob@example.com", "Bob", "hash");
  const wish = db.createWishlistItem(alice.id, { name: "Kettle", price: 30 });
  const photo = itemPhotoName(alice.id, `w${wish.id}`, "jpg", true, 1);

  check("a new wish has no photo", wish.photoPath === null);
  const set = db.updateWishlistItem(alice.id, wish.id, { photoPath: photo });
  const cleared = db.updateWishlistItem(alice.id, wish.id, { photoPath: null });
  check("a photo can be set and removed", set?.photoPath === photo && cleared?.photoPath === null);
  db.updateWishlistItem(alice.id, wish.id, { photoPath: photo });
  check("other edits keep the photo", db.updateWishlistItem(alice.id, wish.id, { name: "Blue kettle" })?.photoPath === photo);
  check(
    "another account cannot set it",
    db.updateWishlistItem(bob.id, wish.id, { photoPath: null }) === null &&
      db.getWishlistItem(alice.id, wish.id)?.photoPath === photo
  );

  check("only the owner owns a wish's photo", db.ownsPhoto(alice.id, photo) && !db.ownsPhoto(bob.id, photo));
  const itemPhoto = `u${alice.id}-item-1-1.jpg`;
  item(alice.id, itemPhoto);
  check("an item's photo too", db.ownsPhoto(alice.id, itemPhoto) && !db.ownsPhoto(bob.id, itemPhoto));

  await storage.trashPhoto(photo, alice.id);
  check("a photo in use by a wish is not trashed", !trashRow(photo));

  /* undo */
  const skip = () => db.removeWishlistItem(alice.id, db.listWishlist(alice.id)[0].id, { avoided: true })!;
  const removed = skip();
  await storage.trashPhoto(photo, alice.id);
  const back = db.restoreWishlistItem(alice.id, removed.item, removed.avoidedId);
  check("undo gives the photo back and empties the trash", back.photoPath === photo && !trashRow(photo));
  const again = db.restoreWishlistItem(alice.id, removed.item);
  check("a second undo gets no photo", again.photoPath === null);

  const theirs = `u${alice.id}-item-w900-1.jpg`;
  db.insertPhotoTrash(theirs, alice.id, Date.now());
  const claimed = db.restoreWishlistItem(bob.id, { name: "Claimed", photoPath: theirs });
  check(
    "undo ignores another account's trashed photo",
    claimed.photoPath === null && trashRow(theirs)?.owner_id === alice.id
  );
  check(
    "undo ignores a photo that is not in the trash",
    db.restoreWishlistItem(bob.id, { name: "Made up", photoPath: photo }).photoPath === null
  );

  /* buying */
  const bought = db.createWishlistItem(alice.id, { name: "Chair", price: 0 });
  const boughtPhoto = itemPhotoName(alice.id, `w${bought.id}`, "jpg", true, 2);
  await put(boughtPhoto);
  await put(thumbName(boughtPhoto)!);
  db.updateWishlistItem(alice.id, bought.id, { photoPath: boughtPhoto });
  const owned = db.convertWishlistItemToInventory(alice.id, bought.id)!;
  const later = () => storage.purgeExpiredPhotos({ now: Date.now() + 31 * DAY });
  const untouched = !trashRow(boughtPhoto);
  await storage.cleanupOrphanedPhotos();
  await later();
  check(
    "buying moves the photo to the item",
    owned.photoPath === boughtPhoto &&
      untouched &&
      !trashRow(boughtPhoto) &&
      onDisk(boughtPhoto) &&
      onDisk(thumbName(boughtPhoto)!)
  );

  /* cleanup */
  const pair = async (name: string) => {
    await put(name);
    await put(thumbName(name)!);
    return name;
  };
  const both = (name: string) => onDisk(name) && onDisk(thumbName(name)!);
  const ofWish = await pair(itemPhotoName(alice.id, `w${back.id}`, "jpg", true, 3));
  db.updateWishlistItem(alice.id, back.id, { photoPath: ofWish });
  const ofItem = await pair(itemPhotoName(alice.id, 7, "jpg", true, 4));
  item(alice.id, ofItem);
  const orphan = await pair(itemPhotoName(alice.id, "w901", "jpg", true, 5));
  const lone = itemPhotoName(alice.id, "w902", "jpg", true, 6);
  await put(thumbName(lone)!);

  await storage.cleanupOrphanedPhotos();
  check(
    "cleanup on disk keeps the photo and small copy of a wish and of an item",
    both(ofWish) && both(ofItem) && !trashRow(ofWish) && !trashRow(ofItem)
  );
  check(
    "a lone small copy is trashed under its photo's name",
    !!trashRow(lone) && !trashRow(thumbName(lone)!) && !!trashRow(orphan)
  );
  await later();
  check(
    "both files of an orphan pair are gone after 31 days",
    !onDisk(orphan) && !onDisk(thumbName(orphan)!) && both(ofWish) && both(ofItem)
  );
}

/* -------------------------------------------------------- readPhotoUpload */

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function request(files: { photo?: Blob; thumb?: Blob }): Request {
  const form = new FormData();
  if (files.photo) form.append("photo", files.photo, "photo.jpg");
  if (files.thumb) form.append("thumb", files.thumb, "thumb.jpg");
  return new Request("http://smpl.invalid/upload", { method: "POST", body: form });
}

async function uploadChecks(): Promise<void> {
  const jpeg = new Blob([JPEG], { type: "image/jpeg" });
  const good = await readPhotoUpload(request({ photo: jpeg, thumb: jpeg }));
  check(
    "a photo and its small copy are read",
    good.ok &&
      good.photo.ext === "jpg" &&
      good.photo.contentType === "image/jpeg" &&
      good.photo.buffer.equals(Buffer.from(JPEG)) &&
      !!good.photo.thumb?.equals(Buffer.from(JPEG))
  );
  const bad = await readPhotoUpload(request({ photo: jpeg, thumb: new Blob(["png?"], { type: "image/jpeg" }) }));
  check("a bad small copy is ignored", bad.ok && bad.photo.thumb === null);

  const status = async (req: Request) => {
    const result = await readPhotoUpload(req);
    return "status" in result ? result.status : 200;
  };
  check("no form is a 400", (await status(new Request("http://smpl.invalid/upload", { method: "POST", body: "x" }))) === 400);
  check("no file is a 400", (await status(request({}))) === 400);
  check("an empty file is a 400", (await status(request({ photo: new Blob([], { type: "image/jpeg" }) }))) === 400);
  const large = new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "image/jpeg" });
  check("over 10 MB is a 413", (await status(request({ photo: large }))) === 413);
  check("text is a 415", (await status(request({ photo: new Blob(["x"], { type: "text/plain" }) }))) === 415);
}

async function run(): Promise<void> {
  migrationChecks();
  await photoChecks();
  await uploadChecks();
  console.log(`\nWishlist photo tests: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
