DROP TABLE creator_payouts;
ALTER TABLE entitlements DROP CONSTRAINT entitlements_sale;
ALTER TABLE entitlements DROP COLUMN amount_usd, DROP COLUMN commission_bps;
