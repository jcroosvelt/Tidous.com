DELETE FROM notifications WHERE kind = 'app_update';
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed','request','quote','request_paid','request_declined','delivered','support_reply','expiring','server_error'));
DROP TABLE app_release_parts;
DROP TABLE app_releases;
