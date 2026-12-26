-- Le créateur fixe la durée de son appel avec son prix. La durée achetée est figée sur la commande et le droit.
ALTER TABLE creator_accounts ADD COLUMN call_minutes int CHECK (call_minutes BETWEEN 1 AND 180);
UPDATE creator_accounts SET call_minutes = 10 WHERE call_price_usd IS NOT NULL;
ALTER TABLE orders ADD COLUMN minutes int CHECK (minutes > 0);
ALTER TABLE entitlements ADD COLUMN minutes int CHECK (minutes > 0);
