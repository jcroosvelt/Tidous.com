-- Versions de l'application Android, déposées par l'administration et gardées sur GitHub (Releases).
CREATE TABLE app_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  notes text NOT NULL DEFAULT '',
  -- Lus dans le fichier à la publication ; null tant que l'envoi n'est pas terminé.
  version_code integer UNIQUE,
  version_name text,
  sha256 text,
  url text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
-- Morceaux en attente : l'hébergeur limite la taille d'une demande. Effacés dès la publication.
CREATE TABLE app_release_parts (
  release_id uuid NOT NULL REFERENCES app_releases(id) ON DELETE CASCADE,
  n integer NOT NULL,
  data bytea NOT NULL,
  PRIMARY KEY (release_id, n)
);
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('follow','comment','reply','like','published','rejected','removed','new_publication','new_story','live','renewed','renewal_failed','request','quote','request_paid','request_declined','delivered','support_reply','expiring','server_error','app_update'));
