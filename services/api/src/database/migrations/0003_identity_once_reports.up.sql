-- La pièce d'identité suffit (plus de consentement signé). Le créateur fait vérifier la sienne une seule fois.
ALTER TABLE performers ADD COLUMN is_self boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX performers_self_idx ON performers (declared_by) WHERE is_self AND status <> 'rejected';
ALTER TABLE media_assets ADD COLUMN preview_key text;

DROP TRIGGER consents_withdraw ON performer_consents;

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

CREATE TABLE video_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  reporter_user_id uuid REFERENCES users ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('minor','no_consent','violence','spam','copyright','other')),
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  handled_by uuid REFERENCES users ON DELETE RESTRICT,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX video_reports_open_idx ON video_reports (created_at) WHERE status = 'open';
CREATE UNIQUE INDEX video_reports_once_idx ON video_reports (video_id, reporter_user_id) WHERE status = 'open' AND reporter_user_id IS NOT NULL;
