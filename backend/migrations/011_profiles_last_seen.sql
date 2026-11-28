-- Track dashboard presence (heartbeat updates last_seen_at)
ALTER TABLE profiles
  ADD COLUMN last_seen_at DATETIME(3) NULL AFTER updated_at;

CREATE INDEX idx_profiles_last_seen ON profiles (last_seen_at);
