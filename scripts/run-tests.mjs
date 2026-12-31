/**
 * Test runner. Plain node + tsc, no test framework.
 *
 *   npm test
 *
 * Three suites:
 *   tests/auth.test.ts     — password hashing, sessions, ownership isolation
 *   tests/money.test.ts    — null-vs-zero money, and the "closed" terminal state
 *   tests/dates.test.ts    — calendar dates stay calendar dates across timezones
 *   tests/sort.test.ts     — the inventory table's sort and filter helpers
 *   tests/import.test.mjs  — the workbook -> app mapping and the import write
 *
 * The suites that touch a database run against a throwaway database in a
 * temp directory, so they never touch the real data/ folder.
 * DECLUTTER_DATA_DIR is set here (in the child process env) so lib/db.ts
 * picks it up at import time.
 *
 * The import suite is plain ESM rather than TypeScript: it imports the
 * mapping module and the importer directly, including their .ts and .mjs
 * sources, which the CommonJS test build cannot express. Node strips the
 * types at runtime.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, ".test-build");

fs.rmSync(OUT, { recursive: true, force: true });

const tsc = spawnSync(
  "npx",
  [
    "tsc",
    "tests/auth.test.ts",
    "tests/money.test.ts",
    "tests/dates.test.ts",
    "tests/sort.test.ts",
    "tests/optimistic.test.ts",
    "tests/kept-data.test.ts",
    "tests/stats.test.ts",
    "tests/backup.test.ts",
    "tests/lifecycle.test.ts",
    "tests/features.test.ts",
    "tests/permissions.test.ts",
    "tests/keyboard.test.ts",
    "tests/security.test.ts",
    "tests/account.test.ts",
    "tests/clipboard.test.ts",
    "tests/auto-photo.test.ts",
    "tests/storage-r2.test.ts",
    "tests/billing.test.ts",
    "tests/decisions.test.ts",
    "tests/restore.test.ts",
    "tests/deleted.test.ts",
    "tests/maintenance.test.ts",
    "tests/photo-names.test.ts",
    "tests/wishlist-photos.test.ts",
    "tests/mobile-auth.test.ts",
    "tests/background-removal.test.ts",
    "lib/db.ts",
    "lib/db/connection.ts",
    "lib/db/migrations.ts",
    "lib/db/types.ts",
    "lib/db/users.ts",
    "lib/db/items.ts",
    "lib/db/wishlist.ts",
    "lib/db/categories.ts",
    "lib/db/analytics.ts",
    "lib/domain.ts",
    "lib/new-account.ts",
    "lib/share-types.ts",
    "lib/validation.ts",
    "lib/password.ts",
    "lib/stats.ts",
    "lib/format.ts",
    "lib/dates.ts",
    "lib/sort.ts",
    "lib/optimistic.ts",
    "lib/kept-data.ts",
    "lib/backup.ts",
    "lib/storage.ts",
    "lib/bucket-config.ts",
    "lib/photo-names.ts",
    "lib/category-icons.ts",
    "lib/background-removal.ts",
    "lib/photo-upload.ts",
    "lib/image-compression.ts",
    "lib/zip.ts",
    "lib/keyboard.ts",
    "lib/account-privacy.ts",
    "lib/clipboard-image.ts",
    "lib/auto-photo.ts",
    "lib/billing.ts",
    "lib/restore.ts",
    "lib/export-format.ts",
    "lib/export-json.ts",
    "lib/db/restore.ts",
    "lib/db/deleted.ts",
    "lib/maintenance.ts",
    "lib/stripe.ts",
    "lib/stripe-sync.ts",
    "lib/oauth.ts",
    "lib/apple-auth.ts",
    "--outDir",
    OUT,
    "--module",
    "commonjs",
    "--target",
    "es2022",
    "--moduleResolution",
    "node",
    "--rewriteRelativeImportExtensions",
    "--esModuleInterop",
    "--skipLibCheck",
    "--types",
    "node",
  ],
  { cwd: ROOT, encoding: "utf8" }
);

if (tsc.status !== 0) {
  console.error(tsc.stdout || tsc.stderr);
  process.exit(1);
}

let failed = false;

/** Run one suite in its own throwaway database directory. */
function runSuite(name, args, extraEnv = {}) {
  console.log(`\n── ${name} ──`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `smpl-${name}-`));
  const run = spawnSync("node", args, {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      SMPL_DATA_DIR: tmp,
      DECLUTTER_DATA_DIR: tmp,
      // Plan tests cover the hosted case. The key is fake: no test calls Stripe.
      STRIPE_SECRET_KEY: "sk_test_fake",
      ...extraEnv,
    },
  });
  process.stdout.write(run.stdout || "");
  process.stderr.write(run.stderr || "");
  if (run.status !== 0) failed = true;
  fs.rmSync(tmp, { recursive: true, force: true });
}

