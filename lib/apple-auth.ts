import crypto from "node:crypto";

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";

function isPlaceholder(value: string | undefined | null): boolean {
  if (!value) return true;
  const v = value.trim();
  if (!v) return true;
  if (v.startsWith("<") && v.endsWith(">")) return true;
  return /^(your|change|replace|todo|xxx|placeholder)/i.test(v);
}

/** Configured Apple bundle / client IDs allowed as JWT `aud`. */
export function appleAudiences(): string[] {
  const raw = [process.env.APPLE_BUNDLE_ID, process.env.APPLE_CLIENT_ID];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry) continue;
    for (const part of entry.split(",")) {
      const v = part.trim();
      if (!isPlaceholder(v)) seen.add(v);
    }
  }
  return [...seen];
}

export function isAppleConfiguredNow(): boolean {
  return appleAudiences().length > 0;
}

export interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

export interface AppleUserInfo {
  provider: "apple";
  providerId: string;
  email: string;
  emailVerified: boolean;
}

let cachedJwks: { keys: AppleJwk[]; fetchedAt: number } | null = null;

async function fetchAppleJwks(): Promise<AppleJwk[]> {
  const now = Date.now();
  if (cachedJwks && now - cachedJwks.fetchedAt < 3600_000) {
    return cachedJwks.keys;
  }
  const res = await fetch(APPLE_JWKS_URL);
  if (!res.ok) throw new Error("Failed to fetch Apple signing keys");
  const body = (await res.json()) as { keys?: AppleJwk[] };
  if (!Array.isArray(body.keys)) throw new Error("Malformed Apple signing keys response");
  cachedJwks = { keys: body.keys, fetchedAt: now };
  return body.keys;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const raw = Buffer.from(segment, "base64url").toString("utf8");
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid JWT segment");
  }
  return parsed as Record<string, unknown>;
}

/** Verify an Apple Sign-In identity token (RS256 + claims + optional SHA-256 nonce). */
export async function verifyAppleIdentityToken(
  token: string,
  opts: {
    audiences: string[];
    nonce?: string;
    fetchJwks?: () => Promise<AppleJwk[]>;
    now?: number;
  }
): Promise<AppleUserInfo> {
  if (!opts.audiences.length) {
    throw new Error("Sign in with Apple is not configured");
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new Error("Malformed Apple identity token");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("Unsupported Apple identity token header");
  }

  const jwks = await (opts.fetchJwks ?? fetchAppleJwks)();
  let jwk = jwks.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk && !opts.fetchJwks) {
    cachedJwks = null;
    const refreshed = await fetchAppleJwks();
    jwk = refreshed.find((k) => k.kid === header.kid && k.kty === "RSA");
  }
  if (!jwk) {
    throw new Error("Apple signing key not found");
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as unknown as crypto.JsonWebKey,
    format: "jwk",
  });
  const signatureValid = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${headerB64}.${payloadB64}`),
    publicKey,
    Buffer.from(sigB64, "base64url")
  );
  if (!signatureValid) {
    throw new Error("Invalid Apple identity token signature");
  }

  const payload = decodeBase64UrlJson(payloadB64);
  if (payload.iss !== APPLE_ISSUER) {
    throw new Error("Invalid Apple identity token issuer");
  }
  if (typeof payload.aud !== "string" || !opts.audiences.includes(payload.aud)) {
    throw new Error("Invalid Apple identity token audience");
  }

  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now) {
    throw new Error("Apple identity token expired");
  }
  if (typeof payload.sub !== "string" || !payload.sub.trim()) {
    throw new Error("Apple identity token missing subject");
  }

  if (opts.nonce) {
    if (
      payload.nonce === undefined ||
      payload.nonce === null ||
      (typeof payload.nonce === "string" && !payload.nonce.trim())
    ) {
      throw new Error("Apple identity token missing nonce");
    }
  }

  if (payload.nonce !== undefined && payload.nonce !== null) {
    if (!opts.nonce) {
      throw new Error("Apple identity token nonce missing");
    }
    const expected = crypto.createHash("sha256").update(opts.nonce).digest("hex");
    const actual = String(payload.nonce);
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    ) {
      throw new Error("Invalid Apple identity token nonce");
    }
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";

  return {
    provider: "apple",
    providerId: payload.sub,
    email,
    emailVerified,
  };
}
