import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { scoreTimePreference, scoreTimezoneFairness, getRoundRobinBonus } from '../scoring';
import type { Participant } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

describe('scoreTimePreference', () => {
  it('returns 10 for morning hours with morning preference', () => {
    expect(scoreTimePreference(8, 'morning')).toBe(10);
    expect(scoreTimePreference(11, 'morning')).toBe(10);
  });

  it('returns 0 for evening hours with morning preference', () => {
    expect(scoreTimePreference(14, 'morning')).toBe(0);
    expect(scoreTimePreference(20, 'morning')).toBe(0);
  });

  it('linearly decreases for 12-14 with morning preference', () => {
    const at12 = scoreTimePreference(12, 'morning');
    const at13 = scoreTimePreference(13, 'morning');
    expect(at12).toBe(10);
    expect(at13).toBe(5);
  });

  it('returns 10 for 12-17 with afternoon preference', () => {
    expect(scoreTimePreference(12, 'afternoon')).toBe(10);
    expect(scoreTimePreference(14, 'afternoon')).toBe(10);
    expect(scoreTimePreference(16, 'afternoon')).toBe(10);
  });

  it('linearly decreases outside 12-17 with afternoon preference', () => {
    expect(scoreTimePreference(11, 'afternoon')).toBe(5);
    expect(scoreTimePreference(18, 'afternoon')).toBe(5);
  });

  it('returns 10 for 17+ with evening preference', () => {
    expect(scoreTimePreference(17, 'evening')).toBe(10);
    expect(scoreTimePreference(20, 'evening')).toBe(10);
  });

  it('linearly increases 15-17 with evening preference', () => {
    expect(scoreTimePreference(15, 'evening')).toBe(0);
    expect(scoreTimePreference(16, 'evening')).toBe(5);
  });

  it('returns 0 before 15 with evening preference', () => {
    expect(scoreTimePreference(10, 'evening')).toBe(0);
  });
});

describe('scoreTimezoneFairness', () => {
  it('returns 5 when slot is at 2pm in all participants zones', () => {
    const participants: Participant[] = [
      { userId: 'a', timezone: 'UTC', preferredTimeOfDay: 'afternoon', weight: 1 },
    ];
    const slot = utc('2024-01-15T14:00:00');
    expect(scoreTimezoneFairness(slot, participants)).toBeCloseTo(5, 1);
  });

  it('returns lower score for distant hours', () => {
    const participants: Participant[] = [
      { userId: 'a', timezone: 'UTC', preferredTimeOfDay: 'morning', weight: 1 },
    ];
    const slot = utc('2024-01-15T22:00:00');
    expect(scoreTimezoneFairness(slot, participants)).toBeCloseTo(0, 1);
  });

  it('averages across multiple participants', () => {
    const participants: Participant[] = [
      { userId: 'a', timezone: 'UTC', preferredTimeOfDay: 'morning', weight: 1 },
      { userId: 'b', timezone: 'America/New_York', preferredTimeOfDay: 'morning', weight: 1 },
    ];
    const slot = utc('2024-01-15T14:00:00');
    expect(scoreTimezoneFairness(slot, participants)).toBeCloseTo(2.5, 1);
  });

  it('returns 0 for empty participants', () => {
    const slot = utc('2024-01-15T14:00:00');
    expect(scoreTimezoneFairness(slot, [])).toBe(0);
  });
});

describe('getRoundRobinBonus', () => {
  it('returns 0 when no last meeting time', () => {
    expect(getRoundRobinBonus(10, null, utc('2024-01-15T10:00:00'))).toBe(0);
  });

  it('returns 0 when weeks since last > 2', () => {
    const last = utc('2024-01-01T10:00:00');
    const next = utc('2024-01-29T10:00:00');
    expect(getRoundRobinBonus(10, last, next)).toBe(0);
  });

  it('returns 3 for same hour as last meeting', () => {
    const last = utc('2024-01-08T10:00:00');
    const next = utc('2024-01-15T10:00:00');
    expect(getRoundRobinBonus(10, last, next)).toBe(3);
  });

  it('returns 0 for different hour', () => {
    const last = utc('2024-01-08T10:00:00');
    const next = utc('2024-01-15T14:00:00');
    expect(getRoundRobinBonus(14, last, next)).toBe(0);
  });
});
