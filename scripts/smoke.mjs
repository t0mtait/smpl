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
  "R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL", "BACKUP_S3_BUCKET",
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
  const cspMessages = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) cspMessages.push(m.text());
  });

  const row = (name) => page.locator("tbody tr", { hasText: name });

  await step("security headers on a page and an API response", async () => {
    for (const url of ["/welcome", "/api/auth/session"]) {
      const { headers } = await fetch(`${base}${url}`);
      assert(headers.get("x-content-type-options") === "nosniff", `${url}: no nosniff`);
      assert(headers.get("x-frame-options") === "DENY", `${url}: framing allowed`);
      assert(headers.get("referrer-policy") === "strict-origin-when-cross-origin", `${url}: referrer policy`);
      assert(/camera=\(\)/.test(headers.get("permissions-policy") ?? ""), `${url}: permissions policy`);
      assert(/frame-ancestors 'none'/.test(headers.get("content-security-policy") ?? ""), `${url}: no CSP`);
      assert(!headers.get("strict-transport-security"), `${url}: HSTS sent over plain HTTP`);
    }
    const secure = await fetch(`${base}/welcome`, { headers: { "x-forwarded-proto": "https" } });
    assert(secure.headers.get("strict-transport-security"), "no HSTS over HTTPS");
  });

  await step("the privacy and terms pages are public", async () => {
    for (const [url, title] of [["/privacy", "Privacy"], ["/terms", "Terms"]]) {
      await page.goto(`${base}${url}`);
      await page.getByRole("heading", { level: 1, name: title }).waitFor();
    }
  });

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

  await step("a wishlist row opens the edit sheet", async () => {
    await row(WISH).click({ position: { x: 200, y: 8 } });
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: /Skip/ }).waitFor();
    await sheet.getByRole("button", { name: /Remove without counting/ }).waitFor();
    await sheet.getByRole("button", { name: /Bought/ }).waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
  });

  await step("skip it: money-not-spent goes up", async () => {
    await row(WISH).getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByRole("button", { name: /\$300 kept by skipping 1 purchase/ }).waitFor();
    await row(WISH).waitFor({ state: "detached" });
  });

  await step("undo: money-not-spent goes back down", async () => {
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await row(WISH).waitFor();
    await page.getByRole("button", { name: /kept by skipping/ }).waitFor({ state: "detached" });
    await page.reload();
    await row(WISH).waitFor();
    assert((await page.getByRole("button", { name: /kept by skipping/ }).count()) === 0, "skipped total came back");
  });

  await step("Account shows the plan card with no “Coming soon”", async () => {
    await page.goto(`${base}/account`);
    const card = page.locator("#subscription");
    await card.getByRole("heading", { name: /Membership & plan/ }).waitFor();
    assert(!/coming soon/i.test(await card.innerText()), "plan card still says Coming soon");
  });

  await step("restore a JSON export from Account", async () => {
    const exported = await page.request.get(`${base}/api/export?type=json`);
    assert(exported.ok(), `export returned ${exported.status()}`);
    await page.getByLabel("JSON export to restore").setInputFiles({
      name: "export.json",
      mimeType: "application/json",
      buffer: await exported.body(),
    });
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await page.getByText("0 items added, 1 skipped").waitFor();
  });

  await step("delete an item, then undo from the toast", async () => {
    await page.goto(`${base}/items`);
    await row(ITEM).getByRole("button", { name: "Delete item", exact: true }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await row(ITEM).waitFor({ state: "detached" });
    // Undo from another page: the item must be there on the way back.
    await page.getByRole("link", { name: "Wishlist" }).first().click();
    await page.waitForURL(/\/wishlist/);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.getByRole("button", { name: "Undo", exact: true }).waitFor({ state: "detached" });
    await page.getByRole("link", { name: "Inventory" }).first().click();
    await row(ITEM).waitFor();
  });

  await step("self-hosted: a sixth category can be added", async () => {
    const added = await page.request.post(`${base}/api/user/categories`, {
      data: { action: "add_category", category: "smoke-sixth" },
    });
    assert(added.ok(), `adding a sixth category returned ${added.status()}`);
    assert((await added.json()).categories.length >= 6, "fewer than six categories");
  });

  await step("tables fit every width, with headers over their values", async () => {
    const post = async (url, data) => {
      const r = await page.request.post(`${base}${url}`, { data });
      assert(r.ok(), `${url} returned ${r.status()}`);
      return r.json();
    };
    const long = {
      name: "Remastered office chair with an unusually long product name",
      brand: "A Very Long Manufacturer Name International",
      category: "furniture",
      subcategory: "Home office seating and accessories",
      currentValue: 123456,
      purchaseDate: "2021-03-04",
    };
    await post("/api/items", { ...long, offloadedDate: "2031-01-01" });
    const staged = await post("/api/items", long);
    await post(`/api/items/${staged.item.id}/purgatory`, {});
    const sold = await post("/api/items", long);
    await post(`/api/items/${sold.item.id}/offload`, { disposition: "sold", amount: 123456, date: "2025-01-01" });
    await post("/api/wishlist", { ...long, price: 123456, url: "https://www.a-long-store-name.example.com/chair" });

    for (const url of ["/items", "/purgatory", "/offloaded", "/wishlist"]) {
      await page.goto(`${base}${url}`);
      await row(long.name).waitFor();
      for (const width of [640, 768, 820, 1023, 1024, 1180, 1280, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const problems = await page.evaluate(() => {
          const found = [];
          const root = document.documentElement;
          if (root.scrollWidth > root.clientWidth) found.push("the page scrolls sideways");
          const table = document.querySelector("table");
          if (table.offsetWidth > table.parentElement.clientWidth) found.push("the table is too wide");
          const heads = [...table.tHead.rows[0].cells];
          for (const cells of [heads, ...[...table.tBodies[0].rows].map((r) => [...r.cells])]) {
            cells.forEach((cell, i) => {
              const label = heads[i].textContent || `column ${i}`;
              const box = cell.getBoundingClientRect();
              const head = heads[i].getBoundingClientRect();
              if (Math.abs(box.left - head.left) > 1 || Math.abs(box.right - head.right) > 1) {
                found.push(`${label} is not under its header`);
              }
              if (cell.scrollWidth > cell.clientWidth + 1) found.push(`${label} spills out of its column`);
            });
          }
          if (heads[1].offsetWidth < 160) found.push(`Item is only ${heads[1].offsetWidth}px wide`);
          return [...new Set(found)];
        });
        assert(problems.length === 0, `${url} at ${width}px: ${problems.join("; ")}`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("no Content Security Policy violations", async () => {
    assert(cspMessages.length === 0, cspMessages.join("; "));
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
