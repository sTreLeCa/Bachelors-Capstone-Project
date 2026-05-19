import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

const VALID_TAGS = ['APPROVED_PRICING', 'POLICY', 'DO_NOT_SAY', 'INQUIRY_ONLY'] as const;

const MetadataSchema = z.object({
  title: z.string().min(1).max(500),
  tags: z.array(z.enum(VALID_TAGS)).default([]),
});

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid multipart form data' }, { status: 400 });
  }

  const file = formData.get('file') as File | null;
  if (!file || file.size === 0) {
    return NextResponse.json({ error: 'file is required' }, { status: 400 });
  }

  const rawTags = formData.get('tags') as string | null;
  const parsed = MetadataSchema.safeParse({
    title: formData.get('title'),
    tags: rawTags ? JSON.parse(rawTags) : [],
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { title, tags } = parsed.data;

  const db = createServiceClient();
  // Use a pre-generated ID so the storage path and DB row share the same UUID.
  const docId = crypto.randomUUID();
  const storagePath = `${ctx.tenantId}/${docId}/${file.name}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: storageError } = await db.storage
    .from('kb-documents')
    .upload(storagePath, buffer, { contentType: file.type || 'application/octet-stream' });

  if (storageError) {
    return NextResponse.json({ error: storageError.message }, { status: 500 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: doc, error: docError } = await (db as any)
    .from('kb_documents')
    .insert({
      id: docId,
      tenant_id: ctx.tenantId,
      title,
      storage_path: storagePath,
      metadata: { tags },
      status: 'processing',
    })
    .select('id')
    .single();

  if (docError || !doc) {
    await db.storage.from('kb-documents').remove([storagePath]);
    return NextResponse.json(
      { error: (docError as { message: string } | null)?.message ?? 'Insert failed' },
      { status: 500 },
    );
  }

  // Fire-and-forget — job runner polls scheduled_jobs for handler='ingest_document'.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db as any).from('scheduled_jobs').insert({
    tenant_id: ctx.tenantId,
    handler: 'ingest_document',
    entity_id: docId,
    status: 'pending',
    due_at: new Date().toISOString(),
  });

  return NextResponse.json({ id: docId, status: 'processing' }, { status: 201 });
}
