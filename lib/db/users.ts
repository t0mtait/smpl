import crypto from "node:crypto";
import { getDb, withTransaction } from "./connection.ts";
import { scheduleAutoBackup } from "../backup.ts";
import { isBillingEnabled } from "../billing.ts";
import { todayIn } from "../dates.ts";
import type { OAuthAccount, User } from "./types.ts";

/* ------------------------------------------------------------------ users */

export function createUser(email: string, name: string, passwordHash: string): User {
  const normalizedEmail = email.trim().toLowerCase();
  const newUserId = withTransaction((d) => {
    const res = d
      // auto_photos is explicit: older databases still default the column to 1.
      .prepare("INSERT INTO users (email, name, password_hash, auto_photos) VALUES (?, ?, ?, 0)")
      .run(normalizedEmail, name, passwordHash);
    const id = Number(res.lastInsertRowid);
    // Seed default 5 categories for the new user
    const defaults = ["clothing", "electronics", "home", "kitchen", "misc"];
    const insertCat = d.prepare(
      "INSERT OR IGNORE INTO user_categories (user_id, category, subcategory) VALUES (?, ?, '')"
    );
    for (const def of defaults) insertCat.run(id, def);
    return id;
  });

  const user = getUserById(newUserId)!;
  scheduleAutoBackup();
  return user;
}

export function findOAuthAccount(provider: string, providerId: string): (OAuthAccount & { user: User }) | null {
  const row = getDb()
    .prepare(
      `SELECT o.*
       FROM oauth_accounts o
       WHERE o.provider = ? AND o.provider_id = ?`
    )
    .get(provider, providerId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const user = getUserById(Number(row.user_id));
  if (!user) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    provider: String(row.provider),
    providerId: String(row.provider_id),
    email: String(row.email),
    createdAt: String(row.created_at),
    user,
  };
}

/**
 * Join a Google identity (whose address Google has verified) to the existing
 * account with that address.
 *
 * If nobody had ever proven control of the address, whoever set up the account
 * may not be its owner, so every other way into it is removed. The data stays.
 */
export function linkVerifiedOAuthAccount(
  userId: number,
  provider: string,
  providerId: string,
  email: string
): { accessReset: boolean } {
  const accessReset = withTransaction((d) => {
    const user = d
      .prepare("SELECT password_hash, email_verified_at FROM users WHERE id = ?")
      .get(userId) as { password_hash: string; email_verified_at: string | null } | undefined;
    if (!user) throw new Error("No such account");

    let removed = false;
    if (!user.email_verified_at) {
      const links = d.prepare("DELETE FROM oauth_accounts WHERE user_id = ?").run(userId);
      removed = Boolean(user.password_hash) || Number(links.changes) > 0;
      d.prepare("UPDATE users SET password_hash = '', share_token = NULL WHERE id = ?").run(userId);
      d.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
      d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userId);
    }
    d.prepare(
      "INSERT INTO oauth_accounts (user_id, provider, provider_id, email) VALUES (?, ?, ?, ?)"
    ).run(userId, provider, providerId, email);
    d.prepare(
      "UPDATE users SET email_verified_at = COALESCE(email_verified_at, datetime('now')) WHERE id = ?"
    ).run(userId);
    return removed;
  });
  scheduleAutoBackup();
  return { accessReset };
}

export function checkRateLimit(key: string, maxAttempts: number, windowSeconds: number): { allowed: boolean; remaining: number } {
  const now = Math.floor(Date.now() / 1000);
  const d = getDb();
  
  // Clean expired
  d.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);

  const existing = d.prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?").get(key) as { count: number; reset_at: number } | undefined;
  if (!existing) {
    d.prepare("INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)").run(key, now + windowSeconds);
    return { allowed: true, remaining: maxAttempts - 1 };
  }

  if (existing.count >= maxAttempts) {
    return { allowed: false, remaining: 0 };
  }

  d.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").run(key);
  return { allowed: true, remaining: maxAttempts - (existing.count + 1) };
}

export function getUserById(id: number): User | null {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? toUser(row) : null;
}

/** Today's date where this account is. */
export function todayFor(ownerId: number): string {
  return todayIn(getUserById(ownerId)?.timezone ?? "");
}