runSuite("auth", [path.join(OUT, "tests", "auth.test.js")]);
runSuite("money", [path.join(OUT, "tests", "money.test.js")]);
// Same expectations under both: the machine's timezone must not matter.
for (const TZ of ["UTC", "America/Los_Angeles"]) {
  runSuite("dates", [path.join(OUT, "tests", "dates.test.js")], { TZ });
}
runSuite("sort", [path.join(OUT, "tests", "sort.test.js")]);
runSuite("optimistic", [path.join(OUT, "tests", "optimistic.test.js")]);
runSuite("kept-data", [path.join(OUT, "tests", "kept-data.test.js")]);
runSuite("stats", [path.join(OUT, "tests", "stats.test.js")]);
runSuite("backup", [path.join(OUT, "tests", "backup.test.js")]);
runSuite("lifecycle", [path.join(OUT, "tests", "lifecycle.test.js")]);
runSuite("features", [path.join(OUT, "tests", "features.test.js")]);
runSuite("permissions", [path.join(OUT, "tests", "permissions.test.js")]);
runSuite("keyboard", [path.join(OUT, "tests", "keyboard.test.js")]);
runSuite("security", [path.join(OUT, "tests", "security.test.js")]);
runSuite("account", [path.join(OUT, "tests", "account.test.js")]);
runSuite("clipboard", [path.join(OUT, "tests", "clipboard.test.js")]);
runSuite("auto-photo", [path.join(OUT, "tests", "auto-photo.test.js")]);
runSuite("storage-r2", [path.join(OUT, "tests", "storage-r2.test.js")]);
runSuite("billing", [path.join(OUT, "tests", "billing.test.js")]);
runSuite("decisions", [path.join(OUT, "tests", "decisions.test.js")]);
runSuite("restore", [path.join(OUT, "tests", "restore.test.js")]);
runSuite("deleted", [path.join(OUT, "tests", "deleted.test.js")]);
runSuite("maintenance", [path.join(OUT, "tests", "maintenance.test.js")]);
runSuite("photo-names", [path.join(OUT, "tests", "photo-names.test.js")]);
runSuite("wishlist-photos", [path.join(OUT, "tests", "wishlist-photos.test.js")]);
runSuite("mobile-auth", [path.join(OUT, "tests", "mobile-auth.test.js")]);
runSuite("background-removal", [path.join(OUT, "tests", "background-removal.test.js")]);
runSuite("background-removal-script", [path.join(ROOT, "tests", "background-removal-script.test.mjs")]);
runSuite("import", [path.join(ROOT, "tests", "import.test.mjs")]);
runSuite("restore-drill", [path.join(ROOT, "tests", "restore-drill.test.mjs")]);
runSuite("csv-import", [path.join(ROOT, "tests", "csv-import.test.mjs")]);
runSuite("release", [path.join(ROOT, "tests", "release.test.mjs")]);

fs.rmSync(OUT, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
