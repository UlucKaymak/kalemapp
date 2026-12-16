-- Track closed Teamspaces awaiting final member departure before permanent deletion
ALTER TABLE teamspaces ADD COLUMN closed_at INTEGER;
ALTER TABLE teamspaces ADD COLUMN closed_by_user_id TEXT;
