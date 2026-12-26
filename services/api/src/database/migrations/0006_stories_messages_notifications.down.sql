DROP TRIGGER replies_notify ON video_comments;
DROP FUNCTION notify_reply();
-- Les prix qui suivaient le taux sont figés avant de remettre l'ancienne contrainte.
UPDATE videos SET price_htg = round(price_usd * COALESCE((SELECT htg_per_usd FROM platform_settings), 1) / 100) * 100 WHERE access = 'paid' AND price_htg IS NULL;
ALTER TABLE videos DROP CONSTRAINT videos_price;
ALTER TABLE videos ADD CONSTRAINT videos_price CHECK ((access = 'paid') = (price_htg IS NOT NULL AND price_usd IS NOT NULL));
DROP TABLE platform_settings;
DROP TABLE comment_likes, comment_reports, saved_videos;
ALTER TABLE video_comments DROP COLUMN parent_id, DROP COLUMN edited_at;
ALTER TABLE videos DROP COLUMN comments_enabled;
DROP TRIGGER follows_notify ON follows;
DROP TRIGGER comments_notify ON video_comments;
DROP TRIGGER likes_notify ON video_reactions;
DROP TRIGGER videos_notify ON videos;
DROP FUNCTION notify_follow(), notify_on_video(), notify_video_status();
DROP TABLE notifications, messages, device_keys, conversations;
ALTER TABLE videos DROP COLUMN is_story;
UPDATE video_categories SET active = true WHERE slug IN ('musique','sport','cinema');
