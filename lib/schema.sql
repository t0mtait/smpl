-- Schema for the smpl. app.
-- Single source of truth: lib/db.ts reads this at runtime, scripts/seed.mjs too.
--
-- Every row that belongs to a person is owned by exactly one account:
-- items.owner_id points at users.id. Disposals hang off an
-- item, so they inherit the owner through that join and carry no owner column
-- of their own (one source of truth, no drift).

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT    NOT NULL DEFAULT '',
  password_hash TEXT    NOT NULL DEFAULT '',
  avatar_path   TEXT,
  currency      TEXT    NOT NULL DEFAULT 'USD',
  timezone      TEXT    NOT NULL DEFAULT '',  -- IANA name; '' = unknown
  email_reminders INTEGER NOT NULL DEFAULT 1,
  auto_photos   INTEGER NOT NULL DEFAULT 0,
  -- A bootstrap account holds data that predates accounts. It has no
  -- password, cannot log in, and is claimed by the first real registration.
  is_bootstrap  INTEGER NOT NULL DEFAULT 0,
  plan          TEXT    NOT NULL DEFAULT 'free',
  subscription_interval TEXT,
  subscription_renews_at TEXT,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  -- A random, unguessable token that makes this account's public
  -- share card reachable. It is the ONLY secret in the share URL, so
  -- it must be long and random rather than a derivable id.
  share_token   TEXT,
  -- Set once control of the address is proven (Google, or a reset link).
  email_verified_at TEXT,
  -- Set once the account has had its free trial.
  trial_used_at TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      TEXT    NOT NULL,
  provider_id   TEXT    NOT NULL,
  email         TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_provider ON oauth_accounts(provider, provider_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key           TEXT PRIMARY KEY,
  count         INTEGER NOT NULL DEFAULT 1,
  reset_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user  ON sessions(user_id);

-- Single-use password reset tokens. Only the SHA-256 hash is stored.
CREATE TABLE IF NOT EXISTS password_resets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at TEXT    NOT NULL,
  used_at    TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id        INTEGER REFERENCES users(id),
  name            TEXT    NOT NULL,
  brand           TEXT    NOT NULL DEFAULT '',
  category        TEXT    NOT NULL DEFAULT 'uncategorized',
  subcategory     TEXT    NOT NULL DEFAULT '',
  quality         TEXT    NOT NULL DEFAULT '',
  description     TEXT    NOT NULL DEFAULT '',
  location        TEXT    NOT NULL DEFAULT '',
  purchase_date   TEXT,
  offloaded_date  TEXT,
  purgatory_date  TEXT,
  -- Money is nullable on purpose: NULL means "we don't know", 0 means
  -- "genuinely free". A 0 default would be a claim we cannot back up.
  purchase_price  REAL,
  current_value   REAL,
  status          TEXT    NOT NULL DEFAULT 'owned',
  last_used_at    TEXT,
  use_frequency   TEXT    NOT NULL DEFAULT 'unknown',
  photo_path      TEXT,
  -- 'auto' for a photo found automatically; anything else is the owner's own.
  photo_source     TEXT   NOT NULL DEFAULT '',
  photo_credit     TEXT   NOT NULL DEFAULT '',
  photo_credit_url TEXT   NOT NULL DEFAULT '',
  auto_photo_key   TEXT   NOT NULL DEFAULT '',
  priority        TEXT    NOT NULL DEFAULT 'auto',
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_owner        ON items(owner_id);
CREATE INDEX IF NOT EXISTS idx_items_owner_status ON items(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_name     ON items(name);

CREATE TABLE IF NOT EXISTS disposals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id),
  disposition TEXT    NOT NULL,
  disposed_at TEXT    NOT NULL,
  -- NULL = proceeds never recorded (a gift, or we simply don't know).
  amount      REAL,
  channel     TEXT    NOT NULL DEFAULT '',
  notes       TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_disposals_item ON disposals(item_id);
CREATE INDEX IF NOT EXISTS idx_disposals_at   ON disposals(disposed_at);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id    INTEGER REFERENCES users(id),
  name        TEXT    NOT NULL,
  category    TEXT    NOT NULL DEFAULT 'misc',
  subcategory TEXT    NOT NULL DEFAULT '',
  price       REAL,
  url         TEXT    NOT NULL DEFAULT '',
  notes       TEXT    NOT NULL DEFAULT '',
  priority    INTEGER NOT NULL DEFAULT 50,
  cooldown_days INTEGER NOT NULL DEFAULT 30,
  cooldown_reminded_at TEXT,
  photo_path  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_wishlist_owner ON wishlist_items(owner_id);

CREATE TABLE IF NOT EXISTS user_categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    TEXT    NOT NULL,
  subcategory TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, category, subcategory)
);

CREATE INDEX IF NOT EXISTS idx_user_categories_user ON user_categories(user_id);

-- Icons shown for items without a photo.
CREATE TABLE IF NOT EXISTS category_icons (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    TEXT    NOT NULL,
  subcategory TEXT    NOT NULL DEFAULT '',  -- '' = the category itself
  preset      TEXT,                         -- a ready-made icon, or
  photo_path  TEXT,                         -- an uploaded image
  UNIQUE(user_id, category, subcategory)
);


-- What became of each wishlist item: skipped ("money not spent") or bought.
CREATE TABLE IF NOT EXISTS wishlist_decisions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outcome       TEXT    NOT NULL,            -- 'skipped' | 'bought'
  name          TEXT    NOT NULL,
  category      TEXT    NOT NULL DEFAULT '', -- '' = unknown (older rows)
  subcategory   TEXT    NOT NULL DEFAULT '',
  price         REAL,                        -- listed price
  paid_price    REAL,                        -- bought only
  cooldown_days INTEGER,                     -- NULL = unknown
  days_waited   INTEGER,                     -- NULL = unknown
  item_id       INTEGER REFERENCES items(id) ON DELETE SET NULL,
  decided_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_owner ON wishlist_decisions(owner_id, outcome);
CREATE INDEX IF NOT EXISTS idx_wishlist_decisions_item ON wishlist_decisions(item_id);

-- Deleted items, kept 30 days so they can be restored.
CREATE TABLE IF NOT EXISTS deleted_items (
  item_id    INTEGER PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,
  payload    TEXT    NOT NULL,  -- JSON: { item, disposals, decisionIds }
  deleted_at INTEGER NOT NULL   -- Unix milliseconds
);
CREATE INDEX IF NOT EXISTS idx_deleted_items_owner ON deleted_items(owner_id, deleted_at);

-- Lightweight, privacy-first funnel & retention analytics (no PII, no third-party scripts).
CREATE TABLE IF NOT EXISTS analytics_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event      TEXT    NOT NULL,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  anon_id    TEXT    NOT NULL DEFAULT '',
  meta       TEXT    NOT NULL DEFAULT '{}',
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_analytics_event_date ON analytics_events(event, created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_user ON analytics_events(user_id, created_at);

-- Photos waiting out the deletion delay. No foreign key on owner_id: a row may
-- outlive its user while a failed deletion is retried.
CREATE TABLE IF NOT EXISTS photo_trash (
  path       TEXT PRIMARY KEY,
  owner_id   INTEGER NOT NULL,
  trashed_at INTEGER NOT NULL  -- Unix milliseconds
);
CREATE INDEX IF NOT EXISTS idx_photo_trash_time ON photo_trash(trashed_at);

-- One-time exchange codes for mobile OAuth sign-in.
CREATE TABLE IF NOT EXISTS mobile_auth_codes (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_auth_codes_user ON mobile_auth_codes(user_id);
