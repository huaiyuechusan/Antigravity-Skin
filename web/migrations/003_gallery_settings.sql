CREATE TABLE skin_gallery_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  hidden_theme_ids text[] NOT NULL DEFAULT '{}',
  featured_theme_id text,
  CHECK (featured_theme_id IS NULL OR NOT (featured_theme_id = ANY (hidden_theme_ids)))
);
ALTER TABLE skin_gallery_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO skin_gallery_settings DEFAULT VALUES;
