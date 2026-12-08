import { describe, expect, it } from 'vitest';
import {
  categoryBreakdown,
  computeBalances,
  dayWiseTrend,
  formatMinor,
  getEligibleMembers,
  parseAmount,
  perPersonConsumed,
  perPersonPaid,
  simplifyDebts,
  splitEqual,
  totalTripCost,
  validateExact,
  type MoneyExpense,
  type MoneyMember,
} from '../index';

function toShares(sharesMap: Record<string, number>) {
  return Object.entries(sharesMap).map(([member_id, share_minor]) => ({
    member_id,
    share_minor,
  }));
}

describe('parseAmount', () => {
  it('accepts integer and 1- or 2-decimal strings', () => {
    expect(parseAmount('2400')).toBe(240000);
    expect(parseAmount('2400.5')).toBe(240050);
    expect(parseAmount('2400.50')).toBe(240050);
    expect(parseAmount('0')).toBe(0);
    expect(parseAmount(' 100.05 ')).toBe(10005);
  });

  it('rejects non-numeric strings, negatives, and >2 decimals', () => {
    expect(() => parseAmount('abc')).toThrow();
    expect(() => parseAmount('-100')).toThrow();
    expect(() => parseAmount('-0.50')).toThrow();
    expect(() => parseAmount('2400.123')).toThrow();
    expect(() => parseAmount('')).toThrow();
    expect(() => parseAmount('10.')).toThrow();
    expect(() => parseAmount('.50')).toThrow();
  });

  it('formats minor units back to decimal string without floats', () => {
    expect(formatMinor(240050)).toBe('2400.50');
    expect(formatMinor(0)).toBe('0.00');
    expect(formatMinor(-170000)).toBe('-1700.00');
  });
});

