DROP INDEX notifications_recent_idx;
ALTER TABLE notifications DROP COLUMN pushed_at;
DROP TABLE push_tokens;
