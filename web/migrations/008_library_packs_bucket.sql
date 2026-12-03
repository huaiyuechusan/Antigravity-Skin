DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES ('theme-packs', 'theme-packs', true, 33554432, ARRAY['application/zip'])
      ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
