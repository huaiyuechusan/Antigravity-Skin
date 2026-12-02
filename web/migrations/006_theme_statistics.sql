CREATE TABLE skin_library_download (
  theme_id text PRIMARY KEY,
  downloads integer NOT NULL DEFAULT 0 CHECK (downloads >= 0)
);

CREATE TABLE skin_theme_favorite (
  theme_id text NOT NULL,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  PRIMARY KEY (theme_id, user_id)
);
CREATE INDEX skin_theme_favorite_user_idx ON skin_theme_favorite(user_id);

ALTER TABLE skin_library_download ENABLE ROW LEVEL SECURITY;
ALTER TABLE skin_theme_favorite ENABLE ROW LEVEL SECURITY;
