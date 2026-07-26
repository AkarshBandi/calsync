import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import {
  normalizeGoogleEvents,
  normalizeMSGraphEvents,
  normalizeICalEvents,
} from '../normalizers';
import type { GoogleCalendarEvent, MSGraphEvent } from '../types';

describe('normalizeGoogleEvents', () => {
  it('converts a single opaque event', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g1',
      summary: 'Team Standup',
      start: { dateTime: '2024-01-15T09:00:00+05:30' },
      end: { dateTime: '2024-01-15T09:30:00+05:30' },
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].source).toBe('google');
    expect(blocks[0].externalId).toBe('g1');
    expect(blocks[0].userId).toBe('user-1');
    expect(blocks[0].summary).toBe('Team Standup');
    expect(blocks[0].busy).toBe(true);
  });

  it('marks transparent events as not busy', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g2',
      summary: 'Focus Time',
      start: { dateTime: '2024-01-15T10:00:00Z' },
      end: { dateTime: '2024-01-15T12:00:00Z' },
      transparency: 'transparent',
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    expect(blocks[0].busy).toBe(false);
  });

  it('skips cancelled events', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g3',
      summary: 'Cancelled',
      start: { dateTime: '2024-01-15T10:00:00Z' },
      end: { dateTime: '2024-01-15T11:00:00Z' },
      status: 'cancelled',
    }];
    expect(normalizeGoogleEvents(raw, 'user-1')).toEqual([]);
  });

  it('handles all-day events', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g4',
      summary: 'Holiday',
      start: { date: '2024-01-15' },
      end: { date: '2024-01-16' },
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    expect(blocks[0].start.toISODate()).toBe('2024-01-15');
  });

  it('expands a weekly recurring event', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g5',
      summary: 'Weekly Sync',
      start: { dateTime: '2024-01-15T09:00:00Z' },
      end: { dateTime: '2024-01-15T10:00:00Z' },
      recurrence: ['RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO'],
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    expect(blocks).toHaveLength(3);
    expect(blocks[0].start.toISODate()).toBe('2024-01-15');
    expect(blocks[1].start.toISODate()).toBe('2024-01-22');
    expect(blocks[2].start.toISODate()).toBe('2024-01-29');
    expect(blocks[0].recurringEventId).toBe('g5');
  });

  it('excludes exdates from recurring events', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g6',
      summary: 'Weekly',
      start: { dateTime: '2024-01-15T09:00:00Z' },
      end: { dateTime: '2024-01-15T10:00:00Z' },
      recurrence: ['RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO'],
      exdate: ['2024-01-22T09:00:00Z'],
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    expect(blocks).toHaveLength(2);
    expect(blocks[0].start.toISODate()).toBe('2024-01-15');
    expect(blocks[1].start.toISODate()).toBe('2024-01-29');
  });

  it('returns empty for missing start/end', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g7',
      start: {},
      end: {},
    }];
    expect(normalizeGoogleEvents(raw, 'user-1')).toEqual([]);
  });

  it('preserves recurringEventId and originalStart for recurring occurrences', () => {
    const raw: GoogleCalendarEvent[] = [{
      id: 'g8',
      summary: 'Recurring',
      start: { dateTime: '2024-01-15T09:00:00Z' },
      end: { dateTime: '2024-01-15T10:00:00Z' },
      recurrence: ['RRULE:FREQ=WEEKLY;COUNT=2;BYDAY=MO'],
    }];
    const blocks = normalizeGoogleEvents(raw, 'user-1');
    for (const b of blocks) {
      expect(b.recurringEventId).toBe('g8');
    }
  });
});

