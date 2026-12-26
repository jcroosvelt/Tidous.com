-- Plusieurs photos et vidéos publiées ensemble partagent le même identifiant de groupe.
ALTER TABLE videos ADD COLUMN group_id uuid;
CREATE INDEX videos_group_idx ON videos (group_id) WHERE group_id IS NOT NULL;
