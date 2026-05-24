import { createServiceClient } from '@repo/db';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { type ScheduledJob } from './sync-calendar-event';

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 50;
const EMBEDDING_MODEL = 'text-embedding-004';
const STORAGE_BUCKET = 'kb_documents';

interface KbDocumentRow {
  id: string;
  file_url: string;
  tags: string | null;
}

interface KbChunkInsert {
  tenant_id: string;
  document_id: string;
  chunk_text: string;
  position: number;
  metadata: { tags: string | null };
  embedding: number[];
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
async function extractText(buffer: Buffer, fileUrl: string): Promise<string> {
  if (fileUrl.toLowerCase().endsWith('.pdf')) {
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

async function markDocStatus(
  supabase: ReturnType<typeof createServiceClient>,
  documentId: string,
  tenantId: string,
  status: string,
): Promise<void> {
  await supabase
    .from('kb_documents')
    // @ts-expect-error - kb_documents.status column pending in database schema
    .update({ status })
    .eq('id', documentId)
    .eq('tenant_id', tenantId);
}

export async function ingestDocument(job: ScheduledJob): Promise<void> {
  const supabase = createServiceClient();

  try {
    // 1. Fetch the document row (scoped to tenant — service client bypasses RLS).
    const { data: docRaw, error: docError } = await supabase
      .from('kb_documents')
      .select('id, file_url, tags')
      .eq('id', job.entity_id)
      .eq('tenant_id', job.tenant_id)
      .single();

    if (docError || !docRaw) {
      console.warn(
        `[ingestDocument] Document ${job.entity_id} not found for tenant ${job.tenant_id}`,
      );
      return;
    }

    const document = docRaw as unknown as KbDocumentRow;

    // 2. Download the file from Supabase Storage.
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(document.file_url);

    if (downloadError || !fileBlob) {
      throw new Error(
        `Failed to download ${document.file_url}: ${downloadError?.message ?? 'unknown error'}`,
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 3. Extract text (PDF or plain text).
    const text = await extractText(buffer, document.file_url);
    if (!text || text.trim().length === 0) {
      throw new Error('Document contains no extractable text');
    }

    // 4. Chunk the text with overlap.
    const chunks = chunkText(text);
    if (chunks.length === 0) {
      throw new Error('Document produced no chunks');
    }

    // 5. Embed every chunk with Gemini's text-embedding-004 model.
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
        position: i,
        metadata: { tags: document.tags },
        embedding: result.embedding.values,
      });
    }

    // 6. Batch insert chunks into kb_chunks.
    const { error: insertError } = await supabase
      .from('kb_chunks')
      // @ts-expect-error - kb_chunks uses `position` (schema has `chunk_index`); embedding column is `vector(768)` and is not in the generated types
      .insert(rows);

    if (insertError) {
      throw new Error(`Failed to insert kb_chunks: ${insertError.message}`);
    }

    // 7. Flip the document status to indexed.
    await markDocStatus(supabase, document.id, job.tenant_id, 'indexed');
  } catch (error) {
    console.error(
      `[ingestDocument] Failed to ingest document ${job.entity_id} for tenant ${job.tenant_id}`,
      error,
    );
    await markDocStatus(supabase, job.entity_id, job.tenant_id, 'failed');
    throw error;
  }
}
