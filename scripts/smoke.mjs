/**
 * Browser smoke test: one fixture user, the main screens.
 *
 *   npm run smoke              # builds, then runs every area, several at once
 *   npm run smoke -- tiles     # builds, then runs one area (or more, by name)
 *   npm run smoke -- 1/2       # builds, then runs the first half of the areas, as CI does
 *
 * The steps are grouped in areas (see AREAS). Each area runs in its own process,
 * with its own server, data directory and account, so areas never depend on each
 * other. A new step goes under the `area("…")` line of the feature it tests, and
 * uses only what that area or the seed below adds.
 *
 * Runs `next start` against a throwaway data directory. It never touches
 * data/, and it blanks every credential .env.local could supply, so no
 * payment, email, storage or photo-search service is ever called.
 *
 * Set SMOKE_CHROMIUM=/path/to/chrome to use an existing browser.
 * Set SMOKE_WEBKIT=1 to check the table headers in WebKit too, as CI does. It
 * needs `npx playwright install --with-deps webkit`, and a system WebKit runs on.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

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

const AREAS = [ // the longest first, so that none starts last
  "tiles", "chart-states", "saves", "palette", "lists", "late-wishes", "charts", "tables",
  "basics", "adding", "categories", "photos", "wishes", "editor", "late-photos", "motion",
];
const ALONE = ["motion"]; // measures the processor, so nothing may run beside it

/** Runs the areas in processes of their own and prints each one's output when it ends. */
const runAreas = async (names) => {
  const failures = [];
  const started = performance.now();
  const run = (name) =>
    new Promise((resolve) => {
      const from = performance.now();
      let output = "";
      const child = spawn(process.execPath, [process.argv[1]], { env: { ...process.env, SMOKE_AREA: name } });
      child.stdout.on("data", (d) => (output += d));
      child.stderr.on("data", (d) => (output += d));
      child.once("close", (code) => {
        if (code !== 0) failures.push(name);
        console.log(`\n${name} (${((performance.now() - from) / 1000).toFixed(0)}s)\n${output.trimEnd()}`);
        resolve();
      });
    });
  const queue = names.filter((name) => !ALONE.includes(name));
  const lanes = Number(process.env.SMOKE_LANES) || Math.min(6, os.availableParallelism());
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (queue.length > 0) await run(queue.shift());
    })
  );
  for (const name of names.filter((name) => ALONE.includes(name))) await run(name);
  console.log(`\n${names.length} areas in ${((performance.now() - started) / 1000).toFixed(0)}s`);
  console.log(failures.length > 0 ? `Smoke test failed: ${failures.join(", ")}.` : "Smoke test passed.");
  process.exit(failures.length > 0 ? 1 : 0);
};

