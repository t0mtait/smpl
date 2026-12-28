/**
 * R2 behaviour against an in-memory fake client: no network, dummy credentials.
 * Runs against the throwaway database from scripts/run-tests.mjs.
 */
import fs from "node:fs";
import path from "node:path";

process.env.R2_ENDPOINT = "http://r2.invalid";
process.env.R2_ACCESS_KEY_ID = "test";
process.env.R2_SECRET_ACCESS_KEY = "test";
process.env.R2_BUCKET = "test";
process.env.BACKUP_S3_BUCKET = "test-backup";
// Keep the debounced auto-backup from firing mid-test.
process.env.SMPL_BACKUP_MIN_INTERVAL_MS = "600000";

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

const objects = new Map<string, Buffer>();
const reads: string[] = [];
const modified = new Map<string, Date>();
let getError: Error | null = null;
let deleteError: Error | null = null;
/** Fail only for small copies. */
let thumbPutFails = false;
let thumbDeleteFails = false;

const fake = {
  async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
    const kind = command.constructor.name;
    const key = String(command.input.Key ?? "");
    if (kind === "PutObjectCommand") {
      if (thumbPutFails && key.endsWith(".thumb.jpg")) throw new Error("r2 down");
      objects.set(key, Buffer.from(command.input.Body as Buffer));
    } else if (kind === "GetObjectCommand") {
      reads.push(key);
      if (getError) throw getError;
      const body = objects.get(key);
      if (!body) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return { Body: { transformToByteArray: async () => body } };
    } else if (kind === "DeleteObjectCommand") {
      if (deleteError) throw deleteError;
      if (thumbDeleteFails && key.endsWith(".thumb.jpg")) throw new Error("r2 down");
      objects.delete(key);
    } else if (kind === "ListObjectsV2Command") {
      const prefix = String(command.input.Prefix);
      return {
        Contents: [...objects.keys()]
          .filter((k) => k.startsWith(prefix))
          .map((Key) => ({ Key, LastModified: modified.get(Key) })),
      };
    }
    return {};
  },
};

/** The second bucket. */
const copies = new Map<string, Buffer>();
let copyError: Error | null = null;

const fakeBackup = {
  async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
    const kind = command.constructor.name;
    const key = String(command.input.Key ?? "");
    if (copyError) throw copyError;
    if (kind === "PutObjectCommand") {
      copies.set(key, Buffer.from(command.input.Body as Buffer));
    } else if (kind === "GetObjectCommand") {
      const body = copies.get(key);
      if (!body) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return { Body: { transformToByteArray: async () => body } };
    } else if (kind === "DeleteObjectCommand") {
      copies.delete(key);
    } else if (kind === "ListObjectsV2Command") {
      const prefix = String(command.input.Prefix);
      return { Contents: [...copies.keys()].filter((k) => k.startsWith(prefix)).map((Key) => ({ Key })) };
    }
    return {};
  },
};

const settle = () => new Promise((r) => setImmediate(r));

const DAY = 86400000;

async function rejects(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
    return null;
  } catch (err) {
    return err;
  }
}