export function getUserByEmail(email: string): (User & { passwordHash: string; isBootstrap: boolean }) | null {
  const row = getDb()
    .prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE")
    .get(email.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return { ...toUser(row), passwordHash: String(row.password_hash), isBootstrap: Number(row.is_bootstrap) === 1 };
}

function toUser(row: Record<string, unknown>): User {
  return {
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name ?? ""),
    avatarPath: (row.avatar_path as string | null) ?? null,
    currency: (row.currency as string) || "USD",
    timezone: (row.timezone as string) || "",
    autoPhotos: Number(row.auto_photos ?? 0) !== 0,
    // Without billing (self-hosted) every account has everything. The stored
    // plan is left alone, so turning Stripe on restores it.
    plan: !isBillingEnabled() || row.plan === "premium" ? "premium" : "free",
    subscriptionInterval: (row.subscription_interval as "monthly" | "yearly" | "trial") ?? null,
    subscriptionRenewsAt: (row.subscription_renews_at as string) ?? null,
    stripeCustomerId: (row.stripe_customer_id as string | null) ?? null,
    stripeSubscriptionId: (row.stripe_subscription_id as string | null) ?? null,
    shareToken: (row.share_token as string | null) ?? null,
    hasPassword: Boolean(row.password_hash),
    createdAt: String(row.created_at),
  };
}

export function updateUserSubscription(
  userId: number,
  plan: "free" | "premium",
  interval: "monthly" | "yearly" | "trial" | null = null,
  renewsAt: string | null = null,
  stripeCustomerId: string | null = null,
  stripeSubscriptionId: string | null = null
): User | null {
  getDb()
    .prepare(
      `UPDATE users
       SET plan = ?,
           subscription_interval = ?,
           subscription_renews_at = ?,
           stripe_customer_id = COALESCE(?, stripe_customer_id),
           stripe_subscription_id = ?
       WHERE id = ?`
    )
    .run(plan, interval, renewsAt, stripeCustomerId, stripeSubscriptionId, userId);
  scheduleAutoBackup();
  return getUserById(userId);
}

export function isTrialUsed(userId: number): boolean {
  const row = getDb().prepare("SELECT trial_used_at FROM users WHERE id = ?").get(userId) as
    | { trial_used_at: string | null }
    | undefined;
  return Boolean(row?.trial_used_at);
}

export function markTrialUsed(userId: number): void {
  const res = getDb()
    .prepare("UPDATE users SET trial_used_at = datetime('now') WHERE id = ? AND trial_used_at IS NULL")
    .run(userId);
  if (Number(res.changes) > 0) scheduleAutoBackup();
}

export function getUserByStripeCustomer(customerId: string): User | null {
  const row = getDb()
    .prepare("SELECT * FROM users WHERE stripe_customer_id = ?")
    .get(customerId) as Record<string, unknown> | undefined;
  return row ? toUser(row) : null;
}

export function setStripeCustomerId(userId: number, customerId: string): void {
  getDb()
    .prepare("UPDATE users SET stripe_customer_id = ? WHERE id = ?")
    .run(customerId, userId);
  scheduleAutoBackup();
}

export function updateUserProfile(
  id: number,
  fields: {
    name?: string;
    email?: string;
    passwordHash?: string;
    avatarPath?: string | null;
    currency?: string;
    timezone?: string;
    autoPhotos?: boolean;
  }
): User | null {
  const existing = getUserById(id);
  if (!existing) return null;

  const sets: string[] = [];
  const args: (string | number | null)[] = [];

  if (typeof fields.name === "string") {
    sets.push("name = ?");
    args.push(fields.name.trim());
  }
  const newEmail = fields.email?.trim().toLowerCase();
  const emailChanged = Boolean(newEmail) && newEmail !== existing.email.toLowerCase();
  if (emailChanged) {
    // Proof of the old address says nothing about the new one.
    sets.push("email = ?", "email_verified_at = NULL");
    args.push(newEmail!);
  }
  if (typeof fields.passwordHash === "string" && fields.passwordHash) {
    sets.push("password_hash = ?");
    args.push(fields.passwordHash);
  }
  if (fields.avatarPath !== undefined) {
    sets.push("avatar_path = ?");
    args.push(fields.avatarPath);
  }
  if (typeof fields.currency === "string" && fields.currency.trim()) {
    sets.push("currency = ?");
    args.push(fields.currency.trim().toUpperCase());
  }
  if (fields.timezone !== undefined) {
    sets.push("timezone = ?");
    args.push(fields.timezone);
  }
  if (typeof fields.autoPhotos === "boolean") {
    sets.push("auto_photos = ?");
    args.push(fields.autoPhotos ? 1 : 0);
  }

  if (sets.length === 0) return existing;

  args.push(id);
  withTransaction((d) => {
    d.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...args);
    // Reset links mailed to the old address must stop working.
    if (emailChanged) d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(id);
  });

  scheduleAutoBackup();
  return getUserById(id);
}

/**
 * The public share token for an account, creating one if needed.
 *
 * The token is 32 hex characters of crypto randomness. It is the only
 * secret in a share URL, so it must NOT be derivable from anything the
 * holder knows -- a sequential id or a hash of the email would let
 * anyone enumerate every account's card.
 */
