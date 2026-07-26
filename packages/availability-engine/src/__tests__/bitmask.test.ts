import { describe, expect, it } from 'vitest';
import { encodeDayMask, decodeDayMask, encodeWeekMask, decodeWeekMask } from '../bitmask';
import type { TimeRange } from '../types';

describe('encodeDayMask', () => {
  it('empty array returns 0n', () => {
    expect(encodeDayMask([])).toBe(0n);
  });

  it('single range 9:00-17:00 sets bits 18-33', () => {
    const mask = encodeDayMask([{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }]);
    const expected = ((1n << 16n) - 1n) << 18n;
    expect(mask).toBe(expected);
  });

  it('full day 00:00-00:00 sets all 48 bits', () => {
    const mask = encodeDayMask([{ startHour: 0, startMinute: 0, endHour: 24, endMinute: 0 }]);
    expect(mask.toString(2)).toBe('1'.repeat(48));
  });

  it('single slot 00:00-00:30 sets bit 0 only', () => {
    const mask = encodeDayMask([{ startHour: 0, startMinute: 0, endHour: 0, endMinute: 30 }]);
    expect(mask).toBe(1n);
  });

  it('single slot 23:30-00:00 sets bit 47 only', () => {
    const mask = encodeDayMask([{ startHour: 23, startMinute: 30, endHour: 24, endMinute: 0 }]);
    expect(mask).toBe(1n << 47n);
  });

  it('two non-overlapping ranges produce correct combined mask', () => {
    const mask = encodeDayMask([
      { startHour: 9, startMinute: 0, endHour: 12, endMinute: 0 },
      { startHour: 14, startMinute: 0, endHour: 17, endMinute: 0 },
    ]);
    const morning = ((1n << 6n) - 1n) << 18n;    // 9-12 = slots 18-23
    const afternoon = ((1n << 6n) - 1n) << 28n;   // 14-17 = slots 28-33
    expect(mask).toBe(morning | afternoon);
  });

  it('overlapping ranges merge correctly (OR behavior)', () => {
    const mask = encodeDayMask([
      { startHour: 9, startMinute: 0, endHour: 13, endMinute: 0 },
      { startHour: 12, startMinute: 0, endHour: 17, endMinute: 0 },
    ]);
    const expected = ((1n << 16n) - 1n) << 18n; // 9-17 = slots 18-33
    expect(mask).toBe(expected);
  });

  it('invalid range (start >= end) is skipped', () => {
    const mask = encodeDayMask([
      { startHour: 17, startMinute: 0, endHour: 9, endMinute: 0 },
      { startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 },
    ]);
    const expected = ((1n << 16n) - 1n) << 18n;
    expect(mask).toBe(expected);
  });

  it('range exceeding 48 slots is skipped', () => {
    const mask = encodeDayMask([
      { startHour: 0, startMinute: 0, endHour: 30, endMinute: 0 },
    ]);
    expect(mask).toBe(0n);
  });
});

describe('decodeDayMask', () => {
  it('empty mask returns empty array', () => {
    expect(decodeDayMask(0n)).toEqual([]);
  });

  it('decodes single range 9:00-17:00', () => {
    const mask = ((1n << 16n) - 1n) << 18n;
    const ranges = decodeDayMask(mask);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toEqual({ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 });
  });

  it('decodes full day mask as single 00:00-24:00 range', () => {
    const full = (1n << 48n) - 1n;
    const ranges = decodeDayMask(full);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toEqual({ startHour: 0, startMinute: 0, endHour: 24, endMinute: 0 });
  });

  it('decodes two separate ranges', () => {
    const morning = ((1n << 6n) - 1n) << 18n;
    const afternoon = ((1n << 6n) - 1n) << 28n;
    const ranges = decodeDayMask(morning | afternoon);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]).toEqual({ startHour: 9, startMinute: 0, endHour: 12, endMinute: 0 });
    expect(ranges[1]).toEqual({ startHour: 14, startMinute: 0, endHour: 17, endMinute: 0 });
  });

  it('decodes single slot at bit 0 as 00:00-00:30', () => {
    const ranges = decodeDayMask(1n);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toEqual({ startHour: 0, startMinute: 0, endHour: 0, endMinute: 30 });
  });

  it('decodes single slot at bit 47 as 23:30-24:00', () => {
    const ranges = decodeDayMask(1n << 47n);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toEqual({ startHour: 23, startMinute: 30, endHour: 24, endMinute: 0 });
  });
});

describe('encodeDayMask + decodeDayMask roundtrip', () => {
  const cases: { label: string; ranges: TimeRange[] }[] = [
    { label: 'empty', ranges: [] },
    { label: '9-5', ranges: [{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }] },
    { label: 'full day', ranges: [{ startHour: 0, startMinute: 0, endHour: 24, endMinute: 0 }] },
    { label: 'two ranges', ranges: [
      { startHour: 9, startMinute: 0, endHour: 12, endMinute: 0 },
      { startHour: 13, startMinute: 0, endHour: 17, endMinute: 0 },
    ]},
    { label: 'half-hour boundaries', ranges: [
      { startHour: 9, startMinute: 30, endHour: 10, endMinute: 30 },
    ]},
    { label: 'single slot', ranges: [{ startHour: 12, startMinute: 0, endHour: 12, endMinute: 30 }] },
  ];

  for (const { label, ranges } of cases) {
    it(`roundtrip: ${label}`, () => {
      const mask = encodeDayMask(ranges);
      const decoded = decodeDayMask(mask);
      const reEncoded = encodeDayMask(decoded);
      expect(mask).toBe(reEncoded);
    });
  }
});

describe('encodeWeekMask / decodeWeekMask', () => {
  it('encodes empty object as all zeros', () => {
    const wm = encodeWeekMask({});
    wm.forEach(m => expect(m).toBe(0n));
  });

  it('encodes Monday 9-5 at index 0', () => {
    const wm = encodeWeekMask({
      0: [{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }],
    });
    expect(wm[0]).toBe(((1n << 16n) - 1n) << 18n);
    for (let d = 1; d < 7; d++) {
      expect(wm[d]).toBe(0n);
    }
  });

  it('decodeWeekMask only includes non-empty days', () => {
    const wm = encodeWeekMask({
      0: [{ startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 }],
      2: [{ startHour: 10, startMinute: 0, endHour: 16, endMinute: 0 }],
    });
    const decoded = decodeWeekMask(wm);
    expect(Object.keys(decoded)).toHaveLength(2);
    expect(decoded[0]).toHaveLength(1);
    expect(decoded[2]).toHaveLength(1);
  });
});
