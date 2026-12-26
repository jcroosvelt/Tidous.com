-- Contenus gratuits, réservés aux abonnés ou à l'unité ; abonnements plateforme ; photos.
-- Montants en unités mineures (centimes), une valeur par devise.
ALTER TABLE uploads DROP CONSTRAINT uploads_kind_check;
ALTER TABLE uploads ADD CONSTRAINT uploads_kind_check CHECK (kind IN ('video','photo','identity','consent'));

ALTER TABLE videos ADD COLUMN kind text NOT NULL DEFAULT 'video' CHECK (kind IN ('video','photo'));
ALTER TABLE videos ADD COLUMN access text NOT NULL DEFAULT 'free' CHECK (access IN ('free','subscribers','paid'));
ALTER TABLE videos ADD COLUMN price_htg bigint CHECK (price_htg > 0);
ALTER TABLE videos ADD COLUMN price_usd bigint CHECK (price_usd > 0);
ALTER TABLE videos ADD CONSTRAINT videos_price CHECK ((access = 'paid') = (price_htg IS NOT NULL AND price_usd IS NOT NULL));

ALTER TABLE creator_accounts ADD COLUMN sub_price_htg bigint CHECK (sub_price_htg > 0);
ALTER TABLE creator_accounts ADD COLUMN sub_price_usd bigint CHECK (sub_price_usd > 0);

CREATE TABLE platform_plans (
  code text PRIMARY KEY CHECK (code IN ('monthly','annual')),
  months int NOT NULL,
  price_htg bigint CHECK (price_htg > 0),
  price_usd bigint CHECK (price_usd > 0)
);
INSERT INTO platform_plans (code, months) VALUES ('monthly', 1), ('annual', 12);

-- Droits d'accès. Ils viendront des paiements confirmés ; en attendant, seul un administrateur en accorde.
CREATE TABLE entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('platform','creator','post')),
  creator_id uuid REFERENCES creator_accounts ON DELETE RESTRICT,
  video_id uuid REFERENCES videos ON DELETE CASCADE,
  ends_at timestamptz,
  source text NOT NULL CHECK (source IN ('admin','payment')),
  granted_by uuid REFERENCES users ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'creator') = (creator_id IS NOT NULL)),
  CHECK ((kind = 'post') = (video_id IS NOT NULL)),
  CHECK (kind = 'post' OR ends_at IS NOT NULL)
);
CREATE INDEX entitlements_user_idx ON entitlements (user_id, kind);
