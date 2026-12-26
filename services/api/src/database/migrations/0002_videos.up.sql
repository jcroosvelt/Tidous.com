CREATE TABLE uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('video','identity','consent')),
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  storage_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','used')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE creator_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE video_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  position int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO video_categories (name, slug, position) VALUES
  ('Musique','musique',1), ('Sport','sport',2), ('Cinéma','cinema',3), ('Humour','humour',4), ('Adulte','adulte',5);

CREATE TABLE media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
  upload_id uuid NOT NULL UNIQUE REFERENCES uploads ON DELETE RESTRICT,
  playback_key text,
  thumbnail_key text,
  duration_ms bigint,
  width int,
  height int,
  processing_status text NOT NULL DEFAULT 'processing' CHECK (processing_status IN ('processing','ready','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_accounts ON DELETE RESTRICT,
  media_asset_id uuid NOT NULL UNIQUE REFERENCES media_assets ON DELETE RESTRICT,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category_id uuid NOT NULL REFERENCES video_categories ON DELETE RESTRICT,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private')),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','failed','in_review','published','rejected','removed')),
  no_people boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES users ON DELETE RESTRICT,
  reviewed_at timestamptz,
  rejection_reason text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX videos_feed_idx ON videos (published_at DESC) WHERE status = 'published' AND visibility = 'public' AND deleted_at IS NULL;
CREATE INDEX videos_creator_idx ON videos (creator_id, created_at DESC);
CREATE INDEX videos_review_idx ON videos (created_at) WHERE status = 'in_review';

CREATE TABLE video_performers (
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  performer_id uuid NOT NULL REFERENCES performers ON DELETE RESTRICT,
  PRIMARY KEY (video_id, performer_id)
);
CREATE INDEX video_performers_performer_idx ON video_performers (performer_id);

-- Une vidéo n'est publiée qu'après contrôle par un tiers, avec des personnes filmées vérifiées et consentantes.
CREATE FUNCTION videos_check_publication() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER videos_publication BEFORE INSERT OR UPDATE ON videos FOR EACH ROW EXECUTE FUNCTION videos_check_publication();

CREATE FUNCTION video_performers_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM videos WHERE id = COALESCE(NEW.video_id, OLD.video_id) AND status = 'published') THEN
    RAISE EXCEPTION 'published_video_performers_locked';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER video_performers_lock BEFORE INSERT OR UPDATE OR DELETE ON video_performers FOR EACH ROW EXECUTE FUNCTION video_performers_locked();

-- Consentement retiré ou vérification annulée : les vidéos concernées sortent aussitôt de la diffusion.
CREATE FUNCTION withdraw_videos() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid uuid;
BEGIN
  IF TG_TABLE_NAME = 'performers' THEN
    IF NEW.status = 'verified' THEN RETURN NEW; END IF;
    pid := NEW.id;
  ELSE
    IF NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
    pid := NEW.performer_id;
    IF EXISTS (SELECT 1 FROM performer_consents WHERE performer_id = pid AND revoked_at IS NULL) THEN RETURN NEW; END IF;
  END IF;
  UPDATE videos SET status = 'removed' WHERE status IN ('published','in_review')
    AND id IN (SELECT video_id FROM video_performers WHERE performer_id = pid);
  RETURN NEW;
END $$;
CREATE TRIGGER performers_withdraw AFTER UPDATE OF status ON performers FOR EACH ROW EXECUTE FUNCTION withdraw_videos();
CREATE TRIGGER consents_withdraw AFTER UPDATE OF revoked_at ON performer_consents FOR EACH ROW EXECUTE FUNCTION withdraw_videos();
