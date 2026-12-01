CREATE TABLE auth_user (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false,
  image text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_session (
  id text PRIMARY KEY, expires_at timestamptz NOT NULL, token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  ip_address text, user_agent text, user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE
);
CREATE INDEX auth_session_user_idx ON auth_session(user_id);
CREATE TABLE auth_account (
  id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  access_token text, refresh_token text, id_token text, access_token_expires_at timestamptz, refresh_token_expires_at timestamptz,
  scope text, password text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX auth_account_user_idx ON auth_account(user_id);
CREATE TABLE auth_verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_verification_identifier_idx ON auth_verification(identifier);
CREATE TABLE skin_theme (
  id text PRIMARY KEY, owner_id text NOT NULL REFERENCES auth_user(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX skin_theme_owner_idx ON skin_theme(owner_id);
CREATE TYPE skin_version_status AS ENUM ('pending', 'approved', 'rejected', 'withdrawn');
CREATE TABLE skin_version (
  id uuid PRIMARY KEY, theme_id text NOT NULL REFERENCES skin_theme(id), number integer NOT NULL CHECK (number > 0),
  status skin_version_status NOT NULL DEFAULT 'pending', name text NOT NULL, author text NOT NULL,
  description text NOT NULL, source text NOT NULL, license text NOT NULL, appearance text NOT NULL,
  accent text NOT NULL, sha256 text NOT NULL, bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  asset_url text, reason text, downloads integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
  UNIQUE (theme_id, number)
);
CREATE INDEX skin_version_status_idx ON skin_version(status);
CREATE TABLE skin_review_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version_id uuid NOT NULL REFERENCES skin_version(id),
  reviewer_id text NOT NULL REFERENCES auth_user(id), status skin_version_status NOT NULL,
  reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX skin_review_version_idx ON skin_review_log(version_id);
ALTER TABLE auth_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE skin_theme ENABLE ROW LEVEL SECURITY;
ALTER TABLE skin_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE skin_review_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES ('theme-submissions', 'theme-submissions', false, 4194304, ARRAY['application/zip'])
      ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 4194304, allowed_mime_types = ARRAY['application/zip'];
  END IF;
END $$;
