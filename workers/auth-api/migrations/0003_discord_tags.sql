-- Allow shared base usernames differentiated by deterministic Discord-style #discriminator tags

PRAGMA defer_foreign_keys = ON;

CREATE TABLE identities_new (
  user_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'terracotta',
  avatar_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO identities_new (user_id, public_key, username, display_name, color, avatar_url, created_at, updated_at)
SELECT user_id, public_key, username, display_name, color, avatar_url, created_at, updated_at
FROM identities;

DROP TABLE identities;
ALTER TABLE identities_new RENAME TO identities;

CREATE INDEX IF NOT EXISTS idx_identities_username ON identities (username);
CREATE INDEX IF NOT EXISTS idx_identities_username_lower ON identities (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_identities_public_key ON identities (public_key);
