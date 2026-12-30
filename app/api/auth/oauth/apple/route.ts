import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  appleAudiences,
  isAppleConfiguredNow,
  verifyAppleIdentityToken,
} from "@/lib/apple-auth";
import {
  SESSION_COOKIE,
  isSecureRequest,
  sessionCookieOptions,
  startSession,
} from "@/lib/auth";
import {
  checkRateLimit,
  claimBootstrapData,
  countUsers,
  createUser,
  findOAuthAccount,
  getUserByEmail,
  getUserById,
  linkVerifiedOAuthAccount,
} from "@/lib/db";
import { getClientIp } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sign in or register via a native Sign in with Apple identity token. */
export async function POST(req: Request) {
  if (!isAppleConfiguredNow()) {
    return NextResponse.json(
      { error: "Sign in with Apple is not available on this server." },
      { status: 400 }
    );
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`oauth-apple:ip:${ip}`, 20, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait 1 minute before trying again." },
      { status: 429 }
    );
  }

  let body: { identityToken?: unknown; nonce?: unknown; name?: unknown };
  try {
    body = (await req.json()) as { identityToken?: unknown; nonce?: unknown; name?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const identityToken = typeof body.identityToken === "string" ? body.identityToken.trim() : "";
  if (!identityToken) {
    return NextResponse.json({ error: "Identity token is required" }, { status: 400 });
  }
  const nonce = typeof body.nonce === "string" && body.nonce.trim() ? body.nonce.trim() : undefined;
  const providedName = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";

  let info;
  try {
    info = await verifyAppleIdentityToken(identityToken, {
      audiences: appleAudiences(),
      nonce,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Invalid Apple identity token" },
      { status: 401 }
    );
  }

  const existingLink = findOAuthAccount("apple", info.providerId);
  let userId: number;
  let created = false;
  if (existingLink) {
    userId = existingLink.userId;
  } else {
    if (!info.email || !info.emailVerified) {
      return NextResponse.json(
        { error: "Please verify your Apple email address first" },
        { status: 400 }
      );
    }
    const existingUser = getUserByEmail(info.email);
    if (existingUser && !existingUser.isBootstrap) {
      userId = existingUser.id;
    } else {
      const displayName = providedName || info.email.split("@")[0];
      const newUser = createUser(info.email, displayName, "");
      userId = newUser.id;
      created = true;
      if (countUsers() === 1) {
        claimBootstrapData(userId);
      }
    }
    linkVerifiedOAuthAccount(userId, "apple", info.providerId, info.email);
  }

  const user = getUserById(userId);
  if (!user) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const { token, expiresAt } = startSession(user.id);
  (await cookies()).set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(expiresAt, await isSecureRequest())
  );
  return NextResponse.json({ user, created });
}
