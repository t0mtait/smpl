/**
 * Browser smoke test: one fixture user, the main screens.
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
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
    return async (outcome) => {
      const answered = page.waitForResponse((r) => r.request().method() === method && url.test(r.url()));
      open(outcome);
      await answered;
      await page.unroute(url, handler);
    };
  };
  const ONE_ITEM = /\/api\/items\/\d+$/;
  const STAGE = /\/api\/items\/\d+\/purgatory$/;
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
    await release("save");
    await last;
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
    await release("save");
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
    await page.locator("main").getByRole("link", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Paste CSV Text" }).click();
    await page.locator("textarea.font-mono").fill("Name,Brand\nImported kettle,Acme");
    await page.getByRole("dialog").getByRole("button", { name: /^Import 1/ }).click();
    await page.waitForURL(`${base}/items`);
    await row("Imported kettle").waitFor();
  });

  await step("a failed skip puts the wish and the total back", async () => {
    await page.goto(`${base}/wishlist`);
    const release = await holdSaves("DELETE", /\/api\/wishlist\/\d+$/);
    await row(WISH).getByRole("button", { name: "Skip", exact: true }).click();
    await row(WISH).waitFor({ state: "detached" });
    await page.getByRole("button", { name: /\$300 kept by skipping 1 purchase/ }).waitFor();
    await release("fail");
    await row(WISH).waitFor();
    await failure.waitFor();
    await page.getByRole("button", { name: /kept by skipping/ }).waitFor({ state: "detached" });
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
    await nav("Offloaded").click();
    await loading.waitFor();
    assert((await nav("Offloaded").getAttribute("aria-current")) === "page", "the tapped link is not marked");
    await nav("Inventory").click();
    await row("Instant one").waitFor();
    slow();
    await page.unroute(isPageData, handler);
    await nav("Offloaded").click();
    await loading.waitFor({ state: "detached" });
    await page.locator("#offload-q").waitFor();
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

  // ---- Lighter pages (docs/lighter-pages.md) ----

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

  await step("no page asks for categories", async () => {
    await addStaged("Category probe");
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
    await other.locator("tbody tr", { hasText: "Instant two" }).getByTitle("Click to edit item").click();
    await other.locator("#drawer-name").waitFor();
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
    await page.goto(`${base}/account`);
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
    /** Searches the fixtures, waiting for `present` so the list is known to be loaded. */
    const check = async (present, absent) => {
      await openPalette();
      await searchInput(page).fill("Palette");
      await found(present).waitFor();
      assert((await found(absent).count()) === 0, `the palette still shows ${absent}`);
    };
    await check("Palette toaster", "Palette oven");
    await closePalette();

    await openEditor("Palette toaster");
    await page.fill("#drawer-name", "Palette oven");
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && ONE_ITEM.test(r.url()));
    await page.getByRole("button", { name: "Save changes" }).click();
    await saved;
    await check("Palette oven", "Palette toaster");
    await closePalette();

    await row("Palette blender").getByRole("button", { name: "Delete item", exact: true }).click();
    const deleted = page.waitForResponse((r) => r.request().method() === "DELETE" && ONE_ITEM.test(r.url()));
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await deleted;
    await check("Palette oven", "Palette blender");

    // The item form saves outside the write queue. Get there without a page load.
    await found("Palette grinder").click();
    await page.waitForURL(/\/items\/\d+$/);
    await page.locator('main a[href*="/edit"]').first().click();
    await page.waitForURL(/\/edit/);
    await page.fill("#name", "Palette mill");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(/\/items\/\d+$/);
    await page.getByRole("heading", { name: "Palette mill" }).waitFor();
    await check("Palette mill", "Palette grinder");
    await closePalette();
  });

  const categorySection = page.locator("section", { has: page.getByRole("heading", { name: "Items by category" }) });
  const flowChart = categorySection.locator('svg[aria-label^="Hierarchical"]');
  const listHint = categorySection.getByText("Tap a category to drill in");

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

  await step("each category opens from the list", async () => {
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

  const snow = (p) =>
    p.locator("[data-snow]").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);

  await step("the snow is nearly free, and still with reduced motion", async () => {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const metrics = async () =>
      Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/account`);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2000);
      assert((await snow(page)) > 0, `the snow is not moving at ${width}px`);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // Other programs on the machine can only add to the figure, so one quiet sample is enough.
      const samples = [];
      while (samples.length < 5 && !samples.some((busy) => busy < 5)) {
        const a = await metrics();
        await page.waitForTimeout(2000);
        const b = await metrics();
        samples.push((100 * (b.TaskDuration - a.TaskDuration)) / (b.Timestamp - a.Timestamp));
      }
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      assert(
        samples.at(-1) < 5,
        `the main thread is busy at ${width}px: ${samples.map((busy) => `${busy.toFixed(1)}%`).join(", ")}`
      );
    }
    await cdp.detach();
    await page.setViewportSize({ width: 1280, height: 900 });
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

  await step("another account never sees the last one's items", async () => {
    const other = { email: "smoke.two@example.com", password: "smoke-test-password-2" };
    const registered = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...other, name: "Second" }),
    });
    assert(registered.status === 201, `second registration returned ${registered.status}`);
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
    const search = await holdSearch();
    await openPalette();
    await searchInput(page).fill("Palette kettle");
    await page.waitForTimeout(300);
    assert(search.held() > 0, "the list was not asked for");
    assert((await found("Palette kettle").count()) === 0, "another account's item shows");
    await search.release();
    await page.waitForLoadState("networkidle");
    assert((await found("Palette kettle").count()) === 0, "another account's item shows after loading");
    await closePalette();
    const anonymous = await fetch(`${base}/api/items/search`);
    assert(anonymous.status === 401, `signed out, search returned ${anonymous.status}`);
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
