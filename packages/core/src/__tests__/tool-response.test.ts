import { describe, it, expect } from 'vitest';
import { buildSuccess, buildFail, buildConflict, buildNotEligible } from '../lib/tool-response';

describe('buildSuccess', () => {
  it('returns the correct shape with default next_action', () => {
    const result = buildSuccess({ id: 'abc' }, 'Appointment confirmed.');
    expect(result).toEqual({
      status: 'success',
      next_action: 'confirm',
      instructions: 'Appointment confirmed.',
      data: { id: 'abc' },
    });
  });

  it('accepts a custom next_action', () => {
    const result = buildSuccess(null, 'Done.', 'end_call');
    expect(result.next_action).toBe('end_call');
    expect(result.status).toBe('success');
  });

  it('preserves the generic data type', () => {
    const slots = [{ start: '2026-06-01T09:00:00Z', end: '2026-06-01T10:00:00Z' }];
    const result = buildSuccess(slots, 'Here are available slots.');
    expect(result.data).toStrictEqual(slots);
  });
});

describe('buildFail', () => {
  it('returns the correct shape with default next_action', () => {
    const result = buildFail('Something went wrong. Transferring to a team member.');
    expect(result).toEqual({
      status: 'fail',
      next_action: 'escalate',
      instructions: 'Something went wrong. Transferring to a team member.',
      data: null,
    });
  });

  it('accepts a custom next_action', () => {
    const result = buildFail('Sorry, I could not process that.', 'end_call');
    expect(result.next_action).toBe('end_call');
  });

  it('always sets data to null', () => {
    const result = buildFail('Error.');
    expect(result.data).toBeNull();
  });
});

describe('buildConflict', () => {
  it('returns the correct shape with default next_action', () => {
    const alternativeSlots = [{ start: '2026-06-01T11:00:00Z' }];
    const result = buildConflict(alternativeSlots, 'That slot is taken. Here are alternatives.');
    expect(result).toEqual({
      status: 'conflict',
      next_action: 'offer_slots',
      instructions: 'That slot is taken. Here are alternatives.',
      data: alternativeSlots,
    });
  });

  it('accepts a custom next_action', () => {
    const result = buildConflict(null, 'Conflict.', 'escalate');
    expect(result.next_action).toBe('escalate');
  });
});

describe('buildNotEligible', () => {
  it('returns the correct shape with default next_action', () => {
    const result = buildNotEligible('We do not service your area at this time.');
    expect(result).toEqual({
      status: 'not_eligible',
      next_action: 'decline_politely',
      instructions: 'We do not service your area at this time.',
      data: null,
    });
  });

  it('accepts a custom next_action', () => {
    const result = buildNotEligible('Out of service area.', 'end_call');
    expect(result.next_action).toBe('end_call');
  });

  it('always sets data to null', () => {
    const result = buildNotEligible('Not eligible.');
    expect(result.data).toBeNull();
  });
});
