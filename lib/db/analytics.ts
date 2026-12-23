import { getDb } from "./connection.ts";
import type { AnalyticsSummary } from "./types.ts";

/* ----------------------------------------------------- lightweight analytics */

export const ALLOWED_ANALYTICS_EVENTS = new Set([
  "landing_view",
  "guest_cooldown_add",
  "guest_cooldown_skip",
  "signup",
  "wishlist_add",
  "wishlist_skip",
  "wishlist_convert",
  "active_visit",
]);

export function trackEvent(
  event: string,
  opts: { userId?: number | null; anonId?: string; meta?: Record<string, unknown> } = {}
): void {
  if (!ALLOWED_ANALYTICS_EVENTS.has(event)) return;
  try {
    const anonId = typeof opts.anonId === "string" ? opts.anonId.slice(0, 64) : "";
    const metaJson = opts.meta ? JSON.stringify(opts.meta).slice(0, 1000) : "{}";
    getDb()
      .prepare("INSERT INTO analytics_events (event, user_id, anon_id, meta) VALUES (?, ?, ?, ?)")
      .run(event, opts.userId ?? null, anonId, metaJson);
  } catch {
    // Analytics must never break user flows.
  }
}
export function getAnalyticsSummary(days = 30): AnalyticsSummary {
  const safeDays = Math.min(365, Math.max(1, Math.round(days)));
  const d = getDb();
  const rows = d
    .prepare(
      `SELECT event, COUNT(*) AS count
       FROM analytics_events
       WHERE created_at >= datetime('now', ?)
       GROUP BY event`
    )
    .all(`-${safeDays} days`) as Array<{ event: string; count: number }>;

  const counts: Record<string, number> = {};
  for (const ev of ALLOWED_ANALYTICS_EVENTS) counts[ev] = 0;
  for (const r of rows) counts[r.event] = Number(r.count) || 0;

  const totalUsersRow = d
    .prepare("SELECT COUNT(*) AS c FROM users WHERE is_bootstrap = 0")
    .get() as { c: number };

  // Events are kept 180 days (lib/maintenance.ts), so this covers only those.
  const day7Row = d
    .prepare(
      `SELECT COUNT(DISTINCT a.user_id) AS c
       FROM analytics_events a
       JOIN users u ON u.id = a.user_id
       WHERE a.user_id IS NOT NULL
         AND (julianday(a.created_at) - julianday(u.created_at)) >= 7`
    )
    .get() as { c: number };

  return {
    days: safeDays,
    counts,
    totalUsers: Number(totalUsersRow.c) || 0,
    day7RetainedUsers: Number(day7Row.c) || 0,
  };
}
