# smpl. — Spec (`spec.md`)

**Implement Task 11 only.** Tasks 1–10 below are finished and kept for reference. Do not redo them.

If anything in Tasks 1–10 or in `specs.md` (an older, finished spec) conflicts with Task 11, **Task 11 wins**.

- **Repository:** `/home/tom/Repositories/smpl`. Task 11 is written against commit `4a876c9`.
- **Stack:** Next.js 15 App Router, React 19, TypeScript 5, Node 22 `node:sqlite`, Tailwind 3, Cloudflare R2 through `@aws-sdk/client-s3`.
- Line numbers drift as you edit. Find code by function name or quoted text.

---

## Task 11 — Backup and photo storage safety (current work)

### Goal

Photos live in the R2 bucket root, one object each. Database snapshots live under `backups/`. That layout is fine and stays. Fix these four problems:

| # | Problem | Fix |
|---|---|---|
| 1 | Only the newest 14 snapshots are kept, at most one per 5 minutes, so about 70 minutes of editing can erase all older history. | Also keep one snapshot per day for 30 days. |
| 2 | `getFile` returns `null` on any R2 error, so an outage at first startup looks like "no backup". The app starts empty, and its next backup overwrites `smpl-latest`. | Report errors as errors, and refuse to start. |
| 3 | Deleting a photo removes it at once, so restoring an older database leaves broken images. | Delay photo deletion by 30 days. |
| 4 | Orphan cleanup scans only the local disk, never R2. | Scan R2 as well. |

### Rules

1. Never modify anything in `data/` or `.env.local`. Never contact the real R2 bucket, including from tests.
2. Migrations must not lose data. Add a new version; do not edit versions 1–4.
3. Add no npm dependencies.
4. Keep `lib/db.ts` as the barrel for `lib/db/*`.
5. `scripts/run-tests.mjs` lists every compiled file and suite, and `Dockerfile` copies `lib/*.ts` files one by one. Update them if you add files. This task needs no new `lib/` files.
6. Relative imports in `lib/` keep their `.ts` extension.
7. Work on a new branch: `git switch -c backup-photo-safety`. Do not push, deploy, or change anything in Plane.
8. Snapshot stamps are UTC by design. The local-date rule for user-facing dates does not apply to them.

#### Out of scope

- Moving photos to a new prefix, or bundling them.
- Compressing snapshots or reducing the number of uploads per backup.
- Copying photos to a second bucket.
- Changing the 5-minute backup interval.
- Changing UI text.


### 11.1 Snapshot retention (`lib/backup.ts`)

Keep `BACKUP_RETENTION = 14`. Add `DAILY_BACKUP_RETENTION_DAYS = 30` and an exported pure function:

```ts
export function selectStaleBackupStamps(stamps: string[], now: Date): string[]
```

Stamps look like `2026-12-23T03-00-00-000Z`, so they sort chronologically and the first 10 characters are the UTC date. A stamp is kept if either is true:

- It is one of the 14 newest.
- It is the newest stamp of its UTC date, and that date is one of the 30 UTC dates ending today (today included).

Everything else is stale. Input may be unsorted or contain duplicates.

`pruneTimestampedBackups` uses this function and deletes both the `.sqlite` and `.json` object of each stale stamp. It must never touch the `*-latest.*` keys. A pruning failure stays a warning and does not fail the backup.

### 11.2 Fail safely when R2 is unavailable

#### 11.2.1 `getFile` (`lib/storage.ts`)

- Object missing (`NoSuchKey`): return `null`, as now.
- Any other R2 error: keep the existing local-file fallback. If there is no local file, **throw** `StorageUnavailableError`, a new exported `Error` subclass with the original error as `cause`.

Update the callers:

- `app/api/photos/[name]/route.ts`: catch `StorageUnavailableError` and return 503 with `Cache-Control: no-store`.
- `app/api/items/[id]/duplicate/route.ts`: its existing `try/catch` already handles this. No change.

#### 11.2.2 Startup restore (`lib/backup.ts`, `instrumentation.ts`)

`tryRestoreDatabaseFromStorage` returns early, as now, if a local database exists or R2 is not configured. Otherwise, for each candidate key in the existing order:

- `null`: the object does not exist. Try the next key.
- Non-empty file: restore it and return `true`.
- Empty file, or any error reading or writing: throw. Do not try the next key, because an older candidate must not silently replace a newer one.

Return `false` and start empty only when every candidate is confirmed missing.

In `instrumentation.ts`, if the restore throws, log an error saying that startup was stopped to protect existing backups, then call `process.exit(1)`. Do not swallow the error. The container restart policy handles retries.

#### 11.2.3 Manual restore (`scripts/restore-db.mjs`)

Apply the same rule: on an error or an empty file, print it, set `process.exitCode = 1` and stop without trying the next key. Leave the current local database in place when the download fails.

### 11.3 Delayed photo deletion

#### 11.3.1 Schema version 5

Add `migrateV5` in `lib/db/migrations.ts`, following the pattern of `migrateV4`, and add the same table to `lib/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS photo_trash (
  path       TEXT PRIMARY KEY,
  owner_id   INTEGER NOT NULL,
  trashed_at INTEGER NOT NULL  -- Unix milliseconds
);
CREATE INDEX IF NOT EXISTS idx_photo_trash_time ON photo_trash(trashed_at);
```

`owner_id` deliberately has no foreign key: a row may outlive its user while a failed deletion is retried. Use `0` when the owner is unknown.

Put the small query helpers for this table in `lib/db/items.ts`. Include a reference check that covers both `items.photo_path` and `users.avatar_path`.

#### 11.3.2 Storage functions (`lib/storage.ts`)

- **`deleteFile`** returns `Promise<boolean>`: `true` when the file is gone or was already missing, and `false` when the R2 or local deletion failed. Log failures. It still never throws.
- **`PHOTO_TRASH_DAYS = 30`**, exported.
- **`trashPhoto(path, ownerId)`** replaces `safeDeleteItemPhoto`. It does nothing for an empty path or a photo that is still referenced. Otherwise it inserts a `photo_trash` row with the current time. If a row already exists, keep its original time. Then it runs `purgeExpiredPhotos` with a limit of 10, so expired files are removed without a cron job. A purge failure must not fail the request.
- **`purgeExpiredPhotos({ now?, limit? })`** processes rows older than 30 days, oldest first:
  - Referenced again: remove the row and keep the file.
  - Otherwise: call `deleteFile`. Remove the row only if it returned `true`, so failures are retried.
  - Return `{ deleted, errors }`.

#### 11.3.3 Callers

Always call `trashPhoto` **after** the database change.

| File | Change |
|---|---|
| `app/api/items/[id]/route.ts` (PATCH and DELETE) | `safeDeleteItemPhoto` → `trashPhoto` |
| `app/api/items/[id]/photo/route.ts` | same |
| `app/api/items/bulk/route.ts` | same |
| `app/api/items/[id]/auto-photo/route.ts` | same for `previousPath`. Keep the immediate `deleteFile(filename)` for the new file that was never attached. |
| `app/api/user/avatar/route.ts` (POST) | Save the new file, update the user, then trash the old avatar. It currently deletes the old one first. |
| `app/api/user/avatar/route.ts` (DELETE) | Update the user, then trash the old avatar. |

Remove `safeDeleteItemPhoto` once nothing uses it.

#### 11.3.4 Account deletion stays immediate

Someone who deletes their account must not have photos kept for another 30 days.

- `deleteUserAccount` (`lib/db/users.ts`) also adds the paths of that owner's `photo_trash` rows to `photoPaths`, and deletes those rows, in the same transaction.
- `app/api/user/account/route.ts` keeps deleting files immediately. If `deleteFile` returns `false`, insert a `photo_trash` row with `trashed_at = 0` so the next purge retries it.

### 11.4 Orphan cleanup covers R2 (`cleanupOrphanedPhotos`)

An orphan is a stored photo with no referencing item or avatar and no `photo_trash` row. Cleanup **moves orphans to the trash** instead of deleting them. This also protects an upload whose database row has not been written yet.

1. Scan local files in `UPLOAD_DIR`, as now (skip dotfiles and directories).
2. If R2 is configured, also scan it with `listFiles("u")`. Consider only keys matching `/^u\d+-(item|avatar)-[^/]+$/`. Never touch any other key, especially `backups/`.
3. Insert a `photo_trash` row for each orphan. Take the owner from the `u<id>-` prefix, or use `0`. Count a photo found in both places once.
4. Run `purgeExpiredPhotos` without a limit.

If listing R2 fails, let the error propagate so the endpoint returns its existing 500.

`CleanupResult` becomes `{ scanned, trashed, deleted, errors }`. `freedBytes` is removed; only the operator endpoint returns it.


