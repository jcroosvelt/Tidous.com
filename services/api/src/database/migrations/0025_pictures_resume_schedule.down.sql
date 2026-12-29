DROP TABLE picture_reports;
DROP INDEX videos_scheduled_idx;
ALTER TABLE videos DROP COLUMN publish_at;
ALTER TABLE watch_history DROP COLUMN position_s;
ALTER TABLE user_profiles DROP COLUMN avatar_key, DROP COLUMN banner_key;
