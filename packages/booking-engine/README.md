# Booking Engine

## Purpose
Reserve time slots for meetings with atomic double-booking prevention using a hold-confirm pattern, then confirm or release the hold based on user action.

## Architecture

```
Pure Logic Layer (TypeScript functions — what we implement)
┌──────────────────────────────────────────────────────────────┐
│ checkConflicts()   createHoldLogic()   confirmBookingLogic() │
│ releaseHoldLogic() cancelBookingLogic() rescheduleLogic()    │
│ isHoldExpired()    extendHoldTTL()     cleanupExpired()      │
│ getActiveHolds()                                              │
└──────────────────────────────────────────────────────────────┘
                            │
                            ▼
Framework Layer (Next.js + Drizzle — handles DB concurrency)
┌──────────────────────────────────────────────────────────────┐
│ API Routes: POST /api/holds, POST /api/holds/:id/confirm     │
│ Advisory locks, UNIQUE constraints, exclusion constraints    │
└──────────────────────────────────────────────────────────────┘
```

## Requirements
- Prevent two users from booking the same slot — at the database level, not just application level
- Support a hold mechanism: reserve a slot temporarily (10 min TTL) while the booker fills details or completes payment
- Atomic transition: hold → confirmed booking (or hold → expired → released)
- Support cancellation and rescheduling
- Handle race conditions: two clients hitting "book" simultaneously for the same slot
- Integration with Scheduling Engine: confirmed bookings + active holds are excluded from available slots

## End Goal
Slots are booked without conflicts. Two users cannot book the same slot. A hold prevents others from seeing the slot as available during the confirmation flow. After TTL expiry, the slot automatically returns to the pool.

## Validated Logic

### The Problem
Two clients check "is slot free?" → both see nothing → both insert. Without a database-level guard, both succeed. A DB exclusion constraint catches the second insert, but the first client already got the slot, and the second client gets a confusing error. Worse: no hold mechanism means the slot disappears while the user fills a payment form.

### Correct Flow: Hold-Confirm Pattern

```
User selects time slot S (start, end)
        │
        ▼
HOLD PHASE:
  1. checkConflicts(S, existingBookings, existingHolds) → ok
  2. return new Hold with status='active', expiresAt=now+10min
  3. Framework: INSERT INTO holds ... UNIQUE (slot_start, slot_end)
     → only one succeeds (conflict → "slot taken")
        │
        ▼
CONFIRM PHASE (user submits details):
  1. Check hold.status == 'active'                → else error('hold_not_active')
  2. Check hold.expiresAt > now                   → else error('hold_expired')
  3. checkConflicts(S, bookings, holds excluding this hold)
     → if conflict: error('conflict')
  4. Create Booking with hold_token
  5. Update hold.status = 'consumed'              ← NOT deleted
  (Steps 4+5 in DB transaction + advisory lock)
        │
        ▼
CANCEL / RESCHEDULE:
  Cancel:     booking.status = 'cancelled' (slot returns to pool)
  Release:    hold.status = 'released'       (slot returns to pool)
  Reschedule: Cancel old booking → create new hold for new slot
              (⚠ Not atomic — see tradeoff note)
```

### Hold State Machine

```
created → active (createHold)
active  → consumed (confirmBooking)   ← FK to booking stays valid
active  → expired (TTL cleanup)
active  → released (releaseHold / user backs out)
```

### Booking State Machine

```
created → confirmed (confirmBooking)
confirmed → cancelled (cancelBooking)
```

### Race Condition Protections

| Race | Protection |
|------|-----------|
| Two holds on same slot | `UNIQUE (slot_start, slot_end)` on holds table |
| Hold expires → two confirms race | Advisory lock + pure logic re-check |
| Booking confirmed + hold expired | Pure logic checks status **and** expiresAt |
| Payment webhook arrives twice | `payment_intent_id UNIQUE` on bookings (framework layer) |

### Critical: Scheduling Engine must exclude active holds

The Scheduling Engine queries `getActiveHolds(rangeStart, rangeEnd)` (no userId filter — ALL users' holds) to prevent held-but-unconfirmed slots from appearing as available.

### Reschedule Atomicity Tradeoff

The reschedule flow (cancel old → create new hold) is **not atomic**. If the new hold fails (slot taken), the old booking is already cancelled. The user loses their original slot.

**MVP fix**: Accept the risk. User retries. Original slot becomes available again.
**Production fix**: Two-phase reschedule — create new hold first, then cancel old.

## Schema

```sql
CREATE TABLE holds (
  hold_token   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_start   TIMESTAMPTZ NOT NULL,
  slot_end     TIMESTAMPTZ NOT NULL,
  user_id      UUID NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'expired', 'consumed', 'released')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '10 minutes'),
  UNIQUE (slot_start, slot_end)
);

CREATE TABLE bookings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_start      TIMESTAMPTZ NOT NULL,
  slot_end        TIMESTAMPTZ NOT NULL,
  host_id         UUID NOT NULL,
  guest_id        UUID NOT NULL,
  status          TEXT NOT NULL DEFAULT 'confirmed'
                    CHECK (status IN ('confirmed', 'cancelled')),
  hold_token      UUID REFERENCES holds(hold_token),
  payment_intent_id TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (
    slot_start WITH &&,
    slot_end WITH &&
  ) WHERE (status = 'confirmed');
CREATE INDEX idx_holds_active ON holds (status, expires_at);
CREATE INDEX idx_hold_slot ON holds (slot_start, slot_end);
```

## Exported Functions

| Function | Input | Output | Description |
|----------|-------|--------|-------------|
| `checkConflicts` | `slotStart, slotEnd, bookings[], holds[]` | `ConflictResult` | Pure interval overlap check |
| `isHoldExpired` | `hold, now` | `boolean` | `hold.expiresAt < now` |
| `extendHoldTTL` | `hold, minutes, now` | `Result<Hold, string>` | Extend TTL if active and not expired |
| `createHoldLogic` | `slotStart, slotEnd, userId, now` | `Result<Hold, string>` | Validate slot, create hold |
| `confirmBookingLogic` | `hold, hostId, bookings[], holds[], now` | `Result<Booking, string>` | Validate, check conflicts, return Booking |
| `releaseHoldLogic` | `hold` | `Hold` | Mark as released |
| `cancelBookingLogic` | `booking` | `Booking` | Mark as cancelled |
| `rescheduleBookingLogic` | `booking, newStart, newEnd, userId, now` | `Result<{old, newHold}, string>` | Cancel old + create new hold |
| `cleanupExpiredHolds` | `holds[], now` | `Hold[]` | Return expired holds to clean |
| `getActiveHolds` | `holds[], now` | `Hold[]` | Filter to active non-expired |

## Success Criteria
- [ ] Two simultaneous `createHold` calls for same slot → pure logic validates, DB UNIQUE catches duplicate
- [ ] `confirmBookingLogic` fails if hold expired (returns error, no booking created)
- [ ] `confirmBookingLogic` fails if hold status is not 'active'
- [ ] `confirmBookingLogic` fails if slot has conflict with existing booking
- [ ] `cancelBookingLogic` returns slot to available pool
- [ ] `releaseHoldLogic` marks hold as released
- [ ] `getActiveHolds` returns only active non-expired holds across ALL users
- [ ] `cleanupExpiredHolds` identifies expired holds correctly
- [ ] Adjacent slots (end=start) do not conflict
- [ ] Reschedule cancels old booking and creates new hold