### 11.5 Tests

**Update existing tests:**

- `tests/features.test.ts` and `tests/permissions.test.ts` expect cleanup to delete orphans at once. They should now expect: the first cleanup trashes orphans and leaves the files, and a purge with `now` 31 days later deletes them. Active photos survive both.
- `tests/lifecycle.test.ts` expects schema version 4. Change it to 5.

**Add to `tests/backup.test.ts`** for `selectStaleBackupStamps`:

- 20 snapshots in one day keep the 14 newest.
- A burst of 14 snapshots today does not remove the daily snapshot from each earlier day.
- Within an older day, only the newest snapshot is kept.
- Day 30 is kept and day 31 is stale, given 14 newer snapshots.
- The 14 newest are kept even if all are older than 30 days.
- Unsorted and duplicate input works.

**Add `tests/storage-r2.test.ts`** and register it in `scripts/run-tests.mjs`. Use an in-memory fake client, with no network:

- Export `setS3ClientForTesting(client)` from `lib/storage.ts`.
- `isS3Configured` is computed at import, so set dummy `R2_*` variables first, then load the modules with `await import(...)`.

Cover:

- `getFile`: missing object returns `null`; other errors throw `StorageUnavailableError`.
- Startup restore: all keys missing returns `false`; an error or empty file throws, creates no database file and does not try the next key; a valid snapshot is restored.
- `trashPhoto`: the file remains, a referenced photo is not trashed, and trashing twice keeps the first time.
- `purgeExpiredPhotos`: keeps a file at 29 days, deletes at 31, spares a photo that is referenced again, and keeps the row when deletion fails.
- Cleanup: trashes an R2 orphan, and ignores `backups/` and unrecognised keys.
- Pruning: deletes both files of a stale pair and never a `-latest` key.

**Add to `tests/account.test.ts`:** account deletion returns the user's trashed photo paths, removes those rows, and leaves other users' rows alone.

### 11.6 Documentation

In `README.md`, add a short backup section covering: what is kept (the 14 newest, plus one per day for 30 days), the 30-day photo delay, startup stopping when R2 cannot be read, and that photos have no copy outside the main bucket.

### 11.7 Done when

- `npm run check`, `npm run lint` and `npm run smoke` all pass (`smoke` includes the production build).
- `git grep safeDeleteItemPhoto -- app lib` finds nothing.
- `git status` shows no changes under `data/`.
- Your final report lists anything skipped or changed from this spec.

---

# Finished work: Tasks 1–10 (reference only)

These tasks covered every open ticket in the Plane project **GOSMPL** as of 2026-12-22: GOSMPL-5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19.

- **Repository:** `/home/tom/Repositories/smpl`, written against commit `ff738ed`.
- **Stack:** Next.js 15 App Router, React 19, TypeScript 5, Node 22 `node:sqlite`, Tailwind 3.
- **Not the same file as `specs.md`,** which is the finished earlier remediation. Its invariants still apply; the ones that matter here are repeated below.

Line numbers are from `ff738ed` and drift as you edit. Find code by the quoted text.

---

## 0. Rules for Tasks 1–10

1. Work on a new branch: `git switch -c gosmpl-open-tickets`. Commit once per numbered task, with the ticket id in the message. **Do not push, deploy, or change anything in Plane.**
2. Do the tasks **in order**. Task 1 is the safety net for the refactor in Tasks 6 and 7.
3. Never touch `data/` or `.env.local`. Never print or commit a secret.
4. **Money:** `null` means "never recorded" (shows `—`); `0` means free. Never turn a blank into `0`.
5. **Dates** are local `YYYY-MM-DD` strings. Use `lib/dates.ts`, never `toISOString().slice(0, 10)`.
6. Colours come from the tokens in `tailwind.config.ts`. No stock Tailwind colours, no hex values.
7. **Never build a Tailwind class name from pieces** (`` `bg-${x}` ``). Tailwind only generates classes it can read as complete strings. That is the bug in Task 2.
8. In `lib/`, relative imports use explicit `.ts` extensions. A new `lib/*.ts` file with a test must be added to `scripts/run-tests.mjs`.
9. The only new dependency is `playwright`, as a dev dependency (Task 1).
10. If the code contradicts this spec, keep existing behaviour, do the smallest thing that satisfies the ticket, and say so in your final report.

### Checks

After **every** task:

```bash
npx tsc --noEmit
npm run lint
npm test
```

After every task that changes the UI, also:

```bash
node scripts/contrast-check-css.mjs app/globals.css templates/contrast-pairs.json
node scripts/token-coverage.mjs
npm run smoke
```

These may run in parallel, except that `npm run smoke` runs `next build`, so do not run it beside `npm run build` or a running `next dev` (they share `.next`).

Baseline at `ff738ed`: all green, with exactly three lint warnings. Task 6 removes those three. Never add new ones.

### Order

| Task | Ticket | What |
|---|---|---|
| 1 | GOSMPL-7 | Browser smoke test |
| 2 | GOSMPL-15 | Category tag backgrounds |
| 3 | GOSMPL-16 | Lora everywhere |
| 4 | GOSMPL-14, 18, 19 | Inventory table: Value, duplicate button, Brand width |
| 5 | GOSMPL-13, 17 | Top navbar and flow chart |
| 6 | GOSMPL-5 | Split the four table clients |
| 7 | GOSMPL-8 | Wishlist edit sheet |
| 8 | GOSMPL-11 | Paste images |
| 9 | GOSMPL-12 | Automatic photos |
| 10 | GOSMPL-10 | Cooldown reminders on the hosted app |

---

## Task 1 — GOSMPL-7: browser smoke test

This file already passes against `ff738ed`, so any later failure is a regression you introduced.

1. `npm install --save-dev --save-exact playwright@1.66.1`
2. `npx playwright install chromium`
   If the download is impossible, set `SMOKE_CHROMIUM` to an existing Chromium binary (look under `~/.cache/ms-playwright/`).
3. In `package.json`, add to `scripts`: `"smoke": "next build && node scripts/smoke.mjs"`. Leave `check` alone.
4. Create `scripts/smoke.mjs` exactly as below.
5. In `README.md`, next to the existing `npm test` documentation, add: `npm run smoke` builds the app and clicks through the five main screens in a headless browser, using a throwaway database.

Keep it one file and one fixture user. Do not add filter coverage.

```js
/**
 * Browser smoke test: one fixture user, five main screens.
 *
 *   npm run smoke          # builds, then runs this file
 *
 * Runs `next start` against a throwaway data directory. It never touches
 * data/, and it blanks every credential .env.local could supply, so no
 * payment, email, storage or photo-search service is ever called.
 *
 * Set SMOKE_CHROMIUM=/path/to/chrome to use an existing browser.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const EMAIL = "smoke@example.com";
const PASSWORD = "smoke-test-password";
const ITEM = "Smoke test lamp";
const LOCATION = "Hall closet";
const WISH = "Smoke test espresso machine";

if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.error("No production build found. Run `npm run smoke`, or `npm run build` first.");
  process.exit(1);
}

const BLANK = [
  "STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET",
  "R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL",
  "S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_BUCKET", "S3_PUBLIC_URL",
  "RESEND_API_KEY", "EMAIL_WEBHOOK_URL", "CRON_SECRET",
  "OPENVERSE_CLIENT_ID", "OPENVERSE_CLIENT_SECRET",
];

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-smoke-"));
const port = await freePort();
const base = `http://localhost:${port}`;
let log = "";
const server = spawn(
  process.execPath,
  [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)],
  {
    cwd: ROOT,
    env: {
      ...process.env,
      ...Object.fromEntries(BLANK.map((k) => [k, ""])),
      SMPL_DATA_DIR: dataDir,
      DECLUTTER_DATA_DIR: dataDir,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  }
);
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

let browser;
let current = "start the server";
const step = async (name, fn) => {
  current = name;
  await fn();
  console.log(`  ok   ${name}`);
};
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

