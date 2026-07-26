import { describe, expect, it } from 'vitest';
import { emptyDayMask, fullDayMask, emptyWeekMask, fullWeekMask } from '../types';

describe('types', () => {
  it('emptyDayMask is 0n', () => {
    expect(emptyDayMask()).toBe(0n);
  });

  it('fullDayMask has all 48 bits set', () => {
    const mask = fullDayMask();
    expect(mask.toString(2)).toBe('1'.repeat(48));
  });

  it('emptyWeekMask returns 7 zeros', () => {
    const wm = emptyWeekMask();
    expect(wm).toHaveLength(7);
    wm.forEach(m => expect(m).toBe(0n));
  });

  it('fullWeekMask returns 7 full day masks', () => {
    const wm = fullWeekMask();
    expect(wm).toHaveLength(7);
    const full = (1n << 48n) - 1n;
    wm.forEach(m => expect(m).toBe(full));
  });
});