describe('SPEC Test Fixtures A-G', () => {
  it('Fixture A: sample Rajasthan scenario balances, eligibility, totals, and 3-payment settlement', () => {
    const members: MoneyMember[] = [
      { id: 'aman', name: 'Aman', joined_on: '2026-12-01', left_on: null },
      { id: 'riya', name: 'Riya', joined_on: '2026-12-01', left_on: null },
      { id: 'karan', name: 'Karan', joined_on: '2026-12-01', left_on: null },
      { id: 'neha', name: 'Neha', joined_on: '2026-12-04', left_on: null },
    ];

    // Neha must NOT be eligible for Day 1 and Day 2 expenses
    const day1Eligible = getEligibleMembers(members, '2026-12-01').map((m) => m.id);
    const day2Eligible = getEligibleMembers(members, '2026-12-02').map((m) => m.id);
    const day4Eligible = getEligibleMembers(members, '2026-12-04').map((m) => m.id);

    expect(day1Eligible).toEqual(['aman', 'riya', 'karan']);
    expect(day2Eligible).toEqual(['aman', 'riya', 'karan']);
    expect(day4Eligible).toEqual(['aman', 'riya', 'karan', 'neha']);

    const expenses: MoneyExpense[] = [
      {
        id: 'exp-1',
        amount_minor: parseAmount('9000'),
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: 'aman',
        shares: toShares(splitEqual(parseAmount('9000'), day1Eligible)),
      },
      {
        id: 'exp-2',
        amount_minor: parseAmount('2400'),
        category: 'food',
        expense_date: '2026-12-02',
        paid_by: 'riya',
        shares: toShares(splitEqual(parseAmount('2400'), day2Eligible)),
      },
      {
        id: 'exp-3',
        amount_minor: parseAmount('1200'),
        category: 'transport',
        expense_date: '2026-12-04',
        paid_by: 'karan',
        shares: toShares(splitEqual(parseAmount('1200'), day4Eligible)),
      },
    ];

    const balances = computeBalances(members, expenses);

    expect(balances.aman.netMinor).toBe(490000);
    expect(balances.riya.netMinor).toBe(-170000);
    expect(balances.karan.netMinor).toBe(-290000);
    expect(balances.neha.netMinor).toBe(-30000);

    const netSum = Object.values(balances).reduce((acc, b) => acc + b.netMinor, 0);
    expect(netSum).toBe(0);

    expect(totalTripCost(expenses)).toBe(1260000);
    expect(perPersonConsumed(members, expenses)).toEqual({
      aman: 410000,
      riya: 410000,
      karan: 410000,
      neha: 30000,
    });
    expect(perPersonPaid(members, expenses)).toEqual({
      aman: 900000,
      riya: 240000,
      karan: 120000,
      neha: 0,
    });

    const netMap = Object.fromEntries(
      Object.entries(balances).map(([id, b]) => [id, b.netMinor]),
    );
    const settlements = simplifyDebts(netMap);

    expect(settlements).toHaveLength(3);
    expect(settlements.every((s) => s.to === 'aman')).toBe(true);
    expect(settlements).toEqual(
      expect.arrayContaining([
        { from: 'karan', to: 'aman', amountMinor: 290000 },
        { from: 'riya', to: 'aman', amountMinor: 170000 },
        { from: 'neha', to: 'aman', amountMinor: 30000 },
      ]),
    );

    const formatRupees = (minor: number) =>
      `${minor > 0 ? '+' : ''}${minor / 100}`;
    console.log(
      `Fixture A net balances: Aman ${formatRupees(balances.aman.netMinor)}, Riya ${formatRupees(balances.riya.netMinor)}, Karan ${formatRupees(balances.karan.netMinor)}, Neha ${formatRupees(balances.neha.netMinor)}`,
    );
    console.log(
      `Fixture A settlement (${settlements.length} payments):`,
      settlements.map((s) => `${s.from} pays ${s.to} ${s.amountMinor / 100}`),
    );
  });

  it('Fixture B: circular debt gives net 0 for everyone and ZERO settlement transactions', () => {
    const members: MoneyMember[] = [
      { id: 'a', joined_on: '2026-12-01', left_on: null },
      { id: 'b', joined_on: '2026-12-01', left_on: null },
      { id: 'c', joined_on: '2026-12-01', left_on: null },
    ];

    // A owes B 100, B owes C 100, C owes A 100
    const expenses: MoneyExpense[] = [
      {
        amount_minor: 10000,
        category: 'other',
        expense_date: '2026-12-01',
        paid_by: 'b',
        shares: [{ member_id: 'a', share_minor: 10000 }],
      },
      {
        amount_minor: 10000,
        category: 'other',
        expense_date: '2026-12-01',
        paid_by: 'c',
        shares: [{ member_id: 'b', share_minor: 10000 }],
      },
      {
        amount_minor: 10000,
        category: 'other',
        expense_date: '2026-12-01',
        paid_by: 'a',
        shares: [{ member_id: 'c', share_minor: 10000 }],
      },
    ];

    const balances = computeBalances(members, expenses);
    expect(balances.a.netMinor).toBe(0);
    expect(balances.b.netMinor).toBe(0);
    expect(balances.c.netMinor).toBe(0);

    const settlements = simplifyDebts({
      a: balances.a.netMinor,
      b: balances.b.netMinor,
      c: balances.c.netMinor,
    });
    expect(settlements).toEqual([]);
  });

  it('Fixture C: rounding 100.00 split among 3 sums exactly to 100.00 (3334, 3333, 3333)', () => {
    const shares = splitEqual(10000, ['c', 'a', 'b']);
    expect(shares).toEqual({
      a: 3334,
      b: 3333,
      c: 3333,
    });
    expect(Object.values(shares).reduce((sum, v) => sum + v, 0)).toBe(10000);

    const worked = splitEqual(100000, ['m3', 'm1', 'm2']);
    expect(worked).toEqual({
      m1: 33334,
      m2: 33333,
      m3: 33333,
    });
  });

  it('Fixture D: early leaver with left_on = Day 3 is eligible on Day 3 and ineligible on Day 4', () => {
    const members: MoneyMember[] = [
      { id: 'stay', joined_on: '2026-12-01', left_on: null },
      { id: 'early', joined_on: '2026-12-01', left_on: '2026-12-03' },
    ];

    expect(getEligibleMembers(members, '2026-12-03').map((m) => m.id)).toEqual([
      'stay',
      'early',
    ]);
    expect(getEligibleMembers(members, '2026-12-04').map((m) => m.id)).toEqual([
      'stay',
    ]);
  });

  it('Fixture E: payer in own split has net equal to amount minus own share (no double count)', () => {
    const members: MoneyMember[] = [
      { id: 'p1', joined_on: '2026-12-01', left_on: null },
      { id: 'p2', joined_on: '2026-12-01', left_on: null },
    ];

    const expenses: MoneyExpense[] = [
      {
        amount_minor: 10000,
        category: 'food',
        expense_date: '2026-12-01',
        paid_by: 'p1',
        shares: toShares(splitEqual(10000, ['p1', 'p2'])),
      },
    ];

    const balances = computeBalances(members, expenses);
    expect(balances.p1.paidMinor).toBe(10000);
    expect(balances.p1.consumedMinor).toBe(5000);
    expect(balances.p1.netMinor).toBe(5000);
    expect(balances.p2.netMinor).toBe(-5000);
  });

  it('Fixture F: exact split mismatch is rejected with a clear error', () => {
    const result = validateExact(10000, { a: 4000, b: 5000 });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('9000');
      expect(result.error).toContain('10000');
    }

    const negativeShare = validateExact(10000, { a: -100, b: 10100 });
    expect(negativeShare.valid).toBe(false);

    const valid = validateExact(10000, { a: 4000, b: 6000 });
    expect(valid).toEqual({ valid: true });
  });

  it('Fixture G: partial split among 2 of 4 people changes only those 2 consumed amounts while payer paid counts', () => {
    const members: MoneyMember[] = [
      { id: 'm1', joined_on: '2026-12-01', left_on: null },
      { id: 'm2', joined_on: '2026-12-01', left_on: null },
      { id: 'm3', joined_on: '2026-12-01', left_on: null },
      { id: 'm4', joined_on: '2026-12-01', left_on: null },
    ];

    // m1 pays 6000 for m2 and m3 only
    const expenses: MoneyExpense[] = [
      {
        amount_minor: 6000,
        category: 'activities',
        expense_date: '2026-12-02',
        paid_by: 'm1',
        shares: toShares(splitEqual(6000, ['m2', 'm3'])),
      },
    ];

    const balances = computeBalances(members, expenses);
    expect(balances.m1).toEqual({
      memberId: 'm1',
      paidMinor: 6000,
      consumedMinor: 0,
      netMinor: 6000,
    });
    expect(balances.m2).toEqual({
      memberId: 'm2',
      paidMinor: 0,
      consumedMinor: 3000,
      netMinor: -3000,
    });
    expect(balances.m3).toEqual({
      memberId: 'm3',
      paidMinor: 0,
      consumedMinor: 3000,
      netMinor: -3000,
    });
    expect(balances.m4).toEqual({
      memberId: 'm4',
      paidMinor: 0,
      consumedMinor: 0,
      netMinor: 0,
    });
  });
});

describe('analytics helpers', () => {
  it('computes categoryBreakdown and dayWiseTrend with 0-filled days', () => {
    const expenses: MoneyExpense[] = [
      {
        amount_minor: 900000,
        category: 'stay',
        expense_date: '2026-12-01',
        paid_by: 'aman',
        shares: [{ member_id: 'aman', share_minor: 900000 }],
      },
      {
        amount_minor: 120000,
        category: 'transport',
        expense_date: '2026-12-04',
        paid_by: 'aman',
        shares: [{ member_id: 'aman', share_minor: 120000 }],
      },
    ];

    expect(categoryBreakdown(expenses)).toEqual({
      stay: 900000,
      food: 0,
      transport: 120000,
      activities: 0,
      shopping: 0,
      other: 0,
    });

    expect(dayWiseTrend(expenses, '2026-12-01', '2026-12-04')).toEqual([
      { date: '2026-12-01', totalMinor: 900000 },
      { date: '2026-12-02', totalMinor: 0 },
      { date: '2026-12-03', totalMinor: 0 },
      { date: '2026-12-04', totalMinor: 120000 },
    ]);
  });
});
