DELETE FROM notifications WHERE kind IN ('renewed','renewal_failed');
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live'));
ALTER TABLE orders DROP COLUMN subscription_id;
DROP TABLE subscriptions;
