-- Clé de messagerie sauvegardée, chiffrée sur l'appareil avec un mot de passe que le serveur ne voit jamais.
CREATE TABLE key_backups (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  salt text NOT NULL CHECK (length(salt) = 24),
  box text NOT NULL CHECK (length(box) BETWEEN 40 AND 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Messages vocaux, chiffrés sur l'appareil ; leur clé voyage dans le message.
CREATE TABLE message_audio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  data text NOT NULL CHECK (length(data) BETWEEN 40 AND 700000),
  created_at timestamptz NOT NULL DEFAULT now()
);
