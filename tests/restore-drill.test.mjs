/** The restore scripts against in-memory buckets and real snapshot files. */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { drill } from "../scripts/restore-drill.mjs";
import { restorePhotos } from "../scripts/restore-photos.mjs";

let passed = 0;
let failed = 0;
function check(label, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const store = (objects) => ({
  objects,
  list: async (prefix) => [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
  get: async (key) => ({ buffer: objects.get(key), contentType: "image/jpeg" }),
  put: async (key, file) => void objects.set(key, file.buffer),
});

const dir = process.env.SMPL_DATA_DIR;
const file = path.join(dir, "fixture.sqlite");
const db = new DatabaseSync(file);
db.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, avatar_path TEXT);
  CREATE TABLE items (id INTEGER PRIMARY KEY, owner_id INTEGER REFERENCES users(id), photo_path TEXT);
  INSERT INTO users VALUES (1, 'u1-avatar-1.jpg');
  INSERT INTO items VALUES (1, 1, 'u1-item-1.jpg');
`);
db.close();
const good = fs.readFileSync(file);

const older = "backups/smpl-2026-01-01T00-00-00-000Z.sqlite";
const newest = "backups/smpl-2026-01-02T00-00-00-000Z.sqlite";
const photos = () => [
  ["u1-avatar-1.jpg", Buffer.from("a")],
  ["u1-item-1.jpg", Buffer.from("b")],
];
const now = new Date("2026-01-02T05:00:00Z");

const ok = await drill(store(new Map([[older, Buffer.from("junk")], [newest, good], ...photos()])), "main", now);
check("a good snapshot passes", ok.problems.length === 0, ok.problems.join("; "));
check("the newest snapshot is used", ok.key === newest, ok.key);
check("its age is reported", ok.ageHours === 5, ok.ageHours);
const dated = store(new Map([[newest, good], ...photos()]));
dated.list = async (prefix) =>
  [...dated.objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, lastModified: new Date("2026-01-02T04:00:00Z") }));
check("the upload time gives the age when known", (await drill(dated, "main", now)).ageHours === 1);
check("rows are counted", ok.counts.items === 1 && ok.counts.users === 1);

const corrupt = await drill(store(new Map([[newest, Buffer.from("not a database".repeat(100))], ...photos()])), "main", now);
check("a corrupt snapshot fails", corrupt.problems.length > 0);

const lost = await drill(store(new Map([[newest, good], photos()[0]])), "main", now);
check("a missing photo fails", lost.problems.length === 1 && lost.missing.join() === "u1-item-1.jpg");

const wishFile = path.join(dir, "wishes.sqlite");
fs.writeFileSync(wishFile, good);
const wishDb = new DatabaseSync(wishFile);
wishDb.exec(`
  CREATE TABLE wishlist_items (id INTEGER PRIMARY KEY, owner_id INTEGER REFERENCES users(id), photo_path TEXT);
  INSERT INTO wishlist_items VALUES (1, 1, 'u1-item-w1.jpg');
`);
wishDb.close();
const withWish = fs.readFileSync(wishFile);
const wishSeen = await drill(store(new Map([[newest, withWish], ...photos(), ["u1-item-w1.jpg", Buffer.from("w")]])), "main", now);
const wishLost = await drill(store(new Map([[newest, withWish], ...photos()])), "main", now);
check(
  "a wish's photo is checked",
  wishSeen.problems.length === 0 && wishLost.missing.join() === "u1-item-w1.jpg",
  [...wishSeen.problems, ...wishLost.missing].join("; ")
);

const daily = "backups/smpl-daily-2026-01-02.sqlite";
const fromBackup = await drill(store(new Map([[daily, good], ...photos()])), "backup", now);
check("the daily copy is checked in the backup bucket", fromBackup.key === daily && fromBackup.problems.length === 0);
check("an empty bucket fails", (await drill(store(new Map()), "main", now)).problems.length === 1);

const main = store(new Map([photos()[0]]));
const backup = store(new Map([[daily, good], ...photos()]));
const plan = await restorePhotos(main, backup, false);
check("the plan lists only missing photos", plan.plan.join() === "u1-item-1.jpg");
check("the plan writes nothing", main.objects.size === 1);
const applied = await restorePhotos(main, backup, true);
check("--apply copies them", applied.copied === 1 && main.objects.has("u1-item-1.jpg") && !main.objects.has(daily));

const thumbed = "u1-item-2-1-t.jpg";
const emptied = store(new Map());
const kept = store(new Map([[thumbed, Buffer.from("c")], [`${thumbed}.thumb.jpg`, Buffer.from("d")]]));
const restored = await restorePhotos(emptied, kept, true);
check(
  "small copies are restored with their photos",
  restored.copied === 2 && emptied.objects.has(thumbed) && emptied.objects.has(`${thumbed}.thumb.jpg`)
);

console.log(`\nRestore drill tests: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
