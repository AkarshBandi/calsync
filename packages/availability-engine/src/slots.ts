import { Interval, DateTime } from 'luxon';

export interface SlotOptions {
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minTime?: { hour: number; minute: number };
  maxTime?: { hour: number; minute: number };
}

export function findSlots(
  freeIntervals: Interval[],
  options: SlotOptions
): Interval[] {
  const { durationMinutes, bufferBeforeMinutes, bufferAfterMinutes } = options;
  const aligned: Interval[] = [];

  for (const interval of freeIntervals) {
    const start = applyBuffer(interval.start!, bufferBeforeMinutes);
    const end = applyBuffer(interval.end!, -bufferAfterMinutes);
    if (start >= end) continue;

    const effectiveInterval = Interval.fromDateTimes(start, end);
    if (effectiveInterval.length('minutes') < durationMinutes) continue;

    alignAndSlice(effectiveInterval, durationMinutes, aligned);
  }

  return aligned;
}

function applyBuffer(dt: DateTime, bufferMinutes: number): DateTime {
  return dt.plus({ minutes: bufferMinutes });
}

function alignAndSlice(
  interval: Interval,
  durationMinutes: number,
  results: Interval[]
): void {
  const durationMs = durationMinutes * 60 * 1000;
  let cursor = interval.start!;
  const end = interval.end!;

  while (cursor < end) {
    const slotEnd = cursor.plus({ milliseconds: durationMs });
    if (slotEnd > end) break;
    results.push(Interval.fromDateTimes(cursor, slotEnd));
    cursor = cursor.plus({ minutes: 30 });
  }
}

export function findSlotsForDuration(
  intervals: Interval[],
  durationMinutes: number,
  bufferBeforeMinutes: number,
  bufferAfterMinutes: number
): Interval[] {
  return findSlots(intervals, {
    durationMinutes,
    bufferBeforeMinutes,
    bufferAfterMinutes,
  });
}
