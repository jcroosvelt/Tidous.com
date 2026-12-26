-- Ventes : ce qu'un abonné a réellement payé, avec la part de Tidous au moment de la vente.
ALTER TABLE entitlements ADD COLUMN amount_usd int CHECK (amount_usd > 0);
ALTER TABLE entitlements ADD COLUMN commission_bps int CHECK (commission_bps BETWEEN 0 AND 10000);
ALTER TABLE entitlements ADD CONSTRAINT entitlements_sale CHECK ((amount_usd IS NULL) = (commission_bps IS NULL));

-- Paiements versés aux créateurs, un par période. L'argent est envoyé hors de l'application : la ligne en garde la preuve.
CREATE TABLE creator_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES creator_accounts ON DELETE RESTRICT,
  period date NOT NULL,
  sales int NOT NULL CHECK (sales > 0),
  gross_usd int NOT NULL,
  commission_usd int NOT NULL,
  net_usd int NOT NULL,
  net_htg bigint,
  method text NOT NULL CHECK (method IN ('moncash','natcash','bank')),
  reference text NOT NULL,
  paid_by uuid NOT NULL REFERENCES users ON DELETE RESTRICT,
  paid_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, period)
);
