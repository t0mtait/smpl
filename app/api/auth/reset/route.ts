import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  hashPassword,
  isSecureRequest,
  sessionCookieOptions,
  startSession,
} from "@/lib/auth";
import { consumePasswordResetToken } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Set a new password from a single-use reset token and sign in. */
export async function POST(req: Request) {
  let body: { token?: unknown; password?: unknown };
  try {
    body = (await req.json()) as { token?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!token) {
    return NextResponse.json({ error: "This reset link is invalid or has expired." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  }

  const result = consumePasswordResetToken(token, hashPassword(password));
  if (!result.ok) {
    return NextResponse.json(
      { error: "This reset link is invalid or has expired. Request a new one." },
      { status: 400 }
    );
  }

  const { token: sessionToken, expiresAt } = startSession(result.userId);
  (await cookies()).set(
    SESSION_COOKIE,
    sessionToken,
    sessionCookieOptions(expiresAt, await isSecureRequest())
  );
  return NextResponse.json({ ok: true });
}
