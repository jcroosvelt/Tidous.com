-- Le créateur choisit le format : vidéo (lecteur 16:9) ou reel (cadre vertical).
ALTER TABLE videos ADD COLUMN is_reel boolean NOT NULL DEFAULT false;
