/** Daily housekeeping. Runs against the throwaway database. */
import * as db from "../lib/db.ts";
import { runMaintenance } from "../lib/maintenance.ts";

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail !== "" ? ` — ${String(detail)}` : ""}`);
  }
}

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

async function run(): Promise<void> {
  const user = db.createUser("m@example.com", "M", "x");
  const d = db.getDb();
  const column = (sql: string) => (d.prepare(sql).all() as { v: string }[]).map((r) => r.v).join();

  const session = d.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)");
  session.run("old", user.id, ago(1));
  session.run("live", user.id, ago(-1));
  const reset = d.prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)");
  reset.run(user.id, "old", ago(2));
  reset.run(user.id, "recent", ago(0.5));
  const event = d.prepare("INSERT INTO analytics_events (event, anon_id, created_at) VALUES ('x', ?, datetime('now', ?))");
  event.run("old", "-181 days");
  event.run("recent", "-179 days");
  const deleted = d.prepare("INSERT INTO deleted_items (item_id, owner_id, name, payload, deleted_at) VALUES (?, ?, ?, '{}', ?)");
  deleted.run(1, user.id, "old", Date.now() - 31 * DAY);
  deleted.run(2, user.id, "recent", Date.now() - DAY);
  db.insertPhotoTrash(`u${user.id}-item-old.jpg`, user.id, Date.now() - 31 * DAY);
  db.insertPhotoTrash(`u${user.id}-item-recent.jpg`, user.id, Date.now() - DAY);

  await runMaintenance();

  const left = (label: string, sql: string, expected: string) => {
    const actual = column(sql);
    check(label, actual === expected, actual);
  };
  left("expired sessions go", "SELECT token_hash v FROM sessions", "live");
  left("resets expired over a day go", "SELECT token_hash v FROM password_resets", "recent");
  left("analytics older than 180 days go", "SELECT anon_id v FROM analytics_events", "recent");
  left("expired deleted items go", "SELECT name v FROM deleted_items", "recent");
  left("expired photos go", "SELECT path v FROM photo_trash", `u${user.id}-item-recent.jpg`);

  const ran: string[] = [];
  await runMaintenance([
    ["first", () => Promise.reject(new Error("expected"))],
    ["second", () => ran.push("second")],
  ]);
  check("a failing step does not stop the next", ran.join() === "second");

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void run();
