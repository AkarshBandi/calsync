import { DateTime } from 'luxon';
import type { Hold, Booking, Result } from './types';
import { generateId } from './types';
import { checkConflicts } from './conflict';

export function confirmBookingLogic(
  hold: Hold,
  hostId: string,
  guestId: string,
  existingBookings: Booking[],
  existingHolds: Hold[],
  now: DateTime
): Result<Booking> {
  if (hold.status !== 'active') {
    return { ok: false, error: 'Hold is not active' };
  }

  if (hold.expiresAt <= now) {
    return { ok: false, error: 'Hold has expired' };
  }

  const otherHolds = existingHolds.filter(h => h.id !== hold.id);
  const conflicts = checkConflicts(hold.slotStart, hold.slotEnd, existingBookings, otherHolds, now);
  if (conflicts.hasConflict) {
    return { ok: false, error: 'Slot is no longer available' };
  }

  const booking: Booking = {
    id: generateId(),
    slotStart: hold.slotStart,
    slotEnd: hold.slotEnd,
    hostId,
    guestId,
    status: 'confirmed',
    holdToken: hold.id,
    paymentIntentId: null,
    createdAt: now,
    updatedAt: now,
  };

  return { ok: true, value: booking };
}

export function cancelBookingLogic(booking: Booking): Booking {
  return { ...booking, status: 'cancelled', updatedAt: DateTime.utc() };
}

export function rescheduleBookingLogic(
  booking: Booking,
  newSlotStart: DateTime,
  newSlotEnd: DateTime,
  userId: string,
  existingBookings: Booking[],
  existingHolds: Hold[],
  now: DateTime
): Result<{ cancelledBooking: Booking; newHold: Hold }> {
  if (booking.status !== 'confirmed') {
    return { ok: false, error: 'Can only reschedule confirmed bookings' };
  }

  if (newSlotStart >= newSlotEnd) {
    return { ok: false, error: 'Invalid new slot: start must be before end' };
  }

  const conflicts = checkConflicts(newSlotStart, newSlotEnd, existingBookings, existingHolds, now);
  if (conflicts.hasConflict) {
    return { ok: false, error: 'New slot is not available' };
  }

  const cancelled = cancelBookingLogic(booking);

  const newHold: Hold = {
    id: generateId(),
    slotStart: newSlotStart,
    slotEnd: newSlotEnd,
    userId,
    status: 'active',
    createdAt: now,
    expiresAt: now.plus({ minutes: 10 }),
  };

  return { ok: true, value: { cancelledBooking: cancelled, newHold } };
}
