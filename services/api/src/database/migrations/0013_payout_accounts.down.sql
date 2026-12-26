ALTER TABLE creator_payouts DROP COLUMN destination;
ALTER TABLE creator_payouts DROP CONSTRAINT creator_payouts_method_check;
ALTER TABLE creator_payouts ADD CONSTRAINT creator_payouts_method_check CHECK (method IN ('moncash','natcash','bank'));
DROP TABLE creator_payout_accounts;
