-- Abonnements renouvelés automatiquement, au prix accepté à l'achat (ou moins si l'offre baisse).
CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('platform','creator')),
  creator_id uuid REFERENCES creator_accounts ON DELETE CASCADE,
  months int NOT NULL CHECK (months > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('USD','HTG')),
  amount_usd int NOT NULL CHECK (amount_usd > 0),
  provider text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','past_due','canceled','ended')),
  renews_at timestamptz NOT NULL,
  failures int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'creator') = (creator_id IS NOT NULL))
);
CREATE UNIQUE INDEX subscriptions_one_idx ON subscriptions (user_id, kind, creator_id) NULLS NOT DISTINCT WHERE status IN ('active','past_due');
CREATE INDEX subscriptions_due_idx ON subscriptions (renews_at) WHERE status IN ('active','past_due');
ALTER TABLE orders ADD COLUMN subscription_id uuid REFERENCES subscriptions ON DELETE SET NULL;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed'));
