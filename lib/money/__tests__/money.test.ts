import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyConfirmedPayments,
  categoryBreakdown,
  computeBalances,
  dayWiseTrend,
  formatMinor,
  getEligibleMembers,
  nightsPerMember,
  parseAmount,
  perPersonConsumed,
  perPersonPaid,
  rollupGuests,
  simplifyDebts,
  splitByShares,
  splitEqual,
  splitItemised,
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
  it('accepts integer, 1- or 2-decimal strings, 0.01, 9-digit max, and JPY 0-decimal integers', () => {
    expect(parseAmount('2400')).toBe(240000);
    expect(parseAmount('2400.5')).toBe(240050);
    expect(parseAmount('2400.50')).toBe(240050);
    expect(parseAmount('0.01')).toBe(1);
    expect(parseAmount('999999999.99')).toBe(99999999999);
    expect(parseAmount('1500', 'JPY')).toBe(1500);
    expect(formatMinor(1500, 'JPY')).toBe('1500');
  });

  it('rejects empty, "abc", zero, negatives, >2 decimals, spaces, commas, exponents, >9 digits, and JPY decimals', () => {
    expect(() => parseAmount('')).toThrow();
    expect(() => parseAmount('abc')).toThrow();
    expect(() => parseAmount('0')).toThrow();
    expect(() => parseAmount('0.00')).toThrow();
    expect(() => parseAmount('-5')).toThrow();
    expect(() => parseAmount('-0.50')).toThrow();
    expect(() => parseAmount('1e3')).toThrow();
    expect(() => parseAmount('1,000')).toThrow();
    expect(() => parseAmount('12.345')).toThrow();
    expect(() => parseAmount('  50  ')).toThrow();
    expect(() => parseAmount(' 100.05 ')).toThrow();
    expect(() => parseAmount('1000000000')).toThrow();
    expect(() => parseAmount('10.')).toThrow();
    expect(() => parseAmount('.50')).toThrow();
    expect(() => parseAmount('100.5', 'JPY')).toThrow();
  });

  it('formats minor units back to decimal string without floats and round-trips INR & JPY', () => {
    expect(formatMinor(240050)).toBe('2400.50');
    expect(formatMinor(0)).toBe('0.00');
    expect(formatMinor(-170000)).toBe('-1700.00');
    expect(parseAmount(formatMinor(240050, 'INR'), 'INR')).toBe(240050);
    expect(parseAmount(formatMinor(1, 'INR'), 'INR')).toBe(1);
    expect(formatMinor(1500, 'JPY')).toBe('1500');
    expect(parseAmount(formatMinor(1500, 'JPY'), 'JPY')).toBe(1500);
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

describe('SPEC ADDENDUM hardening tests', () => {
  it('source scan: lib/money contains no parseFloat, toFixed, or un-floored division', () => {
    const moneyDir = path.resolve(__dirname, '..');
    const files = fs
      .readdirSync(moneyDir)
      .filter((f) => f.endsWith('.ts'));

    for (const file of files) {
      const content = fs.readFileSync(path.join(moneyDir, file), 'utf8');
      expect(content, `${file} must not use parseFloat`).not.toMatch(/\bparseFloat\b/);
      expect(content, `${file} must not use toFixed`).not.toMatch(/\btoFixed\b/);

      // Check every line without comments, string literals, or regex literals for bare '/' division not inside Math.floor(...)
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
          .replace(/\/\/.*$/, '')
          .replace(/['"`][^'"`\n]*['"`]/g, '""')
          .replace(/\/[^/\n]+\/[gimsuy]*/g, '');
        if (/[^/*]\/[^/*=]/.test(line) && !line.includes('Math.floor(')) {
          throw new Error(
            `${file}:${i + 1} has division without Math.floor: ${lines[i].trim()}`,
          );
        }
      }
    }
  });

  it('boundary tests: eligibility is inclusive on joined_on and left_on', () => {
    const member: MoneyMember = {
      id: 'm1',
      joined_on: '2026-12-02',
      left_on: '2026-12-04',
    };
    const noLeaveMember: MoneyMember = {
      id: 'm2',
      joined_on: '2026-12-02',
      left_on: null,
    };

    expect(getEligibleMembers([member], '2026-12-01')).toHaveLength(0); // day before joined_on
    expect(getEligibleMembers([member], '2026-12-02')).toHaveLength(1); // exactly on joined_on
    expect(getEligibleMembers([member], '2026-12-04')).toHaveLength(1); // exactly on left_on
    expect(getEligibleMembers([member], '2026-12-05')).toHaveLength(0); // day after left_on
    expect(getEligibleMembers([noLeaveMember], '2026-12-31')).toHaveLength(1); // no left_on
  });

  it('duplicate-id and empty-list tests for splitEqual and validateExact', () => {
    expect(() => splitEqual(1000, [])).toThrow();
    expect(() => splitEqual(1000, ['a', 'a'])).toThrow();
    expect(() => splitEqual(0, ['a', 'b'])).toThrow();
    expect(() => splitEqual(-100, ['a', 'b'])).toThrow();

    const dupParticipants = validateExact(1000, { a: 1000 }, ['a', 'a']);
    expect(dupParticipants.valid).toBe(false);

    const unlisted = validateExact(1000, { a: 500, b: 500 }, ['a']);
    expect(unlisted.valid).toBe(false);

    const explicitZero = validateExact(1000, { a: 1000, b: 0 }, ['a', 'b']);
    expect(explicitZero).toEqual({ valid: true });
  });

  it('computeBalances throws clear error naming expense on share mismatch', () => {
    const members: MoneyMember[] = [
      { id: 'a', joined_on: '2026-12-01', left_on: null },
    ];
    expect(() =>
      computeBalances(members, [
        {
          id: 'exp-bad',
          title: 'Broken Taxi',
          amount_minor: 500,
          category: 'transport',
          expense_date: '2026-12-01',
          paid_by: 'a',
          shares: [{ member_id: 'a', share_minor: 400 }],
        },
      ]),
    ).toThrow(/Broken Taxi/);
  });

  it('tie-break test: simplifyDebts picks smaller member id first when amounts are equal', () => {
    const settlements = simplifyDebts({
      m4: -500,
      m2: -500,
      m3: 500,
      m1: 500,
    });

    // Largest debtor tie: m2 vs m4 -> m2 first; largest creditor tie: m1 vs m3 -> m1 first
    expect(settlements).toEqual([
      { from: 'm2', to: 'm1', amountMinor: 500 },
      { from: 'm4', to: 'm3', amountMinor: 500 },
    ]);
  });

  it('seeded random test (500 rounds): invariants hold for balances and settlements', () => {
    // Deterministic LCG PRNG
    let seed = 42_1337;
    const nextInt = (maxExclusive: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % maxExclusive;
    };

    for (let round = 0; round < 500; round++) {
      const memberCount = 2 + nextInt(7); // 2..8
      const members: MoneyMember[] = Array.from(
        { length: memberCount },
        (_, i) => ({
          id: `u${i}`,
          joined_on: '2026-12-01',
          left_on: null,
        }),
      );

      const expenseCount = 1 + nextInt(12);
      const expenses: MoneyExpense[] = [];

      for (let e = 0; e < expenseCount; e++) {
        const amountMinor = 100 + nextInt(50000);
        const paidBy = members[nextInt(memberCount)].id;
        const partCount = 1 + nextInt(memberCount);
        const shuffled = [...members].sort(() => nextInt(3) - 1);
        const participantIds = shuffled.slice(0, partCount).map((m) => m.id);

        const sharesMap = splitEqual(amountMinor, participantIds);
        const shares = toShares(sharesMap);
        const shareSum = shares.reduce((acc, s) => acc + s.share_minor, 0);
        expect(shareSum).toBe(amountMinor);

        expenses.push({
          id: `r${round}-e${e}`,
          amount_minor: amountMinor,
          category: 'other',
          expense_date: '2026-12-01',
          paid_by: paidBy,
          shares,
        });
      }

      const balances = computeBalances(members, expenses);
      const netMap: Record<string, number> = {};
      let netSum = 0;
      let nonZeroCount = 0;

      for (const [id, b] of Object.entries(balances)) {
        netMap[id] = b.netMinor;
        netSum += b.netMinor;
        if (b.netMinor !== 0) nonZeroCount++;
      }
      expect(netSum).toBe(0);

      const settlements = simplifyDebts(netMap);
      if (nonZeroCount > 0) {
        expect(settlements.length).toBeLessThanOrEqual(nonZeroCount - 1);
      } else {
        expect(settlements.length).toBe(0);
      }

      // Apply settlement and verify all nets reach 0 and no one both pays and receives
      const payers = new Set<string>();
      const receivers = new Set<string>();
      const postNet = { ...netMap };

      for (const s of settlements) {
        expect(s.amountMinor).toBeGreaterThan(0);
        payers.add(s.from);
        receivers.add(s.to);
        postNet[s.from] += s.amountMinor;
        postNet[s.to] -= s.amountMinor;
      }

      for (const p of payers) {
        expect(receivers.has(p)).toBe(false);
      }
      for (const val of Object.values(postNet)) {
        expect(val).toBe(0);
      }
    }
  });
});

describe('splitItemised (Part 1: itemised split)', () => {
  it('splits Thali 400 (all 4) + Beer 600 (Aman, Karan) with +100 service charge and -100 discount', () => {
    const items = [
      { name: 'Thali', amountMinor: 40000, memberIds: ['aman', 'riya', 'karan', 'neha'] },
      { name: 'Beer', amountMinor: 60000, memberIds: ['aman', 'karan'] },
    ];

    const withCharge = splitItemised(items, 10000);
    expect(withCharge.itemTotalMinor).toBe(100000);
    expect(withCharge.totalMinor).toBe(110000);
    expect(withCharge.shares).toEqual({
      aman: 44000,
      karan: 44000,
      neha: 11000,
      riya: 11000,
    });

    const withDiscount = splitItemised(items, -10000);
    expect(withDiscount.totalMinor).toBe(90000);
    expect(withDiscount.shares).toEqual({
      aman: 36000,
      karan: 36000,
      neha: 9000,
      riya: 9000,
    });
  });

  it('handles indivisible item amounts and largest-remainder tie-breaks deterministically', () => {
    const res = splitItemised(
      [
        { name: 'Starter', amountMinor: 100, memberIds: ['b', 'a', 'c'] },
        { name: 'Tea', amountMinor: 50, memberIds: ['a', 'b'] },
      ],
      11,
    );
    const sum = Object.values(res.shares).reduce((acc, v) => acc + v, 0);
    expect(res.totalMinor).toBe(161);
    expect(sum).toBe(161);
    // Person on only one item still receives proportional extra
    const oneItemPerson = splitItemised(
      [
        { name: 'Shared pizza', amountMinor: 600, memberIds: ['aman', 'riya'] },
        { name: 'Solo coffee', amountMinor: 200, memberIds: ['neha'] },
      ],
      80,
    );
    expect(oneItemPerson.shares).toEqual({
      aman: 330,
      neha: 220,
      riya: 330,
    });
  });

  it('rejects invalid items, >30 items, long names, duplicates, and >100% extra', () => {
    expect(() => splitItemised([], 0)).toThrow();
    expect(() =>
      splitItemised(
        Array.from({ length: 31 }, (_, i) => ({
          name: `Item ${i}`,
          amountMinor: 100,
          memberIds: ['a'],
        })),
        0,
      ),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'x'.repeat(61), amountMinor: 100, memberIds: ['a'] }], 0),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'Juice', amountMinor: 0, memberIds: ['a'] }], 0),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'Juice', amountMinor: 100, memberIds: [] }], 0),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'Juice', amountMinor: 100, memberIds: ['a', 'a'] }], 0),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'Juice', amountMinor: 500, memberIds: ['a'] }], 501),
    ).toThrow();
    expect(() =>
      splitItemised([{ name: 'Juice', amountMinor: 500, memberIds: ['a'] }], -500),
    ).toThrow();
  });

  it('extended seeded random test (200 rounds): itemised shares sum to total and settle cleanly', () => {
    let seed = 0x9e3779b9;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    const pool = ['m1', 'm2', 'm3', 'm4', 'm5'];

    for (let round = 0; round < 200; round++) {
      const itemCount = 1 + (nextRand() % 8);
      const items = [];
      let itemTotal = 0;
      for (let i = 0; i < itemCount; i++) {
        const amt = 100 + (nextRand() % 50000);
        const k = 1 + (nextRand() % pool.length);
        const shuffled = [...pool].sort((a, b) => ((nextRand() ^ a.charCodeAt(1)) - (nextRand() ^ b.charCodeAt(1))));
        items.push({ name: `Item ${i + 1}`, amountMinor: amt, memberIds: shuffled.slice(0, k) });
        itemTotal += amt;
      }
      const maxExtra = Math.floor(itemTotal / 2);
      const rawExtra = maxExtra > 0 ? (nextRand() % (maxExtra * 2)) - maxExtra : 0;
      const res = splitItemised(items, rawExtra);
      expect(res.totalMinor).toBe(itemTotal + rawExtra);
      const sum = Object.values(res.shares).reduce((a, b) => a + b, 0);
      expect(sum).toBe(res.totalMinor);
      for (const s of Object.values(res.shares)) {
        expect(s).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('Part 2: nightsPerMember, splitByShares, rollupGuests, and advances', () => {
  it('nightsPerMember: stay 1 Dec to 6 Dec with Neha joining 4 Dec gives weights 5,5,5,2', () => {
    const members: MoneyMember[] = [
      { id: 'aman', joined_on: '2026-12-01', left_on: null },
      { id: 'riya', joined_on: '2026-12-01', left_on: null },
      { id: 'karan', joined_on: '2026-12-01', left_on: null },
      { id: 'neha', joined_on: '2026-12-04', left_on: null },
    ];
    const weights = nightsPerMember('2026-12-01', '2026-12-06', members);
    expect(weights).toEqual({ aman: 5, riya: 5, karan: 5, neha: 2 });

    const shares = splitByShares(17000, weights);
    expect(shares).toEqual({ aman: 5000, riya: 5000, karan: 5000, neha: 2000 });
  });

  it('nightsPerMember: handles mid-stay leaver, zero-night exclusion, invalid ranges, and 60-night max', () => {
    const members: MoneyMember[] = [
      { id: 'a', joined_on: '2026-12-01', left_on: '2026-12-03' }, // nights 1,2 = 2 nights
      { id: 'b', joined_on: '2026-12-06', left_on: null }, // 0 nights in [12-01, 12-06)
    ];
    expect(nightsPerMember('2026-12-01', '2026-12-06', members)).toEqual({ a: 2 });
    expect(() => nightsPerMember('2026-12-06', '2026-12-06', members)).toThrow();
    expect(() => nightsPerMember('2026-12-06', '2026-12-05', members)).toThrow();
    expect(() => nightsPerMember('2026-10-01', '2026-12-05', members)).toThrow(); // > 60 nights
    expect(Object.keys(nightsPerMember('2026-10-01', '2026-11-30', [{ id: 'a', joined_on: '2026-10-01', left_on: null }]))).toEqual(['a']); // 60 nights OK
  });

  it('rollupGuests: rolls guest nets into covering member, supports multiple guests, and preserves sum 0', () => {
    const members: MoneyMember[] = [
      { id: 'aman', joined_on: '2026-12-01', left_on: null, is_guest: false },
      { id: 'riya', joined_on: '2026-12-01', left_on: null, is_guest: false },
      { id: 'aarav', joined_on: '2026-12-01', left_on: null, is_guest: true, covered_by: 'riya' },
      { id: 'meera', joined_on: '2026-12-01', left_on: null, is_guest: true, covered_by: 'riya' },
    ];
    const nets = { aman: 3000, riya: -1000, aarav: -1500, meera: -500 };
    const rolled = rollupGuests(nets, members);
    expect(rolled).toEqual({ aman: 3000, riya: -3000 });
    expect(Object.values(rolled).reduce((a, b) => a + b, 0)).toBe(0);

    // Rejects guest covered by another guest
    expect(() =>
      rollupGuests(
        { aman: 100, g1: -50, g2: -50 },
        [
          { id: 'aman', is_guest: false },
          { id: 'g1', is_guest: true, covered_by: 'aman' },
          { id: 'g2', is_guest: true, covered_by: 'g1' },
        ],
      ),
    ).toThrow();
  });

  it('seeded random test with guests: rolled nets sum to 0 and settle cleanly', () => {
    let seed = 0x12345678;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    const members: MoneyMember[] = [
      { id: 'm1', joined_on: '2026-12-01', left_on: null, is_guest: false },
      { id: 'm2', joined_on: '2026-12-01', left_on: null, is_guest: false },
      { id: 'm3', joined_on: '2026-12-01', left_on: null, is_guest: false },
      { id: 'g1', joined_on: '2026-12-01', left_on: null, is_guest: true, covered_by: 'm1' },
      { id: 'g2', joined_on: '2026-12-01', left_on: null, is_guest: true, covered_by: 'm2' },
    ];

    for (let r = 0; r < 100; r++) {
      const amt = 500 + (nextRand() % 20000);
      const payer = members[nextRand() % 3].id;
      const shares = splitEqual(amt, members.map((m) => m.id));
      const balances = computeBalances(members, [
        {
          amount_minor: amt,
          category: 'food',
          expense_date: '2026-12-02',
          paid_by: payer,
          shares: Object.entries(shares).map(([member_id, share_minor]) => ({
            member_id,
            share_minor,
          })),
        },
      ]);
      const rawNets: Record<string, number> = {};
      for (const [id, b] of Object.entries(balances)) rawNets[id] = b.netMinor;
      const rolled = rollupGuests(rawNets, members);
      expect(Object.keys(rolled).sort()).toEqual(['m1', 'm2', 'm3']);
      expect(Object.values(rolled).reduce((a, b) => a + b, 0)).toBe(0);
      const settlements = simplifyDebts(rolled);
      const post = { ...rolled };
      for (const s of settlements) {
        post[s.from] += s.amountMinor;
        post[s.to] -= s.amountMinor;
      }
      for (const v of Object.values(post)) expect(v).toBe(0);
    }
  });

  it('applyConfirmedPayments (advances): organiser collecting advances then paying hotel shrinks settlement', () => {
    const members: MoneyMember[] = [
      { id: 'aman', joined_on: '2026-12-01', left_on: null },
      { id: 'riya', joined_on: '2026-12-01', left_on: null },
      { id: 'karan', joined_on: '2026-12-01', left_on: null },
    ];
    // Aman pays 9000 hotel split equally (3000 each): raw nets aman +6000, riya -3000, karan -3000
    const bal = computeBalances(members, [
      {
        amount_minor: 9000,
        category: 'stay',
        expense_date: '2026-12-02',
        paid_by: 'aman',
        shares: [
          { member_id: 'aman', share_minor: 3000 },
          { member_id: 'riya', share_minor: 3000 },
          { member_id: 'karan', share_minor: 3000 },
        ],
      },
    ]);
    const rawNets = {
      aman: bal.aman.netMinor,
      riya: bal.riya.netMinor,
      karan: bal.karan.netMinor,
    };
    // Riya & Karan already gave Aman 3000 advance each -> nets become 0!
    const afterAdvances = applyConfirmedPayments(rawNets, [
      { from_member_id: 'riya', to_member_id: 'aman', amount_minor: 3000, status: 'confirmed', kind: 'advance' },
      { from_member_id: 'karan', to_member_id: 'aman', amount_minor: 3000, status: 'confirmed', kind: 'advance' },
      { from_member_id: 'riya', to_member_id: 'aman', amount_minor: 500, status: 'pending', kind: 'advance' },
    ]);
    expect(afterAdvances).toEqual({ aman: 0, riya: 0, karan: 0 });
    expect(simplifyDebts(afterAdvances)).toEqual([]);
  });
});
