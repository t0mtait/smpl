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
let getError: Error | null = null;
let deleteError: Error | null = null;

const fake = {
  async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
    const kind = command.constructor.name;
    const key = String(command.input.Key ?? "");
    if (kind === "PutObjectCommand") {
      objects.set(key, Buffer.from(command.input.Body as Buffer));
    } else if (kind === "GetObjectCommand") {
      reads.push(key);
      if (getError) throw getError;
      const body = objects.get(key);
      if (!body) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return { Body: { transformToByteArray: async () => body } };
    } else if (kind === "DeleteObjectCommand") {
      if (deleteError) throw deleteError;
      objects.delete(key);
    } else if (kind === "ListObjectsV2Command") {
      const prefix = String(command.input.Prefix);
      return { Contents: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((Key) => ({ Key })) };
    }
    return {};
  },
};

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

  /* pruning */
  objects.clear();
  const stamps = Array.from({ length: 15 }, (_, i) => `2000-01-01T00-00-${String(i).padStart(2, "0")}-000Z`);
  for (const stamp of stamps) {
    objects.set(`backups/smpl-${stamp}.sqlite`, Buffer.from("x"));
    objects.set(`backups/smpl-${stamp}.json`, Buffer.from("x"));
  }
  check("backup succeeds", (await backup.performDatabaseBackup()).ok);
  const gone = (stamp: string) =>
    !objects.has(`backups/smpl-${stamp}.sqlite`) && !objects.has(`backups/smpl-${stamp}.json`);
  // 15 old snapshots plus the new one: the two oldest fall outside the 14.
  check("both files of each stale pair are deleted", gone(stamps[0]) && gone(stamps[1]));
  check("newer pairs are kept", stamps.slice(2).every((s) => objects.has(`backups/smpl-${s}.json`)));
  check(
    "-latest keys are never deleted",
    objects.has("backups/smpl-latest.sqlite") && objects.has("backups/smpl-latest.json")
  );

  console.log(`\nStorage R2 tests: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