let failed = false;
try {
  await step("start the server", async () => {
    for (let i = 0; i < 120; i++) {
      if (server.exitCode !== null) throw new Error("next start exited early");
      const ok = await fetch(`${base}/welcome`).then((r) => r.ok, () => false);
      if (ok) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("server did not answer within 30s");
  });

  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Smoke" }),
  });
  assert(res.status === 201, `fixture registration returned ${res.status}`);

  browser = await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10_000);
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  const row = (name) => page.locator("tbody tr", { hasText: name });
  const money = page.locator('a[title="Money not spent by skipping wishlist purchases"]');

  await step("sign in and land on the dashboard", async () => {
    await page.goto(`${base}/auth/login`);
    await page.fill("#email", EMAIL);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(`${base}/`);
    await page.getByRole("heading", { name: "Items by category" }).waitFor();
  });

  await step("add an item with a name, a value and a location", async () => {
    await page.goto(`${base}/items/new`);
    await page.fill("#name", ITEM);
    await page.fill("#currentValue", "42");
    await page.fill("#location", LOCATION);
    await page.getByRole("button", { name: /^Add item/ }).click();
    await page.waitForURL(/\/items\/\d+$/);
    await page.getByText("$42", { exact: true }).first().waitFor();
  });

  await step("the item shows on Inventory", async () => {
    await page.goto(`${base}/items`);
    await row(ITEM).getByText(LOCATION).waitFor();
  });

  await step("the item shows on a narrow Inventory", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: `Open ${ITEM}` }).waitFor();
    await page.getByText(LOCATION).locator("visible=true").first().waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    assert(overflow <= 0, `page scrolls sideways by ${overflow}px at 390px`);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("stage it to Purgatory with the flame action", async () => {
    await row(ITEM).getByRole("button", { name: "Move to Purgatory" }).click();
    await row(ITEM).waitFor({ state: "detached" });
    await page.goto(`${base}/purgatory`);
    await row(ITEM).waitFor();
  });

  await step("restore it to Inventory", async () => {
    await row(ITEM).getByRole("button", { name: "Restore back to inventory" }).click();
    await row(ITEM).waitFor({ state: "detached" });
    await page.goto(`${base}/items`);
    await row(ITEM).waitFor();
  });

  await step("add a wishlist item", async () => {
    await page.goto(`${base}/wishlist`);
    await page.getByLabel("Quick add wishlist item").fill(WISH);
    await page.getByLabel("Price", { exact: true }).fill("300");
    await page.getByLabel("Price", { exact: true }).press("Enter");
    await row(WISH).waitFor();
  });

  await step("skip it: money-not-spent goes up", async () => {
    await row(WISH).getByRole("button", { name: "Remove from wishlist" }).click();
    await page.getByRole("button", { name: /\$300 kept by skipping 1 purchase/ }).waitFor();
    await row(WISH).waitFor({ state: "detached" });
  });

  await step("undo: money-not-spent goes back down", async () => {
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await row(WISH).waitFor();
    await page.getByRole("button", { name: /kept by skipping/ }).waitFor({ state: "detached" });
    await page.reload();
    await row(WISH).waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    assert((await money.innerText()).includes("$0"), "navbar total did not return to $0");
  });

  await step("Account shows the plan card with no “Coming soon”", async () => {
    await page.goto(`${base}/account`);
    const card = page.locator("#subscription");
    await card.getByRole("heading", { name: /Membership & plan/ }).waitFor();
    assert(!/coming soon/i.test(await card.innerText()), "plan card still says Coming soon");
  });

  await step("no uncaught page errors", async () => {
    assert(pageErrors.length === 0, pageErrors.join("; "));
  });
} catch (err) {
  failed = true;
  console.error(`  FAIL ${current}\n       ${err instanceof Error ? err.message : err}`);
  console.error(`\nserver log (tail):\n${log.slice(-2000)}`);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = new Promise((r) => server.once("exit", r));
    server.kill("SIGTERM");
    await exited;
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(failed ? "\nSmoke test failed." : "\nSmoke test passed.");
process.exit(failed ? 1 : 0);
```

**Done when** `npm run smoke` prints `Smoke test passed.` Prove it can fail: temporarily change `"$42"` to `"$43"`, confirm exit code 1, and revert.

---

## Task 2 — GOSMPL-15: category tag backgrounds

**Cause (confirmed in the built CSS):** `chipStyle()` in `lib/format.ts` returns `` `bg-chip-${i}-soft text-chip-${i}` ``. Tailwind never sees a complete class name, so none of the 16 chip classes are generated. Every category, subcategory and year tag loses its colour, on every page.

In `lib/format.ts`, replace the function and its comment:

```ts
/**
 * The chip palette: eight muted Warm Paper pairs, each a text colour with
 * a matching soft surface. Chips are labels, not signals, so they stay
 * low-saturation and never use a stock Tailwind colour.
 *
 * Written out in full on purpose. Tailwind only generates classes it can
 * find as complete strings, so building these from a number drops them all.
 */
const CHIP_STYLES = [
  "bg-chip-1-soft text-chip-1",
  "bg-chip-2-soft text-chip-2",
  "bg-chip-3-soft text-chip-3",
  "bg-chip-4-soft text-chip-4",
  "bg-chip-5-soft text-chip-5",
  "bg-chip-6-soft text-chip-6",
  "bg-chip-7-soft text-chip-7",
  "bg-chip-8-soft text-chip-8",
] as const;

export function chipStyle(n: number): string {
  return CHIP_STYLES[(n - 1) % CHIP_STYLES.length];
}
```

`CHIP_STYLES` must be above `CATEGORY_STYLES`, which calls `chipStyle` when the module loads. The year chips under Acquired and Est. EOL regain colour too. That is intended.

**Test** — in `tests/security.test.ts`, which already uses `check`, import `fs` from `node:fs` and `path` from `node:path`, then add:

```ts
const formatSource = fs.readFileSync(path.join(process.cwd(), "lib", "format.ts"), "utf8");
for (let i = 1; i <= 8; i++) {
  check(`chip ${i} is a literal Tailwind class`, formatSource.includes(`"bg-chip-${i}-soft text-chip-${i}"`));
}
```

**Done when**, after a build, `grep -c "bg-chip-1-soft" .next/static/css/*.css` is not 0, and tags on `/items` have a coloured background in light and dark mode.

---

## Task 3 — GOSMPL-16: Lora everywhere

**Decision from Tom:** bring back **Lora**, the font used before the 16 December redesign, for the whole app: tables, filters, sorts, controls *and* headings. Inter and Fraunces both go.

### 3.1 Build the font file

Lora is under the SIL Open Font License. It must be self-hosted; do not use `next/font/google`.

```bash
T=$(mktemp -d)
curl -fsSL -o "$T/Lora.ttf" 'https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora%5Bwght%5D.ttf'
curl -fsSL -o fonts/Lora-OFL.txt 'https://raw.githubusercontent.com/google/fonts/main/ofl/lora/OFL.txt'
python3 -m fontTools.subset "$T/Lora.ttf" --output-file=fonts/Lora-Variable.woff2 --flavor=woff2 --layout-features='*' --unicodes='U+0020-007E,U+00A0-017F,U+0192,U+02C6,U+02DA,U+02DC,U+2013,U+2014,U+2018-201A,U+201C-201E,U+2020-2022,U+2026,U+2030,U+2032,U+2033,U+2039,U+203A,U+2044,U+20AC,U+2122,U+2212'
```

The result is about 42 KB. `--layout-features='*'` is required: Lora's default digits have different widths, and the `tnum` feature is what lines up number columns. fontTools is already installed on this machine. If it is missing, use a virtualenv (`pip install fonttools brotli`) outside the repo.

Then `git rm fonts/Inter-Variable.woff2 fonts/Fraunces-latin.woff2 fonts/Fraunces-latin-ext.woff2`.

### 3.2 Wire it up

`app/fonts.ts`, whole file:

```ts
import localFont from "next/font/local";

/**
 * Self-hosted type: no request ever leaves the server for Google Fonts.
 * Lora carries everything. Headings and UI share it, so --font-display is
 * an alias of --font-sans (see app/globals.css).
 */
export const lora = localFont({
  src: "../fonts/Lora-Variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "400 700",
});
```

The variable keeps the name `--font-sans` so every `font-sans` class and the share-card canvas keep working.

- `app/layout.tsx`: import `{ lora }`, and set `className={lora.variable}` on `<html>`.
- `app/globals.css`:
  - First line inside the light `:root` block: `--font-display: var(--font-sans);`
  - `body` font-family: `var(--font-sans), ui-serif, Georgia, Cambria, serif`
  - `.display` font-family: `var(--font-display), ui-serif, Georgia, Cambria, serif`. Remove `font-optical-sizing` and the Fraunces comments; Lora has no optical-size axis.
  - In `@layer base`, after `body`, add `kbd { font-family: inherit; }`. Without it the browser uses a monospace font for keyboard hints.
- `tailwind.config.ts`: `sans: ["var(--font-sans)", "ui-serif", "Georgia", "Cambria", "serif"]` and `display: ["var(--font-display)", "ui-serif", "Georgia", "Cambria", "serif"]`.
- `components/ShareWinModal.tsx`: the canvas fallbacks at the top of the file become `"Lora, Georgia, serif"` for both `sans` and `display`, and the `${sans}, system-ui, sans-serif` template becomes `${sans}, Georgia, serif`.
- `README.md` line 45 and `docs/LAUNCH_KIT.md` line 28: name Lora instead of Inter and Fraunces.
- Leave alone: `app/icon.svg`, `public/icon.svg`, `app/og/`, the inline fonts in `lib/email.ts`, and the deliberate `font-mono` in `ImportModal.tsx` and `LandingInteractive.tsx`.

### 3.3 Sort headers and arrows

Lora has no arrow glyphs, so arrows fall back to whatever font the device has. Draw the ones used as interface icons.

1. In `components/icons.tsx`, following `IconArrowLeft`, add:

   ```tsx
   export function IconArrowRight(props: IconProps) {
     return (
       <svg {...base(props)}>
         <path d="M5 12h14M13 6l6 6-6 6" />
       </svg>
     );
   }

   export function IconArrowUp(props: IconProps) {
     return (
       <svg {...base(props)}>
         <path d="M12 19V5M6 11l6-6 6 6" />
       </svg>
     );
   }

   export function IconArrowDown(props: IconProps) {
     return (
       <svg {...base(props)}>
         <path d="M12 5v14M6 13l6 6 6-6" />
       </svg>
     );
   }
   ```

2. `components/table/SortableTh.tsx`:
   - The heading `<button>` ignores the uppercase style of its `<th>`, because browsers reset `text-transform` on buttons. Add `uppercase tracking-[inherit]` to its classes, so sortable headings match "ACTIONS".
   - Replace the `▲`/`▼` text with `<IconArrowUp width={10} height={10} />` or `<IconArrowDown width={10} height={10} />` inside the same `aria-hidden` span, keeping the opacity classes.
3. Replace arrow characters used as interface icons, each with `aria-hidden="true"`, inside an `inline-flex items-center gap-1` parent where needed:
   - `components/TopNavbar.tsx`: `↑` and `↓` in both the desktop and mobile metrics (10px icons)
   - `app/(app)/page.tsx`: `View all →`
   - `components/CategoryHierarchyChart.tsx`: both `← All categories` buttons
   - `components/ItemEditorDrawer.tsx` and the wishlist "View item" notice: `&rarr;`
   - `components/CommandPalette.tsx`: the `↑` and `↓` keys
4. Leave `⌘` and `↵` as text. They are key names, and a system fallback is correct. Leave `lib/email.ts` and the landing page copy as they are.

**Done when** computed `font-family` starts with `lora` on table cells, `select`, `input`, `button` and headings, and `git grep -nE "Inter|Fraunces" -- app components lib README.md docs` finds only `icon.svg` and unrelated words such as `Interval`.

---

## Task 4 — GOSMPL-14, 18, 19: the Inventory table

These belong together: Lora is wider, and with all three done the table fits exactly at 1440px. At 1280px it scrolls sideways inside its card, as wide tables already do. The *page* must never scroll sideways.

**GOSMPL-14, remove Value from the `/items` table**

- `lib/sort.ts`: delete the `value` entry from `SORT_COLUMNS`. **Keep** `"value"` in `SortKey`, `DEFAULT_DIRECTION` and the comparator. Existing tests use them, and so do old `?sort=value` links.
- `app/(app)/items/ItemsClient.tsx`: delete the `{/* Value */}` `<td>`, and `formatMoney` from the import if it becomes unused.
- Keep the value in the edit drawer, on the item page, in the phone card list, and in the Purgatory table. The ticket names only this table.

**GOSMPL-18, remove the duplicate button from the row**

- `app/(app)/items/ItemsMobileList.tsx`: remove the Duplicate button from `ItemQuickActions`, the `onDuplicate` and `duplicateBusy` props from both components, and the `IconCopy` import.
- `app/(app)/items/ItemsClient.tsx`: remove `handleDuplicate`, `duplicateBusy` and the props that passed them.
- **Keep** Duplicate in the edit drawer (`onDuplicated` stays wired) and on the item page, along with its API route.

**GOSMPL-19, widen Brand**

- In the `SORT_COLUMNS.map` heading, add a case for `col.key === "brand"`: `"min-w-[150px] px-3 sm:px-4"`.
- Add `min-w-[150px]` to the Brand `<td>`, and change its `widthClass` from `w-[120px]` to `w-[140px]`.

**Done when**, at 1440×900, the Actions column is fully visible, "Otterbox Commuter" fits on one line, and each row has two actions (flame, delete).

---

## Task 5 — GOSMPL-13 and GOSMPL-17

### 5.1 GOSMPL-13: no bar behind the top navbar (`components/TopNavbar.tsx`)

Keep every element, in its current position. Remove only the bar.

- `<header>`: replace `sticky top-0 z-30 border-b border-line bg-shell/90 backdrop-blur` with `relative`.
- Mobile metrics row: replace `border-t border-line-soft bg-paper/60 px-2 py-1.5` with `px-2 py-1.5`.
- Leave the metric cards' own borders and backgrounds. They are elements, not the bar.

The header now scrolls with the page. This is deliberate: without a background, a sticky title would sit on top of table text and be unreadable. Do not keep it sticky.

Search for other code that assumes a sticky header (`grep -rn "top-\[\|top-1[0-9]\|scroll-mt" app components`) and adjust only what is visibly wrong.

### 5.2 GOSMPL-17: no labels on the flow chart (`components/CategoryHierarchyChart.tsx`)

Only `CategorySankey` changes. `CategoryBarsMobile` is a labelled bar list and stays as it is.

1. Delete all four `<text>` elements in the SVG: the drilled category label, the drilled subcategory labels, the category labels and the subcategory labels, with their `h >= 11` / `h >= 12` conditions.
2. Remove variables this leaves unused. `midY` is still needed for category nodes, where it is passed to `handleDrillCategory`.
3. With no visible label, give each node group an `aria-label` such as `Kitchen: 12 items, $340 (25%)`.
4. Make the hover text above the chart bigger, and stop it moving the chart:
   - Outer bar: from `flex flex-wrap items-center justify-between gap-2 text-xs` to `flex flex-col gap-2 text-sm`.
   - Inspection line: `min-h-[20px]` becomes `min-h-[28px]`. The category and subcategory readouts get `text-[15px]`. The two idle hints go from `text-[11px]` to `text-[13px]`.
   - Count/value toggle: add `self-start`.

**Done when** the desktop chart has no text inside the SVG, hovering any ribbon or bar shows its name, count, value and share above the chart, and the chart does not move while hovering.

---

## Task 6 — GOSMPL-5: split the four table clients

A pure refactor. **No visible change**: inline editing, bulk actions, undo toasts, filters, URL syncing and phone lists all behave as before. Move code; do not rewrite it.

Target: each `*Client.tsx` is state plus page shell, roughly 250–400 lines.

General rules:

- New components are presentational. They receive data and callbacks and never call `fetch`.
- Move the row JSX unchanged, then replace closures with props.
- Every new file starts with `"use client";`, except pure helper modules.
- Name inline-edit state the same way everywhere:

  ```ts
  export interface CellEditing {
    isEditing: (itemId: number, field: string) => boolean;
    start: (itemId: number, field: string) => void;
    cancel: () => void;
    save: (itemId: number, patch: Record<string, unknown>) => void;
  }
  ```

  Put it in `components/table/useCellEditing.ts`, with a hook `useCellEditing(save): CellEditing` that owns the `editingCell` state. `save` clears the open cell first and then calls the page's own save function, which keeps its error handling.

Every table component takes these shared props, plus those listed:

```ts
interface SharedTableProps<T, K> {
  items: T[];                       // the current page only
  sort: { key: K; direction: "asc" | "desc" };
  onSort: (key: K) => void;
  selectedIds: Set<number>;
  allPageSelected: boolean;
  onToggleOne: (id: number) => void;
  onToggleAll: () => void;
  editing: CellEditing;
}
```

| New file | Takes from | Extra props |
|---|---|---|
| `items/ItemsTable.tsx` | the desktop `<table>`, `InlineValueCell`, `QUALITY_OPTIONS`, `USAGE_OPTIONS` | `totalCount` (for the caption), `categoryOptions`, `subOptions`, `onOpen`, `onMoveToPurgatory`, `onDelete` |
| `items/ItemsDialogs.tsx` | the bulk bar and all confirm/category dialogs | selected count, busy flags, open flags, handlers |
| `purgatory/PurgatoryTable.tsx` | the desktop `<table>`, `COLUMNS` | `busyId`, `categoryChoices`, `subOptions`, `onOpen`, `onRestore`, `onOffload`, `onDelete` |
| `purgatory/PurgatoryDialogs.tsx` | the bulk bar and dialogs | as above |
| `offloaded/OffloadedTable.tsx` | the desktop `<table>`, `COLUMNS`, `STATUS_OPTIONS`, `CELL*`, `QUARTER_CHIP` | `saleAmounts`, `busyId`, `optionsForCategory`, `optionsForSubcategory`, `onOpen`, `onRestore`, `onDelete` |
| `offloaded/OffloadedFilterBar.tsx` | the search and filter header | filter values and setters, `onShare` |
| `wishlist/WishlistTable.tsx` | the desktop `<table>`, `COLUMNS`, `CELL*`, `CooldownRing`, `clampPriority`, `clampCooldown` | `categoryOptions`, `subOptions`, `onOpen`, `onSkip`, `onConvert` |
| `wishlist/WishlistToolbar.tsx` | the summary, search and filter header | totals, filter values and setters, `onShowAvoided`, `onToggleAdd` |
| `wishlist/WishlistDialogs.tsx` | the bulk bar and dialogs | as above |
| `wishlist/wishlist-list.ts` | the body of the `filteredItems` memo | pure `filterAndSortWishlist(items, filters, sort)` |

All paths are under `app/(app)/`. The wishlist edit modal is **not** extracted here: Task 7 replaces it. `WishlistClient.tsx` therefore reaches its target only after Task 7.

Do the tables one at a time, in this order: Offloaded, Purgatory, Items, Wishlist. Run the checks after each.

Watch for:

- In Purgatory the whole row opens the drawer. Keep `stopPropagation` on the checkbox, age and action cells.
- In `ItemsClient.tsx`, `ItemEditorDrawer` already closes on Escape. Keep the existing duplicate listener unless you can show that it is redundant.

**Lint warnings, fixed in the same task**

1. `WishlistClient.tsx`, effect missing `initialItems`: `wishlist/page.tsx` always passes `initialItems`. Make the prop required, initialise `items` from it, remove `if (!initialItems) load();`, and start `loading` as `false`. The effect then only reads the URL and `[]` is correct. `load()` stays for use after adding or undoing.
2. `components/ui.tsx`: delete the unused `ReactNode` import.
3. `components/UserAvatar.tsx`: keep the `<img>` and put this above it, matching `ItemPhoto`:

   ```tsx
   // Served by an authenticated route, which the next/image optimizer cannot call.
   // eslint-disable-next-line @next/next/no-img-element
   ```

**Done when** `npm run lint` reports 0 warnings, the smoke test passes, and `ItemsClient`, `PurgatoryClient` and `OffloadedClient` are each about 400 lines or fewer.

---

## Task 7 — GOSMPL-8: one edit sheet for the wishlist too

### 7.1 Extract the shell

Create `components/EditorSheet.tsx` from the outer markup of `ItemEditorDrawer`: backdrop, `role="dialog"`, slide-over form, header with close button, scrolling body, footer.

```ts
export interface EditorSheetProps {
  title: string;
  /** Small line under the title, e.g. the "View full item page" link. */
  subtitle?: ReactNode;
  error: string | null;
  busy: boolean;
  /** False while a nested dialog is open, so Escape closes only that one. */
  closeOnEscape?: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  /** The row of secondary actions above Cancel / Save. */
  actions: ReactNode;
  children: ReactNode;
  /** Rendered outside the form, e.g. a ConfirmDialog. */
  dialogs?: ReactNode;
}
```

It owns backdrop-click close, the Escape listener, `handleFormQuickSave`, the error box, and the Cancel and Save buttons (including "Saving…" and the `⌘↵` hint). Use `useId()` for the title id.

Refactor `ItemEditorDrawer` onto it with no visible change. It keeps its fields, requests and desktop-only name focus.

### 7.2 `app/(app)/wishlist/WishlistEditorSheet.tsx`

```ts
interface WishlistEditorSheetProps {
  item: WishlistItem | null;        // open while non-null
  currencySymbol: string;
  categoryNames: string[];
  subOptions: (category: string, current?: string) => string[];
  onClose: () => void;
  onSaved: (item: WishlistItem) => void;
  onSkip: (item: WishlistItem) => void;      // counts as money not spent
  onRemove: (item: WishlistItem) => void;    // does not count
  onConvert: (item: WishlistItem) => void;   // opens the existing convert modal
}
```

- **Fields**, same as today's modal: name (required), price, category and subcategory (text inputs with datalists), priority (ring, slider, number), cooldown days, store link, notes. Keep the `edit-*` ids and labels.
- **Move in** all `edit*` state, the submit handler and the focus effect from `WishlistClient`. Reset fields only when `item?.id` changes, as `ItemEditorDrawer` does.
- **Save** sends the same PATCH body. On success call `onSaved(data.item)` and close. The parent replaces that item in its list instead of reloading everything.
- **Actions:** "Skip (count as saved)", "Remove without counting" and "Bought". Each closes the sheet, then calls its handler, so the undo toast is not hidden.
- Keep `WishlistConvertModal`. Buying is a separate action.

### 7.3 Opening it

- **Desktop:** clicking anywhere on a row opens the sheet (`onClick` on `<tr>`, plus `cursor-pointer`). Keep the name as a real `<button>` for keyboard users. Call `stopPropagation` on the checkbox cell, store link, "Edit"/"Add link" buttons, action buttons and any open inline editor. `InlineCell` already stops propagation. Inline editing stays.
- **Phone:** tapping the text area of a card opens the sheet. The checkbox, store link, Skip and Bought do not. The card's Edit button currently shows a trash icon; change it to `IconPencil`.
- Delete the old modal and its state from `WishlistClient.tsx`.

**Smoke test:** in `scripts/smoke.mjs`, insert this step directly before "skip it":

```js
  await step("a wishlist row opens the edit sheet", async () => {
    await row(WISH).click({ position: { x: 200, y: 8 } });
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: /Skip/ }).waitFor();
    await sheet.getByRole("button", { name: /Remove without counting/ }).waitFor();
    await sheet.getByRole("button", { name: /Bought/ }).waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
  });
