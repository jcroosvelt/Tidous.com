DROP TRIGGER audit_kept ON audit_logs;
DROP TRIGGER payouts_kept ON creator_payouts;
DROP TRIGGER transactions_kept ON payment_transactions;
DROP TRIGGER orders_kept ON orders;
DROP FUNCTION audit_is_kept();
DROP FUNCTION money_is_kept();
ALTER TABLE sessions DROP COLUMN confirmed_at;