const only = process.env.SMOKE_AREA;
if (!only) {
  let asked = process.argv.slice(2);
  const [, part, parts] = /^(\d+)\/(\d+)$/.exec(asked.join(" ")) ?? [];
  if (part) asked = AREAS.filter((_, i) => i % Number(parts) === Number(part) - 1);
  if (part && asked.length === 0) {
    console.error(`${part}/${parts} has no areas.`);
    process.exit(1);
  }
  const unknown = asked.filter((name) => !AREAS.includes(name));
  if (unknown.length > 0) {
    console.error(`No such area: ${unknown.join(", ")}. The areas are: ${AREAS.join(", ")}.`);
    process.exit(1);
  }
  await runAreas(asked.length > 0 ? asked : AREAS);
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

/** `next start` against `dir`, with every credential blanked unless `env` sets it. */
const startServer = async (dir, env = {}) => {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  let output = "";
  const child = spawn(
    process.execPath,
    [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        ...Object.fromEntries(BLANK.map((k) => [k, ""])),
        SMPL_DATA_DIR: dir,
        DECLUTTER_DATA_DIR: dir,
        NEXT_TELEMETRY_DISABLED: "1",
        ...env,
      },
    }
  );
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  return {
    base: url,
    log: () => output,
    ready: async () => {
      for (let i = 0; i < 120; i++) {
        if (child.exitCode !== null) throw new Error("next start exited early");
        const ok = await fetch(`${url}/welcome`).then((r) => r.ok, () => false);
        if (ok) return;
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error("server did not answer within 30s");
    },
    stop: async () => {
      if (child.exitCode !== null) return;
      const exited = new Promise((r) => child.once("exit", r));
      child.kill("SIGTERM");
      await exited;
    },
  };
};

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-smoke-"));
const main = await startServer(dataDir);
const { base } = main;

let browser;
let current = "start the server";
const requests = []; // the last API traffic, printed when a step fails
let inArea = true;
/** The steps from here to the next `area` line run only in this area. */
const area = (name) => {
  assert(AREAS.includes(name), `${name} is not in AREAS`);
  inArea = name === only;
};
const step = async (name, fn) => {
  if (!inArea) return;
  current = name;
  await fn();
  console.log(`  ok   ${name}`);
};
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

let failed = false;
try {
  await step("start the server", main.ready);

  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Smoke" }),
  });
  assert(res.status === 201, `fixture registration returned ${res.status}`);

  browser = await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const note = (request, mark, end = "") => {
    const { pathname, search } = new URL(request.url());
    if (!pathname.startsWith("/api/")) return;
    const seconds = (performance.now() / 1000).toFixed(3);
    requests.push(`${seconds} ${mark} ${request.method()} ${pathname}${search}${end}`);
    if (requests.length > 40) requests.shift();
  };
  page.on("request", (r) => note(r, ">"));
  page.on("response", (r) => note(r.request(), "<", ` ${r.status()}`));
  page.on("requestfailed", (r) => note(r, "x", ` ${r.failure()?.errorText}`));
  const cspMessages = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) cspMessages.push(m.text());
  });

  const row = (name) => page.locator("tbody tr", { hasText: name });

  /**
   * Does `act` and waits until the save it causes is answered. The page shows a
   * change before it is saved, so loading a page earlier than that can show old data.
   */
  const savedBy = async (method, url, act) => {
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === method && url.test(r.url())),
      act(),
    ]);
    assert(answer.ok(), `${method} ${answer.url()} returned ${answer.status()}`);
  };
  const until = async (test, message) => {
    for (let i = 0; i < 100; i++) {
      if (await test()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(message);
  };
  /** Opens the Profile page with these groups open. */
  const openAccount = async (...groups) => {
    await page.goto(`${base}/account`);
    await page.waitForLoadState("networkidle");
    await openGroups(...groups);
  };
  const openGroups = async (...groups) => {
    for (const name of groups) await page.getByRole("button", { name: new RegExp(`^${name}`), expanded: false }).click();
  };
  const ONE_ITEM = /\/api\/items\/\d+$/;
  const STAGE = /\/api\/items\/\d+\/purgatory$/;

  area("basics");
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

  inArea = true; // every area signs in
  await step("sign in and land on the dashboard", async () => {
    await page.goto(`${base}/auth/login`);
    await page.fill("#email", EMAIL);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(`${base}/`);
    await page.getByRole("heading", { name: "Items by category" }).waitFor();
  });

  if (only !== "basics") {
    const dbConn = new DatabaseSync(path.join(dataDir, "smpl.db"));
    try {
      dbConn.exec("PRAGMA busy_timeout = 5000;");
      dbConn.prepare("UPDATE users SET plan = 'premium' WHERE email = ?").run(EMAIL);
    } finally {
      dbConn.close();
    }
    for (const [url, data] of [
      ["/api/items", { name: ITEM, category: "furniture", currentValue: 42, location: LOCATION }],
      ["/api/wishlist", { name: WISH, price: 300 }],
      ["/api/user/categories", { action: "add_category", category: "smoke-sixth" }],
    ]) {
      const seeded = await page.request.post(`${base}${url}`, { data });
      assert(seeded.ok(), `seeding ${url} returned ${seeded.status()}`);
    }
  }

  area("basics");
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
    await savedBy("POST", STAGE, () => row(ITEM).getByRole("button", { name: "Move to Purgatory" }).click());
    await row(ITEM).waitFor({ state: "detached" });
    await page.goto(`${base}/purgatory`);
    await row(ITEM).waitFor();
  });

  await step("restore it to Inventory", async () => {
    await savedBy("DELETE", STAGE, () => row(ITEM).getByRole("button", { name: "Restore back to inventory" }).click());
    await row(ITEM).waitFor({ state: "detached" });
    await page.goto(`${base}/items`);
    await row(ITEM).waitFor();
  });

  await step("add a wishlist item", async () => {
    await page.goto(`${base}/wishlist`);
    const toggle = page.getByRole("button", { name: "Add to wishlist", exact: true });
    await toggle.waitFor();
    for (const [what, gone] of [
      ["the quick-add field", page.getByLabel("Quick add wishlist item")],
      ["a More details button", page.getByRole("button", { name: "More details" })],
      ["the add form", page.locator("#add-name")],
    ]) {
      assert((await gone.count()) === 0, `${what} is on the page`);
    }
    await toggle.click();
    await page.fill("#add-name", WISH);
    await page.fill("#add-price", "300");
    await page.locator("#add-price").press("Enter");
    await row(WISH).waitFor();
    await page.getByRole("form", { name: "Add to wishlist" }).waitFor({ state: "detached" });
  });

  await step("a wishlist row opens the edit sheet", async () => {
    await row(WISH).click({ position: { x: 200, y: 8 } });
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Remove from wishlist" }).waitFor();
    await sheet.getByRole("button", { name: "Add to inventory" }).waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
  });

  await step("remove it from the wishlist", async () => {
    await row(WISH).getByRole("button", { name: "Remove", exact: true }).click();
    await row(WISH).waitFor({ state: "detached" });
  });

  await step("undo brings the wish back", async () => {
    await savedBy("POST", /\/api\/wishlist\/restore$/, () =>
      page.getByRole("button", { name: "Undo", exact: true }).click()
    );
    await row(WISH).waitFor();
    await page.reload();
    await row(WISH).waitFor();
    assert(!/skip|not spent/i.test(await page.locator("main").innerText()), "the wishlist still mentions skipping");
  });

  await step("Account shows the plan card with no “Coming soon”", async () => {
    await page.goto(`${base}/account#subscription`);
    const card = page.locator("#subscription");
    await card.getByText("Billing is unavailable in this environment.").waitFor(); // the link opens the group
    await card.getByRole("heading", { name: "Membership" }).waitFor();
    assert(!/coming soon/i.test(await card.innerText()), "plan card still says Coming soon");
  });

  await step("the Profile page's groups open and close", async () => {
    const group = (title) => page.locator("section.card", { has: page.getByRole("heading", { name: title }) });
    const holds = {
      "Profile Options": ["#user-name", "#user-email", "#user-currency", 'button:text-is("Sign out")'],
      "Data and Security": ["#current-password", "#new-password", 'a:has-text("Download my data")', 'button:has-text("Share win")'],
      Membership: ["text=Billing is unavailable"],
      "Preference Options": ['button:text-is("Dark")', 'button:has-text("Categories")', 'a[href="/offloaded"]', "text=reset your password", 'button:has-text("Delete my account")'],
    };
    const shows = async (title, open, at) => {
      for (const part of holds[title]) {
        const found = group(title).locator(part).first();
        await until(async () => (await found.isVisible()) === open, `${at}: ${part} ${open ? "does not show" : "shows"} in ${title}`);
      }
    };
    for (const width of [1280, 390]) {
      const at = `at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/account`);
      await page.waitForLoadState("networkidle");
      const titles = await page.locator("main section.card > h2 button > span:first-child").allTextContents();
      assert(titles.join() === Object.keys(holds).join(), `${at}: the groups are ${titles}`);
      for (const title of titles) await shows(title, title === "Profile Options", at);
      await page.fill("#user-name", "Half typed");
      for (const title of titles) await group(title).getByRole("button", { name: title }).first().click();
      for (const title of titles) await shows(title, title !== "Profile Options", at);
      await group("Profile Options").getByRole("button", { name: "Profile Options" }).click();
      assert((await page.inputValue("#user-name")) === "Half typed", `${at}: closing the group lost what was typed`);

      await group("Preference Options").getByRole("button", { name: "Categories" }).click();
      const [field, add, row] = await Promise.all(
        [page.getByLabel("New category"), page.getByRole("button", { name: "Add", exact: true }), page.locator("form", { has: page.getByLabel("New category") })].map((part) => part.boundingBox())
      );
      assert(Math.abs(add.x + add.width - (row.x + row.width)) <= 1, `${at}: Add is not at the right edge`);
      assert(field.width + add.width + 8 >= row.width - 1, `${at}: the category field is ${field.width}px of ${row.width}px`);
      const [out, save] = await Promise.all(["Sign out", "Save changes"].map((name) => page.getByRole("button", { name }).boundingBox()));
      if (width === 390) assert(Math.abs(out.width - save.width) <= 1, `Sign out is ${out.width}px wide, Save changes ${save.width}px`);
      assert((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${at}: the page scrolls sideways`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("the sign-in email changes with the password, and without a new one", async () => {
    const mine = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const password = "smoke-test-password-e";
      const registered = await mine.request.post(`${base}/api/auth/register`, { data: { email: "smoke.before@example.com", password, name: "Mover" } });
      assert(registered.status() === 201, `registration returned ${registered.status()}`);
      const p = await mine.newPage();
      p.setDefaultTimeout(10_000);
      await p.goto(`${base}/account`);
      await p.waitForLoadState("networkidle");
      assert((await p.locator("#email-password").count()) === 0, "the password is asked for before the email changes");
      await p.fill("#user-email", "smoke.after@example.com");
      await p.fill("#email-password", password);
      await p.getByRole("button", { name: "Save changes" }).click();
      await p.getByText("Account updated.", { exact: true }).waitFor();
      await p.getByRole("button", { name: "Data and Security" }).click();
      await p.fill("#current-password", "not the password");
      await p.fill("#new-password", "smoke-test-password-f");
      await p.getByRole("button", { name: "Change password" }).click();
      await p.getByText("Current password is required and was incorrect").waitFor();
      await p.fill("#current-password", password);
      await p.getByRole("button", { name: "Change password" }).click();
      await p.getByText("Password updated. Other devices were signed out.").waitFor();
      const again = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "smoke.after@example.com", password: "smoke-test-password-f" }),
      });
      assert(again.ok, `signing in with the new email and password returned ${again.status}`);
    } finally {
      await mine.close();
    }
  });

  await step("restore a JSON export from Account", async () => {
    const exported = await page.request.get(`${base}/api/export?type=json`);
    assert(exported.ok(), `export returned ${exported.status()}`);
    await openAccount("Data and Security");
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

  await step("free tier enforces 5-category limit, premium allows a sixth", async () => {
    const blocked = await page.request.post(`${base}/api/user/categories`, {
      data: { action: "add_category", category: "smoke-sixth" },
    });
    assert(blocked.status() === 403, `expected 403 for 6th category on free tier, got ${blocked.status()}`);
    const dbConn = new DatabaseSync(path.join(dataDir, "smpl.db"));
    try {
      dbConn.exec("PRAGMA busy_timeout = 5000;");
      dbConn.prepare("UPDATE users SET plan = 'premium' WHERE email = ?").run(EMAIL);
    } finally {
      dbConn.close();
    }
    const added = await page.request.post(`${base}/api/user/categories`, {
      data: { action: "add_category", category: "smoke-sixth" },
    });
    assert(added.ok(), `adding a sixth category on premium returned ${added.status()}`);
    assert((await added.json()).categories.length >= 6, "fewer than six categories");
  });

  // ---- Changes show before they are saved (docs/instant-ui.md) ----

  /** Hold matching saves until `release`, which lets them through or fails them. */
  const holdSaves = async (method, url) => {
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    const handler = async (route) => {
      if (route.request().method() !== method) return route.fallback();
      if ((await gate) === "fail") {
        return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Simulated failure."}' });
      }
      return route.continue();
    };
    await page.route(url, handler);
    return async (outcome, until) => {
      const answered = page.waitForResponse((r) => r.request().method() === method && url.test(r.url()));
      open(outcome);
      // Keep the route until what follows the save is answered too: taking it away
      // while a request is starting can lose that request's answer.
      const [answer] = await Promise.all([answered, until]);
      if (outcome === "save") assert(answer.ok(), `${method} ${answer.url()} returned ${answer.status()}`);
      await page.unroute(url, handler);
    };
  };
  const nav = (name) => page.locator("aside nav").getByRole("link", { name: new RegExp(`^${name}`) });
  const flame = (name) => row(name).getByRole("button", { name: "Move to Purgatory" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const failure = page.getByText("Simulated failure.");
  const editBrand = async (name, value) => {
    await row(name).getByTitle("Click to edit brand").click();
    await row(name).locator("input[type=text]").fill(value);
    await page.keyboard.press("Enter");
    await row(name).getByText(value, { exact: true }).waitFor();
  };

  area("saves");
  await step("a failed edit shows at once, then goes back", async () => {
    for (const name of ["Instant one", "Instant two", "Instant three"]) {
      const r = await page.request.post(`${base}/api/items`, { data: { name, brand: "Before", category: "furniture" } });
      assert(r.ok(), `fixture item returned ${r.status()}`);
    }
    await page.goto(`${base}/items`);
    const release = await holdSaves("PATCH", ONE_ITEM);
    await editBrand("Instant one", "After");
    await release("fail");
    await failure.waitFor();
    await row("Instant one").getByText("Before", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Dismiss error" }).click();
  });

  await step("two quick edits to one cell: the last one is saved", async () => {
    const release = await holdSaves("PATCH", ONE_ITEM);
    await editBrand("Instant one", "First");
    await editBrand("Instant one", "Second");
    const last = page.waitForResponse((r) => r.request().postData()?.includes("Second") ?? false);
    await release("save", last);
    await row("Instant one").getByText("Second", { exact: true }).waitFor();
    await page.reload();
    await row("Instant one").getByText("Second", { exact: true }).waitFor();
  });

  await step("a failed move puts the row back", async () => {
    const release = await holdSaves("POST", STAGE);
    await flame("Instant one").click();
    await row("Instant one").waitFor({ state: "detached" });
    await release("fail");
    await row("Instant one").waitFor();
    await failure.waitFor();
    assert((await undo.count()) === 0, "Undo is still offered for a move that failed");
    await page.getByRole("button", { name: "Dismiss error" }).click();
  });

  await step("a failed bulk move puts the rows back, still selected", async () => {
    const release = await holdSaves("POST", /\/api\/items\/bulk$/);
    for (const name of ["Instant one", "Instant two"]) await page.getByLabel(`Select ${name}`).locator("visible=true").check();
    await page.getByTitle("Move selected items to Purgatory").click();
    await page.getByRole("dialog").getByRole("button", { name: "Move to Purgatory" }).click();
    await row("Instant one").waitFor({ state: "detached" });
    await row("Instant two").waitFor({ state: "detached" });
    await release("fail");
    for (const name of ["Instant one", "Instant two"]) {
      const box = page.getByLabel(`Select ${name}`).locator("visible=true");
      await box.waitFor();
      assert(await box.isChecked(), `${name} is no longer selected`);
      await box.uncheck();
    }
    await page.getByRole("button", { name: "Dismiss error" }).click();
  });

  await step("a failed save reopens the editor with what was typed", async () => {
    const release = await holdSaves("PATCH", ONE_ITEM);
    await row("Instant two").getByTitle("Click to edit item").click();
    await page.fill("#drawer-name", "Instant renamed");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.locator("#drawer-name").waitFor({ state: "detached" });
    await row("Instant renamed").waitFor();
    await release("fail");
    await page.locator("#drawer-name").waitFor();
    await failure.waitFor();
    assert((await page.inputValue("#drawer-name")) === "Instant renamed", "the typed name was lost");
    await page.keyboard.press("Escape");
    await page.locator("#drawer-name").waitFor({ state: "detached" });
    await row("Instant two").waitFor();
  });

  await step("Undo works before the move is saved", async () => {
    const release = await holdSaves("POST", STAGE);
    await flame("Instant one").click();
    await row("Instant one").waitFor({ state: "detached" });
    await undo.click();
    await row("Instant one").waitFor();
    const undone = page.waitForResponse((r) => r.request().method() === "DELETE" && STAGE.test(r.url()));
    await release("save", undone);
    assert((await undone).ok(), "the undo was not saved");
    await page.reload();
    await row("Instant one").waitFor();
  });

  await step("a double-click on the flame moves one item", async () => {
    const before = await page.locator("tbody tr").count();
    await page.locator("tbody tr").first().getByRole("button", { name: "Move to Purgatory" }).dblclick();
    await undo.waitFor();
    assert((await page.locator("tbody tr").count()) === before - 1, "more than one item moved");
    await undo.click();
    await undo.waitFor({ state: "detached" });
  });

  await step("moving between pages right after a change never gets stuck", async () => {
    for (let i = 0; i < 4; i++) {
      await flame("Instant one").click();
      await undo.click();
      await nav("Purgatory").click();
      await page.waitForURL(/\/purgatory$/);
      await nav("Inventory").click();
      await page.waitForURL(/\/items$/);
      await row("Instant one").waitFor();
    }
  });

  await step("a page visited a moment ago shows the change just made", async () => {
    await nav("Purgatory").click();
    await page.waitForURL(/\/purgatory/);
    assert((await row("Instant three").count()) === 0, "fixture is already in Purgatory");
    await nav("Inventory").click();
    await flame("Instant three").click();
    await nav("Purgatory").click();
    await row("Instant three").waitFor();
    await row("Instant three").getByRole("button", { name: "Restore back to inventory" }).click();
    await row("Instant three").waitFor({ state: "detached" });
    await nav("Inventory").click();
    await row("Instant three").waitFor();
  });

  await step("an import shows on an Inventory visited a moment ago", async () => {
    await page.getByRole("link", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Paste CSV Text" }).click();
    await page.locator("textarea.font-mono").fill("Name,Brand\nImported kettle,Acme");
    await page.getByRole("dialog").getByRole("button", { name: /^Import 1/ }).click();
    await page.waitForURL(`${base}/items`);
    await row("Imported kettle").waitFor();
  });

  await step("a failed removal puts the wish back", async () => {
    await page.goto(`${base}/wishlist`);
    const release = await holdSaves("DELETE", /\/api\/wishlist\/\d+$/);
    await row(WISH).getByRole("button", { name: "Remove", exact: true }).click();
    await row(WISH).waitFor({ state: "detached" });
    await release("fail");
    await row(WISH).waitFor();
    await failure.waitFor();
  });

  await step("a slow page shows its skeleton, and a recent page opens without waiting", async () => {
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    let slow;
    const gate = new Promise((resolve) => (slow = resolve));
    const isPageData = (url) => url.searchParams.has("_rsc");
    const handler = async (route) => {
      await gate;
      await route.continue().catch(() => {});
    };
    await page.route(isPageData, handler);
    const loading = page.locator("main").getByRole("status").filter({ hasText: "Loading" });
    await nav("Purgatory").click();
    await loading.waitFor();
    assert((await nav("Purgatory").getAttribute("aria-current")) === "page", "the tapped link is not marked");
    await nav("Inventory").click();
    await row("Instant one").waitFor();
    slow();
    await page.unroute(isPageData, handler);
    await nav("Purgatory").click();
    await loading.waitFor({ state: "detached" });
    await page.locator("#purgatory-q").waitFor();
  });

  area("tables");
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

    // As long as the longest names people use, and shown whole at every width.
    const usual = { ...long, name: "Wireless Mechanical Keyboard Pro" };
    await post("/api/items", usual);
    const usualStaged = await post("/api/items", usual);
    await post(`/api/items/${usualStaged.item.id}/purgatory`, {});
    const usualSold = await post("/api/items", usual);
    await post(`/api/items/${usualSold.item.id}/offload`, { disposition: "sold", amount: 5, date: "2025-01-01" });
    await post("/api/wishlist", usual);

    for (const url of ["/items", "/purgatory", "/offloaded", "/wishlist"]) {
      await page.goto(`${base}${url}`);
      await row(long.name).waitFor();
      await row(usual.name).waitFor();
      for (const width of [640, 768, 820, 1023, 1024, 1180, 1280, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const problems = await page.evaluate((name) => {
          const found = [];
          for (const el of document.querySelectorAll("tbody th span, tbody th button")) {
            if (el.textContent === name && getComputedStyle(el).textOverflow === "ellipsis") found.push("a name is cut");
          }
          for (const el of document.querySelectorAll("tbody [data-item-name]")) {
            const range = document.createRange();
            range.selectNodeContents(el);
            if (range.getClientRects().length > 1) found.push(`"${el.textContent}" is on more than one line`);
            if (el.textContent.length <= 32 && el.scrollWidth > el.clientWidth + 1) found.push(`"${el.textContent}" does not fit`);
          }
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
        }, long.name);
        assert(problems.length === 0, `${url} at ${width}px: ${problems.join("; ")}`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  const headersLineUp = async (p) => {
    for (const url of ["/items", "/purgatory", "/offloaded", "/wishlist"]) {
      await p.goto(`${base}${url}`);
      await p.locator("tbody tr").first().waitFor();
      for (const width of [640, 768, 1024, 1280, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        const { compared, problems } = await p.evaluate(async () => {
          await document.fonts.ready;
          const textEnd = (cell) => {
            const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            let end = -Infinity;
            while (walk.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(walk.currentNode);
              end = Math.max(end, range.getBoundingClientRect().right);
            }
            return end;
          };
          // A year chip or an age ring ends where its own box ends.
          const valueEnd = (cell) =>
            Math.max(
              textEnd(cell),
              ...[...cell.querySelectorAll("*")]
                .filter((el) => el.tagName === "svg" || getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)")
                .map((el) => el.getBoundingClientRect().right)
            );
          const table = document.querySelector("table");
          const found = [];
          let count = 0;
          [...table.tHead.rows[0].cells].forEach((head, i) => {
            if (!head.hasAttribute("aria-sort") || !head.offsetWidth || getComputedStyle(head).textAlign !== "right") return;
            count++;
            for (const tr of table.tBodies[0].rows) {
              const off = valueEnd(tr.cells[i]) - textEnd(head);
              if (Math.abs(off) > 1) found.push(`${head.textContent} values end ${off.toFixed(1)}px from the header`);
            }
          });
          return { compared: count, problems: [...new Set(found)] };
        });
        assert(compared > 0, `${url} at ${width}px: no right-aligned column was compared`);
        assert(problems.length === 0, `${url} at ${width}px: ${problems.join("; ")}`);

        // Dividers are read from the pixels, as styles alone do not show what is drawn.
        const header = p.locator("table thead tr");
        await header.scrollIntoViewIfNeeded();
        const box = await header.boundingBox();
        const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.floor(box.width), height: Math.floor(box.height) };
        const png = (await p.screenshot({ clip })).toString("base64");
        const missing = await p.evaluate(
          async ({ png, x, y }) => {
            const img = new Image();
            img.src = `data:image/png;base64,${png}`;
            await img.decode();
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const row = document.querySelector("table thead tr");
            const top = row.getBoundingClientRect().top;
            return [...row.cells]
              .filter((cell) => cell.offsetWidth)
              .slice(1)
              .filter((cell) => {
                const left = Math.round(cell.getBoundingClientRect().left - x);
                const { data } = ctx.getImageData(left - 3, Math.round(top - y) + 4, 7, 1);
                const reds = Array.from({ length: 7 }, (_, i) => data[i * 4]);
                return Math.max(...reds) - Math.min(...reds) < 8;
              })
              .map((cell) => cell.textContent);
          },
          { png, x: clip.x, y: clip.y }
        );
        assert(missing.length === 0, `${url} at ${width}px: no divider before ${missing.join(", ")}`);
      }
    }
    await p.setViewportSize({ width: 1280, height: 900 });
  };

  await step("headers line up with their values, and are divided", () => headersLineUp(page));

  /** "Items by category" holds its rows, and scrolls clear of the tab bar. */
  const lastTileIsWhole = async (p) => {
    await p.goto(`${base}/`);
    const last = p.locator("section.card", { hasText: "Items by category" });
    const row = last.locator("ul li button").last();
    await row.waitFor();
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [tile, button, bar] = await Promise.all(
      [last, row, p.getByRole("navigation", { name: "Mobile navigation" })].map((part) => part.boundingBox())
    );
    const ends = [button, tile].map((box) => box.y + box.height);
    assert(ends[0] <= ends[1], `the last category ends at ${ends[0]}px, below its tile at ${ends[1]}px`);
    assert(ends[1] <= bar.y, `the tile ends at ${ends[1]}px, under the tab bar at ${bar.y}px`);
  };

  if (process.env.SMOKE_WEBKIT === "1") {
    await step("headers line up in WebKit", async () => {
      const safari = await webkit.launch();
      try {
        const other = await safari.newContext({
          viewport: { width: 1280, height: 900 },
          storageState: await context.storageState(),
        });
        const p = await other.newPage();
        p.setDefaultTimeout(10_000);
        p.on("pageerror", (e) => pageErrors.push(e.message));
        await headersLineUp(p);
      } finally {
        await safari.close();
      }
    });
    await step("the last dashboard tile is whole on a phone in WebKit", async () => {
      const safari = await webkit.launch();
      try {
        const other = await safari.newContext({
          viewport: { width: 390, height: 664 },
          storageState: await context.storageState(),
        });
        const p = await other.newPage();
        p.setDefaultTimeout(10_000);
        await lastTileIsWhole(p);
      } finally {
        await safari.close();
      }
    });
  } else {
    console.log("  skip WebKit (set SMOKE_WEBKIT=1)");
  }

  // ---- Lighter pages (docs/lighter-pages.md) ----

  const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const api = async (url, data) => {
    const r = await page.request.post(`${base}${url}`, { data });
    assert(r.ok(), `${url} returned ${r.status()}`);
    return r.json();
  };
  const addItem = async (name, extra = {}) =>
    (await api("/api/items", { name, category: "furniture", ...extra })).item.id;
  const addStaged = async (name) => {
    const id = await addItem(name);
    await api(`/api/items/${id}/purgatory`, {});
    return id;
  };
  const drawerName = page.locator("#drawer-name");
  const closeEditor = async () => {
    await page.keyboard.press("Escape");
    await drawerName.waitFor({ state: "detached" });
  };
  const openEditor = async (name) => {
    await row(name).getByTitle("Click to edit item").click();
    await drawerName.waitFor();
  };
  const palette = page.getByRole("dialog", { name: "Command palette" });
  const searchInput = (p) => p.getByLabel("Search possessions, jump to page, or run action");
  const openPalette = async () => {
    await page.keyboard.press("Control+k");
    await palette.waitFor();
  };
  const closePalette = async () => {
    await page.keyboard.press("Escape");
    await palette.waitFor({ state: "detached" });
  };
  const found = (name) => palette.getByText(name, { exact: true });
  const SEARCH = /\/api\/items\/search$/;
  /** Hold the palette's list requests until the returned function is called. */
  const holdSearch = async () => {
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    let held = 0;
    const handler = async (route) => {
      held++;
      await gate;
      await route.continue().catch(() => {});
    };
    await page.route(SEARCH, handler);
    return {
      held: () => held,
      /** Waits for the first request, which can reach the handler late. */
      asked: async () => {
        for (let i = 0; i < 200 && held === 0; i++) await new Promise((r) => setTimeout(r, 50));
        if (held === 0) throw new Error("the list was never asked for");
      },
      release: async () => {
        open();
        await page.unroute(SEARCH, handler);
      },
    };
  };
  /** A page where nothing is preloaded, because the browser is never idle. */
  const pageWithoutIdle = async () => {
    const other = await context.newPage();
    other.setDefaultTimeout(10_000);
    other.on("pageerror", (e) => pageErrors.push(e.message));
    await other.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await other.goto(`${base}/items`);
    await other.waitForLoadState("networkidle");
    return other;
  };

  /** Enough categories for the list to scroll, "Furniture" with the most items, and "Smoke-rich": one item, worth the most. */
  const addCategories = () =>
    Promise.all([
      ...Array.from({ length: 14 }, (_, i) => addItem(`Smoke filler ${i}`, { category: `smoke-cat-${i}` })),
      addItem("Smoke stool"),
      addItem("Smoke bench"),
      addItem("Smoke gem", { category: "smoke-rich", subcategory: "smoke-sub", currentValue: 9000000 }),
    ]);

  area("palette");
  await step("no page asks for categories", async () => {
    await addStaged("Category probe");
    const sold = await addItem("Category probe, sold");
    await api(`/api/items/${sold}/offload`, { disposition: "sold", amount: 1, date: "2025-01-01" });
    await addItem("Instant two");
    const asked = [];
    const listen = (r) => {
      if (r.method() === "GET" && new URL(r.url()).pathname === "/api/user/categories") asked.push(page.url());
    };
    page.on("request", listen);
    for (const url of ["/items", "/purgatory", "/offloaded", "/wishlist", "/items/new"]) {
      await page.goto(`${base}${url}`);
      await page.waitForLoadState("networkidle");
      if (url === "/wishlist" || url === "/items/new") continue;
      await page.locator("tbody tr").first().locator("th").getByTitle("Click to edit item").click();
      await drawerName.waitFor();
      await closeEditor();
    }
    page.off("request", listen);
    assert(asked.length === 0, `categories were requested from ${asked.join(", ")}`);
  });

  await step("a category renamed in Account shows on Inventory", async () => {
    await page.goto(`${base}/items`);
    await row("Instant two").waitFor();
    await page.locator('aside a[href="/account"]').click();
    await page.waitForURL(/\/account/);
    await openGroups("Preference Options", "Categories");
    const card = page.locator("div.rounded-lg.border", { has: page.getByText("Smoke-sixth", { exact: true }) }).last();
    await card.getByRole("button", { name: "Rename", exact: true }).click();
    await page.locator("input:focus").fill("smoke-renamed");
    await page.keyboard.press("Enter");
    await page.getByText("Smoke-renamed", { exact: true }).first().waitFor();
    await nav("Inventory").click();
    await page.waitForURL(/\/items$/);
    await openEditor("Instant two");
    await page.locator('#drawer-cat option[value="smoke-renamed"]').waitFor({ state: "attached" });
    assert((await page.locator('#drawer-cat option[value="smoke-sixth"]').count()) === 0, "the old category is still offered");
    await closeEditor();
  });

  await step("Ctrl+K works on the first press, before anything is preloaded", async () => {
    const other = await pageWithoutIdle();
    await other.keyboard.press("Control+k");
    await other.getByRole("dialog", { name: "Command palette" }).waitFor();
    await searchInput(other).and(other.locator(":focus")).waitFor();
    await other.close();
  });

  await step("a dialog that cannot load says so", async () => {
    const other = await pageWithoutIdle();
    await other.route("**/_next/static/chunks/**", (route) => route.abort());
    await other.keyboard.press("Control+k");
    await other.getByText("Couldn't open that. Reload the page and try again.").waitFor();
    assert((await other.getByRole("dialog").count()) === 0, "a dialog was left open");
    await other.unroute("**/_next/static/chunks/**");
    await other.keyboard.press("Control+k");
    await other.getByRole("dialog", { name: "Command palette" }).waitFor();
    await other.keyboard.press("Escape");
    await other.getByRole("dialog").waitFor({ state: "detached" });
    await other.locator("tbody tr", { hasText: "Instant two" }).getByTitle("Click to edit item").click();
    await other.locator("#drawer-name").waitFor();
    await other.close();
  });

  await step("dialogs load without requestIdleCallback", async () => {
    const other = await context.newPage();
    other.setDefaultTimeout(10_000);
    other.on("pageerror", (e) => pageErrors.push(e.message));
    await other.addInitScript(() => {
      window.requestIdleCallback = undefined;
    });
    let loadedAt = Infinity;
    let lastLateChunk = 0;
    other.on("load", () => (loadedAt = Date.now()));
    other.on("response", (r) => {
      if (r.request().resourceType() !== "script" || !r.url().includes("/_next/static/chunks/")) return;
      if (Date.now() - loadedAt >= 1000) lastLateChunk = Date.now();
    });
    await other.goto(`${base}/items`);
    // The dialogs' timers fire together, so wait until their downloads stop.
    for (let i = 0; i < 100 && !(lastLateChunk && Date.now() - lastLateChunk > 500); i++) {
      await other.waitForTimeout(100);
    }
    assert(lastLateChunk > 0, "no code was downloaded after the page");
    await other.route("**/_next/static/chunks/**", (route) => route.abort());
    await other.keyboard.press("Control+k");
    await other.getByRole("dialog", { name: "Command palette" }).waitFor();
    await other.close();
  });

  await step("import and share still open", async () => {
    await page.goto(`${base}/items/new`);
    const open = () => page.getByRole("button", { name: "Import", exact: true }).click();
    const text = page.locator("textarea.font-mono");
    await open();
    await page.getByRole("button", { name: "Paste CSV Text" }).click();
    await text.fill("Name\nKept text");
    await page.getByTitle("Close dialog").click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await open();
    await text.waitFor();
    assert((await text.inputValue()) === "Name\nKept text", "the pasted text was lost");
    await openAccount("Data and Security");
    await page.getByRole("button", { name: "Share win" }).click();
    await page.getByRole("dialog", { name: "Share your declutter win" }).waitFor();
  });

  await step("the palette finds an item, and reopens without the network", async () => {
    await addItem("Palette kettle");
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    const fullLists = [];
    const listen = (r) => {
      if (r.method() === "GET" && new URL(r.url()).pathname === "/api/items") fullLists.push(r.url());
    };
    page.on("request", listen);
    await openPalette();
    await searchInput(page).fill("Palette kettle");
    await found("Palette kettle").waitFor();
    await closePalette();
    const search = await holdSearch();
    await openPalette();
    await searchInput(page).fill("Palette kettle");
    await found("Palette kettle").waitFor();
    await search.asked();
    assert(search.held() === 1, `the list was asked for ${search.held()} times on reopening`);
    await search.release();
    await closePalette();
    page.off("request", listen);
    assert(fullLists.length === 0, "the palette loaded the full item list");
  });

  await step("the palette never shows an old name or a deleted item", async () => {
    for (const name of ["Palette toaster", "Palette blender", "Palette grinder"]) await addItem(name);
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    const search = async () => {
      await openPalette();
      await searchInput(page).fill("Palette");
    };
    /**
     * Holds the list before `change`, so the one kept in memory is the only one
     * there is: `absent` must not show then, nor once the new list arrives.
     */
    const never = async ({ change, present, absent, askedBeforeOpening = false }) => {
      const held = await holdSearch();
      await change();
      // The server render reached the palette host.
      if (askedBeforeOpening) await held.asked();
      await search();
      await held.asked();
      assert((await found(absent).count()) === 0, `the palette shows ${absent} from the list it kept`);
      await held.release();
      await found(present).waitFor();
      assert((await found(absent).count()) === 0, `the palette still shows ${absent}`);
    };
    // Opened once before the first change, so a list is kept.
    await search();
    await found("Palette toaster").waitFor();
    await closePalette();

    await never({
      change: async () => {
        await openEditor("Palette toaster");
        await page.fill("#drawer-name", "Palette oven");
        const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && ONE_ITEM.test(r.url()));
        await page.getByRole("button", { name: "Save changes" }).click();
        await saved;
      },
      present: "Palette oven",
      absent: "Palette toaster",
    });
    await closePalette();

    await never({
      change: async () => {
        await row("Palette blender").getByRole("button", { name: "Delete item", exact: true }).click();
        const deleted = page.waitForResponse((r) => r.request().method() === "DELETE" && ONE_ITEM.test(r.url()));
        await page.getByRole("button", { name: "Delete", exact: true }).click();
        await deleted;
      },
      present: "Palette oven",
      absent: "Palette blender",
    });

    // The item form saves outside the write queue. Get there without a page load.
    await found("Palette grinder").click();
    await page.waitForURL(/\/items\/\d+$/);
    await page.locator('main a[href*="/edit"]').first().click();
    await page.waitForURL(/\/edit/);
    await never({
      change: async () => {
        await page.fill("#name", "Palette mill");
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.waitForURL(/\/items\/\d+$/);
        await page.getByRole("heading", { name: "Palette mill" }).waitFor();
      },
      present: "Palette mill",
      absent: "Palette grinder",
      askedBeforeOpening: true,
    });
    await closePalette();
  });

  const categorySection = page.locator("section", { has: page.getByRole("heading", { name: "Items by category" }) });
  const flowChart = categorySection.locator('svg[aria-label^="Hierarchical"]');
  const listHint = categorySection.getByText("Tap a category to drill in");

  area("categories");
  await step("the chart fits its tile at every width", async () => {
    await page.goto(`${base}/`);
    await categorySection.waitFor();
    for (const width of [320, 390, 768, 1024, 1180, 1280, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const list = width < 1280 && width !== 768;
      await (list ? listHint : flowChart).waitFor();
      assert((await (list ? flowChart : listHint).isVisible()) === false, `both views show at ${width}px`);
      const problems = await categorySection.evaluate((section) => {
        const bad = [];
        const root = document.documentElement;
        if (root.scrollWidth > root.clientWidth) bad.push("the page scrolls sideways");
        for (const el of [section, ...section.querySelectorAll("*")]) {
          if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) {
            bad.push(`the tile scrolls sideways (${el.scrollWidth} in ${el.clientWidth})`);
          }
        }
        return bad;
      });
      assert(problems.length === 0, `at ${width}px: ${problems.join("; ")}`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("a category's icon stands in for a missing photo", async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await addItem("Iconless chair", { category: "icon-room", subcategory: "Seats" });
    await addItem("Iconless shelf", { category: "icon-room" });
    const dialog = page.getByRole("dialog", { name: /^Icon for / });
    const open = async (name) => {
      await page.getByRole("button", { name: `Icon for ${name}`, exact: true }).click();
      await dialog.waitFor();
    };
    const photo = (name) => row(name).locator("th svg[data-preset], th img").first();
    const saved = () => page.waitForResponse((r) => /\/api\/user\/categories/.test(r.url()) && r.request().method() === "POST");

    await openAccount("Preference Options", "Categories");
    await open("Icon-room");
    await dialog.getByRole("button", { name: "Sofa", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await page.locator("aside nav").getByRole("link", { name: "Inventory" }).click();
    await row("Iconless chair").waitFor();
    for (const name of ["Iconless chair", "Iconless shelf"]) {
      assert((await photo(name).getAttribute("data-preset")) === "sofa", `${name} does not show its category's icon`);
    }

    // The subcategory's own icon wins. Uploaded, then pasted over.
    await openAccount("Preference Options", "Categories");
    await page.getByTitle("Expand subcategories").filter({ hasText: "Icon-room" }).click();
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#3366cc" } }).png().toBuffer();
    await open("Seats");
    let done = saved();
    await dialog.locator('input[type="file"]').setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: png });
    assert((await done).ok(), "the icon was not uploaded");
    await dialog.waitFor({ state: "detached" });
    const shown = () => page.getByRole("button", { name: "Icon for Seats", exact: true }).locator("img").getAttribute("src");
    const uploaded = await shown();
    await open("Seats");
    done = saved();
    await page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const clipboard = new DataTransfer();
      clipboard.items.add(new File([bytes], "pasted.png", { type: "image/png" }));
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
    }, png.toString("base64"));
    assert((await done).ok(), "the icon was not pasted");
    await dialog.waitFor({ state: "detached" });
    const pasted = await shown();
    assert(pasted !== uploaded, "the pasted icon did not replace the uploaded one");
    assert((await page.request.get(`${base}${pasted}`)).ok(), "the icon's image is not served");

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/items`);
      const chair = width === 390 ? page.locator("li", { hasText: "Iconless chair" }).locator("img") : photo("Iconless chair");
      await chair.waitFor();
      assert((await chair.getAttribute("src")) === pasted, `at ${width}px the chair does not show its subcategory's icon`);
      await openAccount("Preference Options", "Categories");
      await open("Icon-room");
      assert((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `the page scrolls sideways at ${width}px`);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    const refused = await page.request.post(`${base}/api/user/categories`, {
      data: { action: "set_icon", category: "icon-room", preset: "u1-item-1-1.jpg" },
    });
    assert(refused.status() === 400, `an unknown icon returned ${refused.status()}`);
    await open("Icon-room");
    await dialog.getByRole("button", { name: "Remove icon" }).click();
    await dialog.waitFor({ state: "detached" });
    await page.goto(`${base}/items`);
    await row("Iconless shelf").waitFor();
    assert((await photo("Iconless shelf").count()) === 0, "a removed icon still shows");
    assert((await photo("Iconless chair").getAttribute("src")) === pasted, "the subcategory lost its icon");
  });

  await step("each category opens from the list", async () => {
    await addItem("Smoke shade", { category: "smoke-sixth" });
    const rows = categorySection.locator("ul li button").locator("visible=true");
    const back = categorySection.getByRole("button", { name: "All categories" });
    const view = categorySection.getByRole("link", { name: "View items" });
    const tallEnough = async (width) => {
      for (const button of await rows.all()) {
        const { height } = await button.boundingBox();
        assert(height >= 44, `a row is ${height}px tall at ${width}px`);
      }
    };
    for (const width of [390, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await listHint.waitFor();
      const count = await rows.count();
      assert(count > 1, "no categories to open");
      await tallEnough(width);
      for (let i = 0; i < count; i++) {
        await rows.nth(i).click();
        await back.waitFor();
        await tallEnough(width);
        assert((await view.getAttribute("href")).startsWith("/items?category="), "View items goes elsewhere");
        if (i < count - 1) await back.click();
      }
      await view.click();
      await page.waitForURL(/\/items\?category=/);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("the category list sorts by value, links and scrolls", async () => {
    await addCategories();
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${base}/`);
    await listHint.waitFor();
    const rows = categorySection.locator("ul li button").locator("visible=true");
    const sizes = await rows.first().evaluate((el) => {
      let box = el.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      const root = document.documentElement;
      return { list: box ? box.scrollHeight - box.clientHeight : 0, page: root.scrollHeight - root.clientHeight };
    });
    assert(sizes.list > 0, "the list does not scroll");
    assert(sizes.page <= 0, `the page scrolls by ${sizes.page}px`);
    const back = categorySection.getByRole("button", { name: "All categories" });
    await rows.last().scrollIntoViewIfNeeded();
    await rows.last().click();
    await back.click();

    /** Each row's name, and the number shown beside it. */
    const read = () =>
      rows.evaluateAll((buttons) =>
        buttons.map((button) => {
          const [name, figure] = button.firstElementChild.children;
          return { name: name.textContent, figure: Number(figure.textContent.replace(/[^0-9.]/g, "")) };
        })
      );
    const neverUp = (list) => list.every((r, i) => i === 0 || r.figure <= list[i - 1].figure);
    const counts = await read();
    assert(counts[0].name !== "Smoke-rich", "Smoke-rich is first by count");
    assert(neverUp(counts), `counts go up: ${counts.map((r) => r.figure).join(", ")}`);
    await categorySection.getByRole("button", { name: "Value", exact: true }).locator("visible=true").click();
    const amounts = await read();
    assert(amounts[0].name === "Smoke-rich", `${amounts[0].name} is first by value`);
    assert(neverUp(amounts), `amounts go up: ${amounts.map((r) => r.figure).join(", ")}`);

    await rows.filter({ hasText: "Smoke-rich" }).click();
    await back.waitFor();
    await rows.filter({ hasText: "smoke-sub" }).click();
    await page.waitForURL(/\/items\?/);
    const params = new URL(page.url()).searchParams;
    assert(params.get("category") === "smoke-rich", `category is ${params.get("category")}`);
    assert(params.get("subcategory") === "smoke-sub", `subcategory is ${params.get("subcategory")}`);
    await row("Smoke gem").waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  // ---- Dashboard charts (docs/dashboard-charts.md) ----

  const quarterSection = page.locator("section", { has: page.getByRole("heading", { name: "Possessions by quarter" }) });
  const quarterSvg = (name) => quarterSection.getByRole("img", { name, exact: true });
  const quarters = async () => (await (await page.request.get(`${base}/api/stats`)).json()).quarterlyChange;
  const DESKTOP = { width: 1280, height: 900 };

  if (only === "charts" || only === "chart-states") await addCategories();
  area("charts");
  await step("the two charts sit side by side in the middle", async () => {
    await page.goto(`${base}/`);
    const boxes = async () => {
      await quarterSection.waitFor();
      return page.evaluate(() => {
        const rect = (el) => {
          const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
          return { x, y, width, height, right, bottom };
        };
        const root = document.documentElement;
        const main = document.querySelector("main");
        const style = getComputedStyle(main);
        const cards = [...main.querySelectorAll("section.card")].map(rect);
        const [first, second] = cards.slice(-2);
        const box = rect(main);
        return {
          cards,
          first,
          second,
          left: box.x + parseFloat(style.paddingLeft),
          right: box.right - parseFloat(style.paddingRight),
          header: Math.max(...[...document.querySelectorAll("header")].filter((el) => !main.contains(el)).map((el) => rect(el).bottom)),
          tall: root.scrollHeight - root.clientHeight,
          wide: root.scrollWidth - root.clientWidth,
          window: window.innerHeight,
        };
      });
    };
    const near = (a, b, by = 1) => Math.abs(a - b) <= by;
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const b = await boxes();
      const at = `at ${width}px`;
      assert(near(b.first.y, b.second.y) && near(b.first.height, b.second.height), `${at} the tiles are not level`);
      assert(near(b.first.width, b.second.width), `${at} the tiles differ in width`);
      assert(b.first.right < b.second.x, `${at} the tiles are not side by side`);
      assert(b.first.height <= 561, `${at} the tiles are ${b.first.height}px tall`);
      const [before, after] = [b.first.x - b.left, b.right - b.second.right];
      assert(near(before, after), `${at} there is ${before}px to the left and ${after}px to the right`);
      const [above, below] = [b.cards[0].y - b.header, b.window - b.first.bottom];
      assert(near(above, below, 12), `${at} there is ${above}px above and ${below}px below`);
      assert(b.tall <= 0 && b.wide <= 0, `${at} the page scrolls (${b.wide}, ${b.tall})`);
      assert(b.cards.length === 4, `${at} there are ${b.cards.length} tiles`);
      const small = b.cards.slice(0, 2);
      for (const card of small) {
        assert(near(card.y, small[0].y), `${at} the small tiles are not level`);
        assert(near(card.width, small[0].width) && near(card.height, small[0].height), `${at} the small tiles differ in size`);
        assert(card.bottom <= b.first.y, `${at} a small tile ends below the charts' top`);
      }
      assert(near(small[0].x, b.first.x) && near(small[1].right, b.second.right), `${at} the small tiles are not as wide as the charts`);
    }
    await page.setViewportSize({ width: 1440, height: 560 });
    const short = await boxes();
    assert(short.tall <= 0, `the page scrolls down by ${short.tall}px at 1440×560`);
    assert(short.first.bottom <= 560 && short.second.bottom <= 560, "a tile ends below a short window");
    await page.setViewportSize({ width: 390, height: 900 });
    const phone = await boxes();
    assert(phone.cards.length === 4, `there are ${phone.cards.length} tiles at 390px`);
    assert(
      phone.cards.every((card, i) => i === 0 || card.y >= phone.cards[i - 1].bottom),
      "the tiles are not stacked at 390px"
    );
    assert(near(phone.first.x, phone.second.x), "the stacked tiles do not line up");
    assert(phone.wide <= 0, `the page scrolls sideways by ${phone.wide}px at 390px`);
    await page.setViewportSize(DESKTOP);
  });

  await step("the quarterly chart has two views", async () => {
    const last = (await quarters()).at(-1);
    const button = (name) => quarterSection.getByRole("button", { name, exact: true });
    const pressed = async (name) => (await button(name).getAttribute("aria-pressed")) === "true";
    const latest = async () => {
      const text = await quarterSection.getByText(/^Latest:/).textContent();
      return Number(text.replace("Latest:", "").replace(/[^0-9.]/g, ""));
    };
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await quarterSection.waitFor();
      const at = `at ${width}px`;
      assert((await page.getByRole("heading", { name: "Possessions by quarter" }).count()) === 1, `${at}: not one heading`);
      for (const name of ["Quarterly possession count", "Quarterly total value"]) {
        assert((await page.getByRole("heading", { name }).count()) === 0, `${at}: a heading "${name}"`);
      }
      assert((await pressed("Count")) && !(await pressed("Value")), `${at}: Count is not chosen`);
      assert((await quarterSvg("Quarterly possession count").count()) === 1, `${at}: no count chart`);
      assert((await latest()) === last.itemsCount, `${at}: the latest count is wrong`);
      const height = (await quarterSection.boundingBox()).height;
      const cx = await quarterSection.locator("circle").first().getAttribute("cx");
      await button("Value").click();
      assert((await pressed("Value")) && !(await pressed("Count")), `${at}: Value is not chosen`);
      await quarterSvg("Quarterly total value").waitFor();
      assert((await latest()) === Math.round(last.totalValue), `${at}: the latest value is ${await latest()}`);
      assert((await quarterSection.boundingBox()).height === height, `${at}: the tile changed height`);
      assert((await quarterSection.locator("circle").first().getAttribute("cx")) === cx, `${at}: the points moved across`);
      await button("Count").click();
      await quarterSvg("Quarterly possession count").waitFor();
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("pointing at a quarter shows that quarter", async () => {
    const data = await quarters();
    for (const [width, height] of [[1440, 900], [1440, 560], [768, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${base}/`);
      await page.waitForLoadState("networkidle");
      const circles = quarterSection.locator("svg circle");
      assert((await circles.count()) === data.length, "not one point a quarter");
      const years = [...new Set(data.map((d) => d.quarter.split(" ")[1]))];
      const shownYears = await quarterSection.locator("[data-year]").evaluateAll((all) => all.map((y) => y.textContent));
      assert(shownYears.join() === years.join(), `at ${width}×${height} the years are ${shownYears}`);
      for (const i of [0, 3, data.length - 1]) {
        await circles.nth(i).scrollIntoViewIfNeeded();
        const box = await circles.nth(i).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await quarterSection
          .getByText(`${data[i].quarter}:`, { exact: true })
          .waitFor({ timeout: 3000 })
          .catch(() => {
            throw new Error(`at ${width}×${height} point ${i} does not show ${data[i].quarter}`);
          });
      }
      await page.mouse.move(0, 0);
      await quarterSection.getByText(/^Latest:/).waitFor();
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("the flow chart has no scale switch and no View all", async () => {
    const viewAll = categorySection.getByRole("link", { name: "View all" });
    const named = (name) => categorySection.getByRole("button", { name, exact: true }).locator("visible=true");
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await flowChart.waitFor();
      assert((await viewAll.count()) === 0, `View all shows at ${width}px`);
      for (const name of ["By count", "By value ($)", "Count", "Value"]) {
        assert((await named(name).count()) === 0, `a "${name}" button shows at ${width}px`);
      }
      const label = await flowChart.locator('g[aria-label^="Smoke-rich:"]').getAttribute("aria-label");
      assert(Number(/\((\d+)%\)/.exec(label)[1]) < 50, `sized by value: ${label}`);
      const first = await flowChart.locator("g[aria-label]").first().getAttribute("aria-label");
      assert(!first.startsWith("Smoke-rich:"), "Smoke-rich is first");
    }
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await listHint.waitFor();
      assert((await viewAll.count()) === 0, `View all shows at ${width}px`);
      for (const name of ["Count", "Value"]) assert((await named(name).count()) === 1, `no ${name} at ${width}px`);
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("the flow chart explains itself in its header", async () => {
    const HINT = "Hover to inspect · Click a category to drill down or a subcategory to filter";
    const heading = categorySection.getByRole("heading", { name: "Items by category" }).locator("visible=true");
    const hint = categorySection.getByText(HINT);
    const header = heading.locator("..");
    const back = categorySection.getByRole("button", { name: "All categories" }).locator("visible=true");
    const node = (start) => flowChart.locator(`g[aria-label^="${start}"]`);
    const says = async (...texts) => {
      for (const text of texts) {
        await until(async () => (await header.textContent()).includes(text), `the header does not say ${text}`);
      }
    };
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await page.waitForLoadState("networkidle");
      await hint.waitFor();
      const [title, text] = [await heading.boundingBox(), await hint.boundingBox()];
      assert(text.x >= title.x + title.width, `the hint is not right of the heading at ${width}px`);
      assert(Math.abs(text.y - title.y) < 8, `the hint is ${text.y - title.y}px below the heading at ${width}px`);
      assert(await hint.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `the hint is cut at ${width}px`);

      const chart = JSON.stringify(await flowChart.boundingBox());
      await node("Smoke-rich:").hover();
      await says("Smoke-rich", "1 item", "$9,000,000");
      assert(JSON.stringify(await flowChart.boundingBox()) === chart, `the chart moved at ${width}px`);
      await node("smoke-sub:").hover();
      await says("Smoke-rich › smoke-sub");

      await node("Smoke-rich:").click();
      await page.mouse.move(0, 0);
      await says("Click Smoke-rich to view all or a subcategory to filter");
      await back.click();
      await page.mouse.move(0, 0); // the chart is now under the pointer
      await hint.waitFor();
      await back.waitFor({ state: "detached" });
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("the dashboard skeleton matches the dashboard", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    let slow;
    const gate = new Promise((resolve) => (slow = resolve));
    const isPageData = (url) => url.searchParams.has("_rsc");
    const handler = async (route) => {
      await gate;
      await route.continue().catch(() => {});
    };
    await page.route(isPageData, handler);
    const loading = page.locator("main").getByRole("status").filter({ hasText: "Loading" });
    await nav("Dashboard").click();
    await loading.waitFor();
    const boxes = async (cards) => Promise.all((await cards.all()).map((card) => card.boundingBox()));
    const bones = await boxes(loading.locator(".card"));
    slow();
    await page.unroute(isPageData, handler);
    await loading.waitFor({ state: "detached" });
    await quarterSection.waitFor();
    const real = await boxes(page.locator("main section.card"));
    assert(bones.length === 4 && real.length === 4, `${bones.length} bones for ${real.length} tiles`);
    for (const [i, bone] of bones.entries()) {
      for (const side of ["x", "y", "width", "height"]) {
        assert(Math.abs(bone[side] - real[i][side]) <= 1, `tile ${i}: ${side} is ${bone[side]}, then ${real[i][side]}`);
      }
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("dark mode is darker, light mode is higher contrast", async () => {
    await page.goto(`${base}/`);
    const colors = () =>
      page.evaluate(() =>
        ["body", "main .card", "aside"].map((s) => getComputedStyle(document.querySelector(s)).backgroundColor)
      );
    for (const [theme, expected] of [
      ["dark", ["rgb(16, 15, 14)", "rgb(25, 24, 22)", "rgb(21, 20, 18)"]],
      ["light", ["rgb(241, 238, 230)", "rgb(255, 255, 255)", "rgb(247, 245, 240)"]],
    ]) {
      await page.evaluate((value) => localStorage.setItem("smpl-theme", value), theme);
      await page.reload();
      await until(
        async () => (await colors()).join() === expected.join(),
        `${theme} mode is ${(await colors()).join("; ")}`
      );
    }
    const contrast = await page.evaluate(() => {
      const lum = ([r, g, b]) => {
        const lin = [r, g, b].map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const ratio = (a, b) => {
        const [la, lb] = [lum(a), lum(b)];
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      };
      const parseRgb = (s) => s.match(/\d+/g).slice(0, 3).map(Number);
      const cs = getComputedStyle(document.documentElement);
      const paper = cs.getPropertyValue("--c-paper").trim().split(/\s+/).map(Number);
      const ink = parseRgb(getComputedStyle(document.body).color);
      const muted = parseRgb(getComputedStyle(document.querySelector(".text-muted") ?? document.body).color);
      return { ink: ratio(ink, paper), muted: ratio(muted, paper) };
    });
    assert(contrast.ink >= 10, `light mode ink contrast is ${contrast.ink.toFixed(2)}`);
    assert(contrast.muted >= 6.4, `light mode muted contrast is ${contrast.muted.toFixed(2)}`);
    await page.evaluate(() => localStorage.removeItem("smpl-theme"));
    await page.reload();
  });

  await step("flow chart ribbons are clearly visible in light mode", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}/`);
    await flowChart.waitFor();
    await until(
      () => flowChart.evaluate((svg) => svg.getAnimations({ subtree: true }).every((a) => a.playState !== "running")),
      "flow chart did not settle"
    );
    const firstPath = flowChart.locator("path").first();
    const fillOpacity = await firstPath.evaluate((el) => Number(getComputedStyle(el).fillOpacity));
    assert(fillOpacity >= 0.55, `light-mode ribbon fillOpacity is ${fillOpacity}, expected >= 0.55`);
    const box = await flowChart.boundingBox();
    const mid = await firstPath.evaluate((el) => {
      const len = el.getTotalLength();
      const pt = el.getPointAtLength(len * 0.25);
      const svg = el.ownerSVGElement;
      const screen = pt.matrixTransform(el.getScreenCTM());
      return { x: screen.x, y: screen.y, svgLeft: svg.getBoundingClientRect().left, svgTop: svg.getBoundingClientRect().top };
    });
    const png = (await page.screenshot({
      clip: { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) },
    })).toString("base64");
    const sample = await page.evaluate(
      async ({ png, px, py }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        // Sample a small neighborhood around the path point to hit interior ribbon fill
        let bestDiff = 0;
        for (let dx = -2; dx <= 2; dx++) {
          for (let dy = -8; dy <= 8; dy++) {
            const sx = Math.max(0, Math.min(img.width - 1, Math.round(px + dx)));
            const sy = Math.max(0, Math.min(img.height - 1, Math.round(py + dy)));
            const [r, g, b] = ctx.getImageData(sx, sy, 1, 1).data;
            const diff = Math.max(255 - r, 255 - g, 255 - b);
            if (diff > bestDiff) bestDiff = diff;
          }
        }
        return bestDiff;
      },
      { png, px: mid.x - Math.floor(box.x), py: mid.y - Math.floor(box.y) }
    );
    assert(sample >= 30, `ribbon interior pixel barely differs from white (max channel delta ${sample})`);
    await page.setViewportSize(DESKTOP);
  });

  // ---- Chart states (docs/chart-states.md) ----

  // An account with nothing in it, for the empty states.
  const bare = await browser.newContext({ viewport: DESKTOP });
  const barePage = await bare.newPage();
  barePage.setDefaultTimeout(10_000);
  barePage.on("pageerror", (e) => pageErrors.push(e.message));
  const bareTile = (name) => barePage.locator("section", { has: barePage.getByRole("heading", { name }) });
  const bareQuarter = bareTile("Possessions by quarter");
  const bareCategory = bareTile("Items by category");
  const bareButton = (name) => bareQuarter.getByRole("button", { name, exact: true });
  const emptyHeights = {}; // the quarterly tile's height with no items, by width

  area("chart-states");
  await step("an account without items says so in both charts", async () => {
    const registered = await bare.request.post(`${base}/api/auth/register`, {
      data: { email: "smoke.four@example.com", password: "smoke-test-password-4", name: "Fourth" },
    });
    assert(registered.status() === 201, `registration returned ${registered.status()}`);
    const noCount = bareQuarter.getByText("No possession history yet.");
    const noValue = bareQuarter.getByText("No valuation history yet.");
    const heading = bareQuarter.getByRole("heading", { name: "Possessions by quarter" });
    const pressed = async (name) => (await bareButton(name).getAttribute("aria-pressed")) === "true";
    for (const width of [1440, 1024, 390]) {
      const at = `at ${width}px`;
      await barePage.setViewportSize({ width, height: 900 });
      await barePage.goto(`${base}/`);
      await barePage.waitForLoadState("networkidle");
      await noCount.waitFor();
      assert((await bareQuarter.locator("svg").count()) === 0, `${at}: the empty tile has a chart`);
      assert(await heading.isVisible(), `${at}: no heading`);
      assert(await pressed("Count"), `${at}: Count is not chosen`);
      for (const [what, found] of [
        ["heading", bareCategory.getByRole("heading", { name: "Items by category" })],
        ["message", bareCategory.getByText("No items tracked yet.")],
      ]) {
        const shown = await found.locator("visible=true").count();
        assert(shown === 1, `${at}: the category ${what} shows ${shown} times`);
      }
      const { height } = await bareQuarter.boundingBox();
      emptyHeights[width] = height;
      await bareButton("Value").click();
      await noValue.waitFor();
      assert((await noCount.count()) === 0, `${at}: the count message stays`);
      for (const part of [heading, bareButton("Count"), bareButton("Value")]) {
        assert(await part.isVisible(), `${at}: the title or switch is gone`);
      }
      assert(await pressed("Value"), `${at}: Value is not chosen`);
      const after = (await bareQuarter.boundingBox()).height;
      assert(Math.abs(after - height) <= 1, `${at}: the tile was ${height}px tall, then ${after}px`);
      await bareButton("Count").click();
      await noCount.waitFor();
      assert((await sideways(barePage)) <= 0, `${at}: the page scrolls sideways`);
    }
  });

  await step("an empty Value view keeps the size of the tile", async () => {
    const added = await bare.request.post(`${base}/api/items`, {
      data: { name: "Unpriced chair", category: "furniture" },
    });
    assert(added.ok(), `adding an item returned ${added.status()}`);
    const chart = bareQuarter.getByRole("img", { name: "Quarterly possession count", exact: true });
    const message = bareQuarter.getByText("No valuation history yet.");
    const same = (at, what, before, after, sides) => {
      for (const side of sides) {
        assert(Math.abs(after[side] - before[side]) <= 1, `${at}: ${what} ${side} was ${before[side]}, then ${after[side]}`);
      }
    };
    for (const width of [1440, 1024, 768, 390]) {
      const at = `at ${width}px`;
      await barePage.setViewportSize({ width, height: 900 });
      await barePage.goto(`${base}/`);
      await barePage.waitForLoadState("networkidle");
      await chart.waitFor();
      const boxes = async () => ({
        quarter: await bareQuarter.boundingBox(),
        category: await bareCategory.boundingBox(),
        value: await bareButton("Value").boundingBox(),
      });
      const before = await boxes();
      const drawn = await chart.boundingBox();
      await bareButton("Value").click();
      await message.waitFor();
      assert(await bareQuarter.getByRole("heading", { name: "Possessions by quarter" }).isVisible(), `${at}: no heading`);
      const after = await boxes();
      for (const tile of ["quarter", "category"]) {
        same(at, `the ${tile} tile's`, before[tile], after[tile], ["x", "y", "width", "height"]);
      }
      same(at, "the Value button's", before.value, after.value, ["x", "y"]);
      const tile = after.quarter;
      const text = await message.boundingBox();
      const [middle, centre] = [text.x + text.width / 2, tile.x + tile.width / 2];
      assert(Math.abs(middle - centre) <= 2, `${at}: the message's centre is ${middle}, the tile's ${centre}`);
      // The element fills the space, so measure its words.
      const words = await message.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents([...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE));
        const { y, height } = range.getBoundingClientRect();
        return y + height / 2;
      });
      const half = drawn.y + drawn.height / 2;
      assert(Math.abs(words - half) <= 2, `${at}: the message's middle is ${words}, the chart's ${half}`);
      assert(text.x >= tile.x && text.x + text.width <= tile.x + tile.width, `${at}: the message is ${text.width}px wide in ${tile.width}px`);
      assert(text.y >= tile.y && text.y + text.height <= tile.y + tile.height, `${at}: the message ends at ${text.y + text.height}, the tile at ${tile.y + tile.height}`);
      await bareButton("Count").click();
      await chart.waitFor();
      const { height } = await bareQuarter.boundingBox();
      assert(Math.abs(height - before.quarter.height) <= 1, `${at}: the tile was ${before.quarter.height}px tall, then ${height}px`);
      if (width in emptyHeights) {
        const empty = emptyHeights[width];
        assert(Math.abs(height - empty) <= 1, `${at}: the tile was ${empty}px tall with no items, then ${height}px`);
      }
    }
    await bare.close();
  });

  await step("a reload chooses Count again", async () => {
    for (const width of [1440, 1024, 390]) {
      const at = `at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await page.waitForLoadState("networkidle");
      const button = (name) => quarterSection.getByRole("button", { name, exact: true });
      await button("Value").click();
      await quarterSvg("Quarterly total value").waitFor();
      await page.reload();
      await page.waitForLoadState("networkidle");
      await quarterSvg("Quarterly possession count").waitFor();
      assert((await button("Count").getAttribute("aria-pressed")) === "true", `${at}: Count is not chosen`);
      assert((await button("Value").getAttribute("aria-pressed")) === "false", `${at}: Value is still chosen`);
      assert((await quarterSvg("Quarterly total value").count()) === 0, `${at}: the value chart shows`);
    }
    await page.setViewportSize(DESKTOP);
  });

  await step("touching a quarter shows that quarter", async () => {
    const data = await quarters();
    const touch = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      storageState: await context.storageState(),
    });
    const p = await touch.newPage();
    p.setDefaultTimeout(10_000);
    p.on("pageerror", (e) => pageErrors.push(e.message));
    await p.goto(`${base}/`);
    await p.waitForLoadState("networkidle");
    // A tap would also send mouse events, so send the touch alone and look before it ends.
    await p.evaluate(() => {
      window.mouseMoves = 0;
      document.addEventListener("mousemove", () => window.mouseMoves++, true);
    });
    const cdp = await touch.newCDPSession(p);
    const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const tile = p.locator("section", { has: p.getByRole("heading", { name: "Possessions by quarter" }) });
    const label = (i) => tile.getByText(`${data[i].quarter}:`, { exact: true });
    const point = async (i) => {
      const circle = tile.locator("circle").nth(i);
      await circle.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
      const box = await circle.boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    await send("touchStart", [await point(1)]);
    await label(1).waitFor();
    await send("touchMove", [await point(5)]);
    await label(5).waitFor();
    await label(1).waitFor({ state: "detached" });
    const moves = await p.evaluate(() => window.mouseMoves);
    assert(moves === 0, `${moves} mouse moves came with the touch`);
    await send("touchEnd", []);
    await touch.close();
    await page.setViewportSize(DESKTOP);
  });

  await step("the list scrolls under its title", async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${base}/`);
    await listHint.waitFor();
    const heading = categorySection.getByRole("heading", { name: "Items by category" }).locator("visible=true");
    const row = categorySection.locator("ul li button").locator("visible=true").first();
    const [title, first] = [await heading.boundingBox(), await row.boundingBox()];
    const scrolled = await row.evaluate((el) => {
      let box = el.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      box.scrollTop = box.scrollHeight;
      return { by: box.scrollTop, top: box.getBoundingClientRect().top };
    });
    assert(scrolled.by > 0, "the list does not scroll");
    const [after, moved] = [await heading.boundingBox(), await row.boundingBox()];
    assert(moved.y < first.y, `the first row was at ${first.y}, then ${moved.y}`);
    assert(Math.abs(after.x - title.x) <= 1 && Math.abs(after.y - title.y) <= 1, `the heading moved from ${title.y} to ${after.y}`);
    assert(scrolled.top >= after.y + after.height - 1, `the list starts at ${scrolled.top}, the heading ends at ${after.y + after.height}`);
    const onTop = await heading.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
    assert(onTop, "something covers the heading");
    await page.setViewportSize(DESKTOP);
  });

  await step("the hint fits in the narrowest flow chart", async () => {
    const hint = categorySection.getByText("Hover to inspect · Click a category to drill down or a subcategory to filter");
    for (const width of [1260, 640]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/`);
      await flowChart.waitFor();
      assert(await hint.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `the hint is cut at ${width}px`);
      assert((await sideways(page)) <= 0, `the page scrolls sideways at ${width}px`);
    }
    await page.setViewportSize(DESKTOP);
  });

  // ---- Dashboard tiles, chart names, deleted items (docs/dashboard-widgets.md) ----

  // An account of its own, so the figures are exact.
  const five = await browser.newContext({ viewport: DESKTOP });
  const fivePage = await five.newPage();
  fivePage.setDefaultTimeout(10_000);
  fivePage.on("pageerror", (e) => pageErrors.push(e.message));
  const WIDTHS = [1440, 1024, 390];
  const TITLES = ["EOL Summary", "Purgatory Summary"];
  const heading = (title) => fivePage.getByRole("heading", { name: title, exact: true });
  const tile = (title) => fivePage.locator("main section.card", { has: heading(title) });
  const fiveAdd = async (url, data) => {
    const r = await fivePage.request.post(`${base}${url}`, { data });
    assert(r.ok(), `${url} returned ${r.status()}`);
    return r.json();
  };
  const dashboard = async (width, height = 900) => {
    await fivePage.setViewportSize({ width, height });
    await fivePage.goto(`${base}/`);
    await fivePage.waitForLoadState("networkidle");
  };
  const notCut = async (at) => {
    for (const title of TITLES) {
      assert(await heading(title).isVisible(), `${at}: no heading "${title}"`);
      assert(await heading(title).evaluate((el) => el.scrollWidth <= el.clientWidth), `${at}: "${title}" is cut`);
    }
    assert((await sideways(fivePage)) <= 0, `${at}: the page scrolls sideways`);
  };

  area("tiles");
  await step("an empty dashboard has two quiet tiles", async () => {
    const registered = await five.request.post(`${base}/api/auth/register`, {
      data: { email: "smoke.five@example.com", password: "smoke-test-password-5", name: "Fifth" },
    });
    assert(registered.status() === 201, `registration returned ${registered.status()}`);
    const texts = ["No end of life estimates.", "Purgatory is empty."];
    for (const width of WIDTHS) {
      const at = `at ${width}px`;
      await dashboard(width);
      await notCut(at);
      for (const [i, title] of TITLES.entries()) {
        assert(await tile(title).getByText(texts[i], { exact: true }).isVisible(), `${at}: no "${texts[i]}"`);
        assert((await tile(title).getByRole("link").count()) === 0, `${at}: a link in "${title}"`);
      }
    }
  });

  const [eol, purgatory] = TITLES.map(tile);
  /** Each Purgatory row as [name, days]. */
  const rows = (card) =>
    card
      .locator('a[href^="/items/"]')
      .evaluateAll((links) => links.map((a) => [...a.firstElementChild.children].map((c) => c.textContent)));
  const eolToggle = eol.getByRole("button", { name: /^(Now|\d{4} Q\d) · / });
  /** The names shown under the end of life chart, once it is opened. */
  const eolNames = () => eol.locator('a[href^="/items/"] > span:first-child').allTextContents();
  const count = (card, total, place) =>
    card.getByRole("link", { name: `${total} ${total === 1 ? "item" : "items"}, show in ${place}`, exact: true });

  const currentQuarter = async () => (await (await fivePage.request.get(`${base}/api/stats`)).json()).currentQuarter;
  /** The first day of the account's current quarter, and its parts. */
  const quarterStart = async () => {
    const [, quarter, year] = /^Q(\d) (\d{4})$/.exec(await currentQuarter());
    const month = String(quarter * 3 - 2).padStart(2, "0");
    return { year: Number(year), quarter: Number(quarter), month, due: `${year}-${month}-01`, label: `${year} Q${quarter}` };
  };
  const eolChart = eol.getByRole("group", { name: "End of life by quarter", exact: true });
  const eolBars = eolChart.getByRole("button");
  const checkTileBodies = async (at) => {
    for (const card of [eol, purgatory]) {
      const metrics = await card.evaluate((el) => {
        const body = el.children[1];
        return { h: body.getBoundingClientRect().height, scrollH: body.scrollHeight, clientH: body.clientHeight };
      });
      assert(Math.abs(metrics.h - 200) <= 1, `${at}: tile body height is ${metrics.h}px, expected 200px`);
      assert(metrics.scrollH <= metrics.clientH + 1, `${at}: tile body overflows (${metrics.scrollH} > ${metrics.clientH})`);
    }
  };

  await step("the dashboard tiles count one of each", async () => {
    const { due } = await quarterStart();
    const owned = await fiveAdd("/api/items", { name: "Only due", category: "furniture", currentValue: 5, offloadedDate: due });
    const staged = await fiveAdd("/api/items", { name: "Only staged", category: "furniture" });
    await fiveAdd(`/api/items/${staged.item.id}/purgatory`, {});
    for (const width of WIDTHS) {
      const at = `at ${width}px`;
      await dashboard(width);
      await notCut(at);
      await eolChart.waitFor();
      assert(await eolChart.getByText("Now", { exact: true }).isVisible(), `${at}: EOL timeline missing "Now"`);
      assert((await eolBars.count()) === 1, `${at}: the EOL chart expected 1 bar`);
      assert((await eolNames()).length === 0, `${at}: the EOL names show before they are asked for`);
      await eolToggle.click();
      assert((await eolNames()).join() === "Only due", `${at}: the EOL chart names ${await eolNames()}`);
      assert((await count(eol, 1, "Inventory").textContent()) === "1", `${at}: end of life does not count 1`);
      const old = JSON.stringify(await rows(purgatory));
      assert(old === JSON.stringify([["Only staged", "Today"]]), `${at}: Purgatory shows ${old}`);
      assert((await count(purgatory, 1, "Purgatory").textContent()) === "1", `${at}: Purgatory does not count 1`);
      if (width !== 390) await checkTileBodies(at);
    }
    for (const url of [`/api/items/${owned.item.id}`, `/api/items/${staged.item.id}`]) {
      const r = await fivePage.request.delete(`${base}${url}`);
      assert(r.ok(), `deleting ${url} returned ${r.status()}`);
    }
  });

  const LONG_NAME = "Remastered office chair with an unusually long product name, in the original colour, second edition";
  await step("the dashboard tiles show what needs attention", async () => {
    const { year, quarter, month, due } = await quarterStart();
    for (const [name, currentValue] of [["Due A", 80], ["Due B"], ["Due C", 0], ["Due D", 5]]) {
      await fiveAdd("/api/items", { name, category: "furniture", currentValue, offloadedDate: due });
    }
    await fiveAdd("/api/items", { name: LONG_NAME, category: "furniture", offloadedDate: `${year + 2}-${month}-01` });
    // Future 07 shares its year with Future 06, in another quarter.
    const otherMonth = String((quarter % 4) * 3 + 1).padStart(2, "0");
    for (let i = 1; i <= 7; i++) {
      await fiveAdd("/api/items", {
        name: `Future ${String(i).padStart(2, "0")}`,
        category: "furniture",
        offloadedDate: i === 7 ? `${year + 8}-${otherMonth}-01` : `${year + 2 + i}-${month}-01`,
      });
    }
    for (const [i, name] of ["Old A", LONG_NAME, "Old C", "Old D", "Old E", "Old F"].entries()) {
      const { item } = await fiveAdd("/api/items", { name, category: "furniture" });
      const r = await fivePage.request.patch(`${base}/api/items/${item.id}`, {
        data: { status: "purgatory", purgatoryDate: `2024-0${i + 1}-01` },
      });
      assert(r.ok(), `moving ${name} returned ${r.status()}`);
    }
    for (const width of WIDTHS) {
      const at = `at ${width}px`;
      await dashboard(width);
      await notCut(at);
      await eolChart.waitFor();
      assert((await count(eol, 12, "Inventory").textContent()) === "12", `${at}: end of life does not count 12`);
      const bars = await eolBars.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
      assert(bars[0] === "Now: 4 items" && bars[1] === `${year + 2} Q${quarter}: 1 item` && bars.length === 8, `${at}: the EOL bars are ${bars.join("; ")}`);
      const spill = await eolChart.evaluate((el) =>
        [el, ...el.children].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent)
      );
      assert(spill.length === 0, `${at}: EOL labels spill: ${spill.join(", ")}`);
      const years = await eolChart.locator("[data-year]").evaluateAll((all) => all.map((y) => y.textContent));
      assert(years.join() === [0, 2, 3, 4, 5, 6, 7, 8].map((n) => year + n).join(), `${at}: the EOL years are ${years}`);
      assert(await eolChart.evaluate((el) => el.scrollWidth <= el.clientWidth), `${at}: the EOL chart scrolls sideways`);
      const middle = async (part) => {
        const { x, width: w } = await part.boundingBox();
        return x + w / 2;
      };
      const present = await middle(eolChart.locator(`[data-year="${year}"]`));
      assert(Math.abs(present - (await middle(eolBars.nth(0)))) <= 1, `${at}: Now is not under ${year}`);
      // The ninth quarter is one step later, beside the other one of its year.
      const [earlier, later] = ["Earlier quarters", "Later quarters"].map((name) => eol.getByRole("button", { name, exact: true }));
      assert(await earlier.isDisabled(), `${at}: the EOL chart does not start at Now`);
      await later.click();
      await until(async () => (await eolBars.first().getAttribute("aria-label")).startsWith(`${year + 2} `), `${at}: the EOL chart did not move`);
      assert((await eolBars.count()) === 8 && (await later.isDisabled()), `${at}: the EOL chart does not end at its last quarter`);
      const shared = await middle(eolChart.locator(`[data-year="${year + 8}"]`));
      const pair = [await middle(eolBars.nth(6)), await middle(eolBars.nth(7))];
      assert(Math.abs(shared - (pair[0] + pair[1]) / 2) <= 1, `${at}: ${year + 8} is not centered under its quarters`);
      await earlier.click();
      await until(async () => (await eolBars.first().getAttribute("aria-label")).startsWith("Now"), `${at}: the EOL chart did not move back`);
      assert((await eolNames()).length === 0, `${at}: the EOL names show before they are asked for`);
      await eolToggle.click();
      assert((await eolNames()).join() === "Due A,Due B,Due C,Due D", `${at}: Now names ${await eolNames()}`);
      await eolToggle.click();
      assert((await eolNames()).length === 0, `${at}: the EOL names stay after closing them`);
      await eolBars.nth(1).click();
      await until(async () => (await eolNames()).join() === LONG_NAME, `${at}: ${year + 2} Q${quarter} names ${await eolNames()}`);
      for (const text of await fivePage.locator("main section.card").getByText(LONG_NAME, { exact: true }).all()) {
        assert(
          await text.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getClientRects().length === 1 && getComputedStyle(el).textOverflow !== "ellipsis";
          }),
          `${at}: a long name is cut, or on two lines`
        );
      }

      const old = await rows(purgatory);
      assert(old.map(([name]) => name).join() === ["Old A", LONG_NAME, "Old C", "Old D", "Old E"].join(), `${at}: Purgatory shows ${JSON.stringify(old)}`);
      const days = old.map(([, figure]) => Number(/^(\d+) days$/.exec(figure)?.[1]));
      assert(days.every((d, i) => d > 300 && (i === 0 || d < days[i - 1])), `${at}: the days are ${JSON.stringify(old)}`);
      assert((await count(purgatory, 6, "Purgatory").textContent()) === "6", `${at}: Purgatory does not count 6`);
      if (width === 390) {
        // The end of life names are close together on purpose: 24px is the least a finger needs.
        for (const [card, least] of [[eol, 24], [purgatory, 44]]) {
          for (const link of await card.locator('a[href^="/items/"]').all()) {
            const { height } = await link.boundingBox();
            assert(height >= least, `a row is ${height}px tall at 390px`);
          }
        }
      } else {
        const heights = await Promise.all([eol, purgatory].map(async (c) => (await c.boundingBox()).height));
        assert(
          Math.abs(heights[0] - heights[1]) <= 1,
          `${at}: top tiles differ in height (${heights.join(", ")})`
        );
      }
    }
    await dashboard(1440, 560);
    const shortTall = await fivePage.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
    assert(shortTall <= 0, `at 1440×560 the page scrolls down by ${shortTall}px with 12 EOL items`);
  });

  await step("the dashboard tiles lead to their items", async () => {
    const follow = async (link, url) => {
      await dashboard(1440);
      await link.click();
      await fivePage.waitForURL(url);
    };
    const titled = (name) => fivePage.getByRole("heading", { name, exact: true }).waitFor();
    await follow(count(eol, 12, "Inventory"), `${base}/items?sort=offloaded&direction=asc`);
    const first = fivePage.locator("tbody tr").first();
    await first.waitFor();
    assert(/Due A/.test(await first.textContent()), `the first row is ${await first.textContent()}`);
    await follow(eol.getByRole("link", { name: "Show in Inventory", exact: true }), `${base}/items?eol=this_quarter&sort=offloaded&direction=asc`);
    await follow(purgatory.getByRole("link", { name: /^Old A/ }), /\/items\/\d+$/);
    await titled("Old A");
    await follow(count(purgatory, 6, "Purgatory"), `${base}/purgatory`);
  });

  await step("the flow chart names its categories", async () => {
    const add = (times, category) =>
      Promise.all(Array.from({ length: times }, (_, i) => fiveAdd("/api/items", { name: `${category} ${i}`, category })));
    await add(6, "electronics");
    await add(5, "a very long category name");
    for (let i = 1; i <= 20; i++) await add(1, `tiny-${i}`);
    const section = fivePage.locator("section", { has: fivePage.getByRole("heading", { name: "Items by category" }) });
    const chart = section.locator('svg[aria-label^="Hierarchical"]');
    const names = () => chart.locator("text").allTextContents();
    for (const [width, height] of [[1440, 900], [1280, 900], [1440, 560]]) {
      const at = `at ${width}×${height}`;
      await dashboard(width, height);
      await chart.waitFor();
      await until(
        () => chart.evaluate((svg) => svg.getAnimations({ subtree: true }).every((a) => a.playState !== "running")),
        `${at}: the chart keeps moving`
      );
      const { first, texts, tile: around } = await chart.evaluate((svg) => {
        const box = (el) => {
          const { left, right, top, bottom, height } = el.getBoundingClientRect();
          return { left, right, top, bottom, height };
        };
        return {
          first: svg.querySelector("g[aria-label]").getAttribute("aria-label").split(":")[0],
          tile: box(svg.closest("section")),
          // A group holds its pointer area, then its bar.
          texts: [...svg.querySelectorAll("text")].map((text) => ({
            name: text.textContent,
            ...box(text),
            bar: box(text.parentElement.querySelectorAll("rect")[1]),
          })),
        };
      });
      assert(texts[0]?.name === first, `${at}: the first name is ${texts[0]?.name}, not ${first}`);
      assert(texts.some((t) => t.name === "A Very Long C…"), `${at}: no "A Very Long C…"`);
      for (const t of texts) {
        assert(t.height >= 9 && t.height <= 18, `${at}: "${t.name}" is ${t.height}px tall`);
        assert(
          t.left >= around.left - 1 && t.right <= around.right + 1 && t.top >= around.top - 1 && t.bottom <= around.bottom + 1,
          `${at}: "${t.name}" leaves the tile`
        );
        assert(t.right <= t.bar.left, `${at}: "${t.name}" runs into its bar`);
      }
      for (let i = 1; i < texts.length; i++) {
        assert(texts[i].top >= texts[i - 1].bottom - 1, `${at}: "${texts[i].name}" overlaps "${texts[i - 1].name}"`);
      }
      assert(texts.length < 23, `${at}: all ${texts.length} categories are named`);

      const name = await chart.locator("text", { hasText: "Electronics" }).boundingBox();
      await fivePage.mouse.click(name.x + name.width / 2, name.y + name.height / 2);
      await until(async () => (await names()).join() === "Electronics", `${at}: the name did not drill down`);
      await section.getByRole("button", { name: "All categories" }).locator("visible=true").click();
      await until(async () => (await names()).length > 1, `${at}: the names did not come back`);
    }
  });

  await step("the end of life Now filter includes overdue and this quarter's items", async () => {
    const { year, month } = await quarterStart();
    for (let i = 1; i <= 16; i++) {
      await fiveAdd("/api/items", {
        name: `Overdue ${String(i).padStart(2, "0")}`,
        category: "furniture",
        offloadedDate: `${year - 1}-${month}-01`,
      });
    }
    const label = `Showing items with end of life this quarter or earlier (${await currentQuarter()})`;
    const bar = fivePage.getByText(label, { exact: true });
    /** The names in the list, whether it is a table or cards. */
    const listed = () =>
      fivePage
        .locator('input[aria-label^="Select "]')
        .locator("visible=true")
        .evaluateAll((boxes) =>
          boxes
            .map((box) => box.getAttribute("aria-label"))
            .filter((label) => label !== "Select all items on this page")
            .map((label) => label.slice("Select ".length))
        );
    const onlyDue = async (width, at) => {
      await fivePage.setViewportSize({ width, height: 900 });
      await fivePage.goto(`${base}/items?eol=this_quarter&sort=offloaded&direction=asc`);
      await fivePage.waitForLoadState("networkidle");
      await fivePage.getByText(/Showing 1–10 of 20 items/).waitFor();
      await until(async () => {
        const rows = await listed();
        return rows.length === 10 && rows[0] === "Overdue 01" && rows[9] === "Overdue 10";
      }, `${at}: page 1 is not Overdue 01..10`);
      if (width === 1440) {
        await fivePage.getByRole("button", { name: "Next", exact: true }).click();
        await until(
          async () => (await listed()).join() === "Overdue 11,Overdue 12,Overdue 13,Overdue 14,Overdue 15,Overdue 16,Due A,Due B,Due C,Due D",
          `${at}: page 2 is not Overdue 11..16 + Due A..D`
        );
      }
    };
    const everything = async (at) => {
      await bar.waitFor({ state: "hidden" });
      await until(async () => {
        const all = await listed();
        const text = await fivePage.locator("main").textContent();
        return all.length === 10 && all[0] === "Overdue 01" && !/Showing 1–10 of 20 items/.test(text ?? "");
      }, `${at}: the list is not everything`);
    };
    await dashboard(1440);
    await count(eol, 28, "Inventory").click();
    await fivePage.waitForURL(`${base}/items?sort=offloaded&direction=asc`);
    await everything("from EOL count link");
    await dashboard(1440);
    await eol.getByRole("link", { name: "Show in Inventory", exact: true }).click();
    await fivePage.waitForURL(`${base}/items?eol=this_quarter&sort=offloaded&direction=asc`);
    await bar.waitFor();
    await fivePage.getByText(/Showing 1–10 of 20 items/).waitFor();
    for (const width of WIDTHS) {
      const at = `at ${width}px`;
      await onlyDue(width, at);
      await bar.waitFor();
      assert((await sideways(fivePage)) <= 0, `${at}: the page scrolls sideways`);
      await fivePage.getByRole("button", { name: "Clear filter ×" }).click();
      await everything(at);
    }
    await onlyDue(1440, "from the menu");
    await bar.waitFor();
    await fivePage.getByRole("link", { name: "Inventory", exact: true }).locator("visible=true").click();
    await fivePage.waitForURL(`${base}/items`);
    await everything("from the menu");
    await five.close();
  });

  await step("Recently deleted is closed until it is opened", async () => {
    const lost = ["Deleted lamp", "Deleted chair"];
    for (const name of lost) {
      const id = await addItem(name);
      const r = await page.request.delete(`${base}/api/items/${id}`);
      assert(r.ok(), `deleting ${name} returned ${r.status()}`);
    }
    const section = page.getByRole("region", { name: /^Recently deleted/ });
    const toggle = section.getByRole("button", { name: /^Recently deleted \(\d+\)$/ });
    const named = (name) => section.getByText(name, { exact: true });
    const isOpen = async (open, at) => {
      await until(
        async () => (await toggle.getAttribute("aria-expanded")) === String(open),
        `${at}: aria-expanded is not ${open}`
      );
      for (const name of lost) {
        assert((await named(name).count()) === (open ? 1 : 0), `${at}: "${name}" ${open ? "does not show" : "shows"}`);
      }
    };
    for (const width of WIDTHS) {
      const at = `at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await openAccount("Data and Security");
      await isOpen(false, at);
      await toggle.click();
      await isOpen(true, at);
      await toggle.press("Enter");
      await isOpen(false, at);
      assert((await sideways(page)) <= 0, `${at}: the page scrolls sideways`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await toggle.click();
    await isOpen(true, "at 1440px");
    const number = async () => Number(/\((\d+)\)/.exec(await toggle.textContent())[1]);
    const before = await number();
    const restore = section.locator("li", { hasText: "Deleted lamp" }).getByRole("button", { name: "Restore" });
    await page.route(
      /\/api\/items\/deleted$/,
      (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Simulated failure."}' }),
      { times: 1 }
    );
    await restore.click();
    await named("Could not restore this item.").waitFor();
    await isOpen(true, "after a failed restore");
    await restore.click();
    await named("Deleted lamp").waitFor({ state: "detached" });
    assert((await toggle.getAttribute("aria-expanded")) === "true", "the list closed after a restore");
    assert((await number()) === before - 1, `the number went from ${before} to ${await number()}`);
    const { items } = await (await page.request.get(`${base}/api/items`)).json();
    assert(items.some((item) => item.name === "Deleted lamp"), "the item was not restored");
    await openAccount("Data and Security");
    await toggle.waitFor();
    assert((await toggle.getAttribute("aria-expanded")) === "false", "the list is open after a reload");
    await page.setViewportSize(DESKTOP);
  });

  area("editor");
  await step("a new item starts in the first category", async () => {
    await api("/api/user/categories", { action: "add_category", category: "aaa-smoke-first" });
    await page.goto(`${base}/items/new`);
    const chosen = await page.locator("#category").inputValue();
    assert(chosen === "aaa-smoke-first", `a new item starts in ${chosen}`);
  });

  const editorOffload = page.getByRole("dialog").getByRole("button", { name: "Offload", exact: true });
  const offloadDialog = page.getByRole("dialog").filter({ hasText: "What happened to" });
  const sell = async () => {
    await editorOffload.click();
    await offloadDialog.waitFor();
    await drawerName.waitFor({ state: "detached" });
    await page.fill("#offload-amount", "25");
    await offloadDialog.getByRole("button", { name: "Confirm" }).click();
  };
  const earnings = async () => (await (await page.request.get(`${base}/api/stats`)).json()).lifetimeSalesEarnings;

  await step("Offload from the editor", async () => {
    for (const width of [1280, 390]) {
      const name = `Offload at ${width}`;
      await addStaged(name);
      const before = await earnings();
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/purgatory`);
      if (width < 640) await page.getByRole("button", { name: `Open ${name}` }).click();
      else await openEditor(name);
      const offloaded = page.waitForResponse((r) => r.request().method() === "POST" && /\/offload$/.test(r.url()));
      await sell();
      await page.getByText(name, { exact: true }).locator("visible=true").waitFor({ state: "detached" });
      assert((await offloaded).ok(), "the offload was not saved");
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${base}/offloaded`);
      await row(name).getByText("$25", { exact: true }).waitFor();
      const gained = (await earnings()) - before;
      assert(gained === 25, `lifetime sales went up by ${gained} at ${width}px`);
    }
  });

  await step("a failed offload from the editor puts the row back", async () => {
    await addStaged("Offload that fails");
    await page.goto(`${base}/purgatory`);
    const release = await holdSaves("POST", /\/api\/items\/\d+\/offload$/);
    await openEditor("Offload that fails");
    await sell();
    await row("Offload that fails").waitFor({ state: "detached" });
    await release("fail");
    await row("Offload that fails").waitFor();
    await failure.waitFor();
  });

  await step("Purgatory without its Actions column", async () => {
    await page.setViewportSize({ width: 640, height: 900 });
    await page.goto(`${base}/purgatory`);
    await row("Offload that fails").waitFor();
    assert((await page.locator("thead th", { hasText: "Actions" }).isVisible()) === false, "Actions still shows");
    assert(await page.locator("thead th", { hasText: "Value" }).isVisible(), "Value is hidden");
    await row("Offload that fails").getByTitle("Click to edit item").focus();
    await page.keyboard.press("Enter");
    await drawerName.waitFor();
    await closeEditor();
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  // ---- Small photos in lists (docs/photo-thumbnails.md) ----

  const widths = (images) => images.evaluateAll((list) => list.map((img) => img.naturalWidth));
  const photos = (p) => p.locator('img[src^="/api/photos/"]').locator("visible=true");
  const snapshots = []; // { id, photoPath } of "Snapshot 01" and up
  let picture; // the test photo, as an upload
  let small; // its small copy
  let plain; // { id, photoPath } of an upload without a small copy

  const getItem = async (id) => (await (await page.request.get(`${base}/api/items/${id}`)).json()).item;
  const upload = async (id, files) => {
    const r = await page.request.post(`${base}/api/items/${id}/photo`, { multipart: files });
    assert(r.status() === 200, `photo upload returned ${r.status()}`);
    return r.json();
  };
  const get = (url, request = page.request) => request.get(`${base}${url}`);
  const thumbUrl = (photoPath) => `/api/photos/${photoPath}/thumb`;
  const status = async (url, expected, request) => {
    const got = (await get(url, request)).status();
    assert(got === expected, `${url} returned ${got}, not ${expected}`);
  };

  /** A noisy test photo of this size, as an upload. */
  const jpegOf = async (name, width, height) => {
    const jpeg = await page.evaluate(([width, height]) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      const channel = () => Math.floor(Math.random() * 256);
      for (let x = 0; x < canvas.width; x += 40) {
        for (let y = 0; y < canvas.height; y += 40) {
          ctx.fillStyle = `rgb(${channel()}, ${channel()}, ${channel()})`;
          ctx.fillRect(x, y, 40, 40);
        }
      }
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    }, [width, height]);
    return { name, mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") };
  };
  if (["photos", "lists", "wishes", "late-photos", "late-wishes", "adding"].includes(only)) {
    picture = await jpegOf("picture.jpg", 2400, 1600);
    small = await jpegOf("thumb.jpg", 96, 96); // the photos area replaces it with the browser's own copy
  }

  area("photos");
  await step("a new photo is small in lists and full on its own page", async () => {
    await page.goto(`${base}/items/new`);
    await page.fill("#name", "Snapshot 01");
    await page.locator('form input[type="file"]').setInputFiles(picture);
    await page.getByRole("button", { name: /^Add item/ }).click();
    await page.waitForURL(/\/items\/\d+$/);
    const full = page.locator('main img[src^="/api/photos/"]').first();
    await full.waitFor();
    assert(!(await full.getAttribute("src")).endsWith("/thumb"), "the item page shows the small photo");
    await until(async () => (await full.evaluate((img) => img.naturalWidth)) >= 1000, "the item page photo is small");
    const first = Number(new URL(page.url()).pathname.split("/").pop());
    snapshots.push({ id: first, photoPath: (await getItem(first)).photoPath });

    const second = await addItem("Snapshot 02");
    // Inventory is paged by now, so search for the fixture.
    await page.goto(`${base}/items`);
    await page.locator("#q").fill("Snapshot 02");
    await openEditor("Snapshot 02");
    await page.getByRole("dialog").locator('input[type="file"]').setInputFiles(picture);
    await page.locator('tbody tr', { hasText: "Snapshot 02" }).locator('img[src$="/thumb"]').waitFor();
    await closeEditor();
    snapshots.push({ id: second, photoPath: (await getItem(second)).photoPath });

    small = { name: "thumb.jpg", mimeType: "image/jpeg", buffer: await (await get(thumbUrl(snapshots[0].photoPath))).body() };
    snapshots.push(
      ...(await Promise.all(
        Array.from({ length: 8 }, async (_, i) => {
          const id = await addItem(`Snapshot ${String(i + 3).padStart(2, "0")}`);
          const { photoPath } = await upload(id, { photo: picture, thumb: small });
          return { id, photoPath };
        })
      ))
    );

    const storageState = await context.storageState();
    for (const width of [1440, 1024, 390]) {
      const fresh = await browser.newContext({ viewport: { width, height: 900 }, storageState });
      const p = await fresh.newPage();
      p.setDefaultTimeout(10_000);
      p.on("pageerror", (e) => pageErrors.push(e.message));
      const downloads = [];
      p.on("response", (r) => {
        const { pathname } = new URL(r.url());
        if (pathname.startsWith("/api/photos/")) downloads.push({ pathname, body: r.body() });
      });
      await p.goto(`${base}/items`);
      await p.locator("#q").fill("Snapshot");
      await until(async () => {
        const sizes = await widths(photos(p));
        return sizes.length === 10 && sizes.every((w) => w === 96);
      }, `10 small photos did not show at ${width}px`);
      const large = downloads.filter((d) => !d.pathname.endsWith("/thumb")).map((d) => d.pathname);
      assert(large.length === 0, `at ${width}px the list downloaded ${large.join(", ")}`);
      const bytes = (await Promise.all(downloads.map((d) => d.body))).reduce((sum, b) => sum + b.length, 0);
      assert(bytes < 100 * 1024, `at ${width}px the photos are ${bytes} bytes`);
      const unfinished = await photos(p).evaluateAll((list) =>
        list.filter(
          (img) =>
            img.getAttribute("loading") !== "lazy" ||
            img.getAttribute("decoding") !== "async" ||
            !img.getAttribute("width") ||
            !img.getAttribute("height")
        ).length
      );
      assert(unfinished === 0, `${unfinished} photos lack loading, decoding or size at ${width}px`);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert(overflow <= 0, `page scrolls sideways by ${overflow}px at ${width}px`);
      await fresh.close();
    }
  });

  await step("a photo without a small copy still shows", async () => {
    const png = { name: "thumb.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]) };
    const uploads = [];
    for (const [name, files] of [
      ["Plain upload", { photo: picture }],
      ["Plain upload, bad copy", { photo: picture, thumb: png }],
    ]) {
      const id = await addItem(name);
      const answer = await upload(id, files);
      assert(Object.keys(answer).sort().join() === "bytes,item,photoPath", `the response has ${Object.keys(answer)}`);
      assert(!answer.photoPath.includes("-t."), `${answer.photoPath} says it has a small copy`);
      uploads.push({ id, name, photoPath: answer.photoPath });
    }
    plain = uploads[0];
    await page.goto(`${base}/items`);
    await page.locator("#q").fill("Plain upload");
    for (const { name, photoPath } of uploads) {
      const img = row(name).first().locator("img");
      await img.scrollIntoViewIfNeeded();
      assert((await img.getAttribute("src")) === `/api/photos/${photoPath}`, `${name} does not show the original`);
      await until(async () => (await img.evaluate((el) => el.naturalWidth)) > 1000, `${name} did not load`);
    }
  });

  await step("a small photo is only served to its owner", async () => {
    const { photoPath } = snapshots[0];
    await status(thumbUrl(photoPath), 200);
    const anonymous = (await fetch(`${base}${thumbUrl(photoPath)}`)).status;
    assert(anonymous === 401, `signed out, the small photo returned ${anonymous}`);
    const stranger = await browser.newContext();
    const registered = await stranger.request.post(`${base}/api/auth/register`, {
      data: { email: "smoke.three@example.com", password: "smoke-test-password-3", name: "Third" },
    });
    assert(registered.status() === 201, `third registration returned ${registered.status()}`);
    await status(thumbUrl(photoPath), 404, stranger.request);
    const forged = await fetch(`${base}${thumbUrl(photoPath)}`, { headers: { cookie: "smpl_session=invalid" } });
    assert(forged.status === 401, `with an invalid session, the small photo returned ${forged.status}`);

    const { item: wish } = await api("/api/wishlist", { name: "Owned wish", price: 5 });
    const uploaded = await page.request.post(`${base}/api/wishlist/${wish.id}/photo`, {
      multipart: { photo: picture, thumb: small },
    });
    assert(uploaded.status() === 200, `wish photo upload returned ${uploaded.status()}`);
    const wishPhoto = (await uploaded.json()).photoPath;
    for (const url of [`/api/photos/${wishPhoto}`, thumbUrl(wishPhoto)]) {
      await status(url, 200);
      await status(url, 404, stranger.request);
    }
    const theirUpload = await stranger.request.post(`${base}/api/wishlist/${wish.id}/photo`, {
      multipart: { photo: picture },
    });
    assert(theirUpload.status() === 404, `a stranger's upload returned ${theirUpload.status()}`);
    const theirPatch = await stranger.request.patch(`${base}/api/wishlist/${wish.id}`, { data: { photoPath: null } });
    assert(theirPatch.status() === 404, `a stranger's edit returned ${theirPatch.status()}`);
    const claimed = await stranger.request.post(`${base}/api/wishlist/restore`, {
      data: { item: { name: "Claimed wish", photoPath: wishPhoto } },
    });
    assert(claimed.status() === 201, `a stranger's restore returned ${claimed.status()}`);
    assert((await claimed.json()).item.photoPath === null, "a stranger claimed the photo");
    const mine = await page.request.patch(`${base}/api/wishlist/${wish.id}`, { data: { photoPath: "u1-item-1.jpg" } });
    assert(mine.ok(), `editing the wish returned ${mine.status()}`);
    assert((await mine.json()).item.photoPath === wishPhoto, "a client set the photo's path");
    await stranger.close();
    await status(thumbUrl(plain.photoPath), 404);
    await status(`/api/photos/${photoPath}.thumb.jpg`, 404);
  });

  await step("a missing small photo falls back to the original", async () => {
    const { photoPath } = snapshots[9];
    fs.unlinkSync(path.join(dataDir, "uploads", `${photoPath}.thumb.jpg`));
    const answer = await get(thumbUrl(photoPath));
    assert(answer.status() === 200, `it returned ${answer.status()}`);
    const original = await (await get(`/api/photos/${photoPath}`)).body();
    assert((await answer.body()).length === original.length, "the answer is not the original");
    const cache = answer.headers()["cache-control"];
    assert(cache === "private, max-age=3600", `the original is cached as ${cache}`);
  });

  /** The answer is the small copy itself, not the original standing in for it. */
  const isSmall = async (url) => {
    const answer = await get(url);
    assert(answer.status() === 200, `${url} returned ${answer.status()}`);
    const cache = answer.headers()["cache-control"];
    assert(cache === "private, max-age=31536000, immutable", `${url} is cached as ${cache}`);
    assert((await answer.body()).equals(small.buffer), `${url} is not the small copy`);
  };

  await step("a small photo follows its item", async () => {
    const { id, photoPath } = snapshots[2];
    const { item: copy } = await api(`/api/items/${id}/duplicate`, {});
    assert(copy.photoPath && copy.photoPath !== photoPath, "the duplicate has no photo of its own");
    await isSmall(thumbUrl(copy.photoPath));
    const deleted = await page.request.delete(`${base}/api/items/${id}`);
    assert(deleted.ok(), `delete returned ${deleted.status()}`);
    await status(thumbUrl(photoPath), 404);
    await api("/api/items/deleted", { itemIds: [id] });
    await isSmall(thumbUrl(photoPath));
    const removed = await page.request.patch(`${base}/api/items/${id}`, { data: { photoPath: null } });
    assert(removed.ok(), `removing the photo returned ${removed.status()}`);
    await status(thumbUrl(photoPath), 404);
    await isSmall(thumbUrl(copy.photoPath));
  });

  // ---- Wishlist photos and longer lists (docs/list-images.md) ----

  const SEARCH_FIELD = { "/items": "#q", "/purgatory": "#purgatory-q", "/offloaded": "#offload-q", "/wishlist": "#wishlist-q" };
  const LISTS = Object.keys(SEARCH_FIELD);
  const addForm = page.getByRole("form", { name: "Add to wishlist" });
  const openAddForm = async () => {
    await page.getByRole("button", { name: "Add to wishlist", exact: true }).click();
    await addForm.waitFor();
  };
  const saveWish = () => addForm.getByRole("button", { name: /^Save to wishlist/ }).click();
  const searchFor = async (p, url, name) => {
    await p.goto(`${base}${url}`);
    await p.locator(SEARCH_FIELD[url]).fill(name);
  };
  const listed = async (url) => (await (await page.request.get(`${base}${url}`)).json()).items;
  const uploadWish = async (id, files) => {
    const r = await page.request.post(`${base}/api/wishlist/${id}/photo`, { multipart: files });
    assert(r.status() === 200, `wish photo upload returned ${r.status()}`);
    return r.json();
  };
  const inTrash = (photoPath) => {
    const db = new DatabaseSync(path.join(dataDir, "smpl.db"), { readOnly: true });
    try {
      return Boolean(db.prepare("SELECT 1 FROM photo_trash WHERE path = ?").get(photoPath));
    } finally {
      db.close();
    }
  };
  const sellItem = (id) => api(`/api/items/${id}/offload`, { disposition: "sold", amount: 1, date: "2025-01-01" });

  area("lists");
  await step("every list shows 10 rows a page", async () => {
    for (let i = 1; i <= 16; i++) {
      const name = `Paged ${String(i).padStart(2, "0")}`;
      await addItem(name);
      await addStaged(name);
      await sellItem(await addItem(name));
      await api("/api/wishlist", { name });
    }
    for (const url of LISTS) {
      for (const width of [1440, 1024, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await searchFor(page, url, "Paged");
        const rows =
          width < 640
            ? page.locator('input[aria-label^="Select Paged"]').locator("visible=true")
            : page.locator("tbody tr");
        const shows = async (count, footer) => {
          await page.getByText(footer).waitFor();
          const got = await rows.count();
          assert(got === count, `${url} at ${width}px shows ${got} rows, not ${count}`);
          for (const label of ["Previous", "Next", "1", "2"]) {
            const box = await page.getByRole("button", { name: label, exact: true }).boundingBox();
            assert(box && box.height >= 36, `${url} at ${width}px: pagination button "${label}" is ${box?.height}px tall`);
          }
          const over = await sideways(page);
          assert(over <= 0, `${url} scrolls sideways by ${over}px at ${width}px`);
        };
        await shows(10, /Showing 1–10 of 16 items/);
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await shows(6, /Showing 11–16 of 16 items/);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("on a phone, holding a row selects it", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const url of LISTS) {
      await searchFor(page, url, "Paged");
      await page.getByText(/Showing 1–10 of 16 items/).waitFor();
      const first = page.getByRole("button", { name: /^Open Paged/ }).first();
      const { x, y } = await first.boundingBox();
      await page.mouse.move(x + 150, y + 20);
      await page.mouse.down();
      await page.getByText("1 selected", { exact: true }).waitFor();
      await page.mouse.up();
      assert((await page.getByRole("dialog").count()) === 0, `${url}: the hold also opened the item`);
      await page.getByRole("button", { name: /^Select Paged/ }).first().click();
      await page.getByText("2 selected", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Select all", exact: true }).click();
      await page.getByText("10 selected", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await first.click();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("on a phone, the filters and sort work, and Profile leads to Offloaded", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/items`);
    await page.getByLabel("Sort inventory").selectOption("name:desc");
    await page.getByRole("button", { name: /^Open / }).first().waitFor();
    const names = await page.getByRole("button", { name: /^Open / }).evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")));
    assert(names.join() === [...names].sort((a, b) => b.localeCompare(a)).join(), `not Z to A: ${names.join(", ")}`);
    await page.getByRole("button", { name: "Show filters" }).click();
    await page.getByRole("group", { name: "Usage" }).getByRole("button", { name: "Rare / never" }).click();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByRole("button", { name: /^Open / }).first().waitFor();
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await openGroups("Preference Options");
    await page.getByRole("link", { name: "Offloaded items" }).click();
    await page.waitForURL(`${base}/offloaded`);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("arrow keys paginate lists unless typing or in a dialog", async () => {
    for (const [url, searchId] of [["/items", "#q"], ["/wishlist", "#wishlist-q"]]) {
      await searchFor(page, url, "Paged");
      await page.getByText(/Showing 1–10 of 16 items/).waitFor();
      await page.locator(searchId).focus();
      await page.keyboard.press("ArrowRight");
      await page.getByText(/Showing 1–10 of 16 items/).waitFor();
      await page.locator(searchId).blur();
      await page.locator("tbody tr").first().getByTitle("Click to edit item").click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("ArrowRight");
      await page.getByText(/Showing 1–10 of 16 items/).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.keyboard.press("ArrowRight");
      await page.getByText(/Showing 11–16 of 16 items/).waitFor();
      await page.keyboard.press("ArrowLeft");
      await page.getByText(/Showing 1–10 of 16 items/).waitFor();
    }
  });

  await step("inventory Add button has transparent background", async () => {
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/items`);
      // On phones the link is an icon in the top bar.
      const addLink = page.getByRole("link", { name: "Add", exact: true });
      await addLink.waitFor();
      const bg = await addLink.evaluate((el) => getComputedStyle(el).backgroundColor);
      assert(bg === "rgba(0, 0, 0, 0)", `at ${width}px Add button backgroundColor is ${bg}`);
    }
    await page.getByRole("link", { name: "Add", exact: true }).click();
    await page.waitForURL(`${base}/items/new`);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("a skeleton is as tall as its list", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    let slow;
    const gate = new Promise((resolve) => (slow = resolve));
    const isPageData = (url) => url.searchParams.has("_rsc");
    const handler = async (route) => {
      await gate;
      await route.continue().catch(() => {});
    };
    await page.route(isPageData, handler);
    const loading = page.locator("main").getByRole("status").filter({ hasText: "Loading" });
    await nav("Purgatory").click();
    await loading.waitFor();
    const bones = loading.locator("div.hidden > div.border-line-soft");
    const count = await bones.count();
    assert(count === 10, `the skeleton has ${count} table rows`);
    const bone = (await bones.first().boundingBox()).height;
    slow();
    await page.unroute(isPageData, handler);
    await loading.waitFor({ state: "detached" });
    const real = (await page.locator("tbody tr").first().boundingBox()).height;
    assert(Math.abs(bone - real) <= 1, `a skeleton row is ${bone}px, a real one ${real}px`);
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step("table photos are larger on large screens, on every list", async () => {
    const files = { photo: picture, thumb: small };
    const owned = await addItem("Large item");
    const staged = await addStaged("Large staged");
    const sold = await addItem("Large sold");
    await sellItem(sold);
    const { item: wish } = await api("/api/wishlist", { name: "Large wish" });
    const fixtures = [
      { url: "/items", name: "Large item", photoPath: (await upload(owned, files)).photoPath },
      { url: "/purgatory", name: "Large staged", photoPath: (await upload(staged, files)).photoPath },
      { url: "/offloaded", name: "Large sold", photoPath: (await upload(sold, files)).photoPath },
      { url: "/wishlist", name: "Large wish", photoPath: (await uploadWish(wish.id, files)).photoPath },
    ];
    const storageState = await context.storageState();
    for (const { url, name, photoPath } of fixtures) {
      for (const width of [1440, 1280, 1024, 390]) {
        const fresh = await browser.newContext({ viewport: { width, height: 900 }, storageState });
        const p = await fresh.newPage();
        p.setDefaultTimeout(10_000);
        p.on("pageerror", (e) => pageErrors.push(e.message));
        const downloads = [];
        p.on("request", (r) => downloads.push(new URL(r.url()).pathname));
        await searchFor(p, url, name);
        const img = p.locator(`img[src="${thumbUrl(photoPath)}"]`).locator("visible=true");
        await img.scrollIntoViewIfNeeded();
        await until(async () => (await img.evaluate((el) => el.naturalWidth)) === 96, `${url} at ${width}px: no small photo`);
        assert(!downloads.includes(`/api/photos/${photoPath}`), `${url} at ${width}px downloaded the original`);
        const expected = width >= 1280 ? 63 : width >= 640 ? 28 : 44;
        const box = await img.evaluate((el) => {
          const { width: w, height: h } = el.parentElement.getBoundingClientRect();
          return [w, h];
        });
        assert(box.every((side) => Math.abs(side - expected) < 0.5), `${url} at ${width}px: the box is ${box.join("×")}`);
        const over = await sideways(p);
        assert(over <= 0, `${url} scrolls sideways by ${over}px at ${width}px`);
        await fresh.close();
      }
    }
  });

  area("wishes");
  await step("a wish and its photo", async () => {
    const name = "Photo wish";
    await page.goto(`${base}/wishlist`);
    await openAddForm();
    await addForm.locator('input[type="file"]').setInputFiles(picture);
    await page.fill("#add-name", name);
    await saveWish();
    await addForm.waitFor({ state: "detached" });
    await page.locator("#wishlist-q").fill(name);
    const inRow = row(name).locator('img[src$="/thumb"]');
    const isShown = async () => {
      await inRow.waitFor();
      await until(async () => (await inRow.evaluate((el) => el.naturalWidth)) === 96, "the row's photo did not load");
    };
    await isShown();
    const saved = async () => (await listed("/api/wishlist")).find((wish) => wish.name === name).photoPath;
    small = { ...small, buffer: await (await get(thumbUrl(await saved()))).body() }; // the browser's copy, 96px wide

    const sheet = page.getByRole("dialog");
    const preview = sheet.locator('img[src^="/api/photos/"]');
    await row(name).getByTitle("Click to edit item").click();
    await preview.waitFor();
    assert((await preview.getAttribute("src")) === `/api/photos/${await saved()}`, "the preview is not the full photo");
    await sheet.getByRole("button", { name: "Remove", exact: true }).click();
    await row(name).locator(".photo-empty").waitFor();
    await preview.waitFor({ state: "detached" });
    await sheet.locator('input[type="file"]').setInputFiles(picture);
    await preview.waitFor();
    await isShown();
    const replaced = await saved();
    await sheet.locator('input[type="file"]').setInputFiles(picture);
    await until(async () => (await saved()) !== replaced, "the photo was not replaced");
    const photoPath = await saved();
    await until(
      async () => (await preview.getAttribute("src")) === `/api/photos/${photoPath}`,
      "the preview does not show the new photo"
    );
    await row(name).locator(`img[src="${thumbUrl(photoPath)}"]`).waitFor();
    await isShown();
    await status(`/api/photos/${replaced}`, 404);
    await status(thumbUrl(replaced), 404);
    assert(inTrash(replaced), "the replaced photo is not in the trash");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });

    await row(name).getByRole("button", { name: "Remove", exact: true }).click();
    await until(async () => (await get(thumbUrl(photoPath))).status() === 404, "the removed wish's photo is still served");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await isShown();
    await until(async () => (await saved()) === photoPath, "the undone wish lost its photo");
    await isSmall(thumbUrl(photoPath));

    await row(name).getByRole("button", { name: "Add to inventory" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Add to inventory" }).click();
    await row(name).waitFor({ state: "detached" });
    const bought = async () => (await listed("/api/items")).find((item) => item.name === name);
    await until(async () => Boolean(await bought()), "the bought wish is not an item");
    assert((await bought()).photoPath === photoPath, "the new item has another photo");
    await isSmall(thumbUrl(photoPath));
  });

  await step("an image the browser cannot read is saved without a small copy", async () => {
    const id = await addItem("Unreadable photo");
    const file = { name: "photo.heic", mimeType: "image/heic", buffer: Buffer.from("not an image") };
    await searchFor(page, "/items", "Unreadable photo");
    await openEditor("Unreadable photo");
    const uploaded = page.waitForResponse((r) => r.request().method() === "POST" && /\/photo$/.test(r.url()));
    await page.getByRole("dialog").locator('input[type="file"]').setInputFiles(file);
    assert((await uploaded).status() === 200, "the upload failed");
    await closeEditor();
    const { photoPath } = await getItem(id);
    assert(photoPath.endsWith(".heic") && !photoPath.includes("-t."), `the photo is named ${photoPath}`);
    const stored = await (await get(`/api/photos/${photoPath}`)).body();
    assert(stored.equals(file.buffer), "the stored photo differs from the file");
  });

  await step("a shared link opens the add form filled in", async () => {
    const link = "https://shop.example.com/kettle";
    await page.goto(`${base}/wishlist?title=Shared%20kettle&text=For%20tea&url=${encodeURIComponent(link)}`);
    await addForm.waitFor();
    await until(async () => (await page.inputValue("#add-name")) === "Shared kettle", "the name is not filled in");
    assert((await page.inputValue("#add-notes")) === "For tea", "the notes are not filled in");
    assert((await page.inputValue("#add-url")) === link, "the link is not filled in");
    assert(page.url() === `${base}/wishlist`, `the address is ${page.url()}`);
    const save = async (name) => {
      await saveWish();
      await addForm.waitFor({ state: "detached" });
      await page.locator("#wishlist-q").fill(name);
      await row(name).waitFor();
      return (await listed("/api/wishlist")).find((wish) => wish.name === name);
    };
    const shared = await save("Shared kettle");
    assert(shared.url === link && shared.notes === "For tea", `saved ${shared.url} and ${shared.notes}`);
    assert(shared.price === null, `the price is ${shared.price}`);

    await page.goto(`${base}/wishlist?add=1&name=Free%20kettle&price=0`);
    await addForm.waitFor();
    await until(async () => (await page.inputValue("#add-price")) === "0", "the price is not filled in");
    const free = await save("Free kettle");
    assert(free.price === 0, `the price is ${free.price}`);

    await page.goto(`${base}/wishlist?add=1&name=Round%20kettle&price=12.999`);
    await addForm.waitFor();
    await until(async () => (await page.inputValue("#add-price")) === "13", "the price is not rounded to cents");
    const round = await save("Round kettle");
    assert(round.price === 13, `the price is ${round.price}`);
  });

  await step("a failed photo upload keeps the wish", async () => {
    const UPLOAD = /\/api\/wishlist\/\d+\/photo$/;
    await page.route(UPLOAD, (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Simulated failure."}' })
    );
    await page.goto(`${base}/wishlist`);
    await openAddForm();
    await addForm.locator('input[type="file"]').setInputFiles(picture);
    await page.fill("#add-name", "Unlucky wish");
    await saveWish();
    await addForm.waitFor({ state: "detached" });
    await page.getByText("“Unlucky wish” was added without its photo: Simulated failure.").waitFor();
    await page.locator("#wishlist-q").fill("Unlucky wish");
    await row("Unlucky wish").waitFor();
    await page.getByRole("button", { name: "Dismiss error" }).click();
    await page.unroute(UPLOAD);
  });

  // ---- Late photo uploads (docs/late-photos.md) ----

  const sheet = page.getByRole("dialog");
  const preview = sheet.locator('img[src^="/api/photos/"]');
  const sheetButton = (name) => sheet.getByRole("button", { name, exact: true });
  const choose = () => sheet.locator('input[type="file"]').setInputFiles(picture);
  const previewShows = async (photoPath, message) => {
    await until(
      async () => (await preview.count()) === 1 && (await preview.getAttribute("src")) === `/api/photos/${photoPath}`,
      message
    );
  };
  const rowPhoto = (name) => row(name).locator('img[src$="/thumb"]');
  const UPLOADS = (kind, id) => new RegExp(`/api/${kind}/${id}/photo$`);
  const dismissError = () => page.getByRole("button", { name: "Dismiss error" }).click();
  const toast = (text) => page.getByRole("status").filter({ hasText: text });
  const dismissToast = async (text) => {
    await toast(text).getByRole("button", { name: "Dismiss", exact: true }).click();
    await toast(text).waitFor({ state: "detached" });
  };

  let one; // "Latecomer one"
  let two; // "Latecomer two", with a photo

  area("late-photos");
  await step("a late photo stays out of another item's editor", async () => {
    one = await addItem("Latecomer one");
    two = await addItem("Latecomer two");
    const { photoPath: photoTwo } = await upload(two, { photo: picture, thumb: small });
    await searchFor(page, "/items", "Latecomer");

    let release = await holdSaves("POST", UPLOADS("items", one));
    await openEditor("Latecomer one");
    await choose();
    await sheetButton("Working…").waitFor();
    await closeEditor();
    await openEditor("Latecomer two");
    await previewShows(photoTwo, "the second item does not show its own photo");
    assert(await sheetButton("Replace photo").isEnabled(), "the second item's photo button is disabled");
    await release("save");
    await rowPhoto("Latecomer one").waitFor();
    await previewShows(photoTwo, "a late upload changed another item's preview");

    release = await holdSaves("PATCH", new RegExp(`/api/items/${two}$`));
    await sheetButton("Remove").click();
    await closeEditor();
    await openEditor("Latecomer one");
    const { photoPath: photoOne } = await getItem(one);
    await previewShows(photoOne, "the first item does not show its own photo");
    assert(await sheetButton("Remove").isEnabled(), "the first item's Remove is disabled");
    await release("save");
    await row("Latecomer two").locator(".photo-empty").waitFor();
    await previewShows(photoOne, "a late removal changed another item's preview");
    assert((await getItem(one)).photoPath === photoOne, "the first item lost its photo");
    await closeEditor();
  });

  await step("a late photo failure is reported on the page", async () => {
    const message = "“Latecomer one”: Simulated failure.";
    let release = await holdSaves("POST", UPLOADS("items", one));
    await openEditor("Latecomer one");
    await choose();
    await sheetButton("Working…").waitFor();
    await closeEditor();
    await openEditor("Latecomer two");
    await release("fail");
    await page.getByText(message).waitFor();
    assert((await sheet.getByText("Simulated failure.").count()) === 0, "the failure shows in another item's editor");
    await closeEditor();
    await dismissError();

    release = await holdSaves("POST", UPLOADS("items", one));
    await openEditor("Latecomer one");
    await choose();
    await sheetButton("Working…").waitFor();
    // The editor covers the links.
    await nav("Purgatory").dispatchEvent("click");
    await page.waitForURL(/\/purgatory$/);
    await release("fail");
    await toast(message).waitFor();
    await dismissToast(message);
  });

  await step("a late duplicate leaves another item's editor open", async () => {
    await searchFor(page, "/items", "Latecomer");
    const release = await holdSaves("POST", new RegExp(`/api/items/${one}/duplicate$`));
    await openEditor("Latecomer one");
    await sheetButton("Duplicate").click();
    await closeEditor();
    await openEditor("Latecomer two");
    await drawerName.fill("Typed name");
    assert(await sheetButton("Duplicate").isEnabled(), "Duplicate is disabled for another item");
    await release("save");
    await row("Latecomer one (Copy)").waitFor();
    assert((await drawerName.count()) === 1, "a late duplicate closed another item's editor");
    assert((await drawerName.inputValue()) === "Typed name", "the typed name was lost");
    await closeEditor();
  });

  const openWish = async (name) => {
    await row(name).getByTitle("Click to edit item").click();
    await sheet.waitFor();
  };
  const closeWish = async () => {
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
  };
  const savedWish = async (name) => (await listed("/api/wishlist")).find((wish) => wish.name === name);

  area("late-wishes");
  await step("late wish photos stay with their wishes", async () => {
    const [first, second] = ["Latecomer wish one", "Latecomer wish two"];
    const { item: wishOne } = await api("/api/wishlist", { name: first });
    const { item: wishTwo } = await api("/api/wishlist", { name: second });
    const { photoPath: photoTwo } = await uploadWish(wishTwo.id, { photo: picture, thumb: small });
    await searchFor(page, "/wishlist", "Latecomer wish");

    let releaseOne = await holdSaves("POST", UPLOADS("wishlist", wishOne.id));
    await openWish(first);
    await choose();
    await sheetButton("Working…").waitFor();
    await closeWish();
    await openWish(second);
    await previewShows(photoTwo, "the second wish does not show its own photo");
    assert(await sheetButton("Replace photo").isEnabled(), "the second wish's photo button is disabled");
    assert(await sheetButton("Remove").isEnabled(), "the second wish's Remove is disabled");
    await releaseOne("save");
    await rowPhoto(first).waitFor();
    await previewShows(photoTwo, "a late upload changed another wish's preview");
    await closeWish();

    // Two at once: each is busy until its own save is done.
    const { photoPath: photoOne } = await savedWish(first);
    releaseOne = await holdSaves("POST", UPLOADS("wishlist", wishOne.id));
    const releaseTwo = await holdSaves("POST", UPLOADS("wishlist", wishTwo.id));
    for (const name of [first, second]) {
      await openWish(name);
      await choose();
      await sheetButton("Working…").waitFor();
      await closeWish();
    }
    await openWish(first);
    await sheetButton("Working…").waitFor();
    await releaseTwo("save");
    await until(async () => {
      const src = await rowPhoto(second).getAttribute("src");
      return src !== thumbUrl(photoTwo);
    }, "the second wish's row kept its old photo");
    assert(await sheetButton("Working…").isDisabled(), "the first wish is no longer busy");
    await releaseOne("save");
    await until(async () => (await savedWish(first)).photoPath !== photoOne, "the first wish kept its old photo");
    await previewShows((await savedWish(first)).photoPath, "the preview does not show the new photo");
    await closeWish();
  });

  await step("a duplicate is reported where the person is", async () => {
    const twin = await addItem("Twin one");
    await addItem("Twin two");
    await searchFor(page, "/items", "Twin");
    const DUPLICATE = new RegExp(`/api/items/${twin}/duplicate$`);
    const duplicate = sheetButton("Duplicate");
    const reported = "“Twin one”: Simulated failure.";

    let release = await holdSaves("POST", DUPLICATE);
    await openEditor("Twin one");
    await duplicate.click();
    await until(() => duplicate.isDisabled(), "Duplicate is enabled during the save");
    await release("fail");
    await sheet.getByText("Simulated failure.").waitFor();
    assert((await drawerName.count()) === 1, "the editor closed");
    assert(await duplicate.isEnabled(), "Duplicate stayed disabled");
    assert((await page.getByText("“Twin one”:").count()) === 0, "the failure is also on the page");
    await closeEditor();

    release = await holdSaves("POST", DUPLICATE);
    await openEditor("Twin one");
    await duplicate.click();
    await closeEditor();
    await openEditor("Twin two");
    await release("fail");
    await page.getByText(reported).waitFor();
    assert((await sheet.getByText("Simulated failure.").count()) === 0, "the failure shows in another item's editor");
    await closeEditor();
    await dismissError();

    await openEditor("Twin one");
    await duplicate.click();
    await drawerName.waitFor({ state: "detached" });
    await row("Twin one (Copy)").waitFor();
  });

  const failsInPlace = async (release, photoPath, saved) => {
    await release("fail");
    await sheet.getByText("Simulated failure.").waitFor();
    await previewShows(photoPath, "the preview lost its photo");
    assert(await sheetButton("Remove").isEnabled(), "Remove stayed disabled");
    assert((await saved()).photoPath === photoPath, "the photo is gone from the API");
  };

  await step("a failed photo removal keeps the photo", async () => {
    const id = await addItem("Keeper item");
    const { photoPath } = await upload(id, { photo: picture, thumb: small });
    const ITEM_URL = new RegExp(`/api/items/${id}$`);
    await searchFor(page, "/items", "Keeper");
    let release = await holdSaves("PATCH", ITEM_URL);
    await openEditor("Keeper item");
    await sheetButton("Remove").click();
    await failsInPlace(release, photoPath, () => getItem(id));

    const noItem = (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
        : route.fallback();
    await page.route(ITEM_URL, noItem);
    await sheetButton("Remove").click();
    await sheet.getByText("Could not remove the photo.").waitFor();
    await page.unroute(ITEM_URL, noItem);
    await previewShows(photoPath, "an answer without an item changed the preview");
    await closeEditor();

    const { item: wish } = await api("/api/wishlist", { name: "Keeper wish" });
    const { photoPath: wishPhoto } = await uploadWish(wish.id, { photo: picture, thumb: small });
    await searchFor(page, "/wishlist", "Keeper wish");
    release = await holdSaves("PATCH", new RegExp(`/api/wishlist/${wish.id}$`));
    await openWish("Keeper wish");
    await sheetButton("Remove").click();
    await failsInPlace(release, wishPhoto, () => savedWish("Keeper wish"));
    await closeWish();
  });

  await step("a late photo failure in the wish editor is reported on the page", async () => {
    const { item: wish } = await api("/api/wishlist", { name: "Late failure one" });
    await api("/api/wishlist", { name: "Late failure two" });
    await searchFor(page, "/wishlist", "Late failure");
    const release = await holdSaves("POST", UPLOADS("wishlist", wish.id));
    await openWish("Late failure one");
    await choose();
    await sheetButton("Working…").waitFor();
    await closeWish();
    await openWish("Late failure two");
    await release("fail");
    await page.getByText("“Late failure one”: Simulated failure.").waitFor();
    assert((await sheet.getByText("Simulated failure.").count()) === 0, "the failure shows in another wish's editor");
    await closeWish();
    await dismissError();
  });

  await step("a photo that arrives while its editor is closed is there when a failed save reopens it", async () => {
    const itemId = await addItem("Reopened item");
    const { item: wish } = await api("/api/wishlist", { name: "Reopened wish" });
    for (const { kind, id, name, field, list, open, close, saved } of [
      {
        kind: "items", id: itemId, name: "Reopened item", field: "#drawer-name", list: "/items",
        open: openEditor, close: closeEditor, saved: () => getItem(itemId),
      },
      {
        kind: "wishlist", id: wish.id, name: "Reopened wish", field: "#edit-name", list: "/wishlist",
        open: openWish, close: closeWish, saved: () => savedWish("Reopened wish"),
      },
    ]) {
      await searchFor(page, list, "Reopened");
      const releasePhoto = await holdSaves("POST", UPLOADS(kind, id));
      const releaseSave = await holdSaves("PATCH", new RegExp(`/api/${kind}/${id}$`));
      await open(name);
      await choose();
      await sheetButton("Working…").waitFor();
      await page.fill(field, "Typed while waiting");
      await sheet.getByRole("button", { name: "Save changes" }).click();
      await sheet.waitFor({ state: "detached" });
      await releasePhoto("save");
      // The save is still held, so the wish keeps its name in the API.
      await until(async () => Boolean((await saved()).photoPath), `${name}: the photo was not saved`);
      const { photoPath } = await saved();
      await releaseSave("fail");
      await sheet.getByText("Simulated failure.").waitFor();
      assert((await page.inputValue(field)) === "Typed while waiting", `${name}: the typed name was lost`);
      await previewShows(photoPath, `${name}: the reopened editor does not show the new photo`);
      await close();
    }
  });

  await step("a bulk removal keeps wish photos for Undo", async () => {
    const names = ["Bulk wish one", "Bulk wish two"];
    const paths = [];
    for (const name of names) {
      const { item } = await api("/api/wishlist", { name });
      paths.push((await uploadWish(item.id, { photo: picture, thumb: small })).photoPath);
    }
    for (const [title, confirm] of [
      ["Remove selected items from the wishlist", "Remove selected"],
    ]) {
      await searchFor(page, "/wishlist", "Bulk wish");
      for (const name of names) await page.getByLabel(`Select ${name}`).locator("visible=true").check();
      await page.getByTitle(title).click();
      await sheet.getByRole("button", { name: confirm, exact: true }).click();
      for (const [i, name] of names.entries()) {
        await row(name).waitFor({ state: "detached" });
        await until(async () => (await get(thumbUrl(paths[i]))).status() === 404, `${name}'s photo is still served`);
        assert(inTrash(paths[i]), `${name}'s photo is not in the trash`);
      }
      await undo.click();
      await until(async () => {
        const wishes = await listed("/api/wishlist");
        return names.every((name, i) => wishes.find((wish) => wish.name === name)?.photoPath === paths[i]);
      }, `${confirm}: Undo did not bring the wishes back with their photos`);
      for (const photoPath of paths) {
        await isSmall(thumbUrl(photoPath));
        assert(!inTrash(photoPath), `${photoPath} is still in the trash`);
      }
    }
  });

  const addName = page.locator("#add-name");
  const addNotes = page.locator("#add-notes");
  const adding = addForm.getByRole("button", { name: /^Adding…/ });
  const cancelAdd = async () => {
    await addForm.getByRole("button", { name: "Cancel", exact: true }).click();
    await addForm.waitFor({ state: "detached" });
  };
  const WISHES = /\/api\/wishlist$/;
  const wishesNamed = async (name) => (await listed("/api/wishlist")).filter((wish) => wish.name === name);

  area("adding");
  await step("the add form waits for its save", async () => {
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/wishlist`);
      await openAddForm();
      const over = await sideways(page);
      assert(over <= 0, `the add form scrolls the page sideways by ${over}px at ${width}px`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${base}/wishlist`);
    await openAddForm();
    await addName.fill("Patient wish");
    const release = await holdSaves("POST", WISHES);
    await addNotes.press("Control+Enter");
    await adding.waitFor();
    assert(await adding.isDisabled(), "the Adding button is enabled");
    assert(await addName.isDisabled(), "the name is enabled during the save");
    assert(await addNotes.isDisabled(), "the notes are enabled during the save");
    await cancelAdd();
    await openAddForm();
    await adding.waitFor();
    assert(await addName.isDisabled(), "the reopened name is enabled");
    assert((await addName.inputValue()) === "Patient wish", "the reopened form lost the name");
    await release("save");
    await addForm.waitFor({ state: "detached" });
    assert((await wishesNamed("Patient wish")).length === 1, "the wish was not saved once");

    await openAddForm();
    assert((await addName.inputValue()) === "" && (await addName.isEnabled()), "the form did not start again");
    await addName.fill("Meta wish");
    await addName.press("Meta+Enter");
    await addForm.waitFor({ state: "detached" });
    assert((await wishesNamed("Meta wish")).length === 1, "Meta+Enter did not save once");
  });

  await step("a failed add is always reported", async () => {
    await page.goto(`${base}/wishlist`);
    await openAddForm();
    await addName.fill("Doomed wish");
    let release = await holdSaves("POST", WISHES);
    await addNotes.press("Control+Enter");
    await adding.waitFor();
    await release("fail");
    await addForm.getByRole("alert").filter({ hasText: "Simulated failure." }).waitFor();
    assert((await addName.isEnabled()) && (await addNotes.isEnabled()), "the fields stayed disabled");
    assert((await addName.inputValue()) === "Doomed wish", "the name was lost");
    await until(() => addNotes.evaluate((el) => el === document.activeElement), "the notes did not get the focus back");

    release = await holdSaves("POST", WISHES);
    await saveWish();
    await adding.waitFor();
    await cancelAdd();
    await release("fail");
    await page.getByText("“Doomed wish” was not added: Simulated failure.").waitFor();
    await openAddForm();
    assert((await addName.inputValue()) === "Doomed wish", "the name was lost after closing");
    await dismissError();
    await addName.fill("");

    release = await holdSaves("POST", /\/api\/wishlist\/\d+\/photo$/);
    await addForm.locator('input[type="file"]').setInputFiles(picture);
    await addName.fill("Left wish");
    await saveWish();
    await until(async () => (await wishesNamed("Left wish")).length === 1, "the wish was not saved");
    await nav("Inventory").click();
    await page.waitForURL(/\/items$/);
    await release("fail");
    const message = "“Left wish” was added without its photo: Simulated failure.";
    await toast(message).waitFor();
    await dismissToast(message);
  });

  await step("a duplicate survives an unreadable small copy", async () => {
    const id = await addItem("Unreadable copy");
    const { photoPath } = await upload(id, { photo: picture, thumb: small });
    const copyFile = path.join(dataDir, "uploads", `${photoPath}.thumb.jpg`);
    fs.unlinkSync(copyFile);
    fs.mkdirSync(copyFile);
    try {
      const { item: copy } = await api(`/api/items/${id}/duplicate`, {});
      assert(copy.photoPath && copy.photoPath !== photoPath, "the duplicate has no photo of its own");
      assert(!copy.photoPath.includes("-t."), `${copy.photoPath} says it has a small copy`);
      await status(`/api/photos/${copy.photoPath}`, 200);
      await until(() => main.log().includes("[photos] Could not copy a small copy"), "the failed copy was not logged");
    } finally {
      fs.rmdirSync(copyFile);
    }
  });

  await step("storage that is down answers 503", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-smoke-down-"));
    let down;
    try {
      const { photoPath } = await upload(await addItem("Stored photo"), { photo: picture, thumb: small });
      const live = new DatabaseSync(path.join(dataDir, "smpl.db"));
      try {
        live.exec("PRAGMA busy_timeout = 5000;");
        live.prepare("VACUUM INTO ?").run(path.join(dir, "smpl.db"));
      } finally {
        live.close();
      }
      // An IP address keeps the bucket out of the host name, so nothing leaves the machine.
      down = await startServer(dir, {
        R2_ENDPOINT: `http://127.0.0.1:${await freePort()}`,
        R2_ACCESS_KEY_ID: "smoke",
        R2_SECRET_ACCESS_KEY: "smoke",
        R2_BUCKET: "smoke",
      });
      await down.ready();
      for (const url of [thumbUrl(photoPath), `/api/photos/${photoPath}`]) {
        const answer = await page.request.get(`${down.base}${url}`);
        assert(answer.status() === 503, `${url} returned ${answer.status()}`);
        assert(answer.headers()["cache-control"] === "no-store", `${url} may be cached`);
      }
      await until(() => down.log().includes("[photos] Could not read a small copy"), "the failed read was not logged");
    } finally {
      await down?.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await step("a white-background item photo gets its background removed on upload", async () => {
    const id = await addItem("White-bg cutout lamp");
    const size = 400;
    const raw = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const subject = x >= 120 && x < 280 && y >= 120 && y < 280;
        const o = (y * size + x) * 4;
        raw[o] = subject ? 30 : 255;
        raw[o + 1] = subject ? 110 : 255;
        raw[o + 2] = subject ? 190 : 255;
        raw[o + 3] = 255;
      }
    }
    const jpeg = await sharp(raw, { raw: { width: size, height: size, channels: 4 } })
      .jpeg({ quality: 92 })
      .toBuffer();

    const body = await upload(id, {
      photo: { name: "lamp.jpg", mimeType: "image/jpeg", buffer: jpeg },
    });
    assert(typeof body.photoPath === "string" && /-tw\.webp$/.test(body.photoPath), `unexpected photoPath: ${body.photoPath}`);

    for (const [label, url] of [
      ["cutout", `/api/photos/${body.photoPath}`],
      ["thumb", thumbUrl(body.photoPath)],
    ]) {
      const resp = await get(url);
      assert(resp.status() === 200, `${label} ${url} returned ${resp.status()}`);
      assert(resp.headers()["content-type"] === "image/webp", `${label} content-type: ${resp.headers()["content-type"]}`);
      const decoded = await sharp(await resp.body()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const w = decoded.info.width;
      const h = decoded.info.height;
      const alphaAt = (px, py) => decoded.data[(py * w + px) * 4 + 3];
      assert(
        alphaAt(0, 0) === 0 && alphaAt(w - 1, 0) === 0 && alphaAt(0, h - 1) === 0 && alphaAt(w - 1, h - 1) === 0,
        `${label} corners are not transparent`
      );
      assert(alphaAt(Math.floor(w / 2), Math.floor(h / 2)) === 255, `${label} center is not opaque`);
    }

    // GOSMPL-93: duplicate of a -tw.webp item preserves -tw.webp + transparent 96x96 WebP thumb
    const { item: dup } = await api(`/api/items/${id}/duplicate`, {});
    assert(dup.photoPath !== body.photoPath && /-tw\.webp$/.test(dup.photoPath), `unexpected dup photoPath: ${dup.photoPath}`);
    for (const [label, url, checkSize] of [
      ["dup cutout", `/api/photos/${dup.photoPath}`, false],
      ["dup thumb", thumbUrl(dup.photoPath), true],
    ]) {
      const resp = await get(url);
      assert(resp.status() === 200, `${label} ${url} returned ${resp.status()}`);
      assert(resp.headers()["content-type"] === "image/webp", `${label} content-type: ${resp.headers()["content-type"]}`);
      const decoded = await sharp(await resp.body()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const w = decoded.info.width;
      const h = decoded.info.height;
      if (checkSize) assert(w === 96 && h === 96, `${label} size is ${w}x${h}, expected 96x96`);
      const alphaAt = (px, py) => decoded.data[(py * w + px) * 4 + 3];
      assert(alphaAt(0, 0) === 0 && alphaAt(w - 1, h - 1) === 0, `${label} corners are not transparent`);
      assert(alphaAt(Math.floor(w / 2), Math.floor(h / 2)) === 255, `${label} center is not opaque`);
    }

    // GOSMPL-93: white-background upload on POST /api/wishlist/[id]/photo returns -tw.webp + transparent 96x96 WebP /thumb
    const { item: whiteWish } = await api("/api/wishlist", { name: "White-bg wish" });
    const wishRes = await uploadWish(whiteWish.id, {
      photo: { name: "wish-lamp.jpg", mimeType: "image/jpeg", buffer: jpeg },
    });
    assert(typeof wishRes.photoPath === "string" && /-tw\.webp$/.test(wishRes.photoPath), `unexpected wish photoPath: ${wishRes.photoPath}`);
    for (const [label, url, checkSize] of [
      ["wish cutout", `/api/photos/${wishRes.photoPath}`, false],
      ["wish thumb", thumbUrl(wishRes.photoPath), true],
    ]) {
      const resp = await get(url);
      assert(resp.status() === 200, `${label} ${url} returned ${resp.status()}`);
      assert(resp.headers()["content-type"] === "image/webp", `${label} content-type: ${resp.headers()["content-type"]}`);
      const decoded = await sharp(await resp.body()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const w = decoded.info.width;
      const h = decoded.info.height;
      if (checkSize) assert(w === 96 && h === 96, `${label} size is ${w}x${h}, expected 96x96`);
      const alphaAt = (px, py) => decoded.data[(py * w + px) * 4 + 3];
      assert(alphaAt(0, 0) === 0 && alphaAt(w - 1, h - 1) === 0, `${label} corners are not transparent`);
      assert(alphaAt(Math.floor(w / 2), Math.floor(h / 2)) === 255, `${label} center is not opaque`);
    }
  });

  await step("/share recovered metric fits HTML tile and 1200x630 canvas card", async () => {
    const bigSale = await addItem("Grand piano", { purchasePrice: 150000, currentValue: 125000 });
    await api(`/api/items/${bigSale}/offload`, { disposition: "sold", amount: 125000, date: "2026-06-01" });
    const { lifetimeSalesEarnings } = await (await page.request.get(`${base}/api/stats`)).json();
    const expectedRecovered = `$${Math.round(lifetimeSalesEarnings).toLocaleString("en-US")}`;
    assert(lifetimeSalesEarnings >= 125000, `expected >= 125000 recovered, got ${lifetimeSalesEarnings}`);
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/share`);
      await page.getByText(expectedRecovered, { exact: true }).first().waitFor();
      const htmlOverflow = await page.evaluate((text) => {
        const val = [...document.querySelectorAll("span")].find((s) => s.textContent?.trim() === text);
        if (!val) return "missing recovered value span";
        const tile = val.parentElement;
        const grid = tile.parentElement;
        if (tile.scrollWidth > tile.clientWidth + 1) return `tile overflows (${tile.scrollWidth} > ${tile.clientWidth})`;
        const valRect = val.getBoundingClientRect();
        const tileRect = tile.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        if (valRect.right > tileRect.right + 1) return `value overflows tile (${valRect.right} > ${tileRect.right})`;
        if (tileRect.right > gridRect.right + 1) return `tile overflows grid (${tileRect.right} > ${gridRect.right})`;
        return null;
      }, expectedRecovered);
      assert(!htmlOverflow, `at ${width}px: ${htmlOverflow}`);
      assert((await sideways(page)) <= 0, `/share scrolls sideways at ${width}px`);
    }
    const canvasCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const canvas = document.querySelector("canvas");
      if (!canvas || canvas.width !== 1200 || canvas.height !== 630) {
        return `unexpected canvas size ${canvas?.width}x${canvas?.height}`;
      }
      const ctx = canvas.getContext("2d");
      // 3rd card ("CASH RECOVERED"): x = 80 + 2*(242+24) = 612, w = 242, y = 300, h = 190
      // Check inner right margin [x+w-16 .. x+w-3] across value band [y+60 .. y+120] is still white card fill
      const rightEdge = ctx.getImageData(612 + 242 - 14, 300 + 60, 10, 60).data;
      for (let i = 0; i < rightEdge.length; i += 4) {
        if (rightEdge[i] < 245 || rightEdge[i + 1] < 245 || rightEdge[i + 2] < 245) {
          return `recovered text spilled near right border (rgb ${rightEdge[i]},${rightEdge[i + 1]},${rightEdge[i + 2]})`;
        }
      }
      return null;
    });
    assert(!canvasCheck, canvasCheck);
    await page.setViewportSize(DESKTOP);
  });

  await step("a new account sees the introduction once", async () => {
    const fresh = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const fp = await fresh.newPage();
      await fp.goto(`${base}/auth/register`);
      await fp.fill("#email", "introduction@example.com");
      await fp.fill("#password", PASSWORD);
      await fp.getByRole("button", { name: "Create account", exact: true }).click();
      const intro = fp.getByRole("dialog");
      for (const [title, next] of [["Inventory", "Next"], ["Purgatory", "Next"], ["Wishlist", "Get started"]]) {
        await intro.getByRole("heading", { name: title, exact: true }).waitFor();
        await intro.getByRole("button", { name: next, exact: true }).click();
      }
      await intro.waitFor({ state: "detached" });
      await fp.reload();
      await fp.waitForLoadState("networkidle");
      assert((await intro.count()) === 0, "the introduction came back");
    } finally {
      await fresh.close();
    }
  });

  await step("public and account pages contain no open-source or self-host copy", async () => {
    for (const url of ["/privacy", "/terms", "/account"]) {
      await page.goto(`${base}${url}`);
      await page.waitForLoadState("networkidle");
      const text = await page.evaluate(() => document.body.innerText);
      assert(!/open-source|open source|\bMIT\b|self-host/i.test(text), `${url} still mentions open-source/MIT/self-host`);
    }
    const guest = await browser.newContext({ viewport: DESKTOP });
    try {
      const gp = await guest.newPage();
      await gp.goto(`${base}/welcome`);
      await gp.waitForLoadState("networkidle");
      const welcomeText = await gp.evaluate(() => document.body.innerText);
      assert(!/open-source|open source|\bMIT\b|self-host/i.test(welcomeText), `/welcome still mentions open-source/MIT/self-host`);
    } finally {
      await guest.close();
    }
  });

  const snow = (p) =>
    p.locator("[data-snow]").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);

  area("motion");
  await step("the snow is nearly free, and still with reduced motion", async () => {
    const storageState = await context.storageState();
    for (const [width, height, deviceScaleFactor] of [[1280, 900, 1], [390, 844, 3]]) {
      const screen = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, storageState });
      const p = await screen.newPage();
      p.setDefaultTimeout(10_000);
      p.on("pageerror", (e) => pageErrors.push(e.message));
      const cdp = await screen.newCDPSession(p);
      await cdp.send("Performance.enable");
      const metrics = async () =>
        Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
      await p.goto(`${base}/account`);
      await p.waitForLoadState("networkidle");
      await p.waitForTimeout(2000);
      assert((await snow(p)) > 0, `the snow is not moving at ${width}px`);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // Other programs on the machine can only add to the figure, so one quiet sample is enough.
      const samples = [];
      while (samples.length < 5 && !samples.some((busy) => busy < 5)) {
        const a = await metrics();
        await p.waitForTimeout(2000);
        const b = await metrics();
        samples.push((100 * (b.TaskDuration - a.TaskDuration)) / (b.Timestamp - a.Timestamp));
      }
      assert(
        samples.at(-1) < 5,
        `the main thread is busy at ${width}px: ${samples.map((busy) => `${busy.toFixed(1)}%`).join(", ")}`
      );
      await screen.close();
    }
    const still = await browser.newContext({ reducedMotion: "reduce", storageState: await context.storageState() });
    const other = await still.newPage();
    await other.goto(`${base}/account`);
    await other.locator("[data-snow]").waitFor({ state: "attached" });
    assert((await other.locator("[data-snow]").isVisible()) === false, "the snow shows with reduced motion");
    assert((await snow(other)) === 0, "the snow moves with reduced motion");
    await still.close();
  });

  await step("the caret still follows typing, and rests without a field", async () => {
    await page.goto(`${base}/items`);
    await page.waitForLoadState("networkidle");
    const field = page.locator("#q");
    const caret = () =>
      page.locator('div[class*="w-[1.5px]"]').evaluate((el) => ({
        shown: el.style.opacity === "1",
        x: new DOMMatrix(el.style.transform || "none").m41,
      }));
    const until = async (test, message) => {
      for (let i = 0; i < 50; i++) {
        if (test(await caret())) return;
        await page.waitForTimeout(100);
      }
      throw new Error(message);
    };
    await field.focus();
    await until((c) => c.shown, "no caret in the focused field");
    const start = (await caret()).x;
    await field.pressSequentially("lamp");
    await until((c) => c.shown && c.x > start + 5, "the caret did not follow the typing");
    await page.locator("main").click({ position: { x: 2, y: 2 } });
    await until((c) => !c.shown, "the caret stayed after the field lost focus");
    await field.focus();
    await until((c) => c.shown, "the caret did not come back");
    await field.blur();
    await until((c) => !c.shown, "the caret stayed after blur");
    await page.evaluate(() => {
      window.__frames = 0;
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (run) => {
        window.__frames++;
        return request(run);
      };
    });
    await page.waitForTimeout(100);
    const before = await page.evaluate(() => window.__frames);
    await page.waitForTimeout(500);
    const asked = (await page.evaluate(() => window.__frames)) - before;
    assert(asked === 0, `${asked} frames were asked for with no field focused`);
  });

  area("basics");
  await step("another account never sees the last one's items", async () => {
    const other = { email: "smoke.two@example.com", password: "smoke-test-password-2" };
    const registered = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...other, name: "Second" }),
    });
    assert(registered.status === 201, `second registration returned ${registered.status}`);
    await addItem("Palette kettle");
    await page.goto(`${base}/account`);
    await page.waitForLoadState("networkidle");
    await openPalette();
    await searchInput(page).fill("Palette kettle");
    await found("Palette kettle").waitFor();
    await closePalette();
    // No page load from here on, so anything kept in memory would still be there.
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/auth\/login/);
    await page.fill("#email", other.email);
    await page.fill("#password", other.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(`${base}/`);
    await page.getByRole("heading", { name: "Items by category" }).waitFor();
    await addItem("Second kettle");
    const search = await holdSearch();
    await openPalette();
    await searchInput(page).fill("kettle");
    await search.asked();
    assert((await found("Palette kettle").count()) === 0, "another account's item shows");
    await search.release();
    await found("Second kettle").waitFor();
    assert((await found("Palette kettle").count()) === 0, "another account's item shows after loading");
    await closePalette();
    const anonymous = await fetch(`${base}/api/items/search`);
    assert(anonymous.status === 401, `signed out, search returned ${anonymous.status}`);
    // With a cookie the proxy lets it through, so this is the route's own answer.
    const forged = await fetch(`${base}/api/items/search`, { headers: { cookie: "smpl_session=invalid" } });
    assert(forged.status === 401, `with an invalid session, search returned ${forged.status}`);
  });

  area("charts");
  await step("quarterly chart colors upward and downward segments by metric", async () => {
    const qCtx = await browser.newContext({ viewport: DESKTOP });
    try {
      const reg = await qCtx.request.post(`${base}/api/auth/register`, {
        data: { email: "smoke.quarterly@example.com", password: "smoke-test-password-q", name: "Quarterly" },
      });
      assert(reg.status() === 201, `registration returned ${reg.status()}`);
      const statsRes = await qCtx.request.get(`${base}/api/stats`);
      const { currentQuarter: curQ } = await statsRes.json();
      const [, qStr, yStr] = /^Q(\d) (\d{4})$/.exec(curQ);
      const curOrder = Number(yStr) * 4 + Number(qStr);
      const qDate = (ord) => {
        const y = Math.floor((ord - 1) / 4);
        const q = ((ord - 1) % 4) + 1;
        return `${y}-${String((q - 1) * 3 + 1).padStart(2, "0")}-15`;
      };
      const postItem = async (data) => {
        const r = await qCtx.request.post(`${base}/api/items`, { data });
        assert(r.ok(), `/api/items returned ${r.status()}`);
        return r.json();
      };
      await postItem({ name: "Q-3 A", category: "furniture", purchaseDate: qDate(curOrder - 3), currentValue: 100 });
      await postItem({ name: "Q-3 B", category: "furniture", purchaseDate: qDate(curOrder - 3), currentValue: 100 });
      const { item: soldC } = await postItem({
        name: "Q-2 C",
        category: "furniture",
        purchaseDate: qDate(curOrder - 2),
        currentValue: 500,
      });
      const offRes = await qCtx.request.post(`${base}/api/items/${soldC.id}/offload`, {
        data: { disposition: "sold", amount: 500, date: qDate(curOrder - 1) },
      });
      assert(offRes.ok(), `offload returned ${offRes.status()}`);

      const qp = await qCtx.newPage();
      qp.setDefaultTimeout(10_000);
      qp.on("pageerror", (e) => pageErrors.push(e.message));
      await qp.goto(`${base}/`);
      const qSec = qp.locator("section", { has: qp.getByRole("heading", { name: "Possessions by quarter" }) });
      const readTones = async () => {
        const fills = await qSec.locator("path[data-segment-tone]").evaluateAll((els) =>
          els.map((el) => el.getAttribute("data-segment-tone"))
        );
        const lines = await qSec.locator("line[data-segment-line]").evaluateAll((els) =>
          els.map((el) => el.getAttribute("data-segment-line"))
        );
        assert(fills.length === 7 && lines.length === 7, `expected 7 segments, got ${fills.length}/${lines.length}`);
        assert(fills.join() === lines.join(), `fill tones ${fills.join()} !== line tones ${lines.join()}`);
        return fills;
      };

      await qSec.getByRole("img", { name: "Quarterly possession count", exact: true }).waitFor();
      const countTones = await readTones();
      assert(
        countTones.join() === "flat,flat,flat,red,red,green,flat",
        `Count tones were ${countTones.join()}`
      );

      await qSec.getByRole("button", { name: "Value", exact: true }).click();
      await qSec.getByRole("img", { name: "Quarterly total value", exact: true }).waitFor();
      const valueTones = await readTones();
      assert(
        valueTones.join() === "flat,flat,flat,green,green,red,flat",
        `Value tones were ${valueTones.join()}`
      );
    } finally {
      await qCtx.close();
    }
  });

  area("basics");
  await step("DELETE /api/user/account rejects wrong password and allows omission", async () => {
    const delCtx = await browser.newContext();
    try {
      const reg = await delCtx.request.post(`${base}/api/auth/register`, {
        data: { email: "smoke.delete@example.com", password: "delete-smoke-password", name: "DeleteMe" },
      });
      assert(reg.status() === 201, `registration returned ${reg.status()}`);
      const wrong = await delCtx.request.delete(`${base}/api/user/account`, {
        data: { confirmation: "delete my account", password: "wrong" },
      });
      assert(wrong.status() === 400, `wrong password returned ${wrong.status()}`);
      const omitted = await delCtx.request.delete(`${base}/api/user/account`, {
        data: { confirmation: "delete my account" },
      });
      assert(omitted.status() === 200, `omitted password returned ${omitted.status()}`);
      const sess = await delCtx.request.get(`${base}/api/auth/session`);
      assert(sess.status() === 200, `session returned ${sess.status()}`);
      const body = await sess.json();
      assert(body.user === null, `expected user null after delete, got ${JSON.stringify(body)}`);
    } finally {
      await delCtx.close();
    }
  });

  await step("mobile OAuth HTTP routes validate and exchange codes", async () => {
    const unconfiguredApple = await fetch(`${base}/api/auth/oauth/apple`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identityToken: "not-a-jwt" }),
    });
    assert(unconfiguredApple.status === 400, `unconfigured Apple returned ${unconfiguredApple.status}`);

    const missingCode = await fetch(`${base}/api/auth/oauth/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert(missingCode.status === 400, `missing code returned ${missingCode.status}`);

    const invalidCode = await fetch(`${base}/api/auth/oauth/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "not-a-real-code" }),
    });
    assert(invalidCode.status === 401, `invalid code returned ${invalidCode.status}`);

    const rawCode = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawCode).digest("hex");
    const dbConn = new DatabaseSync(path.join(dataDir, "smpl.db"));
    try {
      dbConn.exec("PRAGMA busy_timeout = 5000;");
      const userRow = dbConn.prepare("SELECT id FROM users WHERE email = ?").get(EMAIL);
      assert(Boolean(userRow?.id), "fixture user not found in db");
      dbConn
        .prepare("INSERT INTO mobile_auth_codes (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
        .run(tokenHash, userRow.id, Math.floor(Date.now() / 1000) + 120);
    } finally {
      dbConn.close();
    }

    const exchanged = await fetch(`${base}/api/auth/oauth/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: rawCode }),
    });
    assert(exchanged.status === 200, `valid exchange returned ${exchanged.status}`);
    const exchangedJson = await exchanged.json();
    assert(exchangedJson.user?.email === EMAIL, `exchange returned user ${exchangedJson.user?.email}`);
    const setCookies = exchanged.headers.getSetCookie();
    const sessionCookie = setCookies.find((c) => c.startsWith("smpl_session="));
    assert(Boolean(sessionCookie), "exchange did not set smpl_session cookie");
    const cookiePair = sessionCookie.split(";")[0];

    const authedSession = await fetch(`${base}/api/auth/session`, { headers: { cookie: cookiePair } });
    assert(authedSession.status === 200, `session check returned ${authedSession.status}`);
    assert((await authedSession.json()).user?.email === EMAIL, "session cookie did not resolve user");

    const replayed = await fetch(`${base}/api/auth/oauth/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: rawCode }),
    });
    assert(replayed.status === 401, `replayed exchange returned ${replayed.status}`);

    const iosState = Buffer.from(
      JSON.stringify({ provider: "google", returnTo: "/", nonce: "n-ios", client: "ios" })
    ).toString("base64url");
    const webState = Buffer.from(
      JSON.stringify({ provider: "google", returnTo: "/", nonce: "n-web" })
    ).toString("base64url");

    const iosAccessDenied = await fetch(`${base}/api/auth/oauth/google/callback?error=access_denied`, {
      redirect: "manual",
      headers: { cookie: `oauth_state=${iosState}` },
    });
    assert(iosAccessDenied.status === 307, `ios access_denied returned ${iosAccessDenied.status}`);
    assert(
      iosAccessDenied.headers.get("location") === "smpl://auth/callback?error=access_denied",
      `ios access_denied location: ${iosAccessDenied.headers.get("location")}`
    );

    const iosMismatch = await fetch(`${base}/api/auth/oauth/google/callback?code=c1&state=wrong`, {
      redirect: "manual",
      headers: { cookie: `oauth_state=${iosState}` },
    });
    assert(iosMismatch.status === 307, `ios mismatch returned ${iosMismatch.status}`);
    assert(
      (iosMismatch.headers.get("location") ?? "").startsWith("smpl://auth/callback?error="),
      `ios mismatch location: ${iosMismatch.headers.get("location")}`
    );

    const iosUnsupported = await fetch(
      `${base}/api/auth/oauth/github/callback?code=c1&state=${encodeURIComponent(iosState)}`,
      { redirect: "manual", headers: { cookie: `oauth_state=${iosState}` } }
    );
    assert(iosUnsupported.status === 307, `ios unsupported returned ${iosUnsupported.status}`);
    assert(
      iosUnsupported.headers.get("location") === "smpl://auth/callback?error=Unsupported%20provider",
      `ios unsupported location: ${iosUnsupported.headers.get("location")}`
    );

    const webAccessDenied = await fetch(`${base}/api/auth/oauth/google/callback?error=access_denied`, {
      redirect: "manual",
      headers: { cookie: `oauth_state=${webState}` },
    });
    assert(webAccessDenied.status === 307, `web access_denied returned ${webAccessDenied.status}`);
    const webLoc = new URL(webAccessDenied.headers.get("location"), base);
    assert(
      webLoc.pathname === "/auth/login" && webLoc.searchParams.get("error") === "access_denied",
      `web access_denied location: ${webAccessDenied.headers.get("location")}`
    );

    const oauthDir = fs.mkdtempSync(path.join(os.tmpdir(), "smpl-smoke-oauth-"));
    let oauthSrv;
    try {
      oauthSrv = await startServer(oauthDir, {
        APPLE_BUNDLE_ID: "app.smpl.ios",
        GOOGLE_CLIENT_ID: "smoke-google-id",
        GOOGLE_CLIENT_SECRET: "smoke-google-secret",
      });
      await oauthSrv.ready();

      const prov = await fetch(`${oauthSrv.base}/api/auth/providers`);
      assert(prov.status === 200, `providers returned ${prov.status}`);
      const provJson = await prov.json();
      assert(provJson.google === true && provJson.apple === true, `providers: ${JSON.stringify(provJson)}`);

      const appleMissing = await fetch(`${oauthSrv.base}/api/auth/oauth/apple`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert(appleMissing.status === 400, `apple missing token returned ${appleMissing.status}`);

      const appleMalformed = await fetch(`${oauthSrv.base}/api/auth/oauth/apple`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identityToken: "not-a-jwt" }),
      });
      assert(appleMalformed.status === 401, `apple malformed token returned ${appleMalformed.status}`);

      const googleStart = await fetch(`${oauthSrv.base}/api/auth/oauth/google?client=ios`, { redirect: "manual" });
      assert(googleStart.status === 307, `google start returned ${googleStart.status}`);
      const googleLoc = googleStart.headers.get("location") ?? "";
      assert(googleLoc.startsWith("https://accounts.google.com/"), `google redirect: ${googleLoc}`);
      const oauthCookie = googleStart.headers.getSetCookie().find((c) => c.startsWith("oauth_state="));
      assert(Boolean(oauthCookie), "google start did not set oauth_state cookie");
      const rawStateVal = oauthCookie.split(";")[0].slice("oauth_state=".length);
      const decodedState = JSON.parse(Buffer.from(decodeURIComponent(rawStateVal), "base64url").toString("utf8"));
      assert(decodedState.client === "ios", `decoded oauth_state client is ${decodedState.client}`);
    } finally {
      await oauthSrv?.stop();
      fs.rmSync(oauthDir, { recursive: true, force: true });
    }
  });

  inArea = true; // every area checks its own pages
  await step("no Content Security Policy violations", async () => {
    assert(cspMessages.length === 0, cspMessages.join("; "));
  });

  await step("no uncaught page errors", async () => {
    assert(pageErrors.length === 0, pageErrors.join("; "));
  });
} catch (err) {
  failed = true;
  console.error(`  FAIL ${current}\n       ${err instanceof Error ? err.message : err}`);
  console.error(`\nserver log (tail):\n${main.log().slice(-2000)}`);
  console.error(`\nlast requests:\n${requests.join("\n")}`);
} finally {
  await browser?.close();
  await main.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
