-- Où chaque créateur veut recevoir ses revenus. Jamais de numéro de carte bancaire.
-- `detail` : la banque (virement), la ville et le pays (Western Union) ou le nom du service (autre).
CREATE TABLE creator_payout_accounts (
  creator_id uuid PRIMARY KEY REFERENCES creator_accounts ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('moncash','natcash','bank','western_union','other')),
  holder_name text NOT NULL,
  account_number text NOT NULL,
  detail text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((method IN ('moncash','natcash')) = (detail IS NULL))
);

ALTER TABLE creator_payouts DROP CONSTRAINT creator_payouts_method_check;
ALTER TABLE creator_payouts ADD CONSTRAINT creator_payouts_method_check CHECK (method IN ('moncash','natcash','bank','western_union','other'));
-- Le compte crédité, tel qu'il était le jour du paiement.
ALTER TABLE creator_payouts ADD COLUMN destination text NOT NULL DEFAULT '';
