import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { confirmBookingLogic, cancelBookingLogic, rescheduleBookingLogic } from '../booking';
import type { Hold, Booking } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function makeHold(overrides: Partial<Hold> = {}): Hold {
  return {
    id: 'hold-1',
    slotStart: utc('2024-01-15T10:00'),
    slotEnd: utc('2024-01-15T11:00'),
    userId: 'guest-1',
    status: 'active',
    createdAt: utc('2024-01-15T09:00'),
    expiresAt: utc('2024-01-15T10:10'),
    ...overrides,
  };
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    slotStart: utc('2024-01-15T10:00'),
    slotEnd: utc('2024-01-15T11:00'),
    hostId: 'host-1',
    guestId: 'guest-1',
    status: 'confirmed',
    holdToken: 'hold-1',
    paymentIntentId: null,
    createdAt: utc('2024-01-15T09:00'),
    updatedAt: utc('2024-01-15T09:00'),
    ...overrides,
  };
}

const now = utc('2024-01-15T09:35');

describe('confirmBookingLogic', () => {
  it('confirms valid active hold', () => {
    const hold = makeHold();
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', [], [], now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('confirmed');
    expect(result.value.hostId).toBe('host-1');
    expect(result.value.guestId).toBe('guest-1');
    expect(result.value.holdToken).toBe(hold.id);
    expect(result.value.slotStart).toEqual(hold.slotStart);
    expect(result.value.slotEnd).toEqual(hold.slotEnd);
  });

  it('fails if hold is not active', () => {
    const hold = makeHold({ status: 'consumed' });
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', [], [], now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('Hold is not active');
  });

  it('fails if hold is expired', () => {
    const hold = makeHold({ expiresAt: utc('2024-01-15T09:00') });
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', [], [], now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('Hold has expired');
  });

  it('fails if slot was taken by another booking during hold', () => {
    const hold = makeHold();
    const existingBookings = [makeBooking({ id: 'other-booking', holdToken: 'other-hold' })];
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', existingBookings, [], now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('Slot is no longer available');
  });

  it('ignores other holds (same user, different slot) when checking conflicts', () => {
    const hold = makeHold();
    const otherHolds = [makeHold({ id: 'hold-2', slotStart: utc('2024-01-15T14:00'), slotEnd: utc('2024-01-15T15:00') })];
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', [], otherHolds, now);
    // Different slot, no conflict
    expect(result.ok).toBe(true);
  });
});

describe('cancelBookingLogic', () => {
  it('cancels a confirmed booking', () => {
    const booking = makeBooking();
    const cancelled = cancelBookingLogic(booking);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.id).toBe(booking.id);
  });
});

describe('rescheduleBookingLogic', () => {
  it('cancels old booking and creates new hold', () => {
    const booking = makeBooking();
    const result = rescheduleBookingLogic(
      booking,
      utc('2024-01-15T14:00'),
      utc('2024-01-15T15:00'),
      'guest-1',
      [],
      [],
      now
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.cancelledBooking.status).toBe('cancelled');
    expect(result.value.newHold.status).toBe('active');
    expect(result.value.newHold.slotStart).toEqual(utc('2024-01-15T14:00'));
    expect(result.value.newHold.expiresAt).toEqual(now.plus({ minutes: 10 }));
  });

  it('fails if original booking is already cancelled', () => {
    const booking = makeBooking({ status: 'cancelled' });
    const result = rescheduleBookingLogic(
      booking,
      utc('2024-01-15T14:00'),
      utc('2024-01-15T15:00'),
      'guest-1',
      [],
      [],
      now
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('only reschedule confirmed');
  });

  it('fails if new slot conflicts with existing booking', () => {
    const booking = makeBooking();
    const existingBookings = [makeBooking({ id: 'existing-booking', slotStart: utc('2024-01-15T14:00'), slotEnd: utc('2024-01-15T15:00') })];
    const result = rescheduleBookingLogic(
      booking,
      utc('2024-01-15T14:00'),
      utc('2024-01-15T15:00'),
      'guest-1',
      existingBookings,
      [],
      now
    );
    expect(result.ok).toBe(false);
  });

  it('fails for invalid new slot', () => {
    const booking = makeBooking();
    const result = rescheduleBookingLogic(
      booking,
      utc('2024-01-15T15:00'),
      utc('2024-01-15T14:00'),
      'guest-1',
      [],
      [],
      now
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('Invalid');
  });
});
