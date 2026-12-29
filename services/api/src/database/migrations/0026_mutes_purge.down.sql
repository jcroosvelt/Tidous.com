ALTER TABLE user_profiles DROP COLUMN muted_notifications;
DROP INDEX videos_purge_idx;
ALTER TABLE videos DROP COLUMN purge_at;
