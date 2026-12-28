-- Connexion avec Google. Un compte créé ainsi n'a pas encore de mot de passe (password_set = false).
ALTER TABLE users ADD COLUMN password_set boolean NOT NULL DEFAULT true;
CREATE TABLE user_identities (
  provider text NOT NULL CHECK (provider IN ('google')),
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);
