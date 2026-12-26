-- Il n'y a plus de catégories. L'âge est demandé à l'entrée de la plateforme.
ALTER TABLE videos DROP COLUMN category_id;
DROP TABLE video_categories;
