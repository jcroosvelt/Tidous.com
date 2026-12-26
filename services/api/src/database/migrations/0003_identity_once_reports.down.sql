DROP TABLE video_reports;
ALTER TABLE media_assets DROP COLUMN preview_key;
DROP INDEX performers_self_idx;
ALTER TABLE performers DROP COLUMN is_self;
CREATE TRIGGER consents_withdraw AFTER UPDATE OF revoked_at ON performer_consents FOR EACH ROW EXECUTE FUNCTION withdraw_videos();
CREATE OR REPLACE FUNCTION videos_check_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total int; invalid int;
BEGIN
  IF NEW.status <> 'published' THEN RETURN NEW; END IF;
  IF NEW.reviewed_by IS NULL OR NEW.reviewed_by = (SELECT user_id FROM creator_accounts WHERE id = NEW.creator_id) THEN
    RAISE EXCEPTION 'publication_needs_third_party_review';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE p.status <> 'verified' OR NOT EXISTS (
      SELECT 1 FROM performer_consents c WHERE c.performer_id = p.id AND c.revoked_at IS NULL))
    INTO total, invalid FROM video_performers vp JOIN performers p ON p.id = vp.performer_id WHERE vp.video_id = NEW.id;
  IF (NEW.no_people AND total > 0) OR (NOT NEW.no_people AND total = 0) OR invalid > 0 THEN
    RAISE EXCEPTION 'publication_needs_verified_consent';
  END IF;
  RETURN NEW;
END $$;
