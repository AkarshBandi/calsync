import { DateTime, Interval } from 'luxon';

export function filterByNotice(
  slots: Interval[],
  minNoticeMinutes: number,
  now: DateTime
): Interval[] {
  const cutoff = now.plus({ minutes: minNoticeMinutes });
  return slots.filter(s => s.isValid && s.start! >= cutoff);
}

export function filterByLookahead(
  slots: Interval[],
  maxLookaheadDays: number,
  now: DateTime
): Interval[] {
  const maxDate = now.plus({ days: maxLookaheadDays });
  return slots.filter(s => s.isValid && s.start! <= maxDate);
}
