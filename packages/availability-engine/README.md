# Availability Engine

## Purpose
Encode recurring weekly availability schedules as bitmasks per-user in their local timezone, then find common free time across multiple people using sweep-line interval intersection in UTC.

## Requirements
- Store availability per user in their **own timezone** using a 336-bit bitmask (48 half-hour slots × 7 days = 7 bigints)
- Expand bitmask → concrete DateTime intervals in the user's local timezone
- Convert intervals to UTC before cross-user intersection
- Support date overrides (specific dates with different hours, or full-day unavailability)
- Support DST transitions — Luxon handles this during expansion

## End Goal
Given N people's availability schedules + a date range, produce all possible meeting slots with O(r) expansion per user (r = number of time ranges) and O(m log m) intersection (m = total intervals).

## Validated Logic

### Why bitwise AND does NOT work across users
Two users in different timezones (IST +5:30, EST -5:00) both set "9am-5pm". Direct bitmask AND says "9-5 works" — but 9am IST = 11:30pm EST previous day. Bitmask is local-storage only.

### Correct Flow

```
User A WeekMask (IST +5:30)   User B WeekMask (EST -5:00)
         │                              │
  expandToIntervals(A's tz)     expandToIntervals(B's tz)
         │                              │
  convert each interval to UTC  convert each interval to UTC
         │                              │
         └──────────┬───────────────────┘
                    ▼
     Collect all UTC free intervals
     Sort by start time ascending
                    │
                    ▼
     Sweep-line: scan sorted intervals
     Track intersection depth = # users present
     Output intervals where depth == N
                    │
                    ▼
            Available UTC slots
                    │
                    ▼
         findSlots(): apply duration + buffer
         → align to 30-min grid
```

### Bitmask Encoding

```
Day: 00:00  01:00  02:00 ... 23:00  23:30
      │      │      │           │      │
bit:  0  1   2  3   4   5  ...  46    47
      LSB                                MSB

Example: 9:00-17:00
  slot 18 = 9:00, slot 34 = 17:00
  set bits 18 through 33 (inclusive)
  binary: 0b000000000001111111111111111111111111000000
```

- 48 half-hour slots per day → 48 bits → fits in `bigint`
- 7 bigints per user = 448 bytes of storage
- `encodeDayMask([{9:00, 17:00}])` = `((1n << 16n) - 1n) << 18n`

### Date Override Resolution

For each date during expansion, resolve the effective mask:

```
if dateOverrides contains an entry for this date:
  if override.weekMask !== null:
    effectiveMask = override.weekMask    // full replacement
  else:
    effectiveMask = emptyWeekMask        // unavailable all day
else:
  effectiveMask = regular weekMask[dayOfWeek]
```

### Expand to UTC

```ts
function expandToIntervals(
  weekMask: WeekMask,      // user's local bitmask
  dateOverrides: DateOverride[],  // ← NEW: per-date overrides
  dateFrom: DateTime,      // start of range
  dateTo: DateTime,        // end of range
  userTimezone: string,    // e.g., "Asia/Kolkata"
): Interval[]              // Array of {start, end} in user's local time

function convertToUtc(intervals: Interval[], userTimezone: string): Interval[]
```

### Sweep-Line Intersection

```ts
function intersectAvailability(
  users: { intervals: Interval[] }[]
): Interval[]
```

Implementation:
1. Collect all intervals from all users
2. Sort by start time
3. Scan: increment count on start, decrement on end
4. When count == N, output interval from current start to next end

## Exported Functions

| Function | Input | Output | Complexity |
|----------|-------|--------|------------|
| `encodeDayMask` | `TimeRange[]` | `DayMask` (bigint) | O(r) |
| `decodeDayMask` | `DayMask` | `TimeRange[]` | O(48) |
| `encodeWeekMask` | `Record<day, TimeRange[]>` | `WeekMask` | O(7r) |
| `expandToIntervals` | `WeekMask, dateOverrides, dateFrom, dateTo, tz` | `Interval[]` | O(d × 48) |
| `convertToUtc` | `Interval[], tz` | `Interval[]` | O(m) |
| `intersectAvailability` | `UserIntervals[]` | `Interval[]` | O(m log m) |
| `findSlots` | `Interval[], duration, bufferBefore, bufferAfter` | `Interval[]` | O(m log m) |

## Success Criteria
- [x] encode/decode roundtrip works for all time ranges (including 00:00-00:00 full day, single slot, wrap-around)
- [x] expandToIntervals handles DST transitions correctly ("spring forward" skips 1hr, "fall back" repeats 1hr) — delegated to Luxon
- [x] convertToUtc produces correct UTC offsets for all standard timezones
- [x] intersectAvailability finds common time across 2+ users in different timezones
- [x] intersectAvailability handles edge case where no overlap exists → empty array
- [x] intersectAvailability handles edge case where users have identical schedules → full overlap
- [x] findSlots aligns to 30-min grid, respects buffer before/after
- [x] findSlots returns empty array when no slots of requested duration exist
- [x] expandToIntervals applies dateOverrides correctly: override with mask replaces day, override with null = unavailable
- [x] Date without override falls back to regular weekMask[dayOfWeek]
