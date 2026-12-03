CREATE TABLE skin_gallery_theme_edit (
  theme_id text PRIMARY KEY,
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object'),
  artwork_id uuid
);

ALTER TABLE skin_gallery_theme_edit ENABLE ROW LEVEL SECURITY;
