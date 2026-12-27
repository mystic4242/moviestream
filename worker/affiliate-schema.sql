-- MovieStream Partnership Program
CREATE TABLE IF NOT EXISTS affiliates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  ref_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','banned')),
  terms_accepted_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliates_status ON affiliates(status);
CREATE TABLE IF NOT EXISTS affiliate_sessions (
  token_hash TEXT PRIMARY KEY,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_sessions_expiry ON affiliate_sessions(expires_at);
CREATE TABLE IF NOT EXISTS affiliate_payout_info (
  affiliate_id INTEGER PRIMARY KEY REFERENCES affiliates(id) ON DELETE CASCADE,
  encrypted_details TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS affiliate_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id),
  device_hash TEXT NOT NULL,
  country TEXT NOT NULL,
  platform TEXT NOT NULL,
  rewarded INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_affiliate_time ON affiliate_clicks(affiliate_id,created_at);
CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_device ON affiliate_clicks(device_hash);
CREATE TABLE IF NOT EXISTS affiliate_device_windows (
  device_hash TEXT PRIMARY KEY,
  last_rewarded_at INTEGER NOT NULL,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id)
);
CREATE TABLE IF NOT EXISTS affiliate_earnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id),
  click_id INTEGER,
  amount_kobo INTEGER NOT NULL CHECK(amount_kobo > 0),
  country TEXT NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending','approved','reversed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_earnings_affiliate ON affiliate_earnings(affiliate_id,status,created_at);
CREATE TABLE IF NOT EXISTS affiliate_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id),
  amount_kobo INTEGER NOT NULL CHECK(amount_kobo >= 100000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','paid')),
  payout_info_snapshot TEXT NOT NULL,
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_affiliate_payouts_status ON affiliate_payouts(status,created_at);
CREATE TABLE IF NOT EXISTS affiliate_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  details TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS affiliate_rate_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  window_started_at INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_affiliate_rate_limits_blocked ON affiliate_rate_limits(blocked_until);

CREATE TABLE IF NOT EXISTS affiliate_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  used_at INTEGER,
  used_by INTEGER REFERENCES affiliates(id)
);
CREATE INDEX IF NOT EXISTS idx_affiliate_invites_used ON affiliate_invites(used_at,expires_at);
