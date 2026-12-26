DROP TRIGGER performers_withdraw ON performers;
DROP TRIGGER consents_withdraw ON performer_consents;
DROP TABLE video_performers, videos, media_assets, video_categories, creator_accounts, uploads;
DROP FUNCTION videos_check_publication(), video_performers_locked(), withdraw_videos();
