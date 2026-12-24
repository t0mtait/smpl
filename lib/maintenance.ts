/** Daily housekeeping, started from instrumentation.ts. */
import { getDb, purgeDeletedItems, purgeExpiredSessions } from "./db.ts";
import { purgeExpiredPhotos } from "./storage.ts";
import { pruneManualSnapshots, runPhotoSync } from "./backup.ts";

export const ANALYTICS_RETENTION_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 30_000;

type Step = [name: string, run: () => unknown];

const STEPS: Step[] = [
  ["expired sessions", purgeExpiredSessions],
  [
    "old password resets",
    () =>
      getDb()
        .prepare("DELETE FROM password_resets WHERE expires_at < ?")
        .run(new Date(Date.now() - DAY_MS).toISOString()),
  ],
  [
    "old analytics events",
    () =>
      getDb()
        .prepare("DELETE FROM analytics_events WHERE created_at < datetime('now', ?)")
        .run(`-${ANALYTICS_RETENTION_DAYS} days`),
  ],
  ["deleted items", () => purgeDeletedItems()],
  ["trashed photos", () => purgeExpiredPhotos()],
  ["old manual snapshots", () => pruneManualSnapshots()],
  ["photo backup", () => runPhotoSync()],
];

/** Run every step; one that fails is logged and the rest still run. */
export async function runMaintenance(steps: Step[] = STEPS): Promise<void> {
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (err) {
      console.error(`[Maintenance] ${name} failed:`, err);
    }
  }
}

const globals = globalThis as { smplMaintenanceStarted?: boolean };

/** Once shortly after startup, then daily. Safe to call twice. */
export function startMaintenance(): void {
  if (globals.smplMaintenanceStarted || process.env.NEXT_PHASE === "phase-production-build") return;
  globals.smplMaintenanceStarted = true;
  setTimeout(() => void runMaintenance(), STARTUP_DELAY_MS).unref();
  setInterval(() => void runMaintenance(), DAY_MS).unref();
}