export function getOrCreateShareToken(userId: number): string {
  const existing = getUserById(userId)?.shareToken;
  if (existing) return existing;

  for (let attempt = 0; attempt < 5; attempt++) {
    const token = crypto.randomBytes(16).toString("hex");
    const clash = getDb()
      .prepare("SELECT id FROM users WHERE share_token = ?")
      .get(token);
    if (clash) continue;
    getDb()
      .prepare("UPDATE users SET share_token = ? WHERE id = ?")
      .run(token, userId);
    scheduleAutoBackup();
    return token;
  }
  throw new Error("Could not allocate a share token");
}

/** Replace the share token so previously shared links stop working. */
export function regenerateShareToken(userId: number): string {
  getDb().prepare("UPDATE users SET share_token = NULL WHERE id = ?").run(userId);
  return getOrCreateShareToken(userId);
}

/** The account a share token belongs to, or null. */
export function getUserByShareToken(token: string): User | null {
  if (!token || !/^[a-f0-9]{32}$/.test(token)) return null;
  const row = getDb()
    .prepare("SELECT * FROM users WHERE share_token = ?")
    .get(token) as Record<string, unknown> | undefined;
  return row ? toUser(row) : null;
}

/** How many real (non-bootstrap) accounts exist. */
export function countUsers(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) c FROM users WHERE is_bootstrap = 0")
    .get() as { c: number };
  return row.c;
}

/**
 * Hand any pre-account inventory to a freshly registered account and retire
 * the bootstrap holder. No-op when there is nothing to claim.
 */
export function claimBootstrapData(newUserId: number): void {
  const boot = withTransaction((d) => {
    const rows = d.prepare("SELECT id FROM users WHERE is_bootstrap = 1").all() as { id: number }[];
    for (const b of rows) {
      d.prepare("UPDATE items SET owner_id = ? WHERE owner_id = ?").run(newUserId, b.id);
      d.prepare("UPDATE wishlist_items SET owner_id = ? WHERE owner_id = ?").run(newUserId, b.id);
      d.prepare("DELETE FROM users WHERE id = ?").run(b.id);
    }
    return rows;
  });
  if (boot.length > 0) {
    scheduleAutoBackup();
  }
}

/* --------------------------------------------------------------- sessions */

export function createSession(userId: number, tokenHash: string, expiresAt: string): void {
  getDb()
    .prepare("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)")
    .run(userId, tokenHash, expiresAt);
}

/** The signed-in user for a session token, or null if the session is gone/expired. */
export function findSessionUser(tokenHash: string): User | null {
  const row = getDb()
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, new Date().toISOString()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return toUser(row);
}

export function deleteSession(tokenHash: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
}

export function purgeExpiredSessions(): void {
  getDb().prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
}

/** Sign out every device except the one holding `keepTokenHash` (if any). */
export function deleteOtherSessions(userId: number, keepTokenHash: string | null): void {
  getDb()
    .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?")
    .run(userId, keepTokenHash);
}

export function deletePasswordResets(userId: number): void {
  getDb().prepare("DELETE FROM password_resets WHERE user_id = ?").run(userId);
}

export function listOAuthProviders(userId: number): string[] {
  const rows = getDb()
    .prepare("SELECT provider FROM oauth_accounts WHERE user_id = ? ORDER BY id")
    .all(userId) as { provider: string }[];
  return rows.map((r) => String(r.provider));
}

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Issue a single-use reset token. Any earlier unused token for this account
 * is removed, so only the latest email works.
 */
export function createPasswordResetToken(
  userId: number,
  now = Date.now()
): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + PASSWORD_RESET_TTL_MS).toISOString();
  withTransaction((d) => {
    d.prepare("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL").run(userId);
    d.prepare(
      "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)"
    ).run(userId, hashResetToken(token), expiresAt);
  });
  return { token, expiresAt };
}

export type ResetConsumeResult =
  | { ok: true; userId: number }
  | { ok: false; reason: "invalid" | "expired" | "used" };

/**
 * Set a new password from a reset token, then drop every session for that
 * account. The token cannot be used again.
 */
