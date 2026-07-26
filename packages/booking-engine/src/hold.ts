import { DateTime } from 'luxon';
import type { Hold, Result, Booking } from './types';
import { generateId } from './types';
import { checkConflicts } from './conflict';

export function createHoldLogic(
  slotStart: DateTime,
  slotEnd: DateTime,
  userId: string,
  existingBookings: Booking[],
  existingHolds: Hold[],
  now: DateTime
): Result<Hold> {
  if (slotStart >= slotEnd) {
    return { ok: false, error: 'Invalid slot: start must be before end' };
  }

  const conflicts = checkConflicts(slotStart, slotEnd, existingBookings, existingHolds, now);
  if (conflicts.hasConflict) {
    return { ok: false, error: 'Slot is already booked or held' };
  }

  const hold: Hold = {
    id: generateId(),
    slotStart,
    slotEnd,
    userId,
    status: 'active',
    createdAt: now,
    expiresAt: now.plus({ minutes: 10 }),
  };

  return { ok: true, value: hold };
}

export function extendHoldTTL(
  hold: Hold,
  minutes: number,
  now: DateTime
): Result<Hold> {
  if (hold.status !== 'active') {
    return { ok: false, error: 'Cannot extend non-active hold' };
  }

  if (hold.expiresAt <= now) {
    return { ok: false, error: 'Cannot extend expired hold' };
  }

  const updated: Hold = {
    ...hold,
    expiresAt: now.plus({ minutes }),
  };

  return { ok: true, value: updated };
}

export function releaseHoldLogic(hold: Hold): Hold {
  return { ...hold, status: 'released' };
}

export function getActiveHolds(holds: Hold[], now: DateTime): Hold[] {
  return holds.filter(h => h.status === 'active' && h.expiresAt > now);
}
