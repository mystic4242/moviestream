CREATE TABLE IF NOT EXISTS affiliate_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  used_at INTEGER,
  used_by INTEGER REFERENCES affiliates(id)
);
CREATE INDEX IF NOT EXISTS idx_affiliate_invites_used ON affiliate_invites(used_at,expires_at);
