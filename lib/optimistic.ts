/**
 * Showing a change before the server has saved it.
 *
 * Pure and client-safe, so tests can run it without a browser.
 */

export type Change<T> =
  | { kind: "patch"; ids: number[]; patch: Partial<T> }
  | { kind: "remove"; ids: number[] }
  /** Adds rows at the top. A row whose id is already listed is replaced in place. */
  | { kind: "insert"; items: T[] };

export function applyChange<T extends { id: number }>(list: T[], change: Change<T>): T[] {
  if (change.kind === "patch") {
    return list.map((row) => (change.ids.includes(row.id) ? { ...row, ...change.patch } : row));
  }
  if (change.kind === "remove") return list.filter((row) => !change.ids.includes(row.id));
  const incoming = new Map(change.items.map((row) => [row.id, row]));
  const kept = list.map((row) => {
    const next = incoming.get(row.id);
    incoming.delete(row.id);
    return next ?? row;
  });
  return [...incoming.values(), ...kept];
}

/**
 * Runs writes that share a key one at a time, in order, and everything else in
 * parallel. Calls `refresh` once, shortly after the last write has finished.
 */
export class WriteQueue {
  private tails = new Map<string, Promise<unknown>>();
  private pending = 0;
  /** Goes up whenever the server's data may have changed. */
  private version = 0;
  private refreshedVersion = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private refresh: () => void,
    private delayMs = 250
  ) {}

  /** Changes whenever something was written, so data read before that can be told apart. */
  get dataVersion(): number {
    return this.version;
  }

  add<R>(keys: string[], send: () => Promise<R>): Promise<R> {
    const before = keys.map((key) => this.tails.get(key)).filter((p) => p !== undefined);
    this.pending++;
    this.version++;
    clearTimeout(this.timer);
    const result = before.length > 0 ? Promise.all(before).then(send) : send();
    const tail = result.then(
      () => {},
      () => {}
    );
    for (const key of keys) this.tails.set(key, tail);
    void tail.then(() => {
      for (const key of keys) if (this.tails.get(key) === tail) this.tails.delete(key);
      this.pending--;
      this.invalidate();
    });
    return result;
  }

  /** Something on the server changed: refresh once nothing is being written. */
  invalidate() {
    this.version++;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  /** True when server data received now includes every change made here. */
  settled(): boolean {
    return this.pending === 0 && this.version === this.refreshedVersion;
  }

  /** Call before changing page, so a page saved before the change is not reused. */
  beforeNavigate() {
    if (this.settled()) return;
    this.refresh();
    // With writes still running, the refresh after the last one is still needed.
    if (this.pending === 0) this.markRefreshed();
  }

  private flush() {
    if (this.pending > 0) return;
    this.markRefreshed();
    this.refresh();
  }

  private markRefreshed() {
    clearTimeout(this.timer);
    this.refreshedVersion = this.version;
  }
}