async function run() {
  const storage = await import("../lib/storage.ts");
  const backup = await import("../lib/backup.ts");
  const { DATA_DIR } = await import("../lib/db/connection.ts");
  storage.setS3ClientForTesting(fake as never);
  storage.setBackupS3ClientForTesting(fakeBackup as never);

  /* getFile */
  check("missing object returns null", (await storage.getFile("u1-item-none.jpg")) === null);
  getError = new Error("r2 down");
  const err = await rejects(() => storage.getFile("u1-item-none.jpg"));
  check("other errors throw StorageUnavailableError", err instanceof storage.StorageUnavailableError);
  check("the original error is the cause", (err as Error | null)?.cause === getError);

  /* startup restore: must run before anything opens the database */
  const dbFile = path.join(DATA_DIR, "smpl.db");
  const latest = "backups/smpl-latest.sqlite";
  const legacy = "backups/declutter-latest.sqlite";
  getError = null;
  check("all keys missing returns false", (await backup.tryRestoreDatabaseFromStorage()) === false);

  objects.set(legacy, Buffer.from("older"));
  for (const [label, arrange] of [
    ["a read error", () => (getError = new Error("r2 down"))],
    ["an empty file", () => objects.set(latest, Buffer.alloc(0))],
  ] as const) {
    getError = null;
    arrange();
    reads.length = 0;
    check(`${label} throws`, (await rejects(() => backup.tryRestoreDatabaseFromStorage())) !== null);
    check(`${label} creates no database`, !fs.existsSync(dbFile));
    check(`${label} does not try the next key`, reads.join() === latest);
  }

  getError = null;
  objects.set(latest, Buffer.from("snapshot"));
  check("a valid snapshot is restored", (await backup.tryRestoreDatabaseFromStorage()) === true);
  check("restored bytes are written", fs.readFileSync(dbFile, "utf8") === "snapshot");
  fs.rmSync(dbFile);
  objects.clear();

  /* photo trash */
  const db = await import("../lib/db.ts");
  const user = db.createUser("r2@example.com", "R2", "hash");
  const trashedAt = (p: string) =>
    (db.getDb().prepare("SELECT trashed_at t FROM photo_trash WHERE path = ?").get(p) as { t: number } | undefined)?.t;
  const photo = `u${user.id}-item-1-1.jpg`;
  objects.set(photo, Buffer.from("x"));

  db.updateUserProfile(user.id, { avatarPath: photo });
  await storage.trashPhoto(photo, user.id);
  check("a referenced photo is not trashed", trashedAt(photo) === undefined);
  db.updateUserProfile(user.id, { avatarPath: null });

  await storage.trashPhoto(photo, user.id);
  check("trashing keeps the file", objects.has(photo));
  const first = trashedAt(photo)!;
  await new Promise((r) => setTimeout(r, 5));
  await storage.trashPhoto(photo, user.id);
  check("trashing twice keeps the first time", trashedAt(photo) === first);

  await storage.purgeExpiredPhotos({ now: first + 29 * DAY });
  check("kept at 29 days", objects.has(photo));

  deleteError = new Error("r2 down");
  const failedPurge = await storage.purgeExpiredPhotos({ now: first + 31 * DAY });
  check("a failed deletion is counted", failedPurge.errors === 1 && failedPurge.deleted === 0);
  check("a failed deletion keeps the row", trashedAt(photo) === first);
  deleteError = null;

  db.updateUserProfile(user.id, { avatarPath: photo });
  await storage.purgeExpiredPhotos({ now: first + 31 * DAY });
  check("a referenced-again photo is spared", objects.has(photo));
  check("and its row is removed", trashedAt(photo) === undefined);
  db.updateUserProfile(user.id, { avatarPath: null });

  await storage.trashPhoto(photo, user.id);
  const purged = await storage.purgeExpiredPhotos({ now: Date.now() + 31 * DAY });
  check("deleted at 31 days", purged.deleted === 1 && !objects.has(photo));

  /* cleanup */
  const orphan = `u${user.id}-avatar-2.jpg`;
  const untouchable = ["backups/smpl-latest.sqlite", "unrelated.txt", "u1-other-3.jpg", `u1-item-4/nested.jpg`];
  for (const key of [orphan, ...untouchable]) objects.set(key, Buffer.from("x"));
  const cleaned = await storage.cleanupOrphanedPhotos();
  check("cleanup trashes the R2 orphan only", cleaned.scanned === 1 && cleaned.trashed === 1);
  check("the orphan's owner comes from its name", trashedAt(orphan) !== undefined && objects.has(orphan));
  check("backups and unrecognised keys are ignored", untouchable.every((k) => trashedAt(k) === undefined));

  /* small copies */
  const { thumbName } = await import("../lib/photo-names.ts");
  objects.clear();
  copies.clear();
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const save = (itemId: number) =>
    storage.saveItemPhoto({
      ownerId: user.id,
      subject: itemId,
      ext: "jpg",
      buffer: Buffer.from("full"),
      contentType: "image/jpeg",
      thumb: jpeg,
    });
  const keeper = db.createUser("thumbs@example.com", "Thumbs", "hash");
  const use = (name: string | null) => db.updateUserProfile(keeper.id, { avatarPath: name });
  const both = (store: Map<string, Buffer>, name: string) => store.has(name) && store.has(thumbName(name)!);
  const neither = (store: Map<string, Buffer>, name: string) => !store.has(name) && !store.has(thumbName(name)!);

  const pair = await save(20);
  await settle();
  check("a photo and its small copy reach both buckets", both(objects, pair) && both(copies, pair));

  thumbPutFails = true;
  const alone = await save(21);
  thumbPutFails = false;
  check(
    "a small copy that cannot be saved does not fail the upload",
    !alone.includes("-t.") && objects.get(alone)?.toString() === "full"
  );
  await storage.deleteFile(alone);

  await storage.trashPhoto(pair, user.id);
  const pairAt = trashedAt(pair)!;
  await storage.purgeExpiredPhotos({ now: pairAt + 29 * DAY });
  const keptEarly = both(objects, pair) && both(copies, pair);
  await storage.purgeExpiredPhotos({ now: pairAt + 31 * DAY });
  check("the trash keeps both for 30 days", keptEarly && neither(objects, pair) && neither(copies, pair));

  const stuck = await save(22);
  await settle();
  await storage.trashPhoto(stuck, user.id);
  const stuckAt = trashedAt(stuck)!;
  thumbDeleteFails = true;
  const stuckPurge = await storage.purgeExpiredPhotos({ now: stuckAt + 31 * DAY });
  const rowKept = trashedAt(stuck) === stuckAt;
  thumbDeleteFails = false;
  await storage.purgeExpiredPhotos({ now: stuckAt + 31 * DAY });
  check(
    "a small copy that cannot be deleted keeps the trash row",
    stuckPurge.errors === 1 && rowKept && trashedAt(stuck) === undefined && neither(objects, stuck)
  );

  const used = await save(23);
  await settle();
  use(used);
  const tidy = await storage.cleanupOrphanedPhotos();
  check("cleanup leaves the small copy of a photo in use", tidy.trashed === 0 && both(objects, used));

  const lone = `u${user.id}-item-24-1-t.jpg`;
  objects.set(thumbName(lone)!, jpeg);
  await storage.cleanupOrphanedPhotos();
  const loneAt = trashedAt(lone);
  await storage.purgeExpiredPhotos({ now: (loneAt ?? Date.now()) + 31 * DAY });
  check(
    "cleanup trashes a lone small copy under its photo's name",
    loneAt !== undefined && !objects.has(thumbName(lone)!)
  );

  copies.clear();
  await storage.syncPhotoBackup();
  check("sync copies the small copy of a photo in use", both(copies, used));

  use(null);
  copies.clear();
  const deletedEarlier = `u${user.id}-item-25-1-t.jpg`;
  objects.set(thumbName(deletedEarlier)!, jpeg);
  await storage.syncPhotoBackup();
  check("sync does not revive the small copy of a deleted photo", !copies.has(thumbName(deletedEarlier)!));

  copies.set(thumbName(used)!, jpeg);
  objects.delete(thumbName(used)!);
  check("a lost small copy is read from the backup", !!(await storage.getFile(thumbName(used)!))?.buffer.equals(jpeg));
  objects.clear();
  copies.clear();

  /* wish photos */
  const wisher = db.createUser("wish-r2@example.com", "Wish", "hash");
  const wished = db.createWishlistItem(wisher.id, { name: "Kettle" });
  const wishPhoto = await storage.saveItemPhoto({
    ownerId: wisher.id,
    subject: `w${wished.id}`,
    ext: "jpg",
    buffer: Buffer.from("full"),
    contentType: "image/jpeg",
    thumb: jpeg,
  });
  await settle();
  db.updateWishlistItem(wisher.id, wished.id, { photoPath: wishPhoto });
  const swept = await storage.cleanupOrphanedPhotos();
  copies.clear();
  const wishSync = await storage.syncPhotoBackup();
  const inBoth = both(objects, wishPhoto) && both(copies, wishPhoto);
  objects.delete(wishPhoto);
  copies.delete(wishPhoto);
  check(
    "cleanup and sync keep a wish's photo",
    swept.trashed === 0 && wishSync.missing === 0 && inBoth && (await storage.syncPhotoBackup()).missing === 1
  );
  db.updateWishlistItem(wisher.id, wished.id, { photoPath: null });
  objects.clear();
  copies.clear();

  /* pruning */
  objects.clear();
  const stamps = Array.from({ length: 15 }, (_, i) => `2000-01-01T00-00-${String(i).padStart(2, "0")}-000Z`);
  for (const stamp of stamps) {
    objects.set(`backups/smpl-${stamp}.sqlite`, Buffer.from("x"));
    objects.set(`backups/smpl-${stamp}.json`, Buffer.from("x"));
  }
  copies.set("backups/smpl-daily-2000-01-01.sqlite", Buffer.from("old"));
  check("backup succeeds", (await backup.performDatabaseBackup()).ok);
  const dailies = () => [...copies.keys()].filter((k) => k.startsWith("backups/smpl-daily-"));
  check("one daily copy, old ones removed", dailies().length === 1 && !dailies()[0].includes("2000-01-01"));
  const gone = (stamp: string) =>
    !objects.has(`backups/smpl-${stamp}.sqlite`) && !objects.has(`backups/smpl-${stamp}.json`);
  // 15 old snapshots plus the new one: the two oldest fall outside the 14.
  check("both files of each stale pair are deleted", gone(stamps[0]) && gone(stamps[1]));
  check("newer pairs are kept", stamps.slice(2).every((s) => objects.has(`backups/smpl-${s}.json`)));
  check(
    "-latest keys are never deleted",
    objects.has("backups/smpl-latest.sqlite") && objects.has("backups/smpl-latest.json")
  );

  /* backup bucket */
  const { backupBucketConfig } = await import("../lib/bucket-config.ts");
  const env = { R2_ENDPOINT: "http://r2.invalid", R2_BUCKET: "b", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s" };
  check("no backup bucket means off", backupBucketConfig(env).config === null && !backupBucketConfig(env).error);
  const same = backupBucketConfig({ ...env, BACKUP_S3_BUCKET: "b", BACKUP_S3_ENDPOINT: "HTTP://r2.invalid/" });
  check("the main bucket is refused as its own backup", same.config === null && !!same.error);
  check(
    "the same name at another endpoint is allowed",
    backupBucketConfig({ ...env, BACKUP_S3_BUCKET: "b", BACKUP_S3_ENDPOINT: "http://else.invalid" }).config !== null
  );

  objects.clear();
  copies.clear();
  const upload = (filename: string) =>
    storage.saveFile({ filename, buffer: Buffer.from(filename), contentType: "image/jpeg" });
  const one = `u${user.id}-item-9-1.jpg`;
  const two = `u${user.id}-item-9-2.jpg`;
  await upload(one);
  await upload("backups/smpl-x.json");
  await settle();
  check("an upload reaches both buckets", objects.has(one) && copies.has(one));
  check("only photos are copied on upload", !copies.has("backups/smpl-x.json"));

  copyError = new Error("backup down");
  check("a backup failure does not fail the upload", (await rejects(() => upload(two))) === null && objects.has(two));
  await settle();
  copyError = null;

  const owned = db.createUser("sync@example.com", "Sync", "hash");
  db.updateUserProfile(owned.id, { avatarPath: two });
  const orphaned = `u${user.id}-item-9-3.jpg`;
  objects.set(orphaned, Buffer.from("deleted earlier"));
  const synced = await storage.syncPhotoBackup();
  check("sync copies only what is missing", synced.copied === 1 && synced.errors === 0 && copies.has(two));
  check("sync does not revive a deleted photo", !copies.has(orphaned));
  db.updateUserProfile(owned.id, { avatarPath: `u${user.id}-item-gone.jpg` });
  check("sync counts lost photos", (await storage.syncPhotoBackup()).missing === 1);

  objects.delete(one);
  check("a lost photo is read from the backup", (await storage.getFile(one))?.buffer.toString() === one);
  getError = new Error("r2 down");
  check("so is one the main bucket cannot read", (await storage.getFile(two))?.buffer.toString() === two);
  getError = null;
  copies.set("backups/smpl-latest.sqlite", Buffer.from("copy"));
  check("snapshots are never read from the backup", (await storage.getFile("backups/smpl-latest.sqlite")) === null);

  copyError = new Error("backup down");
  check("a failed backup deletion reports failure", (await storage.deleteFile(two)) === false);
  copyError = null;
  check("and a retry removes both", (await storage.deleteFile(two)) && !objects.has(two) && !copies.has(two));

  copies.clear();
  check("a second backup the same day", (await backup.performDatabaseBackup()).ok);
  check("writes no second daily copy", dailies().length === 0);
  const statusFile = path.join(DATA_DIR, "backup-status.json");
  check("backup with a second bucket succeeds", (await backup.performDatabaseBackup()).ok);
  check("its date is recorded", !!JSON.parse(fs.readFileSync(statusFile, "utf8")).dailyCopyDate);
  await backup.runPhotoSync();
  check("the sync result is in the backup status", !!backup.getBackupStatus().lastPhotoSync);
  check("and the daily date survives it", !!backup.getBackupStatus().dailyCopyDate);

  /* hand-made pre-deploy snapshots expire */
  objects.clear();
  for (const [key, days] of [["backups/predeploy-old.sqlite", 31], ["backups/predeploy-new.sqlite", 29], ["backups/smpl-latest.sqlite", 90]] as const) {
    objects.set(key, Buffer.from("x"));
    modified.set(key, new Date(Date.now() - days * DAY));
  }
  objects.set("backups/predeploy-undated.sqlite", Buffer.from("x"));
  await backup.pruneManualSnapshots();
  check("an old manual snapshot is deleted", !objects.has("backups/predeploy-old.sqlite"));
  check(
    "newer, undated and other backups stay",
    objects.has("backups/predeploy-new.sqlite") && objects.has("backups/predeploy-undated.sqlite") && objects.has("backups/smpl-latest.sqlite")
  );

  console.log(`\nStorage R2 tests: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
