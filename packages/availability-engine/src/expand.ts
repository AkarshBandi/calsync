import { DateTime, Interval } from 'luxon';
import type { DayMask, WeekMask, DateOverride } from './types';
import { dayOfWeekToIndex } from './bitmask';
import { decodeDayMask } from './bitmask';

export interface ExpandOptions {
  dateFrom: DateTime;
  dateTo: DateTime;
  timezone: string;
}

export function expandDayMaskToIntervals(
  mask: DayMask,
  date: DateTime
): Interval[] {
  if (mask === 0n) return [];
  const ranges = decodeDayMask(mask);
  const results: Interval[] = [];
  for (const r of ranges) {
    const start = date.set({
      hour: r.startHour,
      minute: r.startMinute,
      second: 0,
      millisecond: 0,
    });
    const end = date.set({
      hour: r.endHour,
      minute: r.endMinute,
      second: 0,
      millisecond: 0,
    });
    if (!start.isValid || !end.isValid) continue;
    if (start >= end) continue;
    results.push(Interval.fromDateTimes(start, end));
  }
  return results;
}

export function resolveEffectiveMask(
  weekMask: WeekMask,
  dateOverrides: DateOverride[],
  date: DateTime
): DayMask {
  const dateStr = date.toISODate();
  const override = dateOverrides.find(o => o.date === dateStr);
  if (override) {
    if (override.weekMask === null) {
      return 0n;
    }
    const dow = dayOfWeekToIndex(date);
    return override.weekMask[dow];
  }
  const dow = dayOfWeekToIndex(date);
  return weekMask[dow];
}

export function expandToIntervals(
  weekMask: WeekMask,
  dateOverrides: DateOverride[],
  dateFrom: DateTime,
  dateTo: DateTime,
  _timezone: string
): Interval[] {
  const tzDateFrom = dateFrom.startOf('day');
  const tzDateTo = dateTo.startOf('day');
  const results: Interval[] = [];
  let current = tzDateFrom;

  while (current <= tzDateTo) {
    const dayMask = resolveEffectiveMask(weekMask, dateOverrides, current);
    if (dayMask !== 0n) {
      const intervals = expandDayMaskToIntervals(dayMask, current);
      results.push(...intervals);
    }
    current = current.plus({ days: 1 });
  }

  return results;
}

export function convertToUtc(
  intervals: Interval[],
  _timezone: string
): Interval[] {
  return intervals.map(interval => {
    const start = interval.start!.setZone('utc');
    const end = interval.end!.setZone('utc');
    return Interval.fromDateTimes(start, end);
  });
}
