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

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string> }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

type Log = Pick<Console, "log" | "warn">;

/**
 * Make the daily call and log how it went. Never throws. Only counts are
 * logged: the provider's error text can contain email addresses.
 */
export async function runReminderCall(
  url: string,
  secret: string,
  fetchImpl: FetchLike = fetch,
  log: Log = console
): Promise<void> {
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) {
      log.warn(`[reminders] daily cooldown call returned ${res.status}`);
      return;
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data) {
      log.warn("[reminders] daily cooldown call returned an unreadable body");
      return;
    }
    const count = (v: unknown) => (Array.isArray(v) ? v.length : Number(v) || 0);
    log.log(
      `[reminders] due=${count(data.due)} sent=${count(data.sent)} skipped=${count(data.skipped)} errors=${count(data.errors)}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const safe = secret ? message.split(secret).join("[redacted]") : message;
    log.warn(`[reminders] daily cooldown call failed: ${safe}`);
  }
}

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

  const tick = () => void runReminderCall(url, secret, fetchImpl);

  const day = 24 * 60 * 60 * 1000;
  setTimeout(() => {
    tick();
    setInterval(tick, day);
  }, msUntilNextReminder(cfg.hourUtc));
}
