import { DateTime, Interval } from 'luxon';

export type DayMask = bigint;

export type WeekMask = [
  DayMask, DayMask, DayMask, DayMask, DayMask, DayMask, DayMask
];

export const SLOTS_PER_DAY = 48n;
export const DAYS_IN_WEEK = 7;

export function emptyDayMask(): DayMask {
  return 0n;
}

export function fullDayMask(): DayMask {
  return (1n << SLOTS_PER_DAY) - 1n;
}

export function emptyWeekMask(): WeekMask {
  return [0n, 0n, 0n, 0n, 0n, 0n, 0n];
}

export function fullWeekMask(): WeekMask {
  const full = fullDayMask();
  return [full, full, full, full, full, full, full];
}

export interface TimeRange {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
}

export interface AvailabilitySchedule {
  id: string;
  userId: string;
  name: string;
  timezone: string;
  weekMask: WeekMask;
  dateOverrides: DateOverride[];
  bufferBefore: number;
  bufferAfter: number;
}

export interface DateOverride {
  date: string;
  weekMask: WeekMask | null;
}

export type SlotResult = Interval;
