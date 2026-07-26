import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import { filterByNotice, filterByLookahead } from '../filters';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

describe('filterByNotice', () => {
  const now = utc('2024-01-15T10:00:00');

  it('removes slots within notice period', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ minutes: 5 }), now.plus({ minutes: 35 })),
      Interval.fromDateTimes(now.plus({ minutes: 60 }), now.plus({ minutes: 90 })),
    ];
    const result = filterByNotice(slots, 30, now);
    expect(result).toHaveLength(1);
    expect(result[0].start!.toISO()).toBe(now.plus({ minutes: 60 }).toISO());
  });

  it('keeps slots exactly at cutoff', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ minutes: 30 }), now.plus({ minutes: 60 })),
    ];
    const result = filterByNotice(slots, 30, now);
    expect(result).toHaveLength(1);
  });

  it('returns empty when all slots within notice', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ minutes: 5 }), now.plus({ minutes: 25 })),
    ];
    expect(filterByNotice(slots, 30, now)).toEqual([]);
  });

  it('returns all slots when no notice required', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ minutes: 5 }), now.plus({ minutes: 35 })),
      Interval.fromDateTimes(now.plus({ minutes: 60 }), now.plus({ minutes: 90 })),
    ];
    expect(filterByNotice(slots, 0, now)).toHaveLength(2);
  });
});

describe('filterByLookahead', () => {
  const now = utc('2024-01-15T10:00:00');

  it('removes slots beyond lookahead period', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ days: 30 }), now.plus({ days: 30, hours: 1 })),
      Interval.fromDateTimes(now.plus({ days: 60 }), now.plus({ days: 60, hours: 1 })),
    ];
    const result = filterByLookahead(slots, 45, now);
    expect(result).toHaveLength(1);
  });

  it('keeps slots at exact lookahead boundary', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ days: 30 }), now.plus({ days: 30, hours: 1 })),
    ];
    expect(filterByLookahead(slots, 30, now)).toHaveLength(1);
  });

  it('returns empty when all slots beyond lookahead', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ days: 100 }), now.plus({ days: 100, hours: 1 })),
    ];
    expect(filterByLookahead(slots, 90, now)).toEqual([]);
  });

  it('returns empty when lookahead is 0 (no future slots)', () => {
    const slots = [
      Interval.fromDateTimes(now.plus({ hours: 1 }), now.plus({ hours: 2 })),
    ];
    expect(filterByLookahead(slots, 0, now)).toEqual([]);
  });
});
