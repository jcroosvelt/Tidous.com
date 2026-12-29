-- Téléphones à prévenir. Un jeton suit la session qui l'a enregistré : déconnectée ou révoquée, plus rien ne part.
CREATE TABLE push_tokens (
  token text PRIMARY KEY CHECK (char_length(token) BETWEEN 20 AND 512),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('fr','en','es','pt')),
  -- Icône discrète sur le téléphone : la notification ne nomme personne.
  discreet boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON push_tokens (user_id);

ALTER TABLE notifications ADD COLUMN pushed_at timestamptz;
CREATE INDEX notifications_recent_idx ON notifications (created_at);
