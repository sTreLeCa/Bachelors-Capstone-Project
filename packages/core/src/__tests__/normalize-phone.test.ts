import { describe, it, expect } from 'vitest';
import { normalizePhone } from '../lib/normalize-phone';

describe('normalizePhone', () => {
  // ── Valid: 10-digit formats ──────────────────────────────────────────────────
  it('normalizes parenthetical format', () => {
    expect(normalizePhone('(555) 555-1234')).toBe('+15555551234');
  });

  it('normalizes hyphen-separated digits', () => {
    expect(normalizePhone('555-555-1234')).toBe('+15555551234');
  });

  it('normalizes dot-separated digits', () => {
    expect(normalizePhone('555.555.1234')).toBe('+15555551234');
  });

  it('normalizes bare 10-digit string', () => {
    expect(normalizePhone('5555551234')).toBe('+15555551234');
  });

  it('normalizes digits with spaces', () => {
    expect(normalizePhone('555 555 1234')).toBe('+15555551234');
  });

  // ── Valid: 11-digit / already E.164 formats ──────────────────────────────────
  it('passes through a valid E.164 number unchanged', () => {
    expect(normalizePhone('+15555551234')).toBe('+15555551234');
  });

  it('normalizes 11-digit with leading 1 and hyphens', () => {
    expect(normalizePhone('1-555-555-1234')).toBe('+15555551234');
  });

  it('normalizes bare 11-digit string starting with 1', () => {
    expect(normalizePhone('15555551234')).toBe('+15555551234');
  });

  // ── Invalid inputs ────────────────────────────────────────────────────────────
  it('throws on a 7-digit number', () => {
    expect(() => normalizePhone('555-1234')).toThrow(/E\.164/);
  });

  it('throws on an empty string', () => {
    expect(() => normalizePhone('')).toThrow(/E\.164/);
  });

  it('throws on a non-numeric string', () => {
    expect(() => normalizePhone('not-a-phone')).toThrow(/E\.164/);
  });

  it('throws on a 9-digit number', () => {
    expect(() => normalizePhone('555555123')).toThrow(/E\.164/);
  });

  it('throws on a 12-digit number', () => {
    expect(() => normalizePhone('155555512345')).toThrow(/E\.164/);
  });
});
