-- Revient à la validation par un tiers (les publications déjà en ligne le restent).
CREATE OR REPLACE FUNCTION videos_check_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total int; invalid int; owner uuid;
BEGIN
  IF NEW.status <> 'published' THEN RETURN NEW; END IF;
  SELECT user_id INTO owner FROM creator_accounts WHERE id = NEW.creator_id;
  IF NEW.reviewed_by IS NULL OR NEW.reviewed_by = owner THEN
    RAISE EXCEPTION 'publication_needs_third_party_review';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE p.status <> 'verified')
    INTO total, invalid FROM video_performers vp JOIN performers p ON p.id = vp.performer_id WHERE vp.video_id = NEW.id;
  IF (NEW.no_people AND total > 0) OR (NOT NEW.no_people AND total = 0) OR invalid > 0
     OR NOT EXISTS (SELECT 1 FROM performers WHERE declared_by = owner AND is_self AND status = 'verified') THEN
    RAISE EXCEPTION 'publication_needs_verified_identity';
  END IF;
  RETURN NEW;
END $$;
