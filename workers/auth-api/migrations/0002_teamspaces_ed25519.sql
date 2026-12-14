-- Kalemlique Serverless ID Auth (Ed25519) & Matrix-style Teamspaces (!spc_<id>:<host>)

CREATE TABLE IF NOT EXISTS identities (
  user_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'terracotta',
  avatar_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_identities_username ON identities (username);
CREATE INDEX IF NOT EXISTS idx_identities_public_key ON identities (public_key);

CREATE TABLE IF NOT EXISTS auth_challenges (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_pubkey ON auth_challenges (public_key, created_at DESC);

CREATE TABLE IF NOT EXISTS identity_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES identities(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_name TEXT,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_identity_sessions_token ON identity_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_identity_sessions_user ON identity_sessions (user_id);

CREATE TABLE IF NOT EXISTS teamspaces (
  space_id TEXT PRIMARY KEY,
  local_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES identities(user_id) ON DELETE CASCADE,
  join_policy TEXT NOT NULL DEFAULT 'invite_only',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teamspaces_owner ON teamspaces (owner_user_id);

CREATE TABLE IF NOT EXISTS teamspace_members (
  space_id TEXT NOT NULL REFERENCES teamspaces(space_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES identities(user_id) ON DELETE CASCADE,
  permission TEXT NOT NULL DEFAULT 'editor',
  status TEXT NOT NULL DEFAULT 'active',
  invited_by_user_id TEXT,
  joined_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (space_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_ts_members_user ON teamspace_members (user_id, status);

CREATE TABLE IF NOT EXISTS teamspace_invites (
  code TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES teamspaces(space_id) ON DELETE CASCADE,
  permission TEXT NOT NULL DEFAULT 'editor',
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT NOT NULL REFERENCES identities(user_id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ts_invites_space ON teamspace_invites (space_id);
