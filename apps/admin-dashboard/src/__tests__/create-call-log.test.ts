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

import { POST } from '../app/api/voice/tool/create-call-log/route';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';
const CALL_ROW_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000099';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

const FULL_ARGS = {
  transcript_text: 'Agent: Hello. Caller: Hi.',
  speaker_turns: [
    { speaker: 'agent', text: 'Hello.' },
    { speaker: 'caller', text: 'Hi.' },
  ],
  summary: 'Caller requested AC repair.',
  sentiment: 'positive',
  intent: 'book_service',
  outcome: 'completed',
  duration_seconds: 120,
};

function makePayload(args: Record<string, unknown> = FULL_ARGS) {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args,
  });
}

function makeReq(body: string, sig = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

function makeDb(callRowId = CALL_ROW_ID) {
  // calls INSERT: .insert().select().single()
  const callsSingle = vi.fn().mockResolvedValue({ data: { id: callRowId }, error: null });
  const callsSelect = vi.fn().mockReturnValue({ single: callsSingle });
  const callsInsert = vi.fn().mockReturnValue({ select: callsSelect });

  // call_transcripts INSERT: .insert() → Promise directly
  const transcriptInsert = vi.fn().mockResolvedValue({ error: null });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'calls') return { insert: callsInsert };
    if (table === 'call_transcripts') return { insert: transcriptInsert };
    return {};
  });

  return { from, _mocks: { callsInsert, transcriptInsert } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/create-call-log', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    vi.mocked(withIdempotency).mockImplementation(async (_db, _key, _tid, fn) => ({
      result: await fn(),
      cached: false,
    }));
  });

  // 1. Happy path — all fields provided, call + transcript rows inserted
  it('inserts call and transcript rows and returns call_log_id', async () => {
    const db = makeDb();
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('end_call');
    const data = res._body.data as Record<string, unknown>;
    expect(data.call_log_id).toBe(CALL_ROW_ID);
    expect(db._mocks.callsInsert).toHaveBeenCalledOnce();
    expect(db._mocks.transcriptInsert).toHaveBeenCalledOnce();
    // Transcript JSONB includes both transcript_text and speaker_turns
    const [transcriptPayload] = db._mocks.transcriptInsert.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect((transcriptPayload.transcript as Record<string, unknown>).transcript_text).toBe(
      FULL_ARGS.transcript_text,
    );
    expect((transcriptPayload.transcript as Record<string, unknown>).speaker_turns).toHaveLength(2);
  });

  // 2. Minimal call — no transcript data; transcript stored as null
  it('stores null transcript when no transcript fields are provided', async () => {
    const db = makeDb();
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const minimalArgs = { outcome: 'missed', duration_seconds: 0 };
    const res = (await POST(makeReq(makePayload(minimalArgs)))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const [transcriptPayload] = db._mocks.transcriptInsert.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(transcriptPayload.transcript).toBeNull();
  });

  // 3. Idempotent retry — cached result returned, no DB inserts
  it('returns the cached result on a duplicate call without re-inserting rows', async () => {
    const cached = {
      status: 'success' as const,
      next_action: 'end_call' as const,
      instructions: 'Call log recorded.',
      data: { call_log_id: 'cached-call-uuid' },
    };
    vi.mocked(withIdempotency).mockResolvedValue({ result: cached, cached: true });

    const db = makeDb();
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body as unknown).toEqual(cached);
    expect(db._mocks.callsInsert).not.toHaveBeenCalled();
    expect(db._mocks.transcriptInsert).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });
});
