import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { cleanupExpiredHolds, markAsExpired } from '../cleanup';
import type { Hold } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function makeHold(overrides: Partial<Hold> = {}): Hold {
  return {
    id: 'hold-1',
    slotStart: utc('2024-01-15T10:00'),
    slotEnd: utc('2024-01-15T11:00'),
    userId: 'user-1',
    status: 'active',
    createdAt: utc('2024-01-15T09:00'),
    expiresAt: utc('2024-01-15T10:10'),
    ...overrides,
  };
}

const now = utc('2024-01-15T09:30');

describe('cleanupExpiredHolds', () => {
  it('returns expired active holds', () => {
    const holds: Hold[] = [
      makeHold({ id: 'h1', status: 'active', expiresAt: utc('2024-01-15T09:00') }), // expired
      makeHold({ id: 'h2', status: 'active', expiresAt: utc('2024-01-15T10:00') }), // not expired
      makeHold({ id: 'h3', status: 'consumed', expiresAt: utc('2024-01-15T08:00') }), // consumed
    ];
    const expired = cleanupExpiredHolds(holds, now);
    expect(expired).toHaveLength(1);
    expect(expired[0].id).toBe('h1');
  });

  it('returns empty when no expired holds', () => {
    const holds: Hold[] = [
      makeHold({ status: 'active', expiresAt: utc('2024-01-15T10:00') }),
    ];
    expect(cleanupExpiredHolds(holds, now)).toEqual([]);
  });

  it('returns empty when no holds at all', () => {
    expect(cleanupExpiredHolds([], now)).toEqual([]);
  });
});

describe('markAsExpired', () => {
  it('transitions hold status to expired', () => {
    const hold = makeHold({ status: 'active' });
    const expired = markAsExpired(hold);
    expect(expired.status).toBe('expired');
    expect(expired.id).toBe(hold.id);
  });
});
