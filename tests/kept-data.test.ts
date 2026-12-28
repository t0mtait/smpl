/**
 * Server data kept in memory: when it is shown, replaced and dropped.
 * The command palette uses it for its item list.
 */
import { KeptData } from "../lib/kept-data.ts";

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

/** A KeptData whose loads finish when the test says so. */
function setup() {
  const loads: { resolve: (v: string | null) => void; reject: (e: Error) => void }[] = [];
  const changes: (string | null)[] = [];
  const kept = new KeptData<string>(
    () => new Promise((resolve, reject) => loads.push({ resolve, reject })),
    (data) => changes.push(data)
  );
  return { kept, loads, changes };
}

async function main() {
  {
    const { kept } = setup();
    eq("nothing is kept before the first load", [kept.used, kept.read("a")], [false, null]);
  }

  {
    const { kept, loads, changes } = setup();
    const done = kept.refresh("a");
    loads[0].resolve("one");
    await done;
    eq("kept data is read back under its key", [kept.used, kept.read("a"), changes], [true, "one", ["one"]]);
    eq("a new key hides old data", kept.read("b"), null);
  }

  {
    const { kept, loads, changes } = setup();
    const slow = kept.refresh("a");
    const fast = kept.refresh("b");
    loads[1].resolve("new");
    await fast;
    loads[0].resolve("old");
    await slow;
    eq("a slow old answer does not replace a newer one", [kept.read("b"), kept.read("a"), changes], ["new", null, ["new"]]);
  }

  {
    const { kept, loads, changes } = setup();
    const first = kept.refresh("a");
    loads[0].resolve("one");
    await first;
    const second = kept.refresh("b");
    loads[1].reject(new Error("offline"));
    await second;
    eq("a failed load keeps what is there", [kept.read("a"), changes], ["one", ["one"]]);
  }

  {
    const { kept, loads, changes } = setup();
    const first = kept.refresh("a");
    loads[0].resolve("one");
    await first;
    const second = kept.refresh("a");
    loads[1].resolve(null);
    await second;
    eq("a signed-out answer clears it", [kept.read("a"), changes], [null, ["one", null]]);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
