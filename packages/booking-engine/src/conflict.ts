import { DateTime } from 'luxon';
import type { Hold, Booking, ConflictResult, ConflictItem } from './types';

export function isHoldExpired(hold: Hold, now: DateTime): boolean {
  return hold.expiresAt <= now;
}

export function isHoldActive(hold: Hold, now: DateTime): boolean {
  return hold.status === 'active' && hold.expiresAt > now;
}

function areOverlapping(
  aStart: DateTime,
  aEnd: DateTime,
  bStart: DateTime,
  bEnd: DateTime
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function checkConflicts(
  slotStart: DateTime,
  slotEnd: DateTime,
  bookings: Booking[],
  holds: Hold[],
  now: DateTime
): ConflictResult {
  const conflicts: ConflictItem[] = [];

  if (slotStart >= slotEnd) {
    return { hasConflict: true, conflicts: [] };
  }

  for (const booking of bookings) {
    if (booking.status !== 'confirmed') continue;
    if (areOverlapping(slotStart, slotEnd, booking.slotStart, booking.slotEnd)) {
      conflicts.push({ type: 'booking', id: booking.id });
    }
  }

  for (const hold of holds) {
    if (!isHoldActive(hold, now)) continue;
    if (areOverlapping(slotStart, slotEnd, hold.slotStart, hold.slotEnd)) {
      conflicts.push({ type: 'hold', id: hold.id });
    }
  }

  return { hasConflict: conflicts.length > 0, conflicts };
}
