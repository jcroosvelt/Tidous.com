DROP TABLE entitlements, platform_plans;
ALTER TABLE creator_accounts DROP COLUMN sub_price_htg, DROP COLUMN sub_price_usd;
ALTER TABLE videos DROP CONSTRAINT videos_price;
ALTER TABLE videos DROP COLUMN kind, DROP COLUMN access, DROP COLUMN price_htg, DROP COLUMN price_usd;
ALTER TABLE uploads DROP CONSTRAINT uploads_kind_check;
ALTER TABLE uploads ADD CONSTRAINT uploads_kind_check CHECK (kind IN ('video','identity','consent'));