export function consumePasswordResetToken(
  token: string,
  newPasswordHash: string,
  now = new Date()
): ResetConsumeResult {
  if (!token || !newPasswordHash) return { ok: false, reason: "invalid" };
  return withTransaction((d) => {
    const row = d
      .prepare("SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?")
      .get(hashResetToken(token)) as
      | { id: number; user_id: number; expires_at: string; used_at: string | null }
      | undefined;
    if (!row) return { ok: false, reason: "invalid" };
    if (row.used_at) return { ok: false, reason: "used" };
    if (row.expires_at <= now.toISOString()) return { ok: false, reason: "expired" };
    const usedAt = now.toISOString();
    // Nobody had proved this address before now, so whoever set up the account
    // may not own it: drop the sign-ins and share link they could have added.
    const user = d.prepare("SELECT email_verified_at FROM users WHERE id = ?").get(row.user_id) as
      | { email_verified_at: string | null }
      | undefined;
    if (user && !user.email_verified_at) {
      d.prepare("DELETE FROM oauth_accounts WHERE user_id = ?").run(row.user_id);
      d.prepare("UPDATE users SET share_token = NULL WHERE id = ?").run(row.user_id);
    }
    // Using the emailed link also proves control of the address.
    d.prepare(
      "UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?"
    ).run(newPasswordHash, usedAt, row.user_id);
    d.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?").run(usedAt, row.id);
    d.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
    return { ok: true, userId: Number(row.user_id) };
  });
}

export interface DeletedAccount {
  userId: number;
  /** Item photos and the avatar, so the caller can remove the files. */
  photoPaths: string[];
}

/**
 * Remove one account and the rows that belong to it. Other accounts are
 * not touched. Photo files are left for the caller: this only returns their
 * paths, because the database layer does not talk to object storage.
 */
export function deleteUserAccount(userId: number): DeletedAccount | null {
  const existing = getUserById(userId);
  if (!existing) return null;

  const photoPaths = withTransaction((d) => {
    const itemPhotos = d
      .prepare(
        `SELECT photo_path FROM items WHERE owner_id = ? AND photo_path IS NOT NULL AND photo_path != ''
         UNION SELECT photo_path FROM wishlist_items WHERE owner_id = ? AND photo_path IS NOT NULL AND photo_path != ''`
      )
      .all(userId, userId) as { photo_path: string }[];
    const avatar = d.prepare("SELECT avatar_path FROM users WHERE id = ?").get(userId) as
      | { avatar_path: string | null }
      | undefined;
    const paths = new Set<string>();
    for (const row of itemPhotos) paths.add(String(row.photo_path));
    if (avatar?.avatar_path) paths.add(String(avatar.avatar_path));
    // Photos still waiting out the deletion delay go now too.
    const trashed = d.prepare("SELECT path FROM photo_trash WHERE owner_id = ?").all(userId) as {
      path: string;
    }[];
    for (const row of trashed) paths.add(String(row.path));
    d.prepare("DELETE FROM photo_trash WHERE owner_id = ?").run(userId);
    const deleted = d
      .prepare("SELECT json_extract(payload, '$.item.photo_path') AS p FROM deleted_items WHERE owner_id = ?")
      .all(userId) as { p: string | null }[];
    for (const row of deleted) if (row.p) paths.add(String(row.p));
    d.prepare("DELETE FROM deleted_items WHERE owner_id = ?").run(userId);

    d.prepare(
      "DELETE FROM disposals WHERE item_id IN (SELECT id FROM items WHERE owner_id = ?)"
    ).run(userId);
    d.prepare("DELETE FROM items WHERE owner_id = ?").run(userId);
    d.prepare("DELETE FROM wishlist_items WHERE owner_id = ?").run(userId);
    d.prepare("DELETE FROM wishlist_decisions WHERE owner_id = ?").run(userId);
    d.prepare("DELETE FROM mobile_auth_codes WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM users WHERE id = ?").run(userId);
    return [...paths];
  });

  scheduleAutoBackup();
  return { userId, photoPaths };
}

function hashMobileAuthCode(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

/** Issue a short-lived, single-use OAuth exchange code for the iPhone app. */
export function createMobileAuthCode(
  userId: number,
  ttlSeconds = 60,
  now = Math.floor(Date.now() / 1000)
): string {
  const code = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashMobileAuthCode(code);
  const expiresAt = now + ttlSeconds;
  withTransaction((d) => {
    d.prepare("DELETE FROM mobile_auth_codes WHERE expires_at <= ?").run(now);
    d.prepare(
      "INSERT INTO mobile_auth_codes (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
    ).run(tokenHash, userId, expiresAt);
  });
  return code;
}

/** Atomically consume an unexpired mobile OAuth exchange code and return its user id. */
export function consumeMobileAuthCode(
  code: string,
  now = Math.floor(Date.now() / 1000)
): number | null {
  if (!code) return null;
  const tokenHash = hashMobileAuthCode(code);
  return withTransaction((d) => {
    const row = d
      .prepare(
        "DELETE FROM mobile_auth_codes WHERE token_hash = ? AND expires_at > ? RETURNING user_id"
      )
      .get(tokenHash, now) as { user_id: number } | undefined;
    return row ? Number(row.user_id) : null;
  });
}
