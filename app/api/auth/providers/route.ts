import { NextResponse } from "next/server";
import { isAppleConfiguredNow } from "@/lib/apple-auth";
import { isGoogleConfiguredNow } from "@/lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Advertise which social sign-in providers are configured on this server. */
export async function GET() {
  return NextResponse.json({
    google: isGoogleConfiguredNow(),
    apple: isAppleConfiguredNow(),
  });
}
