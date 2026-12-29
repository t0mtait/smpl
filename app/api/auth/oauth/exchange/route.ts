import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  isSecureRequest,
  sessionCookieOptions,
  startSession,
} from "@/lib/auth";
import { checkRateLimit, consumeMobileAuthCode, getUserById } from "@/lib/db";
import { getClientIp } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Exchange a one-time mobile OAuth code for a session cookie and user payload. */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`oauth-exchange:ip:${ip}`, 20, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait 1 minute before trying again." },
      { status: 429 }
    );
  }

  let body: { code?: unknown };
  try {
    body = (await req.json()) as { code?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!code) {
    return NextResponse.json({ error: "Sign-in code is required" }, { status: 400 });
  }

  const userId = consumeMobileAuthCode(code);
  if (!userId) {
    return NextResponse.json({ error: "Invalid or expired sign-in code" }, { status: 401 });
  }

  const user = getUserById(userId);
  if (!user) {
    return NextResponse.json({ error: "Account not found" }, { status: 401 });
  }

  const { token, expiresAt } = startSession(user.id);
  (await cookies()).set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(expiresAt, await isSecureRequest())
  );
  return NextResponse.json({ user });
}
