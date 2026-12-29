-- Navigateurs à prévenir. Comme les téléphones, un abonnement suit la session qui l'a enregistré.
CREATE TABLE web_push_subscriptions (
  endpoint text PRIMARY KEY CHECK (char_length(endpoint) BETWEEN 20 AND 1000),
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  language text NOT NULL CHECK (language IN ('fr','en','es','pt')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX web_push_user_idx ON web_push_subscriptions (user_id);
