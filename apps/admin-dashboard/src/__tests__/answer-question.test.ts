import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
  withIdempotency: vi.fn(),
}));

vi.mock('@repo/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@repo/core')>();
  return { ...actual, writeAudit: vi.fn().mockResolvedValue(undefined) };
});

// Gemini embedding — return a fixed-length vector; the RPC is mocked so the
// actual values are irrelevant to the gate logic under test.
const embedContent = vi.fn().mockResolvedValue({ embedding: { values: Array(3072).fill(0.1) } });
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
    getGenerativeModel: vi.fn(() => ({ embedContent })),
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

import { POST } from '../app/api/voice/tool/answer-question/route';
import { verifyRetellSignature } from '@repo/retell';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

function makePayload(query = 'how often should I change my furnace filter') {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args: { query },
  });
}

function makeReq(body: string, sig = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

interface Match {
  id: string;
  chunk_text: string;
  metadata: { tags?: string[] };
  similarity: number;
}

function makeDb(matches: Match[]) {
  const rpc = vi.fn().mockResolvedValue({ data: matches, error: null });
  return { rpc, from: vi.fn(() => ({})) };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/answer-question', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env['GEMINI_API_KEY'] = 'test-key';
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    embedContent.mockResolvedValue({ embedding: { values: Array(3072).fill(0.1) } });
  });

  it('returns the top answer and next_action answer_question on a confident match', async () => {
    const db = makeDb([
      { id: 'c1', chunk_text: 'Change it every 90 days.', metadata: {}, similarity: 0.91 },
      { id: 'c2', chunk_text: 'Monthly for pet owners.', metadata: {}, similarity: 0.82 },
    ]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('answer_question');
    const data = res._body.data as { answer: string };
    expect(data.answer).toBe('Change it every 90 days.');
  });

  it('escalates when no match clears the 0.7 similarity threshold', async () => {
    const db = makeDb([
      { id: 'c1', chunk_text: 'Loosely related text.', metadata: {}, similarity: 0.55 },
    ]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body.next_action).toBe('escalate');
    const data = res._body.data as { answer: string | null };
    expect(data.answer).toBeNull();
  });

  it('excludes DO_NOT_SAY-tagged chunks even when similarity is high', async () => {
    const db = makeDb([
      {
        id: 'c1',
        chunk_text: 'Pricing is $200.',
        metadata: { tags: ['DO_NOT_SAY'] },
        similarity: 0.95,
      },
    ]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body.next_action).toBe('escalate');
  });

  it('escalates (does not throw) when embedding fails', async () => {
    embedContent.mockRejectedValueOnce(new Error('gemini down'));
    const db = makeDb([]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.next_action).toBe('escalate');
  });
});
