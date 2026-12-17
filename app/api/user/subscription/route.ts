import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  return NextResponse.json({
    plan: user.plan,
    subscriptionInterval: user.subscriptionInterval,
    subscriptionRenewsAt: user.subscriptionRenewsAt,
  });
}

// Plans change only through Stripe (checkout, portal, webhook). There is
// deliberately no way to set a plan from the client.
export async function POST() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET" } });
}
