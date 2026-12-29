DROP INDEX orders_to_check_idx;
ALTER TABLE orders DROP COLUMN method, DROP COLUMN payment_url, DROP COLUMN checked_at;
