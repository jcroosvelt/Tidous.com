-- Plus de validation publication par publication : une identité vérifiée suffit, l'administration intervient sur signalement.
CREATE OR REPLACE FUNCTION videos_check_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total int; invalid int; owner uuid;
BEGIN
  IF NEW.status <> 'published' THEN RETURN NEW; END IF;
  SELECT user_id INTO owner FROM creator_accounts WHERE id = NEW.creator_id;
  SELECT count(*), count(*) FILTER (WHERE p.status <> 'verified')
    INTO total, invalid FROM video_performers vp JOIN performers p ON p.id = vp.performer_id WHERE vp.video_id = NEW.id;
  IF (NEW.no_people AND total > 0) OR (NOT NEW.no_people AND total = 0) OR invalid > 0
     OR NOT EXISTS (SELECT 1 FROM performers WHERE declared_by = owner AND is_self AND status = 'verified') THEN
    RAISE EXCEPTION 'publication_needs_verified_identity';
  END IF;
  RETURN NEW;
END $$;

UPDATE videos v SET status = 'published', published_at = now()
WHERE v.status = 'in_review'
  AND NOT EXISTS (SELECT 1 FROM video_performers vp JOIN performers p ON p.id = vp.performer_id WHERE vp.video_id = v.id AND p.status <> 'verified')
  AND EXISTS (SELECT 1 FROM performers p JOIN creator_accounts c ON c.user_id = p.declared_by WHERE c.id = v.creator_id AND p.is_self AND p.status = 'verified');
