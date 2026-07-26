import { DateTime, Interval } from 'luxon';
import type { Hold, Booking } from '@calsync/booking-engine';
import type { ExternalBusyBlock } from '@calsync/calendar-engine';
import type { SlotScore, SchedulingContext, ScoreBreakdown, Participant } from './types';
import { scoreTimePreference, scoreTimezoneFairness, getRoundRobinBonus } from './scoring';
import { filterByNotice, filterByLookahead } from './filters';
import { mergeBusyBlocks } from './merge';

export function rankSlots(
  freeIntervals: Interval[],
  context: SchedulingContext
): SlotScore[] {
  const { durationMinutes, participants, lastMeetingTime } = context;

  const scored: SlotScore[] = [];

  for (const interval of freeIntervals) {
    if (!interval.isValid) continue;
    const intervalStart = interval.start!;
    const intervalEnd = interval.end!;

    let cursor = intervalStart;
    while (cursor.plus({ minutes: durationMinutes }) <= intervalEnd) {
      const slotEnd = cursor.plus({ minutes: durationMinutes });
      const slotHour = cursor.hour + cursor.minute / 60;

      const timePref = participants.length > 0
        ? participants.reduce(
            (sum, p) => sum + scoreTimePreference(slotHour, p.preferredTimeOfDay),
            0
          ) / participants.length
        : 0;

      const tzFairness = scoreTimezoneFairness(cursor, participants);
      const roundRobin = getRoundRobinBonus(slotHour, lastMeetingTime, cursor);

      const breakdown: ScoreBreakdown = {
        timePreference: timePref,
        timezoneFairness: tzFairness,
        roundRobin,
      };

      const totalScore = timePref + tzFairness + roundRobin;

      scored.push({
        start: cursor,
        end: slotEnd,
        score: totalScore,
        breakdown,
      });

      cursor = cursor.plus({ minutes: 30 });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.start.toMillis() - b.start.toMillis());
  return scored;
}

export function getAvailableSlots(
  context: SchedulingContext,
  now: DateTime,
  getBusyData: (userId: string) => {
    bookings: Booking[];
    holds: Hold[];
    externalBlocks: ExternalBusyBlock[];
  },
  expandAndIntersect: (participants: Participant[]) => Interval[]
): SlotScore[] {
  const freeIntervals = expandAndIntersect(context.participants);

  const allBookings: Booking[] = [];
  const allHolds: Hold[] = [];
  const allExternal: ExternalBusyBlock[] = [];

  for (const p of context.participants) {
    const data = getBusyData(p.userId);
    allBookings.push(...data.bookings);
    allHolds.push(...data.holds);
    allExternal.push(...data.externalBlocks);
  }

  const busyIntervals = mergeBusyBlocks(allBookings, allHolds, allExternal);

  const available = subtractBusyFromFree(freeIntervals, busyIntervals);

  const filteredByNotice = filterByNotice(available, context.minNoticeMinutes, now);
  const filtered = filterByLookahead(filteredByNotice, context.maxLookaheadDays, now);

  return rankSlots(filtered, context);
}

export function subtractBusyFromFree(
  freeIntervals: Interval[],
  busyIntervals: Interval[]
): Interval[] {
  const result: Interval[] = [];

  for (const free of freeIntervals) {
    if (!free.isValid) continue;
    const freeStart = free.start!;
    const freeEnd = free.end!;
    let currentStart = freeStart;
    let currentEnd = freeEnd;

    for (const busy of busyIntervals) {
      if (!busy.isValid) continue;
      const busyStart = busy.start!;
      const busyEnd = busy.end!;

      if (busyEnd <= currentStart || busyStart >= currentEnd) continue;

      if (busyStart > currentStart) {
        result.push(Interval.fromDateTimes(currentStart, busyStart));
      }

      if (busyEnd < currentEnd) {
        currentStart = busyEnd;
      } else {
        currentStart = currentEnd;
        break;
      }
    }

    if (currentStart < currentEnd) {
      result.push(Interval.fromDateTimes(currentStart, currentEnd));
    }
  }

  return result;
}
