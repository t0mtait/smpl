/**
 * Showing changes before they are saved.
 *
 * The list rules and the write queue are plain code, so these tests need no
 * browser. scripts/smoke.mjs covers what the person sees.
 */
import { applyChange, WriteQueue, type Change } from "../lib/optimistic.ts";

let passed = 0;
let failed = 0;
function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.error(`  FAIL ${name}\n       expected ${e}\n       got      ${a}`);
  }
}

type Row = { id: number; name: string };
const rows: Row[] = [{ id: 1, name: "a" }, { id: 2, name: "b" }, { id: 3, name: "c" }];
const show = (changes: Change<Row>[]) => changes.reduce(applyChange, rows).map((r) => `${r.id}${r.name}`).join(" ");

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A write that finishes when the test says so. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function main() {
  const rename = (id: number, name: string): Change<Row> => ({ kind: "patch", ids: [id], patch: { name } });
  const remove: Change<Row> = { kind: "remove", ids: [1, 3] };

  eq("a patch changes only its rows", show([rename(2, "x")]), "1a 2x 3c");
  eq("two edits to one row: the last wins", show([rename(2, "x"), rename(2, "y")]), "1a 2y 3c");
  eq("a remove takes every id", show([remove]), "2b");
  eq("an undo puts rows back", show([remove, { kind: "insert", items: [rows[0], rows[2]] }]), "1a 3c 2b");
  eq("inserting a listed row does not repeat it", show([{ kind: "insert", items: [{ id: 2, name: "new" }] }]), "1a 2new 3c");
  eq("the original list is untouched", rows.map((r) => r.name).join(""), "abc");

  {
    const log: string[] = [];
    const queue = new WriteQueue(() => log.push("refresh"), 10);
    const first = deferred();
    const other = deferred();
    void queue.add(["item:1"], () => (log.push("first"), first.promise));
    void queue.add(["item:1", "item:2"], async () => void log.push("second"));
    void queue.add(["item:3"], () => (log.push("other"), other.promise));
    eq("same row waits, another row does not", log, ["first", "other"]);
    eq("not settled while writing", queue.settled(), false);
    first.resolve();
    await wait(40);
    eq("the second write follows the first, with no refresh yet", log, ["first", "other", "second"]);
    other.resolve();
    await wait(40);
    eq("one refresh after the last write", log, ["first", "other", "second", "refresh"]);
    eq("settled after the refresh", queue.settled(), true);
  }

  {
    let refreshes = 0;
    const queue = new WriteQueue(() => refreshes++, 10);
    const failing = queue.add(["item:1"], () => Promise.reject(new Error("offline"))).catch((e: Error) => e.message);
    const next = queue.add(["item:1"], async () => "saved");
    eq("a failed write reports its error", await failing, "offline");
    eq("and does not block the next one", await next, "saved");
    await wait(40);
    eq("a failure also refreshes, once", refreshes, 1);
  }

  {
    let refreshes = 0;
    const queue = new WriteQueue(() => refreshes++, 10);
    queue.beforeNavigate();
    eq("a page change with nothing written keeps saved pages", refreshes, 0);
    const saving = deferred();
    void queue.add(["item:1"], () => saving.promise);
    queue.beforeNavigate();
    eq("a page change during a write drops them", refreshes, 1);
    saving.resolve();
    await wait(40);
    eq("and refreshes again when the write is done", refreshes, 2);
    queue.invalidate();
    queue.beforeNavigate();
    await wait(40);
    eq("a page change just after a write replaces the waiting refresh", refreshes, 3);
  }

  {
    const queue = new WriteQueue(() => {}, 10);
    const saving = deferred();
    const before = queue.dataVersion;
    void queue.add(["item:1"], () => saving.promise);
    const started = queue.dataVersion;
    saving.resolve();
    await wait(40);
    eq(
      "a write changes the data version when it starts and when it ends",
      [started !== before, queue.dataVersion !== started],
      [true, true]
    );
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
