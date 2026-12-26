-- Commandes privées : un client demande des vidéos ou photos, le créateur propose un prix, puis livre à lui seul.
ALTER TABLE creator_accounts ADD COLUMN accepts_requests boolean NOT NULL DEFAULT false;

CREATE TABLE custom_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES creator_accounts ON DELETE CASCADE,
  details text NOT NULL CHECK (length(details) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','quoted','declined','canceled','paid','delivered','refunded')),
  price_usd int CHECK (price_usd > 0),
  price_htg int CHECK (price_htg > 0),
  due_days int CHECK (due_days BETWEEN 1 AND 90),
  paid_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX custom_requests_client_idx ON custom_requests (client_user_id, created_at DESC);
CREATE INDEX custom_requests_creator_idx ON custom_requests (creator_id, created_at DESC);

-- Les médias livrés passent par la publication ordinaire (mêmes vérifications d'identité), toujours en privé.
ALTER TABLE videos ADD COLUMN request_id uuid REFERENCES custom_requests ON DELETE RESTRICT;
ALTER TABLE videos ADD CONSTRAINT videos_request_private CHECK (request_id IS NULL OR visibility = 'private');

ALTER TABLE orders DROP CONSTRAINT orders_kind_check;
ALTER TABLE orders ADD CONSTRAINT orders_kind_check CHECK (kind IN ('platform','creator','post','call','custom'));
ALTER TABLE orders ADD COLUMN request_id uuid REFERENCES custom_requests ON DELETE SET NULL;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed','request','quote','request_paid','request_declined','delivered'));