```

If the click lands on a control, change the position, not the behaviour.

**Done when** the sheet opens from a row at 1440px and from a card at 390px, all three actions work with undo where they had it, and `WishlistClient.tsx` is about 400 lines or fewer.

---

## Task 8 — GOSMPL-11: paste images into items

Paste real image data, not image URLs. Works in the edit drawer and on the add/edit item form.

### 8.1 `lib/clipboard-image.ts`

Pure, no React:

```ts
/** The part of DataTransfer we read, so tests can pass a plain object. */
export interface ClipboardLike {
  files: ArrayLike<File>;
  getData: (type: string) => string;
}

/**
 * The image on the clipboard, or null when this paste should be left alone.
 *
 * Copying from a spreadsheet or a document puts text AND a picture of it on
 * the clipboard. In a text field the person wants the text.
 */
export function imageFromClipboard(data: ClipboardLike | null, inTextField: boolean): File | null {
  if (!data) return null;
  if (inTextField && data.getData("text/plain").trim() !== "") return null;
  return Array.from(data.files).find((f) => f.type.startsWith("image/")) ?? null;
}
```

### 8.2 `components/useImagePaste.ts`

```ts
export function useImagePaste(enabled: boolean, onImage: (file: File) => void): void
```

- While `enabled`, listen for `paste` on `window`. Keep `onImage` in a ref so the listener is not re-added on each render.
- `inTextField` is true when the event target is an `INPUT`, `TEXTAREA` or `isContentEditable` element.
- When `imageFromClipboard` returns a file, call `preventDefault()` and `onImage(file)`. Otherwise do nothing, so normal pasting is unaffected.

### 8.3 `components/PasteImageButton.tsx`

A `btn-secondary text-xs py-1.5 px-3` button labelled **Paste image**, for phones and for people who do not guess the shortcut. Props: `onImage`, `onError(message)`, `disabled`.

- Render it only after mount, and only if `navigator.clipboard?.read` exists.
- On click, call `navigator.clipboard.read()`, take the first `image/*` type and build `new File([blob], "pasted-image.png", { type: blob.type })` with the extension that matches the type.
- No image: `onError("There is no image on the clipboard.")`. Permission refused: `onError("Your browser blocked clipboard access. Press Ctrl+V or ⌘V instead.")`.

### 8.4 Use it

- **`ItemEditorDrawer.tsx`:** `useImagePaste(Boolean(item) && !confirmDelete && !photoBusy, uploadPhoto)`. Hooks must run before the `if (!item) return null` line, and `uploadPhoto` is defined after it, so route the call through a ref or move the function up. Add the button beside "Add photo", and the hint `or paste an image` in `text-[11px] text-muted`.
- **`ItemForm.tsx`:** extract the file input's `onChange` body into `choosePhoto(file: File)` and use it for the input, the hook and the button. Revoke the previous `blob:` preview URL when it is replaced and on unmount. Change the help text to `JPEG, PNG, WebP, AVIF up to 10MB. You can also paste an image.`
- Uploading still goes through `compressImage` and `POST /api/items/[id]/photo`. No server change.

**Tests** — `tests/clipboard.test.ts`, registered in `scripts/run-tests.mjs` with `lib/clipboard-image.ts`:

- an image outside a text field is returned
- an image alone inside a text field is returned
- text plus an image inside a text field returns null
- text plus an image outside a text field returns the image
- text only, a PDF only, and `null` all return null

**Done when** copying a picture from a web page and pressing Ctrl+V in the open drawer uploads it, and pasting text into Notes still pastes text.

---

## Task 9 — GOSMPL-12: automatic photos

### 9.0 Decisions already made

- **Source: Openverse**, chosen by Tom. Its photos are openly licensed, so they may be stored with a credit line. Do not scrape search engines, and do not add Google or Bing.
- **Coverage is patchy.** Many products have no match. No photo is better than a wrong photo, so matching is strict.
- **A person's own photo is never replaced.** The database enforces this, not just the interface.
- **It needs credentials.** Without `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` the feature is off and nothing changes. Anonymous access showed a limit of 10 searches a day.
- **Privacy.** A search sends the item's name and brand to Openverse, and nothing else. Users can turn it off.

| Situation | Result |
|---|---|
| Item created with no photo | Search once |
| Item edited, still no photo | Search, unless this name and brand were already searched |
| Name or brand edited, current photo is automatic | Search; replace only if something is found |
| Photo uploaded or pasted by the user | Never searched, never replaced |
| Automatic photo removed by the user | Not fetched again until the name or brand changes |
| Search failed or was rate limited | Not remembered; tried again at the next edit |
| Spreadsheet import, bulk actions | Never searched |

### 9.1 Database: migration v4 (`lib/db/migrations.ts`)

Copy the shape of `migrateV3` (BEGIN, COMMIT, ROLLBACK, `PRAGMA user_version = 4`), register it in `MIGRATIONS`, and use the existing `ensureColumn`:

```ts
/** v4: automatic item photos — where a photo came from, and who to credit. */
ensureColumn(d, "items", "photo_source", "photo_source TEXT NOT NULL DEFAULT ''");
ensureColumn(d, "items", "photo_credit", "photo_credit TEXT NOT NULL DEFAULT ''");
ensureColumn(d, "items", "photo_credit_url", "photo_credit_url TEXT NOT NULL DEFAULT ''");
ensureColumn(d, "items", "auto_photo_key", "auto_photo_key TEXT NOT NULL DEFAULT ''");
ensureColumn(d, "users", "auto_photos", "auto_photos INTEGER NOT NULL DEFAULT 1");
```

Add the same columns to `lib/schema.sql`. `photo_source` is `'auto'` or `''`. **Every photo that is not `'auto'` counts as the user's own**, so existing photos are protected with no backfill.

### 9.2 Types and data access

- `Item`: add `photoSource: "auto" | ""`, `photoCredit: string`, `photoCreditUrl: string`. Map them in `toItem`. Fix any object literals the compiler reports.
- `User`: add `autoPhotos: boolean`. Map and update it exactly like `emailReminders` in `lib/db/users.ts` (`toUser`, `updateUserProfile`) and in `app/api/user/profile/route.ts`.

In `lib/db/items.ts`:

1. **`updateItem`:** when `input.photoPath !== undefined && input.photoPath !== existing.photoPath`, also set `photo_source = '', photo_credit = '', photo_credit_url = ''` for that item. This makes every upload the user's own and clears the credit on removal. Do not clear `auto_photo_key`: it is what stops a removed photo coming back.
2. **`duplicateItem`:** after `createItem`, copy the four photo columns from the original to the copy with one `UPDATE`, then return `getItem(...)`.
3. **`setItemPhotoFile(ownerId, id, photoPath)`:** changes only `photo_path`. Use it in `app/api/items/[id]/duplicate/route.ts` in place of `updateItem`, so a copy of an automatic photo keeps its credit.
4. **`getAutoPhotoKey(ownerId, id): string`** and **`setAutoPhotoKey(ownerId, id, key): void`**.
5. The guarded write:

```ts
/**
 * Attach an automatic photo, unless the user added their own or renamed the
 * item while the search was running. Returns null when it was not applied.
 */
