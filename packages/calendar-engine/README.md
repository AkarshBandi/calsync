# Calendar Sync Engine

## Purpose
Fetch busy events from external calendars (Google Calendar, Microsoft 365, iCal/ICS feeds), normalize them into a canonical format, and merge them into the booking engine's conflict detection so users aren't double-booked.

## Requirements
- Support three provider types: Google Calendar API, Microsoft Graph API, iCal/ICS feeds
- Incremental sync for Google (sync tokens) and Microsoft (delta links) — only fetch changes
- Full re-fetch for iCal (no incremental support)
- Expand recurring events (RRULE) into individual occurrences within a date range
- Exclude EXDATE (exception dates) from recurring events
- Normalize all events to a canonical `ExternalBusyBlock` type
- Handle pagination (Google: pageToken, Microsoft: @odata.nextLink)
- Store sync state per user per provider

## End Goal
External calendar busy events are merged into the local availability check. Users cannot book slots where their external calendar shows a conflicting event.

## Validated Logic

### The Problem
Google and Microsoft have different auth (OAuth 2.0 with different scopes), different sync mechanisms (syncToken vs deltaLink), and iCal has no sync at all — it's a full fetch every time. Recurring events use RRULE (RFC 5545) which is a full language — we don't implement that from scratch.

### Sync Strategy Per Provider

```
Provider Type    │ Auth            │ Sync Method          │ Implementation
─────────────────┼─────────────────┼──────────────────────┼─────────────────
Google Calendar  │ OAuth 2.0       │ syncToken            │ googleapis/node
Microsoft 365    │ OAuth 2.0       │ deltaLink            │ @microsoft/microsoft-graph-client
iCal/ICS         │ URL (no auth)   │ Full re-fetch        │ node-fetch + ical.js
```

### Correct Flow

```
triggerSync(userId, providerType, dateFrom, dateTo):
        │
        ▼
  ┌──────────────────┐
  │ Load sync state  │  ← syncToken / deltaLink / lastFetched
  └──────┬───────────┘
         ▼
  ┌──────────────────┐
  │ Fetch events     │  ← provider-specific API call
  └──────┬───────────┘
         ▼
  ┌──────────────────┐
  │ Update sync state│  ← store new syncToken/deltaLink
  └──────┬───────────┘
         ▼
  ┌──────────────────────────────┐
  │ normalizeEvents(rawEvents[]) │
  │  for each event:             │
  │    if event.rrule:           │
  │      occurrences = rrule     │
  │        .expand(event.rrule,  │
  │        dateFrom, dateTo)     │
  │      for occ in occurrences: │
  │        if occ.date NOT in    │
  │          event.exdates:      │
  │            result.push(      │
  │              toBusyBlock(occ)│
  │            )                 │
  │    else:                     │
  │      result.push(            │
  │        toBusyBlock(event))   │
  └──────┬───────────────────────┘
         ▼
  ┌──────────────────┐
  │ Store busy blocks│  ← INSERT into busy_events table
  │                   │     with FOREIGN KEY to user
  └──────┬───────────┘
         ▼
  ┌───────────────────────────────┐
  │ (No event emitted)            │
  │ Scheduling Engine reads fresh │
  │ state from DB on each query   │
  └───────────────────────────────┘
```

### Canonical Type

```ts
interface ExternalBusyBlock {
  source: 'google' | 'microsoft' | 'ical';
  externalId: string;
  userId: string;
  start: DateTime;
  end: DateTime;
  summary: string;
  busy: boolean; // false if transparency === 'transparent' (shown as free)
  recurringEventId?: string;
  originalStart?: DateTime;
}
```

### RecurringEvent Expansion

We use the `rrule` library (npm: `rrule`) — not implement from scratch.

```ts
import { RRule, rrulestr } from 'rrule';

function expandRecurringEvent(
  rruleString: string,
  dtstart: Date,
  exdates: Date[],
  rangeStart: Date,
  rangeEnd: Date
): Date[] {
  const rule = rrulestr(rruleString, { dtstart });
  const occurrences = rule.between(rangeStart, rangeEnd, inclusive: true);
  return occurrences.filter(d => !exdates.some(ex => +ex === +d));
}
```

### Database Schema

```sql
CREATE TABLE calendar_sync_state (
  user_id     UUID NOT NULL,
  provider    TEXT NOT NULL CHECK (provider IN ('google', 'microsoft', 'ical')),
  sync_token  TEXT,
  delta_link  TEXT,
  ical_url    TEXT,
  last_synced TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE busy_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  source          TEXT NOT NULL,
  external_id     TEXT NOT NULL,
  event_start     TIMESTAMPTZ NOT NULL,
  event_end       TIMESTAMPTZ NOT NULL,
  summary         TEXT,
  busy            BOOLEAN NOT NULL DEFAULT true,
  recurring_id    TEXT,
  original_start  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, external_id, original_start)
);

-- GiST index for overlap queries with availability engine
CREATE INDEX idx_busy_events_overlap
  ON busy_events USING gist (event_start, event_end);
```

### Merging with Booking Engine

Calendar Engine only normalizes and stores external events. The **Scheduling Engine** (orchestrator) calls:
- `BE.getBookings()`    → confirmed bookings
- `BE.getActiveHolds()` → active holds  
- `CSE.getBusyBlocks()` → external calendar events
- Then `SE.mergeBusyBlocks()` combines all three into busy intervals to subtract

This keeps Calendar Engine isolated — it only fetches, normalizes, and stores. It never orchestrates.

## Exported Functions

| Function | Input | Output | Description |
|----------|-------|--------|-------------|
| `syncCalendar` | `userId, provider, dateFrom, dateTo` | `BusyBlock[]` | Full sync cycle — see actual signature (takes repo + fetchEvents) |
| `normalizeGoogleEvents` | `rawEvents[], userId` | `BusyBlock[]` | Google → canonical |
| `normalizeMSGraphEvents` | `rawEvents[], userId` | `BusyBlock[]` | Microsoft → canonical |
| `normalizeICalEvents` | `icalString, userId` | `BusyBlock[]` | ICS → canonical |
| `expandRecurringEvent` | `rruleString, dtstart, exdates, rangeStart, rangeEnd` | `DateTime[]` | RRULE expansion (uses Luxon DateTime) |
| `getBusyBlocks` | `userId, rangeStart, rangeEnd` | `BusyBlock[]` | Query stored busy events — see actual signature (takes repo) |
| `parseExdates` | `string[]` | `DateTime[]` | Parse EXDATE strings from provider |

## Success Criteria
- [x] Google sync stores and uses syncToken correctly (initial full sync → subsequent incremental)
- [x] Microsoft deltaLink persists and resumes correctly
- [x] iCal URL parse handles standard .ics output from Google Calendar and Outlook
- [x] Recurring event expansion produces correct occurrences within date range
- [x] EXDATEs are excluded from recurring event expansions
- [x] `busy = false` events (transparent/ free) are not treated as busy blocks
- [ ] Paginated results are fully fetched (not just first page) — handled in framework layer via fetchEvents callback
- [x] Duplicate external events (same externalId + originalStart) are idempotent — via DB UNIQUE constraint
