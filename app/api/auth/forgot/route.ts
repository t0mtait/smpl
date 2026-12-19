import { NextResponse } from "next/server";
import {
  FORGOT_CONFIRMATION,
  planPasswordReset,
} from "@/lib/account-privacy";
import { checkRateLimit, createPasswordResetToken, getUserByEmail, listOAuthProviders } from "@/lib/db";
import { emailProviderConfigured, sendOAuthSignInEmail, sendPasswordResetEmail } from "@/lib/email";
import { getClientIp, parseEmail } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ask for a password reset. The response is the same whether or not the
 * address exists, so this cannot be used to look up accounts.
 */
export async function POST(req: Request) {
  let body: { email?: unknown };
  try {
    body = (await req.json()) as { email?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = parseEmail(typeof body.email === "string" ? body.email : "");
  if (!email) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }

  if (!emailProviderConfigured()) {
    return NextResponse.json(
      { error: "Password reset email is not configured on this server." },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`reset:ip:${ip}`, 10, 60 * 60);
  const emailLimit = ipLimit.allowed ? checkRateLimit(`reset:email:${email}`, 5, 60 * 60) : ipLimit;
  if (!emailLimit.allowed) {
    return NextResponse.json({ message: FORGOT_CONFIRMATION });
  }

  const user = getUserByEmail(email);
  const plan = planPasswordReset(
    user ? { passwordHash: user.passwordHash, isBootstrap: user.isBootstrap } : null,
    user ? listOAuthProviders(user.id) : []
  );

  if (plan.kind === "link" && user) {
    const { token } = createPasswordResetToken(user.id);
    await sendPasswordResetEmail(user.email, token);
  } else if (plan.kind === "oauth" && user) {
    await sendOAuthSignInEmail(user.email, plan.providers);
  }

  return NextResponse.json({ message: FORGOT_CONFIRMATION });
}
