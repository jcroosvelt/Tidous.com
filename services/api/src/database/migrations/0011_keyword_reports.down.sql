DELETE FROM video_reports WHERE reason = 'keyword';
ALTER TABLE video_reports DROP CONSTRAINT video_reports_reason_check;
ALTER TABLE video_reports ADD CONSTRAINT video_reports_reason_check CHECK (reason IN ('minor','no_consent','violence','spam','copyright','other'));
DROP TABLE moderation_words;
