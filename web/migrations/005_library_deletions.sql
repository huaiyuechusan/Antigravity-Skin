CREATE TABLE skin_library_deletion (
  theme_id text PRIMARY KEY,
  version_id text NOT NULL UNIQUE,
  image text NOT NULL,
  completed boolean NOT NULL DEFAULT false
);
ALTER TABLE skin_library_deletion ENABLE ROW LEVEL SECURITY;
