import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isSecureRequest } from "@/lib/auth";
import { safeReturnTo } from "@/lib/domain";
import {
  createOAuthState,
  getAppBaseUrl,
  getGoogleAuthUrl,
  isGoogleConfiguredNow,
} from "@/lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { provider } = await params;
  const url = new URL(req.url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"), "/");
  const client = url.searchParams.get("client") === "ios" ? "ios" : undefined;

  const baseUrl = getAppBaseUrl(req.headers);
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  if (provider === "google") {
    if (!isGoogleConfiguredNow()) {
      // Refuse cleanly instead of redirecting to Google with an
      // unusable client id, which lands the user on Google's
      // "client not found" page.
      return NextResponse.json(
        { error: "Google sign-in is not available on this server." },
        { status: 400 }
      );
    }
    const state = createOAuthState("google", returnTo, client);
    (await cookies()).set("oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: await isSecureRequest(),
      maxAge: 600, // 10 minutes
      path: "/",
    });
    return NextResponse.redirect(getGoogleAuthUrl(state, redirectUri));
  }

  return NextResponse.json({ error: `Unsupported provider ${provider}` }, { status: 400 });
}
