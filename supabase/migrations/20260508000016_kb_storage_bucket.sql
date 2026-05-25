-- Migration 015: Create kb-documents storage bucket and RLS policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kb-documents',
  'kb-documents',
  false,
  10485760, -- 10MB limit
  ARRAY['application/pdf', 'text/plain']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- Set up RLS for storage.objects in this bucket
-- Allow authenticated users to upload files
CREATE POLICY "Allow authenticated uploads to kb-documents"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'kb-documents');

-- Allow authenticated users to read files
CREATE POLICY "Allow authenticated reads from kb-documents"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'kb-documents');

-- Allow authenticated users to delete their files
CREATE POLICY "Allow authenticated deletes from kb-documents"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'kb-documents');

-- Also allow service role to manage everything (Supabase usually grants this by default, but it's good to be explicit if needed)
