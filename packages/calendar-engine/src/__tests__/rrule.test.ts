import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { expandRecurringEvent, parseExdates } from '../normalizers';

describe('expandRecurringEvent', () => {
  it('expands a weekly rule with COUNT', () => {
    const dtstart = DateTime.fromISO('2024-01-15T09:00:00Z');
    const rule = 'FREQ=WEEKLY;COUNT=4;BYDAY=MO';
    const rangeStart = DateTime.fromISO('2024-01-01');
    const rangeEnd = DateTime.fromISO('2024-02-28');
    const occurrences = expandRecurringEvent(rule, dtstart, [], rangeStart, rangeEnd);
    expect(occurrences).toHaveLength(4);
    expect(occurrences[0].toISODate()).toBe('2024-01-15');
    expect(occurrences[3].toISODate()).toBe('2024-02-05');
  });

  it('expands a daily rule with UNTIL', () => {
    const dtstart = DateTime.fromISO('2024-01-15T09:00:00Z');
    const rule = 'FREQ=DAILY;UNTIL=20240118T235959Z';
    const rangeStart = DateTime.fromISO('2024-01-15');
    const rangeEnd = DateTime.fromISO('2024-01-20');
    const occurrences = expandRecurringEvent(rule, dtstart, [], rangeStart, rangeEnd);
    expect(occurrences).toHaveLength(4);
  });

  it('filters by date range', () => {
    const dtstart = DateTime.fromISO('2024-01-15T09:00:00Z');
    const rule = 'FREQ=WEEKLY;BYDAY=MO';
    const rangeStart = DateTime.fromISO('2024-02-01');
    const rangeEnd = DateTime.fromISO('2024-02-29');
    const occurrences = expandRecurringEvent(rule, dtstart, [], rangeStart, rangeEnd);
    expect(occurrences).toHaveLength(4);
    expect(occurrences[0].toISODate()).toBe('2024-02-05');
  });

  it('excludes exdates', () => {
    const dtstart = DateTime.fromISO('2024-01-15T09:00:00Z');
    const exdates = [DateTime.fromISO('2024-01-22T09:00:00Z')];
    const rule = 'FREQ=WEEKLY;COUNT=3;BYDAY=MO';
    const rangeStart = DateTime.fromISO('2024-01-01');
    const rangeEnd = DateTime.fromISO('2024-02-28');
    const occurrences = expandRecurringEvent(rule, dtstart, exdates, rangeStart, rangeEnd);
    expect(occurrences).toHaveLength(2);
    expect(occurrences[0].toISODate()).toBe('2024-01-15');
    expect(occurrences[1].toISODate()).toBe('2024-01-29');
  });

  it('returns empty for range before first occurrence', () => {
    const dtstart = DateTime.fromISO('2024-06-01T09:00:00Z');
    const rule = 'FREQ=WEEKLY;BYDAY=MO';
    const rangeStart = DateTime.fromISO('2024-01-01');
    const rangeEnd = DateTime.fromISO('2024-01-31');
    const occurrences = expandRecurringEvent(rule, dtstart, [], rangeStart, rangeEnd);
    expect(occurrences).toEqual([]);
  });
});

describe('parseExdates', () => {
  it('parses ISO date strings', () => {
    const exdates = parseExdates(['2024-01-22T09:00:00Z', '2024-01-29T09:00:00Z']);
    expect(exdates).toHaveLength(2);
    expect(exdates[0].toMillis()).toBe(DateTime.fromISO('2024-01-22T09:00:00Z').toMillis());
  });

  it('filters invalid dates', () => {
    const exdates = parseExdates(['not-a-date', '2024-01-22T09:00:00Z']);
    expect(exdates).toHaveLength(1);
  });

  it('returns empty for empty input', () => {
    expect(parseExdates([])).toEqual([]);
  });
});
