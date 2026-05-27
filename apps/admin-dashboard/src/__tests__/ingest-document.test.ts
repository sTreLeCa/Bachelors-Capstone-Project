import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('@repo/db', () => ({
  createServiceClient: vi.fn(),
}));

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
    getGenerativeModel: vi.fn().mockReturnValue({
      embedContent: vi.fn().mockResolvedValue({
        embedding: { values: new Array(768).fill(0.1) },
      }),
    }),
  })),
}));

vi.mock('pdf-parse', () => ({
  default: vi.fn().mockResolvedValue({ text: 'parsed pdf text content' }),
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { ingestDocument, splitIntoChunks } from '../lib/jobs/ingest-document';
import { createServiceClient } from '@repo/db';

// ── Constants ─────────────────────────────────────────────────────────────────

const TENANT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001';
const DOC_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-000000000001';
const STORAGE_PATH = `${TENANT_ID}/${DOC_ID}/policy.txt`;

const BASE_JOB = {
  id: 'cccccccc-cccc-cccc-cccc-000000000001',
  tenant_id: TENANT_ID,
  job_type: 'ingest_document',
  payload: { document_id: DOC_ID },
  status: 'pending',
  due_at: new Date().toISOString(),
};

// ── DB factory ────────────────────────────────────────────────────────────────

function makeDb(opts: {
  docMetadata?: Record<string, unknown>;
  fileContent?: string;
  isPdf?: boolean;
  chunksInsertError?: { message: string } | null;
}) {
  const storagePath = opts.isPdf ? `${TENANT_ID}/${DOC_ID}/policy.pdf` : STORAGE_PATH;

  const docRow = {
    id: DOC_ID,
    tenant_id: TENANT_ID,
    storage_path: storagePath,
    metadata: opts.docMetadata ?? {},
  };

  const fileContent = opts.fileContent ?? 'a'.repeat(1000);
  const blob = new Blob([fileContent], { type: 'text/plain' });

  // kb_documents SELECT chain
  const docSingle = vi.fn().mockResolvedValue({ data: docRow, error: null });
  const docEqTenant = vi.fn().mockReturnValue({ single: docSingle });
  const docEqId = vi.fn().mockReturnValue({ eq: docEqTenant });
  const docSelect = vi.fn().mockReturnValue({ eq: docEqId });

  // kb_documents UPDATE chain
  const docUpdateEqTenant = vi.fn().mockResolvedValue({ error: null });
  const docUpdateEqId = vi.fn().mockReturnValue({ eq: docUpdateEqTenant });
  const docUpdate = vi.fn().mockReturnValue({ eq: docUpdateEqId });

  // kb_chunks INSERT
  const chunksInsert = vi.fn().mockResolvedValue({ error: opts.chunksInsertError ?? null });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'kb_documents') return { select: docSelect, update: docUpdate };
    if (table === 'kb_chunks') return { insert: chunksInsert };
    return {};
  });

  // storage.from('kb-documents').download()
  const download = vi.fn().mockResolvedValue({ data: blob, error: null });
  const storageBucket = vi.fn().mockReturnValue({ download });
  const storage = { from: storageBucket };

  return { from, storage, _mocks: { chunksInsert, docUpdate, docUpdateEqId, docUpdateEqTenant } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('splitIntoChunks', () => {
  it('returns 1 chunk for text at exactly chunkSize', () => {
    const text = 'x'.repeat(500);
    expect(splitIntoChunks(text).length).toBe(1);
  });

  it('returns 2 chunks for text slightly over chunkSize', () => {
    const text = 'x'.repeat(501);
    expect(splitIntoChunks(text).length).toBe(2);
  });

  it('returns 3 chunks for a 1000-char text (500 chunk / 50 overlap)', () => {
    // Chunks: [0,500), [450,950), [900,1000)
    const text = 'x'.repeat(1000);
    const chunks = splitIntoChunks(text);
    expect(chunks.length).toBe(3);
  });

  it('adjacent chunks overlap by 50 characters', () => {
    const text = 'abcdefghij'.repeat(100); // 1000 chars
    const chunks = splitIntoChunks(text);
    // Last 50 chars of chunk[0] should equal first 50 chars of chunk[1]
    expect(chunks[0]!.slice(-50)).toBe(chunks[1]!.slice(0, 50));
  });
});

describe('ingestDocument', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['GEMINI_API_KEY'] = 'test-key';
  });

  it('inserts the expected number of chunks for a 1000-char plain-text document', async () => {
    const db = makeDb({ fileContent: 'a'.repeat(1000) });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    await ingestDocument(BASE_JOB);

    expect(db._mocks.chunksInsert).toHaveBeenCalledOnce();
    const rows = db._mocks.chunksInsert.mock.calls[0]![0] as unknown[];
    // 1000 chars → 3 chunks: [0,500), [450,950), [900,1000)
    expect(rows.length).toBe(3);
  });

  it('stores non-null 768-dim embeddings on each chunk', async () => {
    const db = makeDb({ fileContent: 'x'.repeat(500) });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    await ingestDocument(BASE_JOB);

    const rows = db._mocks.chunksInsert.mock.calls[0]![0] as {
      embedding: string;
      chunk_text: string;
    }[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.embedding).toBeTruthy();
      // pgvector literal '[v1,v2,...,v768]' — must start with '[' and end with ']'
      expect(row.embedding.startsWith('[')).toBe(true);
      expect(row.embedding.endsWith(']')).toBe(true);
      // 768 comma-separated values
      const values = row.embedding.slice(1, -1).split(',');
      expect(values.length).toBe(768);
      expect(values.every((v) => !isNaN(Number(v)))).toBe(true);
    }
  });

  it('propagates DO_NOT_SAY tag into every chunk metadata', async () => {
    const db = makeDb({
      fileContent: 'policy text '.repeat(50), // 600 chars → 2 chunks
      docMetadata: { tags: ['DO_NOT_SAY', 'POLICY'] },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    await ingestDocument(BASE_JOB);

    const rows = db._mocks.chunksInsert.mock.calls[0]![0] as {
      metadata: { tags: string[] };
    }[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.metadata.tags).toContain('DO_NOT_SAY');
      expect(row.metadata.tags).toContain('POLICY');
    }
  });

  it('marks document status=indexed after successful ingest', async () => {
    const db = makeDb({ fileContent: 'hello world' });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    await ingestDocument(BASE_JOB);

    expect(db._mocks.docUpdate).toHaveBeenCalledWith({
      metadata: expect.objectContaining({ status: 'indexed' }),
    });
  });

  it('marks document status=error when chunk insert fails', async () => {
    const db = makeDb({
      fileContent: 'hello world',
      chunksInsertError: { message: 'DB error' },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    // ingestDocument re-throws after marking the document failed
    await expect(ingestDocument(BASE_JOB)).rejects.toThrow('Failed to insert kb_chunks');

    expect(db._mocks.docUpdate).toHaveBeenCalledWith({
      metadata: expect.objectContaining({ status: 'failed' }),
    });
  });

  it('strips unknown tags and only stores valid tag values', async () => {
    const db = makeDb({
      fileContent: 'x'.repeat(500),
      docMetadata: { tags: ['DO_NOT_SAY', 'UNKNOWN_TAG', 'APPROVED_PRICING'] },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    await ingestDocument(BASE_JOB);

    const rows = db._mocks.chunksInsert.mock.calls[0]![0] as {
      metadata: { tags: string[] };
    }[];
    expect(rows[0]!.metadata.tags).toEqual(['DO_NOT_SAY', 'APPROVED_PRICING']);
    expect(rows[0]!.metadata.tags).not.toContain('UNKNOWN_TAG');
  });
});
