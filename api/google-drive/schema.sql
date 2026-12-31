CREATE TABLE IF NOT EXISTS google_drive_tokens (
  account_hash TEXT PRIMARY KEY,
  encrypted_refresh_token TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS google_drive_sessions (
  session_hash TEXT PRIMARY KEY,
  account_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS google_drive_sessions_expiry_idx
  ON google_drive_sessions (expires_at);
