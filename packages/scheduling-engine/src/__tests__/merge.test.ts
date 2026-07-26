import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { mergeBusyBlocks } from '../merge';
import type { Hold, Booking } from '@calsync/booking-engine';
import type { ExternalBusyBlock } from '@calsync/calendar-engine';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b-1',
    slotStart: utc('2024-01-15T10:00:00'),
    slotEnd: utc('2024-01-15T11:00:00'),
    hostId: 'h-1',
    guestId: 'g-1',
    status: 'confirmed',
    holdToken: null,
    paymentIntentId: null,
    createdAt: utc('2024-01-15T09:00:00'),
    updatedAt: utc('2024-01-15T09:00:00'),
    ...overrides,
  };
}

function makeHold(overrides: Partial<Hold> = {}): Hold {
  return {
    id: 'hold-1',
    slotStart: utc('2024-01-15T10:00:00'),
    slotEnd: utc('2024-01-15T11:00:00'),
    userId: 'u-1',
    status: 'active',
    createdAt: utc('2024-01-15T09:00:00'),
    expiresAt: utc('2024-01-15T10:10:00'),
    ...overrides,
  };
}

function makeExternal(overrides: Partial<ExternalBusyBlock> = {}): ExternalBusyBlock {
  return {
    source: 'google',
    externalId: 'ext-1',
    userId: 'u-1',
    start: utc('2024-01-15T10:00:00'),
    end: utc('2024-01-15T11:00:00'),
    summary: 'External',
    busy: true,
    ...overrides,
  };
}

describe('mergeBusyBlocks', () => {
  it('merges bookings and holds into sorted intervals', () => {
    const bookings = [
      makeBooking({ slotStart: utc('2024-01-15T14:00:00'), slotEnd: utc('2024-01-15T15:00:00') }),
      makeBooking({ slotStart: utc('2024-01-15T09:00:00'), slotEnd: utc('2024-01-15T10:00:00') }),
    ];
    const result = mergeBusyBlocks(bookings, [], []);
    expect(result).toHaveLength(2);
    expect(result[0].start!.hour).toBe(9);
    expect(result[1].start!.hour).toBe(14);
  });

  it('merges overlapping intervals', () => {
    const bookings = [
      makeBooking({ slotStart: utc('2024-01-15T09:00:00'), slotEnd: utc('2024-01-15T11:00:00') }),
      makeBooking({ slotStart: utc('2024-01-15T10:00:00'), slotEnd: utc('2024-01-15T12:00:00') }),
    ];
    const result = mergeBusyBlocks(bookings, [], []);
    expect(result).toHaveLength(1);
    expect(result[0].start!.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(result[0].end!.toISO()).toBe('2024-01-15T12:00:00.000Z');
  });

  it('includes active holds', () => {
    const holds = [
      makeHold({ slotStart: utc('2024-01-15T14:00:00'), slotEnd: utc('2024-01-15T15:00:00') }),
    ];
    const result = mergeBusyBlocks([], holds, []);
    expect(result).toHaveLength(1);
  });

  it('excludes non-active holds', () => {
    const holds = [
      makeHold({ status: 'expired' as const }),
    ];
    const result = mergeBusyBlocks([], holds, []);
    expect(result).toEqual([]);
  });

  it('excludes cancelled bookings', () => {
    const bookings = [
      makeBooking({ status: 'cancelled' as const }),
    ];
    const result = mergeBusyBlocks(bookings, [], []);
    expect(result).toEqual([]);
  });

  it('includes external busy blocks', () => {
    const external = [makeExternal()];
    const result = mergeBusyBlocks([], [], external);
    expect(result).toHaveLength(1);
  });

  it('excludes external free blocks', () => {
    const external = [makeExternal({ busy: false })];
    const result = mergeBusyBlocks([], [], external);
    expect(result).toEqual([]);
  });

  it('merges all three sources together', () => {
    const bookings = [
      makeBooking({ slotStart: utc('2024-01-15T09:00:00'), slotEnd: utc('2024-01-15T10:00:00') }),
    ];
    const holds = [
      makeHold({ slotStart: utc('2024-01-15T10:30:00'), slotEnd: utc('2024-01-15T11:00:00') }),
    ];
    const external = [
      makeExternal({ start: utc('2024-01-15T12:00:00'), end: utc('2024-01-15T13:00:00') }),
    ];
    const result = mergeBusyBlocks(bookings, holds, external);
    expect(result).toHaveLength(3);
  });

  it('returns empty for no inputs', () => {
    expect(mergeBusyBlocks([], [], [])).toEqual([]);
  });
});
