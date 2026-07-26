# Scheduling Engine

## Purpose
Orchestrate the slot-finding pipeline: expand availability, subtract all busy blocks (bookings + holds + external calendars), filter, score, and return ranked slots.

## Requirements
- Accept candidate free intervals from the Availability Engine
- Subtract busy blocks from Booking Engine (bookings + **active holds**) and Calendar Sync Engine
- Filter: minimum notice period, maximum lookahead, working hours constraints
- Score and rank slots by user preferences (morning/afternoon/evening)
- Timezone fairness — don't always favor the host's working hours
- Round-robin for recurring meetings — rotate "good" slots across weeks
- Return sorted slots with scores (for transparency/debugging)

## End Goal
Users see the most convenient slots first. In group scheduling, no participant feels the schedule always favors one person's timezone.

## Validated Logic

### The Problem
Simple "sort by time" ignores: (a) one user prefers mornings, another prefers afternoons, (b) recurring meetings always get the same slot if you just sort, (c) a participant at UTC+14 gets late-night slots if the host is UTC-8.

### Scheduling Engine is the Orchestrator

The Scheduling Engine does not just rank slots — it orchestrates the entire pipeline. It is the **only component** that imports from other engines.

```
getAvailableSlots(context):
  1. For each participant:
     a. AE.expandToIntervals(mask, range, tz)       → free UTC intervals
     b. BE.getBookings(id, range)                    → confirmed bookings
     c. BE.getActiveHolds(id, range)                 → active holds (← NEW)
     d. CSE.getBusyBlocks(id, range)                 → external busy events
  2. AE.intersectAvailability(all free intervals)    → common free time
  3. mergeBusyBlocks(bookings + holds + external)    → busy intervals
  4. AE.findSlots(free - busy, duration, buffer)     → candidate slots
  5. Apply filters (notice, lookahead)
  6. Score and rank
  7. Return SlotScore[]
```

### Correct Flow

```
Candidate free intervals [AE.intersectAvailability]
        │
        ▼
Busy blocks [BE.getBookings + BE.getActiveHolds + CSE.getBusyBlocks]
        │
        ▼
Subtract busy from free [mergeBusyBlocks + findSlots]
        │
        ▼
Filter 1: Remove slots < minNoticePeriod from now
Filter 2: Remove slots > maxLookahead from now
Filter 3: Remove slots outside each participant's working hours
        │
        ▼
Score each remaining slot:
  - timePreferenceScore(user.preferredTimeOfDay)
  - timezoneFairnessScore(user.timezone, slot.start)
  - roundRobinBonus(lastMeetingTime, counter)
  - weight = user.weight (admin can prioritize certain users)
        │
        ▼
Sort by total score descending
Return slot + score array
```

### Scoring Functions

**Time Preference Score** (0-10):

```
morning:   slot.hour < 12     → 10
           slot.hour 12-14    → linearly decreasing 10→0
           slot.hour >= 14    → 0

afternoon: slot.hour 12-17    → 10
           outside 12-17      → linearly decreasing from edges

evening:   slot.hour >= 17    → 10
           slot.hour 15-17    → linearly increasing 0→10
           slot.hour < 15     → 0
```

**Timezone Fairness Score** (0-5):
```
For each participant:
  offset = abs(slot.hour - 14)  // distance from 2pm local
  score = max(0, 5 - offset)
Average across all participants.
This prevents any single participant from getting consistent 8am or 8pm slots.
```

**Round-Robin Bonus** (0-3):
```
if recurring meeting:
  lastSlot = getLastMeetingSlot(eventId)
  daysSinceLast = (slot.start - lastSlot).days
  weeksSinceLast = daysSinceLast / 7
  if weeksSinceLast > 2:
    bonus = 0  // reset counter
  else:
    bonus = max(0, 3 - abs(slot.hour - lastSlot.hour))
```

### Group Scheduling — Multi-User Flow

```
Given participants P1, P2, ..., PN with different timezones:
  1. For each participant:
     a. Get their AvailabilitySchedule (weekMask)
     b. Expand to free intervals in their timezone
     c. Convert to UTC
  2. intersectAvailability(allFreeIntervals) → common free slots
  3. Subtract busy blocks (bookings + external events) for each participant
  4. Score remaining slots
  5. Sort and return top K
```

### Type Definitions

```ts
interface SlotScore {
  start: DateTime;
  end: DateTime;
  score: number;
  breakdown: {
    timePreference: number;
    timezoneFairness: number;
    roundRobin: number;
  };
}

interface SchedulingContext {
  participants: {
    userId: string;
    timezone: string;
    preferredTimeOfDay: 'morning' | 'afternoon' | 'evening';
    weight: number;
  }[];
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeMinutes: number;
  maxLookaheadDays: number;
  recurringEventId?: string;
  lastMeetingTime?: DateTime;
}
```

## Exported Functions

| Function | Input | Output | Complexity | Notes |
|----------|-------|--------|------------|-------|
| `getAvailableSlots` | `SchedulingContext, now, getBusyData, expandAndIntersect` | `SlotScore[]` | O(p(d×48 + m log m)) | Takes DI callbacks for busydata + expansion |
| `mergeBusyBlocks` | `bookings[], holds[], external[]` | `Interval[]` | O(n log n) | Merges overlapping intervals |
| `rankSlots` | `Interval[], SchedulingContext` | `SlotScore[]` | O(m log m) | Sorts by score descending |
| `subtractBusyFromFree` | `Interval[], Interval[]` | `Interval[]` | O(n+m) | Sweep-line subtraction |
| `filterByNotice` | `Interval[], minNoticeMin, now` | `Interval[]` | O(m) | |
| `filterByLookahead` | `Interval[], maxDays, now` | `Interval[]` | O(m) | |
| `scoreTimePreference` | `slotHour: number, preferredTime` | `number` | O(1) | |
| `scoreTimezoneFairness` | `DateTime, participants[]` | `number` | O(p) | |
| `getRoundRobinBonus` | `slotHour, lastMeetingTime?, slotStart?` | `number` | O(1) | |

## Success Criteria
- [x] Morning preference outputs morning slots first, afternoon preference outputs afternoon slots first
- [x] Two participants in opposite timezones (UTC+10, UTC-7) get fair slot distribution (not all during one person's night)
- [x] Recurring meetings rotate the slot each week (not always same time)
- [x] Slots within minNoticePeriod are filtered out
- [x] Slots beyond maxLookahead are filtered out
- [x] Empty available slots → empty result
- [x] Single participant → all slots returned, sorted by preference
- [x] `mergeBusyBlocks` combines bookings, holds, and external events into a single sorted interval array
- [x] Active holds are subtracted from available slots (no phantom slots)
