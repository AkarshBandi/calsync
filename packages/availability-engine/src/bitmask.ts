import { DateTime } from 'luxon';
import type { DayMask, WeekMask, TimeRange } from './types';
import { SLOTS_PER_DAY, DAYS_IN_WEEK } from './types';

function timeToSlot(hour: number, minute: number): bigint {
  return BigInt(hour * 2 + Math.floor(minute / 30));
}

function slotToTime(slot: bigint): { hour: number; minute: number } {
  const s = Number(slot);
  return { hour: Math.floor(s / 2), minute: (s % 2) * 30 };
}

export function encodeDayMask(ranges: TimeRange[]): DayMask {
  let mask = 0n;
  for (const r of ranges) {
    const start = timeToSlot(r.startHour, r.startMinute);
    const end = timeToSlot(r.endHour, r.endMinute);
    if (start >= end || end > SLOTS_PER_DAY || start < 0n) continue;
    const length = end - start;
    mask |= ((1n << length) - 1n) << start;
  }
  return mask;
}

export function decodeDayMask(mask: DayMask): TimeRange[] {
  const ranges: TimeRange[] = [];
  let i = 0n;
  while (i < SLOTS_PER_DAY) {
    if ((mask & (1n << i)) !== 0n) {
      const start = i;
      while (i < SLOTS_PER_DAY && (mask & (1n << i)) !== 0n) {
        i++;
      }
      const end = i;
      const { hour: sh, minute: sm } = slotToTime(start);
      const { hour: eh, minute: em } = slotToTime(end);
      ranges.push({
        startHour: sh, startMinute: sm,
        endHour: eh, endMinute: em,
      });
    } else {
      i++;
    }
  }
  return ranges;
}

export function encodeWeekMask(
  dayRanges: Record<number, TimeRange[]>
): WeekMask {
  const mask: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  for (let d = 0; d < DAYS_IN_WEEK; d++) {
    const ranges = dayRanges[d];
    if (ranges && ranges.length > 0) {
      mask[d] = encodeDayMask(ranges);
    }
  }
  return mask;
}

export function decodeWeekMask(mask: WeekMask): Record<number, TimeRange[]> {
  const result: Record<number, TimeRange[]> = {};
  for (let d = 0; d < DAYS_IN_WEEK; d++) {
    const ranges = decodeDayMask(mask[d]);
    if (ranges.length > 0) {
      result[d] = ranges;
    }
  }
  return result;
}

export function dayOfWeekToIndex(dt: DateTime): number {
  return (dt.weekday - 1) % DAYS_IN_WEEK;
}
