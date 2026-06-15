import { createServiceClient } from '@repo/db';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { type ScheduledJob } from './sync-calendar-event';

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 50;
const EMBEDDING_MODEL = 'gemini-embedding-001';
const STORAGE_BUCKET = 'kb_documents';
const VALID_TAGS = new Set(['APPROVED_PRICING', 'POLICY', 'DO_NOT_SAY', 'INQUIRY_ONLY']);

interface KbDocumentMetadata {
  tags?: string[] | string | null;
  status?: string;
  [key: string]: unknown;
}

interface KbDocumentRow {
  id: string;
  storage_path: string;
  metadata: KbDocumentMetadata | null;
}

interface KbChunkInsert {
  tenant_id: string;
  document_id: string;
  chunk_text: string;
  chunk_index: number;
  metadata: { tags: string[] };
  embedding: string;
}

/**
 * Split free-form text into overlapping fixed-width chunks.
 * Whitespace is collapsed to single spaces before chunking so positional offsets
 * are stable across PDF / plain-text inputs.
 */
function chunkText(text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  if (size <= overlap) {
    throw new Error('chunkText: size must be greater than overlap');
  }
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return [];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(start + size, cleaned.length);
    chunks.push(cleaned.slice(start, end));
    if (end === cleaned.length) break;
    start = end - overlap;
  }
  return chunks;
}

/**
 * Extract plain text from the downloaded document. Routes to pdf-parse for
 * `.pdf` URLs and falls back to a UTF-8 decode for everything else.
 */
async function extractText(buffer: Buffer, sourcePath: string): Promise<string> {
  if (sourcePath.toLowerCase().endsWith('.pdf')) {
    // Dynamic import keeps pdf-parse (and its pdfjs-dist dependency) out of the
    // initial bundle when no PDFs are being processed.
    const mod = await import('pdf-parse');
    const parser = new mod.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }
  return buffer.toString('utf-8');
}

async function patchDocumentMetadata(
  supabase: ReturnType<typeof createServiceClient>,
  documentId: string,
  tenantId: string,
  baseMetadata: KbDocumentMetadata | null,
  patch: Partial<KbDocumentMetadata>,
): Promise<void> {
  const merged: KbDocumentMetadata = { ...(baseMetadata ?? {}), ...patch };
  await supabase
    .from('kb_documents')
    .update({ metadata: merged })
    .eq('id', documentId)
    .eq('tenant_id', tenantId);
}

export async function ingestDocument(job: ScheduledJob): Promise<void> {
  const supabase = createServiceClient();
  const documentId = job.payload['document_id'] as string | undefined;

  if (!documentId) {
    throw new Error(`Missing document_id in payload for job ${job.id}`);
  }

  let documentMetadata: KbDocumentMetadata | null = null;

  try {
    // 1. Fetch the document row (scoped to tenant — service client bypasses RLS).
    const { data: docRaw, error: docError } = await supabase
      .from('kb_documents')
      .select('id, storage_path, metadata')
      .eq('id', documentId)
      .eq('tenant_id', job.tenant_id)
      .single();

    if (docError || !docRaw) {
      console.warn(`[ingestDocument] Document ${documentId} not found for tenant ${job.tenant_id}`);
      return;
    }

    const document = docRaw as unknown as KbDocumentRow;
    documentMetadata = document.metadata;
    const rawTags = document.metadata?.tags;
    const docTags: string[] = Array.isArray(rawTags)
      ? rawTags.filter((t) => VALID_TAGS.has(t as string))
      : [];

    // 2. Download the file from Supabase Storage.
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(document.storage_path);

    if (downloadError || !fileBlob) {
      throw new Error(
        `Failed to download ${document.storage_path}: ${downloadError?.message ?? 'unknown error'}`,
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 3. Extract text (PDF or plain text).
    const text = await extractText(buffer, document.storage_path);
    if (!text || text.trim().length === 0) {
      throw new Error('Document contains no extractable text');
    }

    // 4. Chunk the text with overlap.
    const chunks = chunkText(text);
    if (chunks.length === 0) {
      throw new Error('Document produced no chunks');
    }

    // 5. Embed every chunk with Gemini's gemini-embedding-001 model.
    const apiKey = process.env['GEMINI_API_KEY'];
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }
    const genai = new GoogleGenerativeAI(apiKey);
    const model = genai.getGenerativeModel({ model: EMBEDDING_MODEL });

    const rows: KbChunkInsert[] = [];
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      if (!chunk) continue;
      const result = await model.embedContent(chunk);
      rows.push({
        tenant_id: job.tenant_id,
        document_id: document.id,
        chunk_text: chunk,
        chunk_index: i,
        metadata: { tags: docTags },
        // pgvector literal format required by PostgREST for vector(3072) column
        embedding: `[${result.embedding.values.join(',')}]`,
      });
    }

    // 6. Batch insert chunks into kb_chunks.
    const { error: insertError } = await supabase
      .from('kb_chunks')
      // @ts-expect-error - kb_chunks.embedding is `vector(3072)` and is not in the generated schema types
      .insert(rows);

    if (insertError) {
      throw new Error(`Failed to insert kb_chunks: ${insertError.message}`);
    }

    // 7. Flip the document status to indexed.
    await patchDocumentMetadata(supabase, document.id, job.tenant_id, documentMetadata, {
      status: 'indexed',
    });
  } catch (error) {
    console.error(
      `[ingestDocument] Failed to ingest document ${documentId} for tenant ${job.tenant_id}`,
      error,
    );
    await patchDocumentMetadata(supabase, documentId, job.tenant_id, documentMetadata, {
      status: 'failed',
    });
    throw error;
  }
}

// Named export for unit tests — internal implementation is `chunkText`.
export const splitIntoChunks = chunkText;
