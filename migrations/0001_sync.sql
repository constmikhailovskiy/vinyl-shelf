-- Link this phone: one synced copy per sync key (stored by its hash), and short-lived pairing codes.
CREATE TABLE IF NOT EXISTS sync_docs (
  key_hash TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  body TEXT NOT NULL,        -- base64 of the gzipped document, stored as sent; the Worker never reads it
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_codes (
  code TEXT PRIMARY KEY,
  sync_key TEXT NOT NULL,    -- the key itself, for at most 10 minutes, so the joining device can receive it
  expires_at TEXT NOT NULL
);
