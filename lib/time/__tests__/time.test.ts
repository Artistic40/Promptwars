import { describe, expect, it } from 'vitest';
import { diffDays, todayInTz, todayLocal } from '@/lib/time';

describe('time helpers', () => {
  it('todayInTz converts 2026-12-03T20:00:00Z to 2026-12-04 in Asia/Kolkata and 2026-12-03 in UTC', () => {
    const instant = new Date('2026-12-03T20:00:00Z');
    expect(todayInTz('Asia/Kolkata', instant)).toBe('2026-12-04');
    expect(todayInTz('UTC', instant)).toBe('2026-12-03');
  });

  it('todayLocal formats YYYY-MM-DD using local calendar fields', () => {
    const sample = new Date(2026, 11, 4, 23, 55, 0);
    expect(todayLocal(sample)).toBe('2026-12-04');
  });

  it('diffDays returns signed day difference for YYYY-MM-DD strings', () => {
    expect(diffDays('2026-10-01', '2026-10-01')).toBe(0);
    expect(diffDays('2026-10-01', '2026-11-30')).toBe(60);
    expect(diffDays('2026-10-01', '2026-12-01')).toBe(61);
  });
});
