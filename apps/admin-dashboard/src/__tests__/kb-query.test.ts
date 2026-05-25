import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
}));

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
    getGenerativeModel: vi.fn().mockReturnValue({
      embedContent: vi.fn().mockResolvedValue({
        embedding: { values: new Array(768).fill(0.5) },
      }),
    }),
  })),
}));

vi.mock('@repo/db', () => ({
  createServiceClient: vi.fn(),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((body: unknown, init?: { status?: number }) => ({
      _body: body,
      _status: init?.status ?? 200,
    })),
  },
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { POST } from '../app/api/kb/query/route';
import { verifyRetellSignature } from '@repo/retell';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Types & helpers ───────────────────────────────────────────────────────────

const TENANT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

type Chunk = {
  id: string;
  chunk_text: string;
  metadata: { tags?: string[] };
  similarity: number;
};

function makeReq(body: Record<string, unknown>, sig = 'valid-sig') {
  const raw = JSON.stringify(body);
  return {
    text: () => Promise.resolve(raw),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

function makeDb(chunks: Chunk[], rpcError: { message: string } | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data: rpcError ? null : chunks, error: rpcError });
  return { rpc, _mocks: { rpc } };
}

// ── Fixture chunks ────────────────────────────────────────────────────────────

const APPROVED_CHUNK: Chunk = {
  id: 'c1',
  chunk_text: 'HVAC tune-up is priced at $99.',
  metadata: { tags: ['APPROVED_PRICING'] },
  similarity: 0.92,
};

const LOW_SIM_CHUNK: Chunk = {
  id: 'c2',
  chunk_text: 'Unrelated marketing copy.',
  metadata: { tags: [] },
  similarity: 0.55,
};

const DO_NOT_SAY_CHUNK: Chunk = {
  id: 'c3',
  chunk_text: 'We guarantee same-day arrival.',
  metadata: { tags: ['DO_NOT_SAY'] },
  similarity: 0.97,
};

const POLICY_CHUNK: Chunk = {
  id: 'c4',
  chunk_text: 'Cancellations require 24-hour notice.',
  metadata: { tags: ['POLICY'] },
  similarity: 0.88,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/kb/query', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    process.env['GEMINI_API_KEY'] = 'test-key';
  });

  it('returns answer with confidence:high when a relevant chunk is found', async () => {
    const db = makeDb([APPROVED_CHUNK]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'How much is an HVAC tune-up?' }),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('answer_question');
    const data = res._body.data as { answer: string; confidence: string; sources: Chunk[] };
    expect(data.confidence).toBe('high');
    expect(data.answer).toContain('$99');
    expect(data.sources).toHaveLength(1);
  });

  it('returns human_followup with confidence:low when no chunk meets the threshold', async () => {
    const db = makeDb([LOW_SIM_CHUNK]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'What is the meaning of life?' }),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('human_followup');
    const data = res._body.data as { answer: unknown; confidence: string };
    expect(data.confidence).toBe('low');
    expect(data.answer).toBeNull();
  });

  it('excludes DO_NOT_SAY chunks even when similarity is above threshold', async () => {
    const db = makeDb([DO_NOT_SAY_CHUNK]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'Do you guarantee same-day?' }),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.next_action).toBe('human_followup');
    const data = res._body.data as { answer: unknown };
    expect(data.answer).toBeNull();
  });

  it('returns only the non-DO_NOT_SAY chunk when mixed with a good chunk', async () => {
    const db = makeDb([DO_NOT_SAY_CHUNK, APPROVED_CHUNK]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'HVAC pricing and guarantee' }),
    )) as unknown as FakeResponse;

    expect(res._body.status).toBe('success');
    const data = res._body.data as {
      answer: string;
      confidence: string;
      sources: Array<{ chunk_text: string }>;
    };
    expect(data.confidence).toBe('high');
    expect(data.sources.every((s) => !s.chunk_text.includes('guarantee'))).toBe(true);
    expect(data.answer).toContain('$99');
  });

  it('returns human_followup when RPC returns an empty list', async () => {
    const db = makeDb([]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'Something totally unknown' }),
    )) as unknown as FakeResponse;

    expect(res._body.next_action).toBe('human_followup');
  });

  it('returns human_followup gracefully when the RPC call errors', async () => {
    const db = makeDb([], { message: 'function does not exist' });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'test' }),
    )) as unknown as FakeResponse;

    expect(res._body.next_action).toBe('human_followup');
    const data = res._body.data as { confidence: string };
    expect(data.confidence).toBe('low');
  });

  it('returns 401 when the HMAC signature is invalid', async () => {
    vi.mocked(verifyRetellSignature).mockReturnValue(false);
    const db = makeDb([]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'test' }, 'bad-sig'),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(401);
  });

  it('returns 400 when tenant_id is missing', async () => {
    const db = makeDb([]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq({ query: 'test' }))) as unknown as FakeResponse;

    expect(res._status).toBe(400);
  });

  it('returns multiple chunks in sources when several pass the confidence gate', async () => {
    const db = makeDb([APPROVED_CHUNK, POLICY_CHUNK]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq({ tenant_id: TENANT_ID, query: 'pricing and cancellation policy' }),
    )) as unknown as FakeResponse;

    const data = res._body.data as { sources: unknown[] };
    expect(data.sources).toHaveLength(2);
  });
});
