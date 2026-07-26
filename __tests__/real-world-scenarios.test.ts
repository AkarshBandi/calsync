import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import {
  encodeDayMask,
  encodeWeekMask,
  expandDayMaskToIntervals,
  expandToIntervals,
  convertToUtc,
  intersectAvailability,
  findSlotsForDuration,
} from '@calsync/availability-engine';
import type { WeekMask, DateOverride, UserIntervals } from '@calsync/availability-engine';
import {
  checkConflicts,
  createHoldLogic,
  confirmBookingLogic,
  cancelBookingLogic,
  isHoldExpired,
  getActiveHolds,
  cleanupExpiredHolds,
  markAsExpired,
} from '@calsync/booking-engine';
import type { Hold, Booking } from '@calsync/booking-engine';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function localDate(date: string, timezone: string): DateTime {
  return DateTime.fromISO(date, { zone: timezone });
}

function makeHold(overrides: Partial<Hold> = {}): Hold {
  return {
    id: 'hold-1',
    slotStart: utc('2024-01-15T10:00'),
    slotEnd: utc('2024-01-15T11:00'),
    userId: 'user-1',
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

// ──────────────────────────────────────────────
// Scenario 1: IST + EST — no overlap
// ──────────────────────────────────────────────
describe('Scenario 1: IST + EST — no overlap (real-world timezone test)', () => {
  it('9am-5pm IST (3:30-11:30 UTC) and 9am-5pm EST (14:00-22:00 UTC) have zero overlap', () => {
    const weekMaskA = buildWeekMask(0, 9, 0, 17, 0);
    const weekMaskB = buildWeekMask(0, 9, 0, 17, 0);

    const aliceFrom = localDate('2024-01-15', 'Asia/Kolkata');
    const aliceTo = localDate('2024-01-15', 'Asia/Kolkata');
    const bobFrom = localDate('2024-01-15', 'America/New_York');
    const bobTo = localDate('2024-01-15', 'America/New_York');

    const intervalsA = expandToIntervals(weekMaskA, [], aliceFrom, aliceTo, 'Asia/Kolkata');
    const intervalsB = expandToIntervals(weekMaskB, [], bobFrom, bobTo, 'America/New_York');

    const utcA = convertToUtc(intervalsA, 'Asia/Kolkata');
    const utcB = convertToUtc(intervalsB, 'America/New_York');

    // 9am IST = 3:30 UTC
    expect(utcA[0].start.toISO()).toBe('2024-01-15T03:30:00.000Z');
    expect(utcA[0].end.toISO()).toBe('2024-01-15T11:30:00.000Z');

    // 9am EST = 14:00 UTC
    expect(utcB[0].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(utcB[0].end.toISO()).toBe('2024-01-15T22:00:00.000Z');

    const users: UserIntervals[] = [
      { userId: 'alice', intervals: utcA },
      { userId: 'bob', intervals: utcB },
    ];

    const common = intersectAvailability(users);
    expect(common).toEqual([]);
  });
});

// ──────────────────────────────────────────────
// Scenario 2: IST + EST — with overlap
// ──────────────────────────────────────────────
describe('Scenario 2: IST + EST — find common slots with adjusted schedules', () => {
  it('Alice 6pm-10pm IST (12:30-16:30 UTC) x Bob 9am-12pm EST (14:00-17:00 UTC) → overlap 14:00-16:30 UTC', () => {
    const aliceMask = buildWeekMask(0, 18, 0, 22, 0);
    const bobMask = buildWeekMask(0, 9, 0, 12, 0);

    const aliceFrom = localDate('2024-01-15', 'Asia/Kolkata');
    const aliceTo = localDate('2024-01-15', 'Asia/Kolkata');
    const bobFrom = localDate('2024-01-15', 'America/New_York');
    const bobTo = localDate('2024-01-15', 'America/New_York');

    const aliceLocal = expandToIntervals(aliceMask, [], aliceFrom, aliceTo, 'Asia/Kolkata');
    const bobLocal = expandToIntervals(bobMask, [], bobFrom, bobTo, 'America/New_York');

    const aliceUTC = convertToUtc(aliceLocal, 'Asia/Kolkata');
    const bobUTC = convertToUtc(bobLocal, 'America/New_York');

    const common = intersectAvailability([
      { userId: 'alice', intervals: aliceUTC },
      { userId: 'bob', intervals: bobUTC },
    ]);

    expect(common).toHaveLength(1);
    expect(common[0].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(common[0].end.toISO()).toBe('2024-01-15T16:30:00.000Z');

    // Generate 30-min slots
    const slots = findSlotsForDuration(common, 30, 0, 0);
    expect(slots).toHaveLength(5); // 14:00, 14:30, 15:00, 15:30, 16:00

    // First slot should be 14:00-14:30 UTC
    expect(slots[0].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(slots[0].end.toISO()).toBe('2024-01-15T14:30:00.000Z');

    // In Alice's timezone: 7:30pm-8pm IST
    expect(slots[0].start.setZone('Asia/Kolkata').toISO()).toBe('2024-01-15T19:30:00.000+05:30');

    // In Bob's timezone: 9am-9:30am EST
    expect(slots[0].start.setZone('America/New_York').toISO()).toBe('2024-01-15T09:00:00.000-05:00');
  });
});

// ──────────────────────────────────────────────
// Scenario 3: Full booking flow
// ──────────────────────────────────────────────
describe('Scenario 3: Full booking flow — find slot → hold → confirm → cancel', () => {
  const now = utc('2024-01-15T09:00');

  it('creates hold for a slot, confirms it, then cancels it', () => {
    // Step 1: Create hold for 14:00-14:30
    const holdResult = createHoldLogic(
      utc('2024-01-15T14:00'),
      utc('2024-01-15T14:30'),
      'guest-1',
      [],
      [],
      now
    );
    expect(holdResult.ok).toBe(true);
    if (!holdResult.ok) return;
    const hold = holdResult.value;
    expect(hold.status).toBe('active');
    expect(hold.expiresAt).toEqual(now.plus({ minutes: 10 }));

    // Step 2: Confirm the hold
    const confirmResult = confirmBookingLogic(
      hold,
      'host-1',
      'guest-1',
      [],
      [hold],
      now
    );
    expect(confirmResult.ok).toBe(true);
    if (!confirmResult.ok) return;
    const booking = confirmResult.value;
    expect(booking.status).toBe('confirmed');
    expect(booking.hostId).toBe('host-1');
    expect(booking.guestId).toBe('guest-1');

    // Step 3: Cancel the booking
    const cancelled = cancelBookingLogic(booking);
    expect(cancelled.status).toBe('cancelled');

    // Step 4: Slot should now be available — can create a new hold
    const newHoldResult = createHoldLogic(
      utc('2024-01-15T14:00'),
      utc('2024-01-15T14:30'),
      'guest-2',
      [cancelled], // cancelled booking doesn't block
      [],
      now
    );
    expect(newHoldResult.ok).toBe(true);
  });
});

// ──────────────────────────────────────────────
// Scenario 4: Double-booking prevention
// ──────────────────────────────────────────────
describe('Scenario 4: Double-booking prevention', () => {
  const now = utc('2024-01-15T09:00');

  it('two users cannot hold the same slot', () => {
    const slotStart = utc('2024-01-15T14:00');
    const slotEnd = utc('2024-01-15T14:30');

    // User A creates hold
    const holdA = createHoldLogic(slotStart, slotEnd, 'user-a', [], [], now);
    expect(holdA.ok).toBe(true);

    // User B tries to create hold for same slot — should fail
    const holdB = createHoldLogic(slotStart, slotEnd, 'user-b', [], holdA.ok ? [holdA.value] : [], now);
    expect(holdB.ok).toBe(false);

    // User A confirms booking
    if (!holdA.ok) return;
    const booking = confirmBookingLogic(holdA.value, 'host-1', 'user-a', [], [holdA.value], now);
    expect(booking.ok).toBe(true);

    // User B tries another hold (even with expired holdA excluded) — fails because booking exists
    const holdC = createHoldLogic(slotStart, slotEnd, 'user-b',
      booking.ok ? [booking.value] : [],
      [],
      now
    );
    expect(holdC.ok).toBe(false);
  });

  it('cannot confirm expired hold', () => {
    const hold = makeHold({
      id: 'expired-hold',
      expiresAt: utc('2024-01-15T08:00'), // expired
    });
    const result = confirmBookingLogic(hold, 'host-1', 'guest-1', [], [hold], utc('2024-01-15T09:00'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Hold has expired');
    }
  });
});

// ──────────────────────────────────────────────
// Scenario 5: Hold lifecycle — expiry → slot reuse
// ──────────────────────────────────────────────
describe('Scenario 5: Hold expiry — slot returns to pool', () => {
  const createdAt = utc('2024-01-15T09:00');
  const hold = makeHold({
    id: 'hold-expiry',
    createdAt,
    expiresAt: utc('2024-01-15T09:10'), // 10-min TTL
  });

  it('getActiveHolds excludes expired holds', () => {
    const beforeExpiry = utc('2024-01-15T09:05');
    expect(isHoldExpired(hold, beforeExpiry)).toBe(false);

    // Active at 09:05
    const activeBefore = getActiveHolds([hold], beforeExpiry);
    expect(activeBefore).toHaveLength(1);

    // After expiry at 09:11
    const afterExpiry = utc('2024-01-15T09:11');
    expect(isHoldExpired(hold, afterExpiry)).toBe(true);

    const activeAfter = getActiveHolds([hold], afterExpiry);
    expect(activeAfter).toHaveLength(0);
  });

  it('cleanup detects expired holds', () => {
    const afterExpiry = utc('2024-01-15T09:11');
    const expired = cleanupExpiredHolds([hold], afterExpiry);
    expect(expired).toHaveLength(1);
    expect(expired[0].id).toBe('hold-expiry');

    const cleaned = markAsExpired(expired[0]);
    expect(cleaned.status).toBe('expired');
  });

  it('new user can hold slot after original hold expires', () => {
    const afterExpiry = utc('2024-01-15T09:11');
    const newHoldResult = createHoldLogic(
      hold.slotStart,
      hold.slotEnd,
      'user-b',
      [],
      [markAsExpired(hold)], // expired hold doesn't block
      afterExpiry
    );
    expect(newHoldResult.ok).toBe(true);
  });
});

// ──────────────────────────────────────────────
// Scenario 6: Buffer effects
// ──────────────────────────────────────────────
describe('Scenario 6: Buffer before/after meetings', () => {
  it('30min buffer before shifts first slot later', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00'),
      utc('2024-01-15T12:00')
    )];
    const slots = findSlotsForDuration(free, 30, 30, 0);
    // Effective start: 9:30
    expect(slots[0].start.toISO()).toBe('2024-01-15T09:30:00.000Z');
    expect(slots).toHaveLength(5);
  });

  it('buffer after subtracts from end — last slot ends before buffer', () => {
    const free = [Interval.fromDateTimes(
      utc('2024-01-15T09:00'),
      utc('2024-01-15T12:00')
    )];
    const slots = findSlotsForDuration(free, 30, 0, 60);
    // Effective end: 11:00
    // Last slot: 10:30-11:00
    expect(slots).toHaveLength(4);
    expect(slots[3].start.toISO()).toBe('2024-01-15T10:30:00.000Z');
    expect(slots[3].end.toISO()).toBe('2024-01-15T11:00:00.000Z');
  });
});

// ──────────────────────────────────────────────
// Scenario 7: Three-way intersection
// ──────────────────────────────────────────────
describe('Scenario 7: Three-user group scheduling', () => {
  it('finds common slot across 3 users with different timezones', () => {
    // Alice: IST, Mon 9am-5pm → 3:30-11:30 UTC
    // Bob: EST, Mon 10am-4pm → 15:00-21:00 UTC
    // Carol: PST, Mon 8am-12pm → 16:00-20:00 UTC

    const alice = convertToUtc(
      expandToIntervals(buildWeekMask(0, 9, 0, 17, 0), [], localDate('2024-01-15', 'Asia/Kolkata'), localDate('2024-01-15', 'Asia/Kolkata'), 'Asia/Kolkata'),
      'Asia/Kolkata'
    );
    const bob = convertToUtc(
      expandToIntervals(buildWeekMask(0, 10, 0, 16, 0), [], localDate('2024-01-15', 'America/New_York'), localDate('2024-01-15', 'America/New_York'), 'America/New_York'),
      'America/New_York'
    );
    const carol = convertToUtc(
      expandToIntervals(buildWeekMask(0, 8, 0, 12, 0), [], localDate('2024-01-15', 'America/Los_Angeles'), localDate('2024-01-15', 'America/Los_Angeles'), 'America/Los_Angeles'),
      'America/Los_Angeles'
    );

    const common = intersectAvailability([
      { userId: 'alice', intervals: alice },
      { userId: 'bob', intervals: bob },
      { userId: 'carol', intervals: carol },
    ]);

    // Alice: 3:30-11:30 UTC
    // Bob: 15:00-21:00 UTC
    // Carol: 16:00-20:00 UTC
    // Bob ∩ Carol: 16:00-20:00 UTC
    // Alice ∩ Bob ∩ Carol: Alice ends at 11:30, Bob starts at 15:00 → NO overlap
    expect(common).toEqual([]);
  });

  it('finds common slot when all three overlap', () => {
    // Alice: IST, 6pm-10pm → 12:30-16:30 UTC
    // Bob: EST, 9am-12pm → 14:00-17:00 UTC
    // Carol: PST, 6am-9am → 14:00-17:00 UTC

    const alice = convertToUtc(
      expandToIntervals(buildWeekMask(0, 18, 0, 22, 0), [], localDate('2024-01-15', 'Asia/Kolkata'), localDate('2024-01-15', 'Asia/Kolkata'), 'Asia/Kolkata'),
      'Asia/Kolkata'
    );
    const bob = convertToUtc(
      expandToIntervals(buildWeekMask(0, 9, 0, 12, 0), [], localDate('2024-01-15', 'America/New_York'), localDate('2024-01-15', 'America/New_York'), 'America/New_York'),
      'America/New_York'
    );
    const carol = convertToUtc(
      expandToIntervals(buildWeekMask(0, 6, 0, 9, 0), [], localDate('2024-01-15', 'America/Los_Angeles'), localDate('2024-01-15', 'America/Los_Angeles'), 'America/Los_Angeles'),
      'America/Los_Angeles'
    );

    const common = intersectAvailability([
      { userId: 'alice', intervals: alice },
      { userId: 'bob', intervals: bob },
      { userId: 'carol', intervals: carol },
    ]);

    // Alice: 12:30-16:30 UTC
    // Bob: 14:00-17:00 UTC
    // Carol: 14:00-17:00 UTC
    // All three overlap at 14:00-16:30 UTC
    expect(common).toHaveLength(1);
    expect(common[0].start.toISO()).toBe('2024-01-15T14:00:00.000Z');
    expect(common[0].end.toISO()).toBe('2024-01-15T16:30:00.000Z');
  });
});

// ──────────────────────────────────────────────
// Scenario 8: Date overrides
// ──────────────────────────────────────────────
describe('Scenario 8: Date overrides', () => {
  it('overrides replace weekly schedule for specific dates', () => {
    const weekMask = buildWeekMask(0, 9, 0, 17, 0); // Mon 9-5
    const overrideMask = buildWeekMask(0, 13, 0, 17, 0); // Mon 1-5
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: overrideMask },
    ];

    const intervals = expandToIntervals(
      weekMask,
      overrides,
      utc('2024-01-15'),
      utc('2024-01-15'),
      'UTC'
    );

    expect(intervals).toHaveLength(1);
    expect(intervals[0].start.toISO()).toBe('2024-01-15T13:00:00.000Z');
    expect(intervals[0].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('null override makes user unavailable all day', () => {
    const weekMask = buildWeekMask(0, 9, 0, 17, 0);
    const overrides: DateOverride[] = [
      { date: '2024-01-15', weekMask: null },
    ];

    const intervals = expandToIntervals(
      weekMask,
      overrides,
      utc('2024-01-15'),
      utc('2024-01-15'),
      'UTC'
    );

    expect(intervals).toEqual([]);
  });
});

// ──────────────────────────────────────────────
// Scenario 9: Adjacent bookings don't conflict
// ──────────────────────────────────────────────
describe('Scenario 9: Adjacent bookings do not conflict', () => {
  it('booking at 10-11 and hold at 11-12 have no conflict', () => {
    const booking = makeBooking({ slotStart: utc('2024-01-15T10:00'), slotEnd: utc('2024-01-15T11:00') });
    const result = checkConflicts(
      utc('2024-01-15T11:00'),
      utc('2024-01-15T12:00'),
      [booking],
      [],
      utc('2024-01-15T09:00')
    );
    expect(result.hasConflict).toBe(false);
  });
});

// Helper
function buildWeekMask(
  dayIndex: number,
  startHour: number,
  startMin: number,
  endHour: number,
  endMin: number
): WeekMask {
  const mask: WeekMask = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  mask[dayIndex] = encodeDayMask([{ startHour, startMinute: startMin, endHour, endMinute: endMin }]);
  return mask;
}
