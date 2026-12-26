-- Commandes, transactions, confirmations des fournisseurs et registre des revenus des créateurs.
-- Montants en unités mineures. `amount_usd` est la valeur de référence, en centimes de dollar.
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_user_id uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('platform','creator','post','call')),
  creator_id uuid REFERENCES creator_accounts ON DELETE RESTRICT,
  video_id uuid REFERENCES videos ON DELETE SET NULL,
  months int CHECK (months > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('USD','HTG')),
  amount_usd int NOT NULL CHECK (amount_usd > 0),
  commission_bps int CHECK (commission_bps BETWEEN 0 AND 10000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','canceled','refunded','disputed')),
  provider text NOT NULL,
  idempotency_key text NOT NULL,
  entitlement_id uuid REFERENCES entitlements ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  refunded_at timestamptz,
  UNIQUE (buyer_user_id, idempotency_key),
  CHECK ((kind = 'platform') = (creator_id IS NULL)),
  CHECK ((creator_id IS NULL) = (commission_bps IS NULL))
);
CREATE INDEX orders_date_idx ON orders (created_at DESC);

CREATE TABLE payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_transaction_id text NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  status text NOT NULL CHECK (status IN ('succeeded','failed','refunded','disputed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_transaction_id)
);

CREATE TABLE payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  signature_valid boolean NOT NULL,
  processing_status text NOT NULL DEFAULT 'processed' CHECK (processing_status IN ('processed','ignored','error','rejected')),
  error_message text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);

-- Registre : on n'y modifie ni n'efface rien ; une correction est une écriture de sens contraire.
CREATE TABLE creator_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_accounts ON DELETE RESTRICT,
  order_id uuid REFERENCES orders ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('sale','commission','refund','commission_refund')),
  amount_usd int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_ledger_idx ON creator_ledger_entries (creator_id, created_at);
CREATE UNIQUE INDEX creator_ledger_once_idx ON creator_ledger_entries (order_id, entry_type);
CREATE FUNCTION ledger_is_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Le registre ne se modifie pas'; END $$;
CREATE TRIGGER creator_ledger_immutable BEFORE UPDATE OR DELETE ON creator_ledger_entries FOR EACH ROW EXECUTE FUNCTION ledger_is_immutable();

-- Les ventes déjà notées par un administrateur entrent au registre à leur date.
INSERT INTO creator_ledger_entries (creator_id, entry_type, amount_usd, created_at)
SELECT coalesce(e.creator_id, v.creator_id), t.entry_type,
       CASE t.entry_type WHEN 'sale' THEN e.amount_usd ELSE -round(e.amount_usd * e.commission_bps / 10000.0)::int END, e.created_at
FROM entitlements e LEFT JOIN videos v ON v.id = e.video_id CROSS JOIN (VALUES ('sale'), ('commission')) t(entry_type)
WHERE e.amount_usd IS NOT NULL;
