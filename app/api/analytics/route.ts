import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import {
  ALLOWED_ANALYTICS_EVENTS,
  checkRateLimit,
  getAnalyticsSummary,
  trackEvent,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_CLIENT_EVENTS = new Set([
  "landing_view",
  "guest_cooldown_add",
  "guest_cooldown_skip",
  "active_visit",
]);

function hasAdminSecret(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  const headerSecret = req.headers.get("x-cron-secret") || "";
  return auth === `Bearer ${secret}` || headerSecret === secret;
}

export async function POST(req: Request) {
  const rl = checkRateLimit("analytics:post", 120, 60);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  let body: { event?: unknown; anonId?: unknown; meta?: unknown };
  try {
    body = (await req.json()) as { event?: unknown; anonId?: unknown; meta?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const event = typeof body.event === "string" ? body.event : "";
  if (!ALLOWED_ANALYTICS_EVENTS.has(event) || !PUBLIC_CLIENT_EVENTS.has(event)) {
    return NextResponse.json({ error: "Unknown event" }, { status: 400 });
  }

  const user = await apiUser();
  const anonId = typeof body.anonId === "string" ? body.anonId : "";
  const meta =
    body.meta && typeof body.meta === "object" && !Array.isArray(body.meta)
      ? (body.meta as Record<string, unknown>)
      : undefined;

  trackEvent(event, { userId: user?.id ?? null, anonId, meta });
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  const isSecret = hasAdminSecret(req);
  const user = isSecret ? null : await apiUser();
  // Restrict analytics summary to CRON_SECRET or the primary/first user account.
  if (!isSecret && (!user || user.id !== 1)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const days = Number(searchParams.get("days") || "30");
  return NextResponse.json(getAnalyticsSummary(Number.isFinite(days) ? days : 30));
}
