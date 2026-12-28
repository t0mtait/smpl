/**
 * One piece of server data kept in memory, with a key that says which state of
 * the server it belongs to.
 */
export class KeptData<T> {
  private kept: { key: string; data: T } | null = null;
  private calls = 0;

  constructor(
    /** Resolves to null when there is nothing to keep, such as after sign-out. Rejects when offline. */
    private load: () => Promise<T | null>,
    private changed: (data: T | null) => void
  ) {}

  /** True once `refresh` has been called. */
  get used(): boolean {
    return this.calls > 0;
  }

  /** The kept data, or null when it was loaded under another key. */
  read(key: string): T | null {
    return this.kept?.key === key ? this.kept.data : null;
  }

  /** Loads again and keeps the answer under `key`. Never rejects. */
  async refresh(key: string): Promise<void> {
    const call = ++this.calls;
    let data: T | null;
    try {
      data = await this.load();
    } catch {
      return;
    }
    if (call !== this.calls) return;
    this.kept = data === null ? null : { key, data };
    this.changed(data);
  }
}
