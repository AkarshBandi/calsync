import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { checkConflicts, isHoldExpired, isHoldActive } from '../conflict';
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

describe('isHoldExpired', () => {
  it('returns true when expiresAt is before now', () => {
    const hold = makeHold({ expiresAt: utc('2024-01-15T09:00') });
    expect(isHoldExpired(hold, now)).toBe(true);
  });

  it('returns true when expiresAt equals now', () => {
    const hold = makeHold({ expiresAt: utc('2024-01-15T09:30') });
    expect(isHoldExpired(hold, now)).toBe(true);
  });

  it('returns false when expiresAt is after now', () => {
    const hold = makeHold({ expiresAt: utc('2024-01-15T10:00') });
    expect(isHoldExpired(hold, now)).toBe(false);
  });
});

describe('isHoldActive', () => {
  it('returns true for active non-expired hold', () => {
    const hold = makeHold({ status: 'active', expiresAt: utc('2024-01-15T10:00') });
    expect(isHoldActive(hold, now)).toBe(true);
  });

  it('returns false for expired hold', () => {
    const hold = makeHold({ status: 'active', expiresAt: utc('2024-01-15T09:00') });
    expect(isHoldActive(hold, now)).toBe(false);
  });

  it('returns false for consumed hold', () => {
    const hold = makeHold({ status: 'consumed', expiresAt: utc('2024-01-15T10:00') });
    expect(isHoldActive(hold, now)).toBe(false);
  });

  it('returns false for released hold', () => {
    const hold = makeHold({ status: 'released', expiresAt: utc('2024-01-15T10:00') });
    expect(isHoldActive(hold, now)).toBe(false);
  });
});

describe('checkConflicts', () => {
  it('no conflicts returns hasConflict false', () => {
    const result = checkConflicts(
      utc('2024-01-15T11:00'),
      utc('2024-01-15T12:00'),
      [],
      [],
      now
    );
    expect(result.hasConflict).toBe(false);
    expect(result.conflicts).toEqual([]);
  });

  it('booking overlap returns conflict', () => {
    const bookings = [makeBooking()];
    const result = checkConflicts(
      utc('2024-01-15T10:30'),
      utc('2024-01-15T11:30'),
      bookings,
      [],
      now
    );
    expect(result.hasConflict).toBe(true);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].type).toBe('booking');
  });

  it('confirmed booking at exact same slot returns conflict', () => {
    const bookings = [makeBooking()];
    const result = checkConflicts(
      utc('2024-01-15T10:00'),
      utc('2024-01-15T11:00'),
      bookings,
      [],
      now
    );
    expect(result.hasConflict).toBe(true);
  });

  it('cancelled booking does not conflict', () => {
    const bookings = [makeBooking({ status: 'cancelled' })];
    const result = checkConflicts(
      utc('2024-01-15T10:00'),
      utc('2024-01-15T11:00'),
      bookings,
      [],
      now
    );
    expect(result.hasConflict).toBe(false);
  });

  it('hold overlap returns conflict', () => {
    const holds = [makeHold()];
    const result = checkConflicts(
      utc('2024-01-15T10:30'),
      utc('2024-01-15T11:30'),
      [],
      holds,
      now
    );
    expect(result.hasConflict).toBe(true);
    expect(result.conflicts[0].type).toBe('hold');
  });

  it('expired hold does not conflict', () => {
    const holds = [makeHold({ expiresAt: utc('2024-01-15T09:00') })];
    const result = checkConflicts(
      utc('2024-01-15T10:00'),
      utc('2024-01-15T11:00'),
      [],
      holds,
      now
    );
    expect(result.hasConflict).toBe(false);
  });

  it('consumed hold does not conflict', () => {
    const holds = [makeHold({ status: 'consumed' })];
    const result = checkConflicts(
      utc('2024-01-15T10:00'),
      utc('2024-01-15T11:00'),
      [],
      holds,
      now
    );
    expect(result.hasConflict).toBe(false);
  });

  it('adjacent slots (end=start) do not conflict', () => {
    const bookings = [makeBooking({ slotStart: utc('2024-01-15T10:00'), slotEnd: utc('2024-01-15T11:00') })];
    const result = checkConflicts(
      utc('2024-01-15T11:00'),
      utc('2024-01-15T12:00'),
      bookings,
      [],
      now
    );
    expect(result.hasConflict).toBe(false);
  });

  it('invalid slot (start >= end) returns hasConflict true', () => {
    const result = checkConflicts(
      utc('2024-01-15T12:00'),
      utc('2024-01-15T11:00'),
      [],
      [],
      now
    );
    expect(result.hasConflict).toBe(true);
  });

  it('booking within a hold slot reports booking conflict', () => {
    const bookings = [makeBooking({ slotStart: utc('2024-01-15T10:00'), slotEnd: utc('2024-01-15T11:00') })];
    const holds = [makeHold({ slotStart: utc('2024-01-15T09:00'), slotEnd: utc('2024-01-15T12:00') })];
    const result = checkConflicts(
      utc('2024-01-15T10:00'),
      utc('2024-01-15T11:00'),
      bookings,
      holds,
      now
    );
    expect(result.hasConflict).toBe(true);
    expect(result.conflicts).toHaveLength(2);
  });
});
