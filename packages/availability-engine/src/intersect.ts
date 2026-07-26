import { Interval, DateTime } from 'luxon';
import type { WeekMask } from './types';
import { DAYS_IN_WEEK } from './types';

export interface UserIntervals {
  userId: string;
  intervals: Interval[];
}

export function intersectWeekMasks(...masks: WeekMask[]): WeekMask {
  if (masks.length === 0) {
    throw new Error('At least one WeekMask required');
  }
  const result: WeekMask = [...masks[0]];
  for (let i = 1; i < masks.length; i++) {
    for (let d = 0; d < DAYS_IN_WEEK; d++) {
      result[d] &= masks[i][d];
    }
  }
  return result;
}

export function unionWeekMasks(...masks: WeekMask[]): WeekMask {
  if (masks.length === 0) {
    throw new Error('At least one WeekMask required');
  }
  const result: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  for (const mask of masks) {
    for (let d = 0; d < DAYS_IN_WEEK; d++) {
      result[d] |= mask[d];
    }
  }
  return result;
}

export function invertWeekMask(mask: WeekMask): WeekMask {
  const totalBits = (1n << 48n) - 1n;
  const result: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  for (let d = 0; d < DAYS_IN_WEEK; d++) {
    result[d] = (~mask[d]) & totalBits;
  }
  return result;
}

export function subtractWeekMasks(available: WeekMask, busy: WeekMask): WeekMask {
  const result: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  for (let d = 0; d < DAYS_IN_WEEK; d++) {
    result[d] = available[d] & (~busy[d]);
  }
  return result;
}

export function intersectAvailability(users: UserIntervals[]): Interval[] {
  if (users.length === 0) return [];
  if (users.length === 1) return users[0].intervals;

  type Event = { time: DateTime; delta: number };
  const events: Event[] = [];

  for (const user of users) {
    for (const interval of user.intervals) {
      events.push({ time: interval.start!, delta: 1 });
      events.push({ time: interval.end!, delta: -1 });
    }
  }

  events.sort((a, b) => {
    const diff = a.time.toMillis() - b.time.toMillis();
    if (diff !== 0) return diff;
    return a.delta - b.delta;
  });

  const result: Interval[] = [];
  let depth = 0;
  let overlapStart: DateTime | null = null;
  const n = users.length;

  for (const event of events) {
    const prevDepth = depth;
    depth += event.delta;

    if (prevDepth < n && depth === n) {
      overlapStart = event.time;
    } else if (prevDepth === n && depth < n) {
      if (overlapStart && overlapStart < event.time) {
        result.push(Interval.fromDateTimes(overlapStart, event.time));
      }
      overlapStart = null;
    }
  }

  return result;
}
