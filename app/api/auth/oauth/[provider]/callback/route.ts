import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  isSecureRequest,
  sessionCookieOptions,
  startSession,
} from "@/lib/auth";
import { safeReturnTo } from "@/lib/domain";
import {
  claimBootstrapData,
  countUsers,
  createMobileAuthCode,
  createUser,
  findOAuthAccount,
  getUserByEmail,
  linkVerifiedOAuthAccount,
} from "@/lib/db";
import { NEW_ACCOUNT_COOKIE } from "@/lib/new-account";
import {
  exchangeGoogleCode,
  getAppBaseUrl,
  parseOAuthState,
  OAuthUserInfo,
} from "@/lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { provider } = await params;
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = code ? url.searchParams.get("state") : null;
  const error = url.searchParams.get("error");

  const baseUrl = getAppBaseUrl(req.headers);
  const cookieJar = await cookies();
  const savedState = cookieJar.get("oauth_state")?.value;
  cookieJar.delete("oauth_state");

  const savedParsed = savedState ? parseOAuthState(savedState) : null;
  const isIos = savedParsed?.client === "ios";
  const failRedirect = (message: string) =>
    NextResponse.redirect(
      isIos
        ? `smpl://auth/callback?error=${encodeURIComponent(message)}`
        : `${baseUrl}/auth/login?error=${encodeURIComponent(message)}`
    );

  if (error) {
    return failRedirect(error);
  }

  if (!code || !state || state !== savedState) {
    return failRedirect("Invalid or expired OAuth state");
  }

  const parsedState = parseOAuthState(state);
  const returnTo = safeReturnTo(parsedState?.returnTo, "/");
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  let userInfo: OAuthUserInfo;
  try {
    if (provider === "google") {
      userInfo = await exchangeGoogleCode(code, redirectUri);
    } else {
      return failRedirect("Unsupported provider");
    }
  } catch (err) {
    return failRedirect((err as Error).message || "OAuth exchange failed");
  }

  // 1. Check if OAuth account link already exists
  const existingLink = findOAuthAccount(userInfo.provider, userInfo.providerId);
  let userId: number;

  let accessReset = false;
  let isNew = false;
  if (existingLink) {
    userId = existingLink.userId;
  } else {
    // 2. Only trust the email when the provider has verified it, otherwise
    // anyone could take over an account by registering its address at Google,
    // or squat on an address they do not own.
    if (userInfo.emailVerified !== true) {
      return failRedirect("Please verify your Google email first");
    }
    const existingUser = getUserByEmail(userInfo.email);
    if (existingUser && !existingUser.isBootstrap) {
      userId = existingUser.id;
    } else {
      // 3. Create a new user (with no password)
      const newUser = createUser(userInfo.email, userInfo.name, "");
      userId = newUser.id;
      isNew = true;
      // First registered user claims any bootstrap inventory
      if (countUsers() === 1) {
        claimBootstrapData(userId);
      }
    }
    ({ accessReset } = linkVerifiedOAuthAccount(userId, userInfo.provider, userInfo.providerId, userInfo.email));
  }

  if (isIos) {
    const mobileCode = createMobileAuthCode(userId);
    return NextResponse.redirect(
      `smpl://auth/callback?code=${encodeURIComponent(mobileCode)}${isNew ? "&new=1" : ""}`
    );
  }

  // Set session cookie
  const { token, expiresAt } = startSession(userId);
  cookieJar.set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(expiresAt, await isSecureRequest())
  );

  // Read by the introduction (components/WelcomeModal.tsx), then removed.
  if (isNew) cookieJar.set(NEW_ACCOUNT_COOKIE, "1", { path: "/", sameSite: "lax", maxAge: 3600 });

  return NextResponse.redirect(`${baseUrl}${accessReset ? "/account?notice=google-linked" : returnTo}`);
}
