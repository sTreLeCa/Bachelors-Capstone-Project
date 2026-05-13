import { describe, it, expect, vi, beforeEach } from 'vitest';
import { writeAudit } from '../lib/audit';

const BASE_PARAMS = {
  tenant_id: 'tenant-uuid-001',
  actor: 'ai_agent' as const,
  action: 'booking.created',
};

function makeDb(rejectsWith?: Error) {
  const insert = rejectsWith
    ? vi.fn().mockRejectedValue(rejectsWith)
    : vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn().mockReturnValue({ insert });
  return { from, _insert: insert };
}

describe('writeAudit', () => {
  beforeEach(() => vi.clearAllMocks());

  it('calls from("audit_events").insert() with the correct fields', async () => {
    const db = makeDb();

    await writeAudit(db, {
      ...BASE_PARAMS,
      entity_type: 'appointment',
      entity_id: 'appt-123',
      metadata: { slot: '09:00' },
      trace_id: 'trace-abc',
      call_id: 'call-xyz',
    });

    expect(db.from).toHaveBeenCalledWith('audit_events');
    expect(db._insert).toHaveBeenCalledWith({
      tenant_id: 'tenant-uuid-001',
      actor: 'ai_agent',
      action: 'booking.created',
      entity_type: 'appointment',
      entity_id: 'appt-123',
      metadata: { slot: '09:00' },
      trace_id: 'trace-abc',
      call_id: 'call-xyz',
    });
  });

  it('defaults optional fields to null', async () => {
    const db = makeDb();

    await writeAudit(db, BASE_PARAMS);

    expect(db._insert).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: null,
        entity_id: null,
        metadata: null,
        trace_id: null,
        call_id: null,
      }),
    );
  });

  it('resolves without throwing when the insert rejects (fire-and-forget)', async () => {
    const db = makeDb(new Error('DB is down'));

    await expect(writeAudit(db, BASE_PARAMS)).resolves.toBeUndefined();
  });

  it('accepts null tenant_id for security-actor events', async () => {
    const db = makeDb();

    await writeAudit(db, {
      tenant_id: null,
      actor: 'security',
      action: 'webhook.signature_failed',
    });

    expect(db._insert).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: null }));
  });
});
