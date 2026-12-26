-- Signalement d'un message. Le serveur ne peut pas le lire : la personne qui signale joint elle-même le texte.
CREATE TABLE message_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('minor','harassment','violence','spam','other')),
  excerpt text NOT NULL CHECK (length(excerpt) <= 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  handled_by uuid REFERENCES users ON DELETE RESTRICT,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, reporter_user_id)
);

-- Temps réel : la base annonce ce qui a changé, sans contenu. Chaque serveur prévient ses appareils connectés.
CREATE FUNCTION announce_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('tidous_events', json_build_object('user', u, 'type', 'message', 'conversation', c.id)::text)
  FROM conversations c, LATERAL (VALUES (c.user_a), (c.user_b)) AS v(u) WHERE c.id = NEW.conversation_id;
  RETURN NULL;
END $$;
CREATE TRIGGER messages_announce AFTER INSERT OR UPDATE OF read_at ON messages FOR EACH ROW EXECUTE FUNCTION announce_message();

CREATE FUNCTION announce_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('tidous_events', json_build_object('user', NEW.user_id, 'type', 'notification')::text);
  RETURN NULL;
END $$;
CREATE TRIGGER notifications_announce AFTER INSERT OR UPDATE OF created_at ON notifications FOR EACH ROW EXECUTE FUNCTION announce_notification();
