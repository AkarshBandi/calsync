import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createHoldLogic, extendHoldTTL, releaseHoldLogic, getActiveHolds } from '../hold';
import type { Hold, Booking } from '../types';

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

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    slotStart: utc('2024-01-15T10:00'),
    slotEnd: utc('2024-01-15T11:00'),
    hostId: 'host-1',
    guestId: 'guest-1',
    status: 'confirmed',
    holdToken: null,
    paymentIntentId: null,
    createdAt: utc('2024-01-15T09:00'),
    updatedAt: utc('2024-01-15T09:00'),
    ...overrides,
  };
}

const now = utc('2024-01-15T09:30');

describe('createHoldLogic', () => {
  it('creates hold for valid slot with no conflicts', () => {
    const result = createHoldLogic(
      utc('2024-01-15T14:00'),
      utc('2024-01-15T15:00'),
      'user-1',
      [],
      [],
      now
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('active');
    expect(result.value.slotStart).toEqual(utc('2024-01-15T14:00'));
    expect(result.value.slotEnd).toEqual(utc('2024-01-15T15:00'));
    expect(result.value.expiresAt).toEqual(now.plus({ minutes: 10 }));
  });

  it('fails if slot overlaps existing booking', () => {
    const bookings = [makeBooking()];
    const result = createHoldLogic(
      utc('2024-01-15T10:30'),
      utc('2024-01-15T11:30'),
      'user-2',
      bookings,
      [],
      now
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('Slot is already booked or held');
  });

  it('fails if slot overlaps active hold', () => {
    const holds = [makeHold()];
    const result = createHoldLogic(
      utc('2024-01-15T10:30'),
      utc('2024-01-15T11:30'),
      'user-3',
      [],
      holds,
      now
    );
    expect(result.ok).toBe(false);
  });

  it('fails for invalid slot (start >= end)', () => {
    const result = createHoldLogic(
      utc('2024-01-15T12:00'),
      utc('2024-01-15T11:00'),
      'user-1',
      [],
      [],
      now
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('Invalid slot');
  });

  it('allows hold for slot after existing booking ends (adjacent)', () => {
    const bookings = [makeBooking({ slotStart: utc('2024-01-15T10:00'), slotEnd: utc('2024-01-15T11:00') })];
    const result = createHoldLogic(
      utc('2024-01-15T11:00'),
      utc('2024-01-15T12:00'),
      'user-2',
      bookings,
      [],
      now
    );
    expect(result.ok).toBe(true);
  });
});

describe('extendHoldTTL', () => {
  it('extends expiresAt for active hold', () => {
    const hold = makeHold();
    const result = extendHoldTTL(hold, 15, now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.expiresAt).toEqual(now.plus({ minutes: 15 }));
    expect(result.value.status).toBe('active');
  });

  it('fails for consumed hold', () => {
    const hold = makeHold({ status: 'consumed' });
    const result = extendHoldTTL(hold, 15, now);
    expect(result.ok).toBe(false);
  });

  it('fails for expired hold', () => {
    const hold = makeHold({ expiresAt: utc('2024-01-15T09:00') });
    const result = extendHoldTTL(hold, 15, now);
    expect(result.ok).toBe(false);
  });
});

describe('releaseHoldLogic', () => {
  it('marks hold as released', () => {
    const hold = makeHold();
    const released = releaseHoldLogic(hold);
    expect(released.status).toBe('released');
    expect(released.id).toBe(hold.id);
  });
});

describe('getActiveHolds', () => {
  it('returns only active non-expired holds', () => {
    const holds: Hold[] = [
      makeHold({ id: 'h1', status: 'active', expiresAt: utc('2024-01-15T10:00') }),
      makeHold({ id: 'h2', status: 'active', expiresAt: utc('2024-01-15T09:00') }), // expired
      makeHold({ id: 'h3', status: 'consumed', expiresAt: utc('2024-01-15T10:00') }),
      makeHold({ id: 'h4', status: 'released', expiresAt: utc('2024-01-15T10:00') }),
    ];
    const active = getActiveHolds(holds, now);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe('h1');
  });

  it('returns empty when no active holds', () => {
    expect(getActiveHolds([], now)).toEqual([]);
  });
});