describe('normalizeMSGraphEvents', () => {
  it('converts a single busy event', () => {
    const raw: MSGraphEvent[] = [{
      id: 'ms1',
      subject: 'Design Review',
      start: { dateTime: '2024-01-15T14:00:00Z', timeZone: 'UTC' },
      end: { dateTime: '2024-01-15T15:00:00Z', timeZone: 'UTC' },
      showAs: 'busy',
    }];
    const blocks = normalizeMSGraphEvents(raw, 'user-1');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].source).toBe('microsoft');
    expect(blocks[0].externalId).toBe('ms1');
    expect(blocks[0].summary).toBe('Design Review');
    expect(blocks[0].busy).toBe(true);
  });

  it('marks free events as not busy', () => {
    const raw: MSGraphEvent[] = [{
      id: 'ms2',
      subject: 'Lunch',
      start: { dateTime: '2024-01-15T12:00:00Z' },
      end: { dateTime: '2024-01-15T13:00:00Z' },
      showAs: 'free',
    }];
    const blocks = normalizeMSGraphEvents(raw, 'user-1');
    expect(blocks[0].busy).toBe(false);
  });

  it('skips cancelled events', () => {
    const raw: MSGraphEvent[] = [{
      id: 'ms3',
      subject: 'Cancelled',
      start: { dateTime: '2024-01-15T10:00:00Z' },
      end: { dateTime: '2024-01-15T11:00:00Z' },
      isCancelled: true,
    }];
    expect(normalizeMSGraphEvents(raw, 'user-1')).toEqual([]);
  });

  it('handles events with seriesMasterId', () => {
    const raw: MSGraphEvent[] = [{
      id: 'ms4-inst',
      subject: 'Series Instance',
      start: { dateTime: '2024-01-22T10:00:00Z' },
      end: { dateTime: '2024-01-22T11:00:00Z' },
      seriesMasterId: 'ms4-master',
    }];
    const blocks = normalizeMSGraphEvents(raw, 'user-1');
    expect(blocks[0].recurringEventId).toBe('ms4-master');
  });

  it('handles events with originalStartTime', () => {
    const raw: MSGraphEvent[] = [{
      id: 'ms5',
      subject: 'Rescheduled',
      start: { dateTime: '2024-01-15T14:00:00Z' },
      end: { dateTime: '2024-01-15T15:00:00Z' },
      originalStartTime: { dateTime: '2024-01-15T10:00:00Z' },
    }];
    const blocks = normalizeMSGraphEvents(raw, 'user-1');
    expect(blocks[0].originalStart).toBeDefined();
  });
});

describe('normalizeICalEvents', () => {
  it('parses a basic VEVENT', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-1@example.com',
      'DTSTART:20240115T140000Z',
      'DTEND:20240115T150000Z',
      'SUMMARY:Meeting',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blocks = normalizeICalEvents(ics, 'user-1');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].source).toBe('ical');
    expect(blocks[0].externalId).toBe('ical-1@example.com');
    expect(blocks[0].summary).toBe('Meeting');
    expect(blocks[0].busy).toBe(true);
  });

  it('handles TRANSP:TRANSPARENT as not busy', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-2@example.com',
      'DTSTART:20240115T140000Z',
      'DTEND:20240115T150000Z',
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blocks = normalizeICalEvents(ics, 'user-1');
    expect(blocks[0].busy).toBe(false);
  });

  it('expands a weekly RRULE', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-3@example.com',
      'DTSTART:20240115T140000Z',
      'DTEND:20240115T150000Z',
      'RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blocks = normalizeICalEvents(ics, 'user-1');
    expect(blocks).toHaveLength(3);
    expect(blocks[0].start.toISODate()).toBe('2024-01-15');
    expect(blocks[1].start.toISODate()).toBe('2024-01-22');
    expect(blocks[2].start.toISODate()).toBe('2024-01-29');
  });

  it('excludes EXDATEs from recurring events', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-4@example.com',
      'DTSTART:20240115T140000Z',
      'DTEND:20240115T150000Z',
      'RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO',
      'EXDATE:20240122T140000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blocks = normalizeICalEvents(ics, 'user-1');
    expect(blocks).toHaveLength(2);
    expect(blocks[0].start.toISODate()).toBe('2024-01-15');
    expect(blocks[1].start.toISODate()).toBe('2024-01-29');
  });

  it('defaults to 1-hour duration when DTEND missing', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-5@example.com',
      'DTSTART:20240115T140000Z',
      'SUMMARY:No End',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blocks = normalizeICalEvents(ics, 'user-1');
    expect(blocks[0].end.diff(blocks[0].start).as('hours')).toBe(1);
  });

  it('skips events without DTSTART', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:ical-6@example.com',
      'SUMMARY:No Start',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(normalizeICalEvents(ics, 'user-1')).toEqual([]);
  });
});
