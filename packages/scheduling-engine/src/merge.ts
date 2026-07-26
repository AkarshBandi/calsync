import { DateTime, Interval } from 'luxon';
import type { Hold, Booking } from '@calsync/booking-engine';
import type { ExternalBusyBlock } from '@calsync/calendar-engine';

export function mergeBusyBlocks(
  bookings: Booking[],
  holds: Hold[],
  externalBlocks: ExternalBusyBlock[]
): Interval[] {
  const intervals: Interval[] = [];

  for (const b of bookings) {
    if (b.status === 'confirmed') {
      intervals.push(Interval.fromDateTimes(b.slotStart, b.slotEnd));
    }
  }

  for (const h of holds) {
    if (h.status === 'active') {
      intervals.push(Interval.fromDateTimes(h.slotStart, h.slotEnd));
    }
  }

  for (const ext of externalBlocks) {
    if (ext.busy) {
      intervals.push(Interval.fromDateTimes(ext.start, ext.end));
    }
  }

  const valid = intervals.filter(i => i.isValid);
  valid.sort((a, b) => a.start!.toMillis() - b.start!.toMillis());

  if (valid.length === 0) return [];

  const merged: Interval[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const last = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.start! <= last.end!) {
      merged[merged.length - 1] = Interval.fromDateTimes(
        last.start!,
        DateTime.max(last.end!, curr.end!)
      );
    } else {
      merged.push(curr);
    }
  }

  return merged;
}
