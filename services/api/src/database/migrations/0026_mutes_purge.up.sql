-- Effacement différé des fichiers d'une publication supprimée, et notifications coupées au choix.
ALTER TABLE videos ADD COLUMN purge_at timestamptz;
CREATE INDEX videos_purge_idx ON videos (purge_at) WHERE purge_at IS NOT NULL;
ALTER TABLE user_profiles ADD COLUMN muted_notifications text[] NOT NULL DEFAULT '{}';
