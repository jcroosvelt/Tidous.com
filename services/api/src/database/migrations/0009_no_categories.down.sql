CREATE TABLE video_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  position int NOT NULL,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO video_categories (name, slug, position) VALUES ('Humour', 'humour', 4);
ALTER TABLE videos ADD COLUMN category_id uuid REFERENCES video_categories ON DELETE RESTRICT;
UPDATE videos SET category_id = (SELECT id FROM video_categories WHERE slug = 'humour');
ALTER TABLE videos ALTER COLUMN category_id SET NOT NULL;
