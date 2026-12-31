/**
 * Mobile OAuth (Apple JWT verification, Google state, one-time exchange codes,
 * and schema v12 migration).
 */
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import * as db from "../lib/db.ts";
import { getSchemaVersion, LATEST_SCHEMA_VERSION, runMigrations } from "../lib/db/migrations.ts";
import { createOAuthState, isGoogleConfiguredNow, parseOAuthState } from "../lib/oauth.ts";
import {
  appleAudiences,
  isAppleConfiguredNow,
  verifyAppleIdentityToken,
  type AppleJwk,
} from "../lib/apple-auth.ts";
import { hashPassword } from "../lib/password.ts";

let passed = 0;
let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail !== "" ? ` — ${String(detail)}` : ""}`);
  }
}
function eq(label: string, actual: unknown, expected: unknown): void {
  check(label, actual === expected, `got ${String(actual)}, expected ${String(expected)}`);
}

/* ------------------------------------------- migration v12 from v0 and v11 */
{
  const fresh = new DatabaseSync(":memory:");
  runMigrations(fresh);
  eq("migration v12 from v0 reaches the latest version", getSchemaVersion(fresh), LATEST_SCHEMA_VERSION);
  const tbl = fresh
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mobile_auth_codes'")
    .get() as { name?: string } | undefined;
  eq("migration v12 from v0 creates mobile_auth_codes", tbl?.name, "mobile_auth_codes");
  fresh.close();

  // Simulate an existing v11 database upgrading to v12.
  const v11 = new DatabaseSync(":memory:");
  v11.exec("CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE);");
  v11.exec("PRAGMA user_version = 11;");
  runMigrations(v11);
  eq("migration v12 from v11 reaches the latest version", getSchemaVersion(v11), LATEST_SCHEMA_VERSION);
  const tbl11 = v11
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mobile_auth_codes'")
    .get() as { name?: string } | undefined;
  eq("migration v12 from v11 creates mobile_auth_codes", tbl11?.name, "mobile_auth_codes");
  v11.close();
}

/* ------------------------------------- mobile auth code single-use & expiry */
{
  const user = db.createUser("mobile-code@example.com", "Mobile", hashPassword("secret-123"));
  const now = 1_700_000_000;
  const code = db.createMobileAuthCode(user.id, 60, now);
  check("mobile auth code is non-empty", code.length >= 32);

  const rawRow = db
    .getDb()
    .prepare("SELECT COUNT(*) AS c FROM mobile_auth_codes WHERE token_hash = ?")
    .get(code) as { c: number };
  eq("raw mobile auth code is never stored", rawRow.c, 0);

  eq("mobile auth code resolves user on first consume", db.consumeMobileAuthCode(code, now + 10), user.id);
  eq("mobile auth code is single-use", db.consumeMobileAuthCode(code, now + 10), null);

  const expiring = db.createMobileAuthCode(user.id, 30, now);
  eq("expired mobile auth code is rejected at expiry", db.consumeMobileAuthCode(expiring, now + 30), null);
  eq("expired mobile auth code is rejected after expiry", db.consumeMobileAuthCode(expiring, now + 31), null);
  eq("empty mobile auth code is rejected", db.consumeMobileAuthCode("", now), null);
}

/* ------------------------------------------- oauth state carries client=ios */
{
  const iosState = createOAuthState("google", "/wishlist", "ios");
  const parsedIos = parseOAuthState(iosState);
  eq("oauth state provider is google", parsedIos?.provider, "google");
  eq("oauth state preserves returnTo", parsedIos?.returnTo, "/wishlist");
  eq("oauth state carries client=ios", parsedIos?.client, "ios");

  const webState = createOAuthState("google", "/");
  const parsedWeb = parseOAuthState(webState);
  eq("default oauth state omits client", parsedWeb?.client, undefined);

  const prevId = process.env.GOOGLE_CLIENT_ID;
  const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = "<your-google-client-id>";
  process.env.GOOGLE_CLIENT_SECRET = "real-secret";
  eq("placeholder google id is not configured", isGoogleConfiguredNow(), false);
  process.env.GOOGLE_CLIENT_ID = "12345.apps.googleusercontent.com";
  eq("real google creds are configured", isGoogleConfiguredNow(), true);
  if (prevId === undefined) delete process.env.GOOGLE_CLIENT_ID;
  else process.env.GOOGLE_CLIENT_ID = prevId;
  if (prevSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
  else process.env.GOOGLE_CLIENT_SECRET = prevSecret;
}

/* ---------------------------------------------------- apple jwt verification */
function signJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject
): string {
  const h = Buffer.from(JSON.stringify(header)).toString("base64url");
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url");
  return `${h}.${p}.${sig}`;
}

async function runAppleTests(): Promise<void> {
  const prevBundle = process.env.APPLE_BUNDLE_ID;
  process.env.APPLE_BUNDLE_ID = "app.smpl.ios";
  check("apple is configured when bundle id is set", isAppleConfiguredNow());
  check("apple audiences include bundle id", appleAudiences().includes("app.smpl.ios"));
  process.env.APPLE_BUNDLE_ID = "your-bundle-id";
  eq("placeholder apple bundle id is not configured", isAppleConfiguredNow(), false);
  if (prevBundle === undefined) delete process.env.APPLE_BUNDLE_ID;
  else process.env.APPLE_BUNDLE_ID = prevBundle;

  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pubJwk = publicKey.export({ format: "jwk" }) as { kty: string; n: string; e: string };
  const jwks: AppleJwk[] = [{ ...pubJwk, kid: "apple-k1", alg: "RS256", use: "sig" }];
  const fetchJwks = async () => jwks;
  const now = 1_700_000_000;
  const rawNonce = "my-random-nonce";
  const nonceHash = crypto.createHash("sha256").update(rawNonce).digest("hex");

  const validToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    {
      iss: "https://appleid.apple.com",
      aud: "app.smpl.ios",
      exp: now + 300,
      sub: "001234.abcdef",
      email: "AppleUser@Example.com",
      email_verified: "true",
      nonce: nonceHash,
    },
    privateKey
  );

  const verified = await verifyAppleIdentityToken(validToken, {
    audiences: ["app.smpl.ios"],
    nonce: rawNonce,
    fetchJwks,
    now,
  });
  eq("apple valid jwt sub", verified.providerId, "001234.abcdef");
  eq("apple valid jwt email lowercased", verified.email, "appleuser@example.com");
  eq("apple valid jwt emailVerified", verified.emailVerified, true);

  async function expectReject(label: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
      check(label, false, "expected rejection");
    } catch {
      check(label, true);
    }
  }

  const badSigToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    { iss: "https://appleid.apple.com", aud: "app.smpl.ios", exp: now + 300, sub: "001234.abcdef" },
    other.privateKey
  );
  await expectReject("apple jwt rejects bad signature", () =>
    verifyAppleIdentityToken(badSigToken, { audiences: ["app.smpl.ios"], fetchJwks, now })
  );

  const expiredToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    { iss: "https://appleid.apple.com", aud: "app.smpl.ios", exp: now - 1, sub: "001234.abcdef" },
    privateKey
  );
  await expectReject("apple jwt rejects expired token", () =>
    verifyAppleIdentityToken(expiredToken, { audiences: ["app.smpl.ios"], fetchJwks, now })
  );

  const wrongAudToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    { iss: "https://appleid.apple.com", aud: "com.other.app", exp: now + 300, sub: "001234.abcdef" },
    privateKey
  );
  await expectReject("apple jwt rejects wrong aud", () =>
    verifyAppleIdentityToken(wrongAudToken, { audiences: ["app.smpl.ios"], fetchJwks, now })
  );

  const wrongIssToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    { iss: "https://evil.example.com", aud: "app.smpl.ios", exp: now + 300, sub: "001234.abcdef" },
    privateKey
  );
  await expectReject("apple jwt rejects wrong iss", () =>
    verifyAppleIdentityToken(wrongIssToken, { audiences: ["app.smpl.ios"], fetchJwks, now })
  );

  await expectReject("apple jwt rejects wrong nonce", () =>
    verifyAppleIdentityToken(validToken, {
      audiences: ["app.smpl.ios"],
      nonce: "different-nonce",
      fetchJwks,
      now,
    })
  );

  const noNonceToken = signJwt(
    { alg: "RS256", kid: "apple-k1" },
    { iss: "https://appleid.apple.com", aud: "app.smpl.ios", exp: now + 300, sub: "001234.abcdef" },
    privateKey
  );
  await expectReject("apple jwt rejects missing nonce when opts.nonce is provided", () =>
    verifyAppleIdentityToken(noNonceToken, {
      audiences: ["app.smpl.ios"],
      nonce: rawNonce,
      fetchJwks,
      now,
    })
  );
}

runAppleTests()
  .then(() => {
    console.log(`\nMobile auth tests: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
