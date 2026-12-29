-- Paiement sur la page du fournisseur : le moyen choisi, l'adresse de la page et la dernière vérification.
ALTER TABLE orders
  ADD COLUMN method text CHECK (method IN ('moncash','natcash','card')),
  ADD COLUMN payment_url text,
  ADD COLUMN checked_at timestamptz;
CREATE INDEX orders_to_check_idx ON orders (created_at) WHERE status = 'pending' AND method IS NOT NULL;