export function saveAutoPhoto(
  ownerId: number,
  id: number,
  searched: { name: string; brand: string },
  photo: { path: string; credit: string; creditUrl: string; key: string }
): { item: Item; previousPath: string | null } | null {
  const result = withTransaction((d) => {
    const before = getItem(ownerId, id);
    if (!before || before.name !== searched.name || before.brand !== searched.brand) return null;
    const res = d
      .prepare(
        `UPDATE items
         SET photo_path = ?, photo_source = 'auto', photo_credit = ?, photo_credit_url = ?,
             auto_photo_key = ?, updated_at = datetime('now')
         WHERE id = ? AND owner_id = ? AND (photo_path IS NULL OR photo_source = 'auto')`
      )
      .run(photo.path, photo.credit, photo.creditUrl, photo.key, id, ownerId);
    if (Number(res.changes) === 0) return null;
    return { item: getItem(ownerId, id)!, previousPath: before.photoPath };
  });
  if (result) scheduleAutoBackup();
  return result;
}
```

Export the new functions from `lib/db.ts` if it lists exports by name.

### 9.3 `lib/auto-photo.ts`

Create exactly this file. It is tested code.

```ts
/**
 * Finds an openly licensed photo for an item on Openverse.
 *
 * No database or storage imports: the route owns those. `fetchImpl` is
 * injected so tests never touch the network. Only fixed paths are ever
 * requested, all on api.openverse.org, so a search result can never steer
 * the server to another address.
 */
