import { createServiceClient } from '@repo/db';
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { ScheduledJob } from './sync-calendar-event';

// pdf-parse ships as CommonJS; use require to avoid ESM/CJS interop issues.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse') as (buffer: Buffer) => Promise<{ text: string }>;

const VALID_TAGS = ['APPROVED_PRICING', 'POLICY', 'DO_NOT_SAY', 'INQUIRY_ONLY'] as const;
type DocTag = (typeof VALID_TAGS)[number];

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 50;

interface KbDocRow {
  id: string;
  tenant_id: string;
  storage_path: string;
  metadata: Record<string, unknown>;
}

interface ChunkRow {
  tenant_id: string;
  document_id: string;
  chunk_index: number;
  chunk_text: string;
  embedding: string;
  metadata: { tags: DocTag[]; position: number };
}

export async function ingestDocument(job: ScheduledJob): Promise<void> {
  const db = createServiceClient();
  const { entity_id: docId, tenant_id: tenantId } = job;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rawDoc, error: docError } = await (db as any)
    .from('kb_documents')
    .select('id, tenant_id, storage_path, metadata')
    .eq('id', docId)
    .eq('tenant_id', tenantId)
    .single();

  const doc = rawDoc as KbDocRow | null;

  if (docError || !doc) {
    console.error(
      JSON.stringify({ event: 'ingest_doc_not_found', doc_id: docId, tenant_id: tenantId }),
    );
    return;
  }

  const { data: fileBlob, error: storageError } = await db.storage
    .from('kb-documents')
    .download(doc.storage_path);

  if (storageError || !fileBlob) {
    console.error(
      JSON.stringify({
        event: 'ingest_storage_error',
        doc_id: docId,
        tenant_id: tenantId,
        error: storageError?.message,
      }),
    );
    await setStatus(db, docId, tenantId, 'error');
    return;
  }

  const buffer = Buffer.from(await fileBlob.arrayBuffer());
  const text = doc.storage_path.toLowerCase().endsWith('.pdf')
    ? (await pdfParse(buffer)).text
    : buffer.toString('utf-8');

  if (!text.trim()) {
    await setStatus(db, docId, tenantId, 'indexed');
    return;
  }

  const chunks = splitIntoChunks(text, CHUNK_SIZE, CHUNK_OVERLAP);

  const rawTags = doc.metadata?.tags;
  const tags: DocTag[] = Array.isArray(rawTags)
    ? rawTags.filter((t): t is DocTag => (VALID_TAGS as readonly string[]).includes(t as string))
    : [];

  const genai = new GoogleGenerativeAI(process.env['GEMINI_API_KEY']!);
  const embeddingModel = genai.getGenerativeModel({ model: 'gemini-embedding-2' });

  const chunkRows: ChunkRow[] = [];
  for (let position = 0; position < chunks.length; position++) {
    const chunkText = chunks[position]!;
    const result = await embeddingModel.embedContent(chunkText);
    chunkRows.push({
      tenant_id: tenantId,
      document_id: docId,
      chunk_index: position,
      chunk_text: chunkText,
      // pgvector literal format: '[v1,v2,...,v768]'
      embedding: `[${result.embedding.values.slice(0, 768).join(',')}]`,
      metadata: { tags, position },
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: insertError } = await (db as any).from('kb_chunks').insert(chunkRows);

  if (insertError) {
    console.error(
      JSON.stringify({
        event: 'ingest_chunks_insert_error',
        doc_id: docId,
        tenant_id: tenantId,
        error: (insertError as { message: string }).message,
      }),
    );
    await setStatus(db, docId, tenantId, 'error');
    return;
  }

  await setStatus(db, docId, tenantId, 'indexed');
  console.log(
    JSON.stringify({
      event: 'ingest_complete',
      doc_id: docId,
      tenant_id: tenantId,
      chunks: chunkRows.length,
    }),
  );
}

// Exported for unit tests.
export function splitIntoChunks(text: string, chunkSize = 500, overlap = 50): string[] {
  const step = chunkSize - overlap;
  const chunks: string[] = [];
  for (let start = 0; start < text.length; start += step) {
    const chunk = text.slice(start, start + chunkSize);
    if (chunk.trim().length > 0) chunks.push(chunk);
    if (start + chunkSize >= text.length) break;
  }
  return chunks;
}

async function setStatus(
  db: ReturnType<typeof createServiceClient>,
  docId: string,
  tenantId: string,
  status: string,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db as any)
    .from('kb_documents')
    .update({ status })
    .eq('id', docId)
    .eq('tenant_id', tenantId);
}
