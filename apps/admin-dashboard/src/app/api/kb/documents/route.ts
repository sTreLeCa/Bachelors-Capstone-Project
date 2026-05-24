import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STORAGE_BUCKET = 'kb_documents';

interface TenantUserRow {
  tenant_id: string;
}

interface KbDocumentInserted {
  id: string;
  title: string;
  storage_path: string;
  metadata: { tags: string; status: string };
}

export async function POST(request: Request): Promise<Response> {
  // 1. Authenticate.
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // 2. Resolve tenant via service client (bypasses RLS; tenant_id is the only guardrail).
  const service = createServiceClient();
  const { data: tenantUserRaw, error: tuError } = await service
    .from('tenant_users')
    .select('tenant_id')
    .eq('user_id', user.id)
    .single();

  const tenantUser = tenantUserRaw as TenantUserRow | null;
  if (tuError || !tenantUser) {
    return NextResponse.json(
      { error: 'Tenant membership not found for current user' },
      { status: 401 },
    );
  }
  const tenantId = tenantUser.tenant_id;

  // 3. Parse multipart form data.
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid multipart form data' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: '`file` is required' }, { status: 400 });
  }

  const tags = (formData.get('tags') ?? '').toString();

  // 4. Upload to Supabase Storage.
  const storagePath = `${tenantId}/${Date.now()}-${file.name}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await service.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadError.message}` },
      { status: 500 },
    );
  }

  // 5. Insert the document row. `tags` and `status` ride inside the metadata
  //    JSONB blob so we don't depend on columns that aren't in the schema.
  const { data: docRaw, error: insertError } = await service
    .from('kb_documents')
    .insert({
      tenant_id: tenantId,
      title: file.name,
      storage_path: storagePath,
      metadata: { tags, status: 'processing' },
    })
    .select('*')
    .single();

  if (insertError || !docRaw) {
    // Roll back the storage upload so we don't leak orphaned blobs.
    await service.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return NextResponse.json(
      { error: insertError?.message ?? 'Failed to create document row' },
      { status: 500 },
    );
  }

  const document = docRaw as unknown as KbDocumentInserted;

  // 6. Enqueue the background ingestion job.
  // @ts-expect-error - scheduled_jobs uses `handler`/`entity_id`; pending migration (current schema has `job_type`/`payload`)
  await service.from('scheduled_jobs').insert({
    tenant_id: tenantId,
    handler: 'ingest_document',
    entity_id: document.id,
    status: 'pending',
    due_at: new Date().toISOString(),
  });

  return NextResponse.json(document, { status: 201 });
}
