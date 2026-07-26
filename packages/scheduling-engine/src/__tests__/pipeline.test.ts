import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import { subtractBusyFromFree, rankSlots, getAvailableSlots } from '../pipeline';
import type { SchedulingContext } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

describe('subtractBusyFromFree', () => {
  it('subtracts a single busy block from middle of free interval', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00:00'),
      utc('2024-01-15T12:00:00')
    )];
    const busy = [Interval.fromDateTimes(
      utc('2024-01-15T10:00:00'),
      utc('2024-01-15T10:30:00')
    )];
    const result = subtractBusyFromFree(free, busy);
    expect(result).toHaveLength(2);
    expect(result[0].start!.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(result[0].end!.toISO()).toBe('2024-01-15T10:00:00.000Z');
    expect(result[1].start!.toISO()).toBe('2024-01-15T10:30:00.000Z');
    expect(result[1].end!.toISO()).toBe('2024-01-15T12:00:00.000Z');
  });

  it('removes interval fully covered by busy', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T10:00:00'),
      utc('2024-01-15T11:00:00')
    )];
    const busy = [Interval.fromDateTimes(
      utc('2024-01-15T09:00:00'),
      utc('2024-01-15T12:00:00')
    )];
    expect(subtractBusyFromFree(free, busy)).toEqual([]);
  });

  it('returns original free when no overlap', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00:00'),
      utc('2024-01-15T10:00:00')
    )];
    const busy = [Interval.fromDateTimes(
      utc('2024-01-15T11:00:00'),
      utc('2024-01-15T12:00:00')
    )];
    const result = subtractBusyFromFree(free, busy);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(free[0]);
  });

  it('handles multiple free intervals and multiple busy blocks', () => {
    const free = [
      Interval.fromDateTimes(utc('2024-01-15T09:00:00'), utc('2024-01-15T11:00:00')),
      Interval.fromDateTimes(utc('2024-01-15T14:00:00'), utc('2024-01-15T16:00:00')),
    ];
    const busy = [
      Interval.fromDateTimes(utc('2024-01-15T10:00:00'), utc('2024-01-15T10:30:00')),
      Interval.fromDateTimes(utc('2024-01-15T15:00:00'), utc('2024-01-15T15:30:00')),
    ];
    const result = subtractBusyFromFree(free, busy);
    expect(result).toHaveLength(4);
  });

  it('trims start of free interval', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00:00'),
      utc('2024-01-15T12:00:00')
    )];
    const busy = [Interval.fromDateTimes(
      utc('2024-01-15T08:00:00'),
      utc('2024-01-15T10:00:00')
    )];
    const result = subtractBusyFromFree(free, busy);
    expect(result).toHaveLength(1);
    expect(result[0].start!.toISO()).toBe('2024-01-15T10:00:00.000Z');
  });

  it('trims end of free interval', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00:00'),
      utc('2024-01-15T12:00:00')
    )];
    const busy = [Interval.fromDateTimes(
      utc('2024-01-15T11:00:00'),
      utc('2024-01-15T13:00:00')
    )];
    const result = subtractBusyFromFree(free, busy);
    expect(result).toHaveLength(1);
    expect(result[0].end!.toISO()).toBe('2024-01-15T11:00:00.000Z');
  });
});

describe('rankSlots', () => {
  const baseContext: SchedulingContext = {
    participants: [
      { userId: 'a', timezone: 'UTC', preferredTimeOfDay: 'morning', weight: 1 },
    ],
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minNoticeMinutes: 0,
    maxLookaheadDays: 30,
  };

  it('returns scored slots sorted by score descending', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T08:00:00'),
      utc('2024-01-15T10:00:00')
    )];
    const result = rankSlots(free, baseContext);
    expect(result).toHaveLength(4);
    expect(result[0].score).toBeGreaterThanOrEqual(result[1].score);
  });

  it('returns empty for empty free intervals', () => {
    expect(rankSlots([], baseContext)).toEqual([]);
  });
});

describe('getAvailableSlots', () => {
  const baseContext: SchedulingContext = {
    participants: [
      { userId: 'user-1', timezone: 'UTC', preferredTimeOfDay: 'morning', weight: 1 },
    ],
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minNoticeMinutes: 0,
    maxLookaheadDays: 30,
  };

  it('returns available slots after subtracting busy', () => {
    const now = utc('2024-01-15T09:00:00');

    const result = getAvailableSlots(
      baseContext,
      now,
      () => ({
        bookings: [{
          id: 'b-1', hostId: 'h', guestId: 'g', status: 'confirmed' as const,
          slotStart: utc('2024-01-15T09:30:00'),
          slotEnd: utc('2024-01-15T10:00:00'),
          holdToken: null, paymentIntentId: null,
          createdAt: now, updatedAt: now,
        }],
        holds: [],
        externalBlocks: [],
      }),
      () => [Interval.fromDateTimes(
        utc('2024-01-15T09:00:00'),
        utc('2024-01-15T11:00:00')
      )]
    );

    expect(result.length).toBeGreaterThan(0);
    for (const slot of result) {
      expect(slot.start.toISO()).not.toBe('2024-01-15T09:30:00.000Z');
    }
  });

  it('returns empty when no free intervals', () => {
    const result = getAvailableSlots(
      baseContext,
      utc('2024-01-15T09:00:00'),
      () => ({ bookings: [], holds: [], externalBlocks: [] }),
      () => []
    );
    expect(result).toEqual([]);
  });

  it('filters out slots within notice period', () => {
    const now = utc('2024-01-15T09:00:00');
    const context: SchedulingContext = {
      ...baseContext,
      minNoticeMinutes: 60,
    };

    const result = getAvailableSlots(
      context,
      now,
      () => ({ bookings: [], holds: [], externalBlocks: [] }),
      () => [Interval.fromDateTimes(
        now.plus({ minutes: 30 }),
        now.plus({ minutes: 90 })
      )]
    );

    for (const slot of result) {
      expect(slot.start.toMillis()).toBeGreaterThanOrEqual(
        now.plus({ minutes: 60 }).toMillis()
      );
    }
  });
});
