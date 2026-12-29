-- Rappel avant la fin d'un abonnement qui ne se renouvelle pas tout seul ; alerte à l'administration sur erreur du serveur.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed','request','quote','request_paid','request_declined','delivered','support_reply','expiring','server_error'));
