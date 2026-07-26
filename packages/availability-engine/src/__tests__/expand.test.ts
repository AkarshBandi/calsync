import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import {
  expandDayMaskToIntervals,
  expandToIntervals,
  convertToUtc,
  resolveEffectiveMask,
} from '../expand';
import { emptyDayMask, emptyWeekMask } from '../types';
import { encodeDayMask } from '../bitmask';
import type { WeekMask, DateOverride } from '../types';

const weekday9to5: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
const mon9to5 = encodeDayMask([
  { startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 },
]);
const wed9to5 = encodeDayMask([
  { startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 },
]);
weekday9to5[0] = mon9to5; // Monday
weekday9to5[2] = wed9to5; // Wednesday

describe('expandDayMaskToIntervals', () => {
  it('empty mask returns empty array', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    expect(expandDayMaskToIntervals(0n, date)).toEqual([]);
  });

  it('single range expands to interval on given date', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'America/New_York' });
    const mask = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const intervals = expandDayMaskToIntervals(mask, date);
    expect(intervals).toHaveLength(1);
    expect(intervals[0].start.toISO()).toBe('2024-01-15T09:00:00.000-05:00');
    expect(intervals[0].end.toISO()).toBe('2024-01-15T17:00:00.000-05:00');
  });
});

describe('resolveEffectiveMask', () => {
  const monMask = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
  const tueMask = encodeDayMask([{ startHour: 10, startMinute: 0, endHour: 16, endMinute: 0 }]);
  const weekMask: WeekMask = [monMask, tueMask, 0n, 0n, 0n, 0n, 0n];

  it('uses regular weekMask when no override exists', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'UTC' }); // Monday
    const result = resolveEffectiveMask(weekMask, [], date);
    expect(result).toBe(monMask);
  });

  it('override weekMask replaces regular mask', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'UTC' }); // Monday
    const overrideMask: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
    overrideMask[0] = encodeDayMask([{ startHour: 13, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: overrideMask },
    ];
    const result = resolveEffectiveMask(weekMask, overrides, date);
    expect(result).toBe(overrideMask[0]);
  });

  it('override with null returns 0n (unavailable)', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'UTC' }); // Monday
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: null },
    ];
    const result = resolveEffectiveMask(weekMask, overrides, date);
    expect(result).toBe(0n);
  });

  it('override only affects the specified date, not adjacent dates', () => {
    const monday = DateTime.fromISO('2024-01-15', { zone: 'UTC' }); // Monday
    const tuesday = DateTime.fromISO('2024-01-16', { zone: 'UTC' }); // Tuesday
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: null },
    ];
    expect(resolveEffectiveMask(weekMask, overrides, monday)).toBe(0n);
    expect(resolveEffectiveMask(weekMask, overrides, tuesday)).toBe(tueMask);
  });
});

describe('expandToIntervals', () => {
  it('expands Monday+Wednesday 9-5 over one week', () => {
    const dateFrom = DateTime.fromISO('2024-01-15', { zone: 'UTC' }); // Monday
    const dateTo = DateTime.fromISO('2024-01-21', { zone: 'UTC' }); // Sunday
    const intervals = expandToIntervals(weekday9to5, [], dateFrom, dateTo, 'UTC');
    expect(intervals).toHaveLength(2); // Mon + Wed
    expect(intervals[0].start.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(intervals[1].start.toISO()).toBe('2024-01-17T09:00:00.000Z');
  });

  it('dateOverride replaces availability on that day', () => {
    const overrideMask: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
    overrideMask[0] = encodeDayMask([{ startHour: 13, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: overrideMask },
    ];
    const dateFrom = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    const dateTo = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    const intervals = expandToIntervals(weekday9to5, overrides, dateFrom, dateTo, 'UTC');
    expect(intervals).toHaveLength(1);
    // Should be 13-17, not 9-17
    expect(intervals[0].start.toISO()).toBe('2024-01-15T13:00:00.000Z');
  });

  it('dateOverride null makes user unavailable all day', () => {
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: null },
    ];
    const dateFrom = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    const dateTo = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    const intervals = expandToIntervals(weekday9to5, overrides, dateFrom, dateTo, 'UTC');
    expect(intervals).toHaveLength(0);
  });

  it('empty weekMask returns empty array', () => {
    const dateFrom = DateTime.fromISO('2024-01-15', { zone: 'UTC' });
    const dateTo = DateTime.fromISO('2024-01-21', { zone: 'UTC' });
    const intervals = expandToIntervals(
      emptyWeekMask(), [], dateFrom, dateTo, 'UTC'
    );
    expect(intervals).toEqual([]);
  });

  it('different timezone shifts intervals by offset', () => {
    const fullDay: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
    fullDay[0] = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const dateFrom = DateTime.fromISO('2024-01-15', { zone: 'Asia/Kolkata' });
    const dateTo = DateTime.fromISO('2024-01-15', { zone: 'Asia/Kolkata' });
    const intervals = expandToIntervals(fullDay, [], dateFrom, dateTo, 'Asia/Kolkata');
    // expand returns intervals in local time: 9am IST = 09:00+05:30
    expect(intervals[0].start.toISO()).toBe('2024-01-15T09:00:00.000+05:30');
    expect(intervals[0].end.toISO()).toBe('2024-01-15T17:00:00.000+05:30');
  });
});

describe('convertToUtc', () => {
  it('converts IST intervals to UTC', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'Asia/Kolkata' });
    const mask = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const localIntervals = expandDayMaskToIntervals(mask, date);
    const utcIntervals = convertToUtc(localIntervals, 'Asia/Kolkata');
    expect(utcIntervals[0].start.toISO()).toBe('2024-01-15T03:30:00.000Z');
    expect(utcIntervals[0].end.toISO()).toBe('2024-01-15T11:30:00.000Z');
  });

  it('converts EST intervals to UTC', () => {
    const date = DateTime.fromISO('2024-01-15', { zone: 'America/New_York' });
    const mask = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const localIntervals = expandDayMaskToIntervals(mask, date);
    const utcIntervals = convertToUtc(localIntervals, 'America/New_York');
    // 9am EST = 14:00 UTC, 5pm EST = 22:00 UTC
    expect(utcIntervals[0].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(utcIntervals[0].end.toISO()).toBe('2024-01-15T22:00:00.000Z');
  });

  it('empty array returns empty array', () => {
    expect(convertToUtc([], 'UTC')).toEqual([]);
  });
});
