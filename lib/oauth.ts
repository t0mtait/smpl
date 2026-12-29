import crypto from "node:crypto";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

export function googleCredentials(): { clientId?: string; clientSecret?: string } {
  return {
    clientId: process.env.AUTH_GOOGLE_ID || process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.AUTH_GOOGLE_SECRET || process.env.GOOGLE_CLIENT_SECRET,
  };
}

export const GOOGLE_CLIENT_ID = process.env.AUTH_GOOGLE_ID || process.env.GOOGLE_CLIENT_ID;
export const GOOGLE_CLIENT_SECRET = process.env.AUTH_GOOGLE_SECRET || process.env.GOOGLE_CLIENT_SECRET;

/**
 * A credential value that is still the placeholder from the setup docs.
 *
 * The placeholder is a non-empty string, so a plain truthiness check treats
 * it as a working credential: the OAuth route redirects to Google, Google
 * answers "invalid_client -- the OAuth client was not found", and the user
 * is dumped on an error page with no way back. Detecting the placeholder
 * lets the app hide the button and refuse the route cleanly instead.
 */
function isPlaceholder(value: string | undefined | null): boolean {
  if (!value) return true;
  const v = value.trim();
  if (v.startsWith("<") && v.endsWith(">")) return true;
  return /^(your|change|replace|todo|xxx|placeholder)/i.test(v);
}

export function isGoogleConfiguredNow(): boolean {
  const { clientId, clientSecret } = googleCredentials();
  return Boolean(
    clientId &&
      clientSecret &&
      !isPlaceholder(clientId) &&
      !isPlaceholder(clientSecret)
  );
}

export const isGoogleConfigured = isGoogleConfiguredNow();

export interface OAuthUserInfo {
  provider: "google";
  providerId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  /** Whether the provider has verified this email address. */
  emailVerified: boolean;
}

export function getAppBaseUrl(reqHeaders?: Headers): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  if (reqHeaders) {
    const host = reqHeaders.get("host") || "localhost:3000";
    const proto = reqHeaders.get("x-forwarded-proto") || "http";
    return `${proto}://${host}`;
  }
  return "https://gosmpl.app";
}

export type OAuthClientKind = "web" | "ios";

export function createOAuthState(
  provider: "google",
  returnTo = "/",
  client?: OAuthClientKind
): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload: { provider: "google"; returnTo: string; nonce: string; client?: OAuthClientKind } = {
    provider,
    returnTo,
    nonce,
  };
  if (client) payload.client = client;
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

export function parseOAuthState(
  stateStr: string
): { provider: "google"; returnTo: string; nonce: string; client?: OAuthClientKind } | null {
  try {
    const json = JSON.parse(Buffer.from(stateStr, "base64url").toString("utf8"));
    if (json && json.provider === "google") {
      const client: OAuthClientKind | undefined =
        json.client === "ios" || json.client === "web" ? json.client : undefined;
      return {
        provider: "google",
        returnTo: typeof json.returnTo === "string" ? json.returnTo : "/",
        nonce: typeof json.nonce === "string" ? json.nonce : "",
        ...(client ? { client } : {}),
      };
    }
  } catch {
    // invalid
  }
  return null;
}

export function getGoogleAuthUrl(state: string, redirectUri: string): string {
  const { clientId } = googleCredentials();
  const params = new URLSearchParams({
    client_id: clientId!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "online",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<OAuthUserInfo> {
  const { clientId, clientSecret } = googleCredentials();
  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId!,
      client_secret: clientSecret!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${text}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  const userRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) throw new Error("Failed to fetch Google profile");
  const profile = (await userRes.json()) as { id: string; email: string; name?: string; picture?: string; verified_email?: boolean };

  return {
    provider: "google",
    providerId: profile.id,
    email: profile.email.toLowerCase(),
    name: profile.name || profile.email.split("@")[0],
    avatarUrl: profile.picture,
    emailVerified: Boolean(profile.verified_email),
  };
}
