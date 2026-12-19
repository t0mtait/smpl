/**
 * One daily call to POST /api/reminders/cooldown.
 *
 * The hosted server starts this from instrumentation when CRON_SECRET is set.
 * A self-hosted install can use the same HTTP call from cron instead, and
 * set REMINDER_CRON_DISABLED=1 so the process does not also call itself.
 */

const MINUTE = 15;

export interface ReminderCronConfig {
  enabled: boolean;
  hourUtc: number;
}

export function reminderCronConfig(
  env: Record<string, string | undefined> = process.env
): ReminderCronConfig {
  const hourRaw = Number(env.REMINDER_CRON_HOUR_UTC ?? 8);
  const hourUtc = Number.isInteger(hourRaw) && hourRaw >= 0 && hourRaw <= 23 ? hourRaw : 8;
  const enabled =
    Boolean(env.CRON_SECRET) &&
    env.REMINDER_CRON_DISABLED !== "1" &&
    env.NEXT_PHASE !== "phase-production-build";
  return { enabled, hourUtc };
}

/** Milliseconds until the next HH:15 UTC. An exact hit waits until the next day. */
export function msUntilNextReminder(hourUtc: number, now = new Date()): number {
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, MINUTE, 0, 0)
  );
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<unknown>;

/**
 * Arm a daily POST to the cooldown endpoint on this process.
 * No-ops when the secret is unset, the cron is disabled, or this already ran.
 */
export function startReminderCron(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = fetch
): void {
  const cfg = reminderCronConfig(env);
  if (!cfg.enabled) return;
  const g = globalThis as { __smplReminderCron?: boolean };
  if (g.__smplReminderCron) return;
  g.__smplReminderCron = true;

  const secret = env.CRON_SECRET || "";
  const port = env.PORT || "3000";
  const url = `http://127.0.0.1:${port}/api/reminders/cooldown`;

  const tick = () => {
    void fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[reminders] daily cooldown call failed: ${message}`);
    });
  };

  const day = 24 * 60 * 60 * 1000;
  setTimeout(() => {
    tick();
    setInterval(tick, day);
  }, msUntilNextReminder(cfg.hourUtc));
}
