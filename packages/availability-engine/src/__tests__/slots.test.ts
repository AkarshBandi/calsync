import { describe, expect, it } from 'vitest';
import { DateTime, Interval } from 'luxon';
import { findSlots, findSlotsForDuration } from '../slots';

function i(start: string, end: string): Interval {
  return Interval.fromDateTimes(
    DateTime.fromISO(start, { zone: 'UTC' }),
    DateTime.fromISO(end, { zone: 'UTC' })
  );
}

describe('findSlots', () => {
  it('empty intervals returns empty array', () => {
    const slots = findSlots([], { durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
    expect(slots).toEqual([]);
  });

  it('8-hour free slot produces 16 thirty-minute slots', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T17:00')];
    const slots = findSlots(free, { durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
    expect(slots).toHaveLength(16);
    expect(slots[0].start.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(slots[0].end.toISO()).toBe('2024-01-15T09:30:00.000Z');
    expect(slots[15].start.toISO()).toBe('2024-01-15T16:30:00.000Z');
    expect(slots[15].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('8-hour free slot produces 15 one-hour slots at 30-min intervals', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T17:00')];
    const slots = findSlots(free, { durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
    // Overlapping slots: 9:00-10:00, 9:30-10:30, 10:00-11:00 ... 16:00-17:00
    expect(slots).toHaveLength(15);
    expect(slots[0].start.toISO()).toBe('2024-01-15T09:00:00.000Z');
    expect(slots[0].end.toISO()).toBe('2024-01-15T10:00:00.000Z');
    expect(slots[14].start.toISO()).toBe('2024-01-15T16:00:00.000Z');
    expect(slots[14].end.toISO()).toBe('2024-01-15T17:00:00.000Z');
  });

  it('bufferBefore shrinks available time at start', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T12:00')];
    const slots = findSlots(free, { durationMinutes: 30, bufferBeforeMinutes: 30, bufferAfterMinutes: 0 });
    // 9:00 + 30min buffer = first slot starts at 9:30
    expect(slots).toHaveLength(5);
    expect(slots[0].start.toISO()).toBe('2024-01-15T09:30:00.000Z');
  });

  it('bufferAfter shrinks available time at end', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T12:00')];
    const slots = findSlots(free, { durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 30 });
    // Effective end = 12:00 - 30min = 11:30
    // Slots: 9:00-9:30, 9:30-10:00, 10:00-10:30, 10:30-11:00, 11:00-11:30
    expect(slots).toHaveLength(5);
    expect(slots[4].start.toISO()).toBe('2024-01-15T11:00:00.000Z');
    expect(slots[4].end.toISO()).toBe('2024-01-15T11:30:00.000Z');
  });

  it('duration larger than free interval returns empty', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T10:00')];
    const slots = findSlots(free, { durationMinutes: 90, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
    expect(slots).toEqual([]);
  });

  it('buffer larger than free interval returns empty', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T10:00')];
    const slots = findSlots(free, { durationMinutes: 30, bufferBeforeMinutes: 60, bufferAfterMinutes: 0 });
    expect(slots).toEqual([]);
  });

  it('multiple free intervals union produces slots from each', () => {
    const free = [
      i('2024-01-15T09:00', '2024-01-15T12:00'),
      i('2024-01-15T14:00', '2024-01-15T17:00'),
    ];
    const slots = findSlots(free, { durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 });
    // Each 3h block: 9:00, 9:30, 10:00, 10:30, 11:00 = 5 slots per block
    expect(slots).toHaveLength(10);
  });

  it('findSlotsForDuration convenience wrapper works', () => {
    const free = [i('2024-01-15T09:00', '2024-01-15T10:00')];
    const slots = findSlotsForDuration(free, 30, 0, 0);
    expect(slots).toHaveLength(2);
  });
});
