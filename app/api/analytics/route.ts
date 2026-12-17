import { NextResponse } from "next/server";
import { adminDenial, apiUser } from "@/lib/auth";
import { getClientIp } from "@/lib/validation";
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

export async function POST(req: Request) {
  const rl = checkRateLimit(`analytics:${getClientIp(req)}`, 120, 60);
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
  const denial = adminDenial(req, await apiUser());
  if (denial) return NextResponse.json({ error: denial.error }, { status: denial.status });

  const { searchParams } = new URL(req.url);
  const days = Number(searchParams.get("days") || "30");
  return NextResponse.json(getAnalyticsSummary(Number.isFinite(days) ? days : 30));
}
