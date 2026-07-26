import { DateTime } from 'luxon';
import { rrulestr } from 'rrule';
import type { ExternalBusyBlock } from './types';

export function expandRecurringEvent(
  rruleString: string,
  dtstart: DateTime,
  exdates: DateTime[],
  rangeStart: DateTime,
  rangeEnd: DateTime
): DateTime[] {
  const dtstartDate = dtstart.toJSDate();
  const rule = rrulestr(rruleString, { dtstart: dtstartDate });
  const between = rule.between(rangeStart.toJSDate(), rangeEnd.toJSDate(), true);
  const exdateTimestamps = new Set(exdates.map(d => d.toMillis()));
  return between
    .filter(d => !exdateTimestamps.has(DateTime.fromJSDate(d).toMillis()))
    .map(d => DateTime.fromJSDate(d));
}

export function parseExdates(exdates: string[]): DateTime[] {
  return exdates
    .map(s => DateTime.fromISO(s))
    .filter(d => d.isValid);
}

export function normalizeGoogleEvents(
  rawEvents: import('./types').GoogleCalendarEvent[],
  userId: string
): ExternalBusyBlock[] {
  const blocks: ExternalBusyBlock[] = [];

  for (const event of rawEvents) {
    if (event.status === 'cancelled') continue;

    const start = parseGoogleDateTime(event.start);
    const end = parseGoogleDateTime(event.end);
    if (!start || !end) continue;

    const busy = event.transparency !== 'transparent';

    if (event.recurrence && event.recurrence.length > 0) {
      const rruleStr = event.recurrence.find(r => r.startsWith('RRULE:'));
      const exdates = parseExdates(event.exdate ?? []);

      if (rruleStr) {
        const occurrences = expandRecurringEvent(
          rruleStr.replace('RRULE:', ''),
          start,
          exdates,
          start.minus({ years: 1 }),
          start.plus({ years: 2 })
        );

        for (const occ of occurrences) {
          const duration = end.diff(start);
          blocks.push({
            source: 'google',
            externalId: event.id,
            userId,
            start: occ,
            end: occ.plus(duration),
            summary: event.summary ?? '',
            busy,
            recurringEventId: event.recurringEventId ?? event.id,
            originalStart: occ.equals(start) ? undefined : start,
          });
        }
        continue;
      }
    }

    blocks.push({
      source: 'google',
      externalId: event.id,
      userId,
      start,
      end,
      summary: event.summary ?? '',
      busy,
      recurringEventId: event.recurringEventId,
      originalStart: event.originalStartTime
        ? parseGoogleDateTime(event.originalStartTime) ?? undefined
        : undefined,
    });
  }

  return blocks;
}

function parseGoogleDateTime(
  dt: { dateTime?: string; date?: string }
): DateTime | null {
  if (dt.dateTime) {
    const d = DateTime.fromISO(dt.dateTime);
    return d.isValid ? d : null;
  }
  if (dt.date) {
    const d = DateTime.fromISO(dt.date);
    return d.isValid ? d.startOf('day') : null;
  }
  return null;
}

export function normalizeMSGraphEvents(
  rawEvents: import('./types').MSGraphEvent[],
  userId: string
): ExternalBusyBlock[] {
  const blocks: ExternalBusyBlock[] = [];

  for (const event of rawEvents) {
    if (event.isCancelled) continue;

    const start = DateTime.fromISO(event.start.dateTime);
    const end = DateTime.fromISO(event.end.dateTime);
    if (!start.isValid || !end.isValid) continue;

    const busy = event.showAs !== 'free';

    blocks.push({
      source: 'microsoft',
      externalId: event.id,
      userId,
      start,
      end,
      summary: event.subject ?? '',
      busy,
      recurringEventId: event.seriesMasterId,
      originalStart: event.originalStartTime
        ? DateTime.fromISO(event.originalStartTime.dateTime)
        : undefined,
    });
  }

  return blocks;
}

export function normalizeICalEvents(
  icalString: string,
  userId: string
): ExternalBusyBlock[] {
  const blocks: ExternalBusyBlock[] = [];
  const events = parseICalString(icalString);

  for (const event of events) {
    if (!event.dtstart) continue;

    const start = parseICalDateTime(event.dtstart);
    const end = event.dtend ? parseICalDateTime(event.dtend) : start.plus({ hours: 1 });
    if (!start.isValid) continue;

    const busy = event.transp !== 'TRANSPARENT';

    if (event.rrule) {
      const exdates = (event.exdate ?? []).map(parseICalDateTime).filter(d => d.isValid);
      const occurrences = expandRecurringEvent(
        event.rrule,
        start,
        exdates,
        start.minus({ years: 1 }),
        start.plus({ years: 2 })
      );

      for (const occ of occurrences) {
        const duration = end.diff(start);
        blocks.push({
          source: 'ical',
          externalId: event.uid ?? `ical-${blocks.length}`,
          userId,
          start: occ,
          end: occ.plus(duration),
          summary: event.summary ?? '',
          busy,
          recurringEventId: event.uid,
          originalStart: occ.equals(start) ? undefined : start,
        });
      }
      continue;
    }

    blocks.push({
      source: 'ical',
      externalId: event.uid ?? `ical-${blocks.length}`,
      userId,
      start,
      end,
      summary: event.summary ?? '',
      busy,
    });
  }

  return blocks;
}

interface ParsedICalEvent {
  uid?: string;
  summary?: string;
  dtstart?: string;
  dtend?: string;
  rrule?: string;
  exdate?: string[];
  transp?: string;
}

function parseICalString(icalString: string): ParsedICalEvent[] {
  const events: ParsedICalEvent[] = [];
  const lines = icalString.replace(/\r\n /g, '').split(/\r?\n/);
  let current: ParsedICalEvent | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      current = { exdate: [] };
    } else if (trimmed === 'END:VEVENT' && current) {
      events.push(current);
      current = null;
    } else if (current) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) continue;
      const key = trimmed.substring(0, colonIdx);
      const value = trimmed.substring(colonIdx + 1);

      if (key === 'DTSTART') current.dtstart = value;
      else if (key === 'DTEND') current.dtend = value;
      else if (key === 'SUMMARY') current.summary = value;
      else if (key === 'UID') current.uid = value;
      else if (key.startsWith('RRULE')) current.rrule = value;
      else if (key === 'EXDATE') {
        const dates = value.split(',').map(d => d.trim());
        current.exdate = [...(current.exdate ?? []), ...dates];
      }
      else if (key === 'TRANSP') current.transp = value;
    }
  }

  return events;
}

function parseICalDateTime(value: string): DateTime {
  const cleaned = value.replace(/[^0-9TZ]/g, '');
  if (cleaned.length === 8) {
    return DateTime.fromFormat(cleaned, 'yyyyMMdd');
  }
  if (cleaned.endsWith('Z')) {
    return DateTime.fromFormat(cleaned.replace('Z', ''), "yyyyMMdd'T'HHmmss", { zone: 'UTC' });
  }
  return DateTime.fromFormat(cleaned, "yyyyMMdd'T'HHmmss");
}