const API = "https://api.openverse.org/v1";
const USER_AGENT = "smpl/1.0 (+https://gosmpl.app)";
const TIMEOUT_MS = 8000;
export const MAX_AUTO_PHOTO_BYTES = 5 * 1024 * 1024;

const PHOTO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface AutoPhotoConfig {
  clientId: string;
  clientSecret: string;
}

export interface FoundPhoto {
  id: string;
  credit: string;
  creditUrl: string;
}

export type FindPhotoResult =
  | { outcome: "found"; photo: FoundPhoto }
  /** The search worked and nothing matched. Safe to remember. */
  | { outcome: "none" }
  /** Rate limited, offline or rejected. Must be retried another time. */
  | { outcome: "unavailable"; reason: string };

/** Null unless both credentials are set: the feature is then switched off. */
export function autoPhotoConfig(
  env: Record<string, string | undefined> = process.env
): AutoPhotoConfig | null {
  const clientId = env.OPENVERSE_CLIENT_ID?.trim();
  const clientSecret = env.OPENVERSE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

const STOP = new Set(["the", "and", "for", "with", "an", "of", "in", "my", "copy"]);

function tokens(text: string): string[] {
  const words = text.normalize("NFKD").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const kept = words
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return [...new Set(kept)];
}

/** Identifies a search. An item is searched again only when this changes. */
export function photoQueryKey(name: string, brand: string): string {
  return `${tokens(brand).join(" ")}|${tokens(name).join(" ")}`;
}

/** At most two searches: the full text, then a shorter one for long names. */
export function photoQueries(name: string, brand: string): string[] {
  const b = tokens(brand);
  const n = tokens(name).filter((t) => !b.includes(t));
  if (b.length + n.length === 0) return [];
  const out = [[...b, ...n].join(" ")];
  if (n.length >= 3) out.push([...b, n[0], n[n.length - 1]].join(" "));
  return out;
}

export interface OpenverseImage {
  id?: unknown;
  title?: unknown;
  creator?: unknown;
  license?: unknown;
  license_version?: unknown;
  foreign_landing_url?: unknown;
  mature?: unknown;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The best title match, or null. A brand, when given, must appear in the
 * title, along with 60% of the name. No photo beats a wrong photo.
 */
export function pickPhoto(results: OpenverseImage[], name: string, brand: string): FoundPhoto | null {
  const b = tokens(brand);
  const n = tokens(name).filter((t) => !b.includes(t));
  if (b.length + n.length === 0) return null;
  let best: OpenverseImage | null = null;
  let bestScore = 0;
  for (const r of results) {
    if (typeof r.id !== "string" || !UUID.test(r.id) || r.mature === true) continue;
    const t = tokens(typeof r.title === "string" ? r.title : "");
    if (t.length === 0) continue;
    const brandHits = b.filter((x) => t.includes(x)).length;
    const nameHits = n.filter((x) => t.includes(x)).length;
    if (b.length > 0 && brandHits === 0) continue;
    if (n.length > 0 && nameHits < Math.ceil(n.length * 0.6)) continue;
    const hits = brandHits + nameHits;
    const score = (2 * hits) / (b.length + n.length) + hits / t.length;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  if (!best) return null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const title = text(best.title, 120) || "Untitled";
  const creator = text(best.creator, 80) || "unknown creator";
  const code = text(best.license, 20).toLowerCase();
  const version = text(best.license_version, 10);
  const license =
    code === "cc0" ? "CC0" : code === "pdm" ? "Public domain" : `CC ${code.toUpperCase()} ${version}`.trim();
  return {
    id: String(best.id),
    credit: `“${title}” by ${creator}, ${license}, via Openverse`,
    creditUrl: text(best.foreign_landing_url, 500),
  };
}

let cachedToken: { value: string; clientId: string; expiresAt: number } | null = null;
let pausedUntil = 0;

/** Test hook: forget the token and any rate-limit pause. */
export function resetAutoPhotoState(): void {
  cachedToken = null;
  pausedUntil = 0;
}

function noteRateLimit(res: Response): void {
  const seconds = Number(res.headers.get("retry-after"));
  const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86_400) : 3600;
  pausedUntil = Date.now() + wait * 1000;
}

async function getToken(cfg: AutoPhotoConfig, fetchImpl: FetchLike): Promise<string | null> {
  if (cachedToken && cachedToken.clientId === cfg.clientId && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }
  const res = await fetchImpl(`${API}/auth_tokens/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 429) noteRateLimit(res);
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof data.access_token !== "string") return null;
  const ttl = Number(data.expires_in) || 3600;
  cachedToken = {
    value: data.access_token,
    clientId: cfg.clientId,
    expiresAt: Date.now() + Math.max(60, ttl - 300) * 1000,
  };
  return cachedToken.value;
}

export async function findPhoto(
  name: string,
  brand: string,
  cfg: AutoPhotoConfig,
  fetchImpl: FetchLike = fetch
): Promise<FindPhotoResult> {
  if (Date.now() < pausedUntil) return { outcome: "unavailable", reason: "rate_limited" };
  try {
    const token = await getToken(cfg, fetchImpl);
    if (!token) return { outcome: "unavailable", reason: "auth_failed" };
    for (const q of photoQueries(name, brand)) {
      const params = new URLSearchParams({
        q,
        page_size: "10",
        license_type: "commercial,modification",
        mature: "false",
      });
      const res = await fetchImpl(`${API}/images/?${params}`, {
        headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 429) {
        noteRateLimit(res);
        return { outcome: "unavailable", reason: "rate_limited" };
      }
      if (res.status === 401) cachedToken = null;
      if (!res.ok) return { outcome: "unavailable", reason: `search_${res.status}` };
      const data = (await res.json()) as { results?: unknown };
      const results = Array.isArray(data.results) ? (data.results as OpenverseImage[]) : [];
      const photo = pickPhoto(results, name, brand);
      if (photo) return { outcome: "found", photo };
    }
    return { outcome: "none" };
  } catch (err) {
    return { outcome: "unavailable", reason: err instanceof Error ? err.name : "error" };
  }
}

/** Download the Openverse-hosted thumbnail. Null when it is not a usable image. */
export async function downloadPhoto(
  id: string,
  fetchImpl: FetchLike = fetch
): Promise<{ buffer: Buffer; contentType: string; ext: string } | null> {
  if (!UUID.test(id)) return null;
  try {
    const res = await fetchImpl(`${API}/images/${id}/thumb/`, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const ext = PHOTO_EXT[contentType];
    if (!ext || Number(res.headers.get("content-length")) > MAX_AUTO_PHOTO_BYTES) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_AUTO_PHOTO_BYTES) return null;
    return { buffer, contentType, ext };
  } catch {
    return null;
  }
}
```

### 9.4 `app/api/items/[id]/auto-photo/route.ts`

`POST`, no body, `runtime = "nodejs"`, `dynamic = "force-dynamic"`. Start with the same auth, id and ownership checks as the photo route (401, 400, 404). Then, in order:

1. No `autoPhotoConfig()` or `!user.autoPhotos` → `{ status: "disabled" }`
2. `item.photoPath && item.photoSource !== "auto"` → `{ status: "kept" }`
3. `key = photoQueryKey(item.name, item.brand)`. If `photoQueries(...)` is empty, or `key === getAutoPhotoKey(...)` → `{ status: "unchanged" }`
4. `checkRateLimit("autophoto:user:" + user.id, 30, 3600)`, then `checkRateLimit("autophoto:all", limit, 86400)`, where `limit` is `OPENVERSE_DAILY_LIMIT` when it is a positive integer, else `200`. Refused → `{ status: "unavailable" }`
5. `findPhoto(item.name, item.brand, cfg)`
   - `unavailable` → log the reason only (never the item name) and return `{ status: "unavailable" }`. Do **not** store the key.
   - `none` → `setAutoPhotoKey`, return `{ status: "none" }`
6. `downloadPhoto(photo.id)`. Null → `{ status: "unavailable" }`
7. `saveFile` as `` `u${user.id}-item-${item.id}-${Date.now()}.${ext}` ``. The `u<id>-` prefix is required by the photo-serving route.
8. `saveAutoPhoto(...)`. If null, delete the file just saved with `deleteFile` and return `{ status: "kept" }`.
9. If `previousPath` differs, call `trashPhoto(previousPath, user.id)` (Task 11; originally `safeDeleteItemPhoto`). Return `{ status: "added", item }`.

All of these are HTTP 200. Finding nothing is normal and must never show the user an error.

### 9.5 Calling it

`lib/auto-photo-client.ts`:

```ts
import type { Item } from "@/lib/db";

/** Ask the server to find a photo. Never throws; null means nothing changed. */
export async function requestAutoPhoto(itemId: number): Promise<Item | null> {
  try {
    const res = await fetch(`/api/items/${itemId}/auto-photo`, { method: "POST" });
    if (!res.ok) return null;
    const data = (await res.json()) as { item?: Item };
    return data.item ?? null;
  } catch {
    return null;
  }
}
```

- **`ItemForm.tsx`:** after a successful save with no `photoFile`, wait for `Promise.race([requestAutoPhoto(id), new Promise((r) => setTimeout(r, 6000))])`, then navigate. Skip it when the user just removed the photo in this form. If a chosen photo fails to upload, do not search.
- **`ItemEditorDrawer.tsx`:** after `onSaved` and `onClose`, call `void requestAutoPhoto(id).then((it) => it && onSaved(it))`. Do not make the user wait. The parents merge by id, so this is safe after closing.
- **`ItemsClient.tsx`:** after a successful inline save whose patch contains `brand`, do the same and merge the result.
- **`WishlistClient.tsx`:** after a successful conversion, `void requestAutoPhoto(data.item.id)`.

The server decides whether anything happens; the client never needs to check.

### 9.6 Credit and the setting

- **Item page and edit drawer:** when `item.photoSource === "auto" && item.photoCredit`, show the credit under the photo in `text-[11px] text-muted`. Link it to `sanitizeExternalUrl(item.photoCreditUrl)` with `target="_blank" rel="noopener noreferrer"`, or show plain text when that is empty. This is a licence requirement, not decoration. The drawer must stop showing it as soon as the user replaces or removes the photo.
- **Account, below the cooldown email checkbox**, built the same way (`ProfileSection.tsx`, `AccountClient.tsx`):
  - Label: **Find photos for items automatically**
  - Help: `Sends the item's name and brand to Openverse, a library of openly licensed images. Your own photos are never replaced. smpl. uses Openverse but is not endorsed or certified by it.`
  - Render it only when the server is configured: pass `autoPhotosAvailable={autoPhotoConfig() !== null}` from `account/page.tsx`. Never pass the credentials themselves.
- **`.env.example` and the README table:** add `OPENVERSE_CLIENT_ID`, `OPENVERSE_CLIENT_SECRET` and `OPENVERSE_DAILY_LIMIT` (default 200), with a line saying that automatic photos stay off until both credentials are set.

### 9.7 Tests

`tests/auto-photo.test.ts`, exactly as below. Register it and `lib/auto-photo.ts` in `scripts/run-tests.mjs`.

```ts
/** Photo matching and the Openverse client. No network: fetch is injected. */
import {
  autoPhotoConfig,
  downloadPhoto,
  findPhoto,
  photoQueries,
  photoQueryKey,
  pickPhoto,
  resetAutoPhotoState,
} from "../lib/auto-photo.ts";

let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (!cond) failed++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}${!cond && detail !== "" ? ` — ${String(detail)}` : ""}`);
}

const ID = "c50fd9db-493e-4cd3-8a13-6139550ef788";
const img = (title: string, extra: Record<string, unknown> = {}) => ({
  id: ID, title, creator: "Ann", license: "by", license_version: "2.0",
  foreign_landing_url: "https://www.flickr.com/photos/1", mature: false, ...extra,
});
const cfg = { clientId: "id", clientSecret: "secret" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

async function main() {
  check("off without credentials", autoPhotoConfig({}) === null);
  check("off with half the credentials", autoPhotoConfig({ OPENVERSE_CLIENT_ID: "x" }) === null);
  check("key ignores case and spacing", photoQueryKey(" Phone  Case", "OtterBox") === photoQueryKey("phone case", "otterbox"));
  check("key changes with the name", photoQueryKey("Lamp", "") !== photoQueryKey("Desk", ""));
  check("long names get a second, shorter search",
    photoQueries("Commuter phone case", "Otterbox").join("/") === "otterbox commuter phone case/otterbox commuter case");
  check("nothing to search for", photoQueries("!", "").length === 0);

  const case_ = pickPhoto([img("Samsung Galaxy Otterbox case"), img("OtterBox Commuter Case for HTC")], "Commuter phone case", "Otterbox");
  check("brand and name match", case_?.credit === "“OtterBox Commuter Case for HTC” by Ann, CC BY 2.0, via Openverse", case_?.credit);
  check("brand must appear", pickPhoto([img("Commuter phone case")], "Commuter phone case", "Otterbox") === null);
  check("closest title wins", pickPhoto([img("Om Yoga Mat Bag"), img("Yoga mats")], "Yoga mat", "")?.credit.startsWith("“Yoga mats”") === true);
  check("unrelated titles are refused", pickPhoto([img("Bacon shadows")], "Tent", "") === null);
  check("mature results are refused", pickPhoto([img("Tent", { mature: true })], "Tent", "") === null);
  check("a malformed id is refused", pickPhoto([img("Tent", { id: "../../x" })], "Tent", "") === null);

  resetAutoPhotoState();
  const urls: string[] = [];
  const api = async (url: string) => {
    urls.push(url);
    if (url.includes("auth_tokens")) return json({ access_token: "t", expires_in: 36000 });
    return json({ results: url.includes("phone") ? [] : [img("OtterBox Commuter Case")] });
  };
  const found = await findPhoto("Commuter phone case", "Otterbox", cfg, api);
  check("falls back to the shorter search", found.outcome === "found" && urls.length === 3, urls.length);
  await findPhoto("Tent", "", cfg, api);
  check("the token is reused", urls.filter((u) => u.includes("auth_tokens")).length === 1);

  resetAutoPhotoState();
  let calls = 0;
  const limited = async (url: string) => {
    calls++;
    return url.includes("auth_tokens")
      ? json({ access_token: "t", expires_in: 36000 })
      : json({}, 429, { "Retry-After": "60" });
  };
  const first = await findPhoto("Tent", "", cfg, limited);
  const before = calls;
  const second = await findPhoto("Tent", "", cfg, limited);
  check("429 is unavailable, not none", first.outcome === "unavailable" && second.outcome === "unavailable");
  check("429 pauses further calls", calls === before);
  resetAutoPhotoState();
  const offline = await findPhoto("Tent", "", cfg, async () => { throw new TypeError("offline"); });
  check("offline is unavailable", offline.outcome === "unavailable");

  const bytes = (type: string) => async () => new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": type } });
  check("jpeg is accepted", (await downloadPhoto(ID, bytes("image/jpeg")))?.ext === "jpg");
  check("html is refused", (await downloadPhoto(ID, bytes("text/html"))) === null);
  check("bad id is never fetched", (await downloadPhoto("../x", bytes("image/jpeg"))) === null);

  console.log(failed ? `\n${failed} failed` : "\nAll auto-photo checks passed");
  process.exit(failed ? 1 : 0);
}
void main();
```

In `tests/lifecycle.test.ts`, add database checks:

- `saveAutoPhoto` works on an item with no photo and sets source and credit
- after `updateItem(..., { photoPath: "mine.jpg" })` the source is `''`, the credit is empty, and `saveAutoPhoto` returns null and leaves `mine.jpg` in place
- `saveAutoPhoto` replaces a photo whose source is `auto` and reports the previous path
- it returns null when the item was renamed during the search, and for another user's item
- after `updateItem(..., { photoPath: null })`, `getAutoPhotoKey` still holds the old key
- a duplicate of an item with an automatic photo keeps its source and credit
- `getSchemaVersion(getDb())` is 5 (Task 11; originally 4)

**Tests must never call Openverse.** The smoke test already blanks the credentials.

**Done when** all tests pass, and with no credentials set, adding and editing items behaves exactly as before.

---

## Task 10 — GOSMPL-10: cooldown reminders on the hosted app

> **Superseded.** Commit `6e8a84b` removed cooldown emails. Do not rebuild them or follow the setup steps below.

### 10.1 Code: the scheduled call cannot currently reach the server

Setting the secrets would not have been enough. The production image runs Next's standalone `server.js`, which listens on the address in `$HOSTNAME`. Docker sets that to the container's own name, so the server does not listen on `127.0.0.1`, where `lib/reminder-cron.ts` sends its daily request. Reproduced locally: bound to the machine's address, the call failed to connect; bound to `0.0.0.0`, it returned `{"due":0,"sent":0,"skipped":0,"errors":[]}`.

1. `Dockerfile`, runner stage, after `ENV PORT=3000`:

   ```dockerfile
   # The standalone server binds to $HOSTNAME, which Docker sets to the container
   # id. Bind every interface so the in-process reminder call to 127.0.0.1 works.
   ENV HOSTNAME=0.0.0.0
   ```

2. `lib/reminder-cron.ts`: an HTTP error is currently ignored, because `fetch` only rejects on network failure. In `tick`, log the outcome:
   - Status not OK: `console.warn("[reminders] daily cooldown call returned " + status)`
   - OK: log only the counts, `[reminders] due=… sent=… skipped=… errors=…`. **Never log the `errors` text or the secret**, since provider errors can contain email addresses.
   - Widen `FetchLike` to return `Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>`. A body that is not JSON must not throw.
   - Extract this as an exported `runReminderCall(url, secret, fetchImpl, log)` and test it in `tests/account.test.ts`: a 200, a 500, a rejected fetch and a non-JSON body. None may throw, and no log line may contain the secret.

"A user who turned reminders off is skipped" is already covered by `tests/account.test.ts` ("cron list skips the account that turned email off"). Keep that test.

### 10.2 Production setup: for Tom, not the implementing agent

**Implementing agent: do not do this section.** Do not run `railway`, create accounts, set variables or send email. List it as outstanding in your report.

1. Deploy the code above first.
2. In Resend, verify the domain `gosmpl.app`, then create an API key. Until the domain is verified, mail from `reminders@gosmpl.app` is rejected.
3. In Railway → production service → Variables, add `CRON_SECRET` (generate with `openssl rand -hex 32`) and `RESEND_API_KEY`. Do not paste either into Plane.
4. Before the first call, know that it is live: it emails **every** user whose cooldown has already ended, up to 200 items per call.
5. Test it, typing the secret so that it is not saved in shell history:

   ```bash
   read -rs CRON_SECRET && curl -sS -X POST -H "Authorization: Bearer $CRON_SECRET" https://gosmpl.app/api/reminders/cooldown; unset CRON_SECRET
   ```

   Expect `{"due":N,"sent":N,"skipped":0,"errors":[]}`. `skipped` above 0 means no mail provider is configured. `401` means the secret does not match.
6. To check the opt-out live: turn reminders off on a test account with a finished cooldown, repeat the call, and confirm that no email arrives.
7. After the next 08:15 UTC, look for the `[reminders]` line in the Railway logs.

For Task 9 in production, also register an application at `https://api.openverse.org/v1/auth_tokens/register/` (name, description, email), **confirm the email**, and add `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET`. An unconfirmed application gets the anonymous limits.

---

## Final verification for Tasks 1–10

```bash
npx tsc --noEmit
npm run lint          # 0 warnings
npm test
node scripts/contrast-check-css.mjs app/globals.css templates/contrast-pairs.json
node scripts/token-coverage.mjs
npm run smoke         # includes the production build
```

Then look at `/`, `/items`, `/purgatory`, `/offloaded`, `/wishlist` and `/account` at 1440×900 and 390×844, in light and dark mode. Use a throwaway `SMPL_DATA_DIR`, never `data/`. Confirm that no page scrolls sideways and the console has no errors.

Also confirm:

- `git status` shows nothing under `data/`, and no `.env*` file except `.env.example`
- `` git grep -nE '(bg|text|border)-[a-z-]*\$\{' -- app components lib `` finds no class names built from pieces

### Report back

For each ticket: done, partly done or blocked, with the commit. List every deviation from this spec, anything you could not verify, and Tom's outstanding steps from 10.2. Do not mark tickets as done in Plane.
