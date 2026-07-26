import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import { intersectAvailability } from '../intersect';
import type { UserIntervals } from '../intersect';

function i(start: string, end: string): Interval {
  return Interval.fromDateTimes(
    DateTime.fromISO(start, { zone: 'UTC' }),
    DateTime.fromISO(end, { zone: 'UTC' })
  );
}

describe('intersectAvailability', () => {
  it('empty users returns empty array', () => {
    expect(intersectAvailability([])).toEqual([]);
  });

  it('single user returns their intervals unchanged', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T17:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('two users with full overlap returns the full overlap', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T17:00')] },
      { userId: 'b', intervals: [i('2024-01-15T09:00', '2024-01-15T17:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('two users with partial overlap returns the overlapping portion', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T17:00')] },
      { userId: 'b', intervals: [i('2024-01-15T12:00', '2024-01-15T20:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISO()).toBe('2024-01-15T12:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('two users with no overlap returns empty', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T12:00')] },
      { userId: 'b', intervals: [i('2024-01-15T14:00', '2024-01-15T17:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toEqual([]);
  });

  it('two users with adjacent boundaries does not create zero-length overlap', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T12:00')] },
      { userId: 'b', intervals: [i('2024-01-15T12:00', '2024-01-15T17:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toEqual([]);
  });

  it('three users intersection works', () => {
    const users: UserIntervals[] = [
      { userId: 'a', intervals: [i('2024-01-15T09:00', '2024-01-15T17:00')] },
      { userId: 'b', intervals: [i('2024-01-15T12:00', '2024-01-15T20:00')] },
      { userId: 'c', intervals: [i('2024-01-15T10:00', '2024-01-15T15:00')] },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISO()).toBe('2024-01-15T12:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-15T15:00:00.000Z');
  });

  it('user with multiple intervals intersects each correctly', () => {
    const users: UserIntervals[] = [
      {
        userId: 'a',
        intervals: [
          i('2024-01-15T09:00', '2024-01-15T12:00'),
          i('2024-01-15T14:00', '2024-01-15T17:00'),
        ],
      },
      {
        userId: 'b',
        intervals: [i('2024-01-15T10:00', '2024-01-15T16:00')],
      },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(2);
    expect(result[0].start.toISO()).toBe('2024-01-15T10:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-15T12:00:00.000Z');
    expect(result[1].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(result[1].end.toISO()).toBe('2024-01-15T16:00:00.000Z');
  });

  it('handles intervals that span midnight', () => {
    const users: UserIntervals[] = [
      {
        userId: 'a',
        intervals: [i('2024-01-15T22:00', '2024-01-16T04:00')],
      },
      {
        userId: 'b',
        intervals: [i('2024-01-15T23:00', '2024-01-16T06:00')],
      },
    ];
    const result = intersectAvailability(users);
    expect(result).toHaveLength(1);
    expect(result[0].start.toISO()).toBe('2024-01-15T23:00:00.000Z');
    expect(result[0].end.toISO()).toBe('2024-01-16T04:00:00.000Z');
  });
});
