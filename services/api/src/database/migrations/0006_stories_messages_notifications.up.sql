-- Catégories retirées à la demande du propriétaire (désactivées, les publications existantes les gardent).
UPDATE video_categories SET active = false WHERE slug IN ('musique','sport','cinema');

-- Une story est une publication ordinaire (mêmes vérifications, même logo) visible 24 h après validation.
ALTER TABLE videos ADD COLUMN is_story boolean NOT NULL DEFAULT false;

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_a < user_b),
  UNIQUE (user_a, user_b)
);
CREATE INDEX conversations_b_idx ON conversations (user_b);

-- Messagerie chiffrée de bout en bout : un appareil = une clé. Le serveur n'a que les clés publiques.
CREATE TABLE device_keys (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  device_id uuid NOT NULL,
  public_key text NOT NULL CHECK (length(public_key) = 44),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, device_id)
);

-- body : enveloppe chiffrée (JSON), illisible pour le serveur.
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 12000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz
);
CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at DESC);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story')),
  actor_id uuid REFERENCES users ON DELETE CASCADE,
  video_id uuid REFERENCES videos ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
-- Suivre, aimer puis recommencer ne notifie qu'une fois ; chaque commentaire notifie.
CREATE UNIQUE INDEX notifications_once ON notifications (user_id, kind, actor_id, video_id) NULLS NOT DISTINCT WHERE kind NOT IN ('comment','reply');

CREATE FUNCTION notify_follow() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, actor_id) VALUES (NEW.creator_user_id, 'follow', NEW.follower_user_id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER follows_notify AFTER INSERT ON follows FOR EACH ROW EXECUTE FUNCTION notify_follow();

-- Commentaire ou « j'aime » : prévient l'auteur de la publication, jamais lui-même.
CREATE FUNCTION notify_on_video() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, actor_id, video_id)
  SELECT c.user_id, TG_ARGV[0], NEW.user_id, v.id FROM videos v JOIN creator_accounts c ON c.id = v.creator_id
  WHERE v.id = NEW.video_id AND c.user_id <> NEW.user_id
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER comments_notify AFTER INSERT ON video_comments FOR EACH ROW EXECUTE FUNCTION notify_on_video('comment');
CREATE TRIGGER likes_notify AFTER INSERT OR UPDATE ON video_reactions FOR EACH ROW WHEN (NEW.value = 1) EXECUTE FUNCTION notify_on_video('like');

CREATE FUNCTION notify_video_status() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner uuid;
BEGIN
  SELECT user_id INTO owner FROM creator_accounts WHERE id = NEW.creator_id;
  IF NEW.status IN ('published','rejected','removed') THEN
    INSERT INTO notifications (user_id, kind, video_id) VALUES (owner, NEW.status, NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  IF NEW.status = 'published' AND NEW.visibility = 'public' THEN
    INSERT INTO notifications (user_id, kind, actor_id, video_id)
    SELECT f.follower_user_id, CASE WHEN NEW.is_story THEN 'new_story' ELSE 'new_publication' END, owner, NEW.id
    FROM follows f WHERE f.creator_user_id = owner
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER videos_notify AFTER UPDATE OF status ON videos FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION notify_video_status();

-- Options des commentaires : réponses, modification, « j'aime », signalement, fermeture par l'auteur.
ALTER TABLE videos ADD COLUMN comments_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE video_comments ADD COLUMN parent_id uuid REFERENCES video_comments ON DELETE CASCADE;
ALTER TABLE video_comments ADD COLUMN edited_at timestamptz;

CREATE TABLE comment_likes (
  comment_id uuid NOT NULL REFERENCES video_comments ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES video_comments ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('minor','harassment','violence','spam','other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  handled_by uuid REFERENCES users ON DELETE RESTRICT,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, reporter_user_id)
);

-- Publications enregistrées pour plus tard.
CREATE TABLE saved_videos (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES videos ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);

-- Une réponse prévient l'auteur du commentaire d'origine.
CREATE FUNCTION notify_reply() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications (user_id, kind, actor_id, video_id)
  SELECT user_id, 'reply', NEW.user_id, NEW.video_id FROM video_comments WHERE id = NEW.parent_id AND user_id <> NEW.user_id;
  RETURN NULL;
END $$;
CREATE TRIGGER replies_notify AFTER INSERT ON video_comments FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL) EXECUTE FUNCTION notify_reply();

-- Part de Tidous sur les revenus des créateurs, en points de base (2000 = 20 %). Fixée par un administrateur.
CREATE TABLE platform_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  commission_bps int CHECK (commission_bps BETWEEN 0 AND 10000)
);
INSERT INTO platform_settings (id) VALUES (true);

-- Taux de change (gourdes pour 1 dollar US) fixé par un administrateur. Un prix en gourdes laissé vide suit ce taux.
ALTER TABLE platform_settings ADD COLUMN htg_per_usd numeric(10,4) CHECK (htg_per_usd > 0);
ALTER TABLE videos DROP CONSTRAINT videos_price;
ALTER TABLE videos ADD CONSTRAINT videos_price CHECK ((access = 'paid') = (price_usd IS NOT NULL) AND (price_htg IS NULL OR access = 'paid'));
