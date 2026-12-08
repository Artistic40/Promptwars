import {
  computeBalances,
  parseAmount,
  simplifyDebts,
  splitEqual,
  type MoneyExpense,
} from '../lib/money';

// ============================================================================
// 1. Independent BigInt Reference Implementation (from scratch)
// ============================================================================

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function refSplitEqual(
  totalMinor: bigint,
  participantIds: readonly string[],
): Record<string, bigint> {
  if (totalMinor <= 0n) {
    throw new Error(`totalMinor must be > 0n, got ${totalMinor}`);
  }
  if (participantIds.length === 0) {
    throw new Error('At least one participant is required');
  }
  const sorted = [...participantIds].sort(cmpStr);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1]) {
      throw new Error(`Duplicate participant id: ${sorted[i]}`);
    }
  }
  const n = BigInt(sorted.length);
  const base = totalMinor / n;
  const rem = totalMinor % n;
  const out: Record<string, bigint> = {};
  for (let i = 0; i < sorted.length; i++) {
    out[sorted[i]] = BigInt(i) < rem ? base + 1n : base;
  }
  return out;
}

interface RefBalance {
  memberId: string;
  paidMinor: bigint;
  consumedMinor: bigint;
  netMinor: bigint;
}

interface RefExpense {
  amount_minor: bigint;
  paid_by: string;
  shares: Array<{ member_id: string; share_minor: bigint }>;
}

function refComputeBalances(
  memberIds: readonly string[],
  expenses: readonly RefExpense[],
): Record<string, RefBalance> {
  const map: Record<string, RefBalance> = {};
  for (const id of memberIds) {
    map[id] = {
      memberId: id,
      paidMinor: 0n,
      consumedMinor: 0n,
      netMinor: 0n,
    };
  }
  for (const exp of expenses) {
    if (exp.amount_minor < 0n) throw new Error('Negative amount');
    const payer = map[exp.paid_by];
    if (!payer) throw new Error(`Unknown payer ${exp.paid_by}`);
    payer.paidMinor += exp.amount_minor;
    let sum = 0n;
    for (const s of exp.shares) {
      if (s.share_minor < 0n) throw new Error('Negative share');
      const part = map[s.member_id];
      if (!part) throw new Error(`Unknown participant ${s.member_id}`);
      part.consumedMinor += s.share_minor;
      sum += s.share_minor;
    }
    if (sum !== exp.amount_minor) {
      throw new Error(`Share sum ${sum} !== amount ${exp.amount_minor}`);
    }
  }
  let totalNet = 0n;
  for (const b of Object.values(map)) {
    b.netMinor = b.paidMinor - b.consumedMinor;
    totalNet += b.netMinor;
  }
  if (totalNet !== 0n) {
    throw new Error(`Total net ${totalNet} !== 0n`);
  }
  return map;
}

interface RefSettlement {
  from: string;
  to: string;
  amountMinor: bigint;
}

function refSimplifyDebts(
  netMap: Record<string, bigint>,
): RefSettlement[] {
  let sum = 0n;
  const creditors: Array<{ id: string; amount: bigint }> = [];
  const debtors: Array<{ id: string; amount: bigint }> = [];
  for (const [id, net] of Object.entries(netMap)) {
    sum += net;
    if (net > 0n) creditors.push({ id, amount: net });
    else if (net < 0n) debtors.push({ id, amount: -net });
  }
  if (sum !== 0n) throw new Error(`Net sum ${sum} !== 0n`);

  const pickBest = (arr: Array<{ id: string; amount: bigint }>): number => {
    let best = 0;
    for (let i = 1; i < arr.length; i++) {
      if (
        arr[i].amount > arr[best].amount ||
        (arr[i].amount === arr[best].amount && cmpStr(arr[i].id, arr[best].id) < 0)
      ) {
        best = i;
      }
    }
    return best;
  };

  const res: RefSettlement[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    const di = pickBest(debtors);
    const ci = pickBest(creditors);
    const d = debtors[di];
    const c = creditors[ci];
    const amt = d.amount < c.amount ? d.amount : c.amount;
    res.push({ from: d.id, to: c.id, amountMinor: amt });
    d.amount -= amt;
    c.amount -= amt;
    if (d.amount === 0n) debtors.splice(di, 1);
    if (c.amount === 0n) creditors.splice(ci, 1);
  }
  return res;
}

// ============================================================================
// 2. Deterministic PRNG (Mulberry32)
// ============================================================================

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

// ============================================================================
// 3. Helper to verify settlements zero balances and <= (people - 1) payments
// ============================================================================

function verifySettlements(
  memberIds: readonly string[],
  netBalances: Record<string, number>,
  settlements: ReadonlyArray<{ from: string; to: string; amountMinor: number }>,
): string | null {
  if (settlements.length > Math.max(0, memberIds.length - 1)) {
    return `Too many payments: ${settlements.length} > ${memberIds.length - 1}`;
  }
  const rem: Record<string, bigint> = {};
  for (const id of memberIds) {
    rem[id] = BigInt(netBalances[id] ?? 0);
  }
  for (const s of settlements) {
    if (s.amountMinor <= 0 || !Number.isSafeInteger(s.amountMinor)) {
      return `Invalid settlement amount: ${s.amountMinor}`;
    }
    if (s.from === s.to) {
      return `Self-settlement for ${s.from}`;
    }
    rem[s.from] += BigInt(s.amountMinor);
    rem[s.to] -= BigInt(s.amountMinor);
  }
  for (const [id, val] of Object.entries(rem)) {
    if (val !== 0n) {
      return `Non-zero residual balance for ${id}: ${val}`;
    }
  }
  return null;
}

// ============================================================================
// 4. Run 2,000 Seeded Random Cases
// ============================================================================

const rng = createRng(20261208);
const RANDOM_CASES = 2000;
let randomMismatches = 0;
let settlementInvariantFailures = 0;
const mismatchSamples: string[] = [];

for (let c = 0; c < RANDOM_CASES; c++) {
  const numMembers = randInt(rng, 1, 20);
  const memberIds = Array.from({ length: numMembers }, (_, i) => `m_${String(i).padStart(2, '0')}`);
  const members = memberIds.map((id) => ({ id }));
  const numExpenses = randInt(rng, 1, 25);

  const libExpenses: MoneyExpense[] = [];
  const refExpenses: RefExpense[] = [];

  for (let e = 0; e < numExpenses; e++) {
    const amount = randInt(rng, 1, 50_000_000);
    const paidBy = memberIds[randInt(rng, 0, numMembers - 1)];

    // Pick random non-empty subset of participants (may or may not include paidBy)
    const shuffled = [...memberIds].sort(() => rng() - 0.5);
    const k = randInt(rng, 1, numMembers);
    const participants = shuffled.slice(0, k);

    const libSharesMap = splitEqual(amount, participants);
    const refSharesMap = refSplitEqual(BigInt(amount), participants);

    // Compare splitEqual
    for (const pid of participants) {
      if (BigInt(libSharesMap[pid]) !== refSharesMap[pid]) {
        randomMismatches++;
        if (mismatchSamples.length < 5) {
          mismatchSamples.push(`Case ${c} exp ${e} splitEqual(${amount}, ${k}) mismatch for ${pid}`);
        }
      }
    }

    libExpenses.push({
      amount_minor: amount,
      category: 'food',
      expense_date: '2026-01-01',
      paid_by: paidBy,
      shares: participants.map((pid) => ({ member_id: pid, share_minor: libSharesMap[pid] })),
    });
    refExpenses.push({
      amount_minor: BigInt(amount),
      paid_by: paidBy,
      shares: participants.map((pid) => ({ member_id: pid, share_minor: refSharesMap[pid] })),
    });
  }

  const libBal = computeBalances(members, libExpenses);
  const refBal = refComputeBalances(memberIds, refExpenses);

  const libNetMap: Record<string, number> = {};
  const refNetMap: Record<string, bigint> = {};
  for (const id of memberIds) {
    libNetMap[id] = libBal[id].netMinor;
    refNetMap[id] = refBal[id].netMinor;
    if (
      BigInt(libBal[id].paidMinor) !== refBal[id].paidMinor ||
      BigInt(libBal[id].consumedMinor) !== refBal[id].consumedMinor ||
      BigInt(libBal[id].netMinor) !== refBal[id].netMinor
    ) {
      randomMismatches++;
      if (mismatchSamples.length < 5) {
        mismatchSamples.push(`Case ${c} balance mismatch for ${id}`);
      }
    }
  }

  const libSettle = simplifyDebts(libNetMap);
  const refSettle = refSimplifyDebts(refNetMap);

  if (libSettle.length !== refSettle.length) {
    randomMismatches++;
    if (mismatchSamples.length < 5) {
      mismatchSamples.push(`Case ${c} settlement length ${libSettle.length} !== ${refSettle.length}`);
    }
  } else {
    for (let i = 0; i < libSettle.length; i++) {
      if (
        libSettle[i].from !== refSettle[i].from ||
        libSettle[i].to !== refSettle[i].to ||
        BigInt(libSettle[i].amountMinor) !== refSettle[i].amountMinor
      ) {
        randomMismatches++;
        if (mismatchSamples.length < 5) {
          mismatchSamples.push(`Case ${c} settlement[${i}] mismatch`);
        }
      }
    }
  }

  const err = verifySettlements(memberIds, libNetMap, libSettle);
  if (err) {
    settlementInvariantFailures++;
    if (mismatchSamples.length < 5) {
      mismatchSamples.push(`Case ${c} invariant failed: ${err}`);
    }
  }
}

console.log('=== RANDOMIZED COMPARISON (2,000 CASES) ===');
console.log(`Total random cases compared: ${RANDOM_CASES}`);
console.log(`Mismatches count: ${randomMismatches}`);
console.log(`Settlement invariant failures: ${settlementInvariantFailures}`);
if (mismatchSamples.length > 0) {
  console.log('Mismatch samples:', mismatchSamples);
}

// ============================================================================
// 5. Edge Cases
// ============================================================================

console.log('\n=== EDGE CASES ===');

function runEdgeCase(
  name: string,
  memberIds: string[],
  expenses: Array<{ amount: number; paidBy: string; participants: string[] }>,
) {
  const members = memberIds.map((id) => ({ id }));
  const libExps: MoneyExpense[] = [];
  const refExps: RefExpense[] = [];

  for (const e of expenses) {
    const libS = splitEqual(e.amount, e.participants);
    const refS = refSplitEqual(BigInt(e.amount), e.participants);
    for (const pid of e.participants) {
      if (BigInt(libS[pid]) !== refS[pid]) {
        throw new Error(`${name}: splitEqual mismatch for ${pid}`);
      }
    }
    libExps.push({
      amount_minor: e.amount,
      category: 'other',
      expense_date: '2026-01-01',
      paid_by: e.paidBy,
      shares: e.participants.map((pid) => ({ member_id: pid, share_minor: libS[pid] })),
    });
    refExps.push({
      amount_minor: BigInt(e.amount),
      paid_by: e.paidBy,
      shares: e.participants.map((pid) => ({ member_id: pid, share_minor: refS[pid] })),
    });
  }

  const libBal = computeBalances(members, libExps);
  const refBal = refComputeBalances(memberIds, refExps);
  const libNet: Record<string, number> = {};
  const refNet: Record<string, bigint> = {};
  for (const id of memberIds) {
    libNet[id] = libBal[id].netMinor;
    refNet[id] = refBal[id].netMinor;
    if (BigInt(libBal[id].netMinor) !== refBal[id].netMinor) {
      throw new Error(`${name}: net mismatch for ${id}`);
    }
  }
  const libSettle = simplifyDebts(libNet);
  const refSettle = refSimplifyDebts(refNet);
  const err = verifySettlements(memberIds, libNet, libSettle);
  if (err) throw new Error(`${name}: ${err}`);
  if (libSettle.length !== refSettle.length) {
    throw new Error(`${name}: settlement count mismatch`);
  }
  console.log(`[PASS] ${name} -> settlements=${libSettle.length}, shares/nets match BigInt`);
}

// Edge 1: 1 paisa among 3 people
runEdgeCase('1 paisa among 3 people', ['alice', 'bob', 'charlie'], [
  { amount: 1, paidBy: 'alice', participants: ['alice', 'bob', 'charlie'] },
]);

// Edge 2a: Huge amount via parseAmount('999999999.99')
const hugeParsed = parseAmount('999999999.99', 'INR');
runEdgeCase('Huge amount 999999999.99 INR (99999999999 minor) among 3', ['a', 'b', 'c'], [
  { amount: hugeParsed, paidBy: 'a', participants: ['a', 'b', 'c'] },
]);

// Edge 2b: Near Number.MAX_SAFE_INTEGER (single expense)
runEdgeCase('Near Number.MAX_SAFE_INTEGER (9007199254740991) among 3', ['a', 'b', 'c'], [
  { amount: Number.MAX_SAFE_INTEGER, paidBy: 'a', participants: ['a', 'b', 'c'] },
]);

// Edge 2c: Multiple safe-integer expenses whose sum exceeds Number.MAX_SAFE_INTEGER
console.log('--- Testing sum > Number.MAX_SAFE_INTEGER in computeBalances ---');
const big1 = 5_000_000_000_000_001; // safe integer
const big2 = 5_000_000_000_000_002; // safe integer
const bigExps: MoneyExpense[] = [
  {
    amount_minor: big1,
    category: 'other',
    expense_date: '2026-01-01',
    paid_by: 'a',
    shares: [
      { member_id: 'a', share_minor: 2_500_000_000_000_001 },
      { member_id: 'b', share_minor: 2_500_000_000_000_000 },
    ],
  },
  {
    amount_minor: big2,
    category: 'other',
    expense_date: '2026-01-01',
    paid_by: 'a',
    shares: [
      { member_id: 'a', share_minor: 2_500_000_000_000_001 },
      { member_id: 'b', share_minor: 2_500_000_000_000_001 },
    ],
  },
];
const refBigBal = refComputeBalances(['a', 'b'], [
  {
    amount_minor: BigInt(big1),
    paid_by: 'a',
    shares: [
      { member_id: 'a', share_minor: 2_500_000_000_000_001n },
      { member_id: 'b', share_minor: 2_500_000_000_000_000n },
    ],
  },
  {
    amount_minor: BigInt(big2),
    paid_by: 'a',
    shares: [
      { member_id: 'a', share_minor: 2_500_000_000_000_001n },
      { member_id: 'b', share_minor: 2_500_000_000_000_001n },
    ],
  },
]);
try {
  const libBigBal = computeBalances([{ id: 'a' }, { id: 'b' }], bigExps);
  console.log(
    `[PRECISION CHECK] lib paidMinor=${libBigBal.a.paidMinor} (isSafeInteger=${Number.isSafeInteger(libBigBal.a.paidMinor)}) vs BigInt=${refBigBal.a.paidMinor}`,
  );
  console.log(
    `[PRECISION CHECK] lib netMinor(a)=${libBigBal.a.netMinor}, lib netMinor(b)=${libBigBal.b.netMinor}, sum=${libBigBal.a.netMinor + libBigBal.b.netMinor} vs BigInt net(a)=${refBigBal.a.netMinor}`,
  );
} catch (err) {
  console.log(
    `[PRECISION FAILURE] computeBalances threw on safe-integer inputs summing > MAX_SAFE_INTEGER: ${(err as Error).message}`,
  );
  console.log(
    `  BigInt reference succeeded: a.paidMinor=${refBigBal.a.paidMinor}, a.netMinor=${refBigBal.a.netMinor}, b.netMinor=${refBigBal.b.netMinor}`,
  );
}

// Edge 3: Payer who is not in the split
runEdgeCase('Payer not in split', ['payer', 'b', 'c'], [
  { amount: 1000, paidBy: 'payer', participants: ['b', 'c'] },
]);

// Edge 4: Split with one person
runEdgeCase('Split with one person (self)', ['solo'], [
  { amount: 500, paidBy: 'solo', participants: ['solo'] },
]);
runEdgeCase('Split with one person (other)', ['payer', 'consumer'], [
  { amount: 500, paidBy: 'payer', participants: ['consumer'] },
]);

// Edge 5: Zero-balance members
runEdgeCase('Zero-balance members', ['a', 'b', 'idle1', 'idle2'], [
  { amount: 1000, paidBy: 'a', participants: ['a', 'b'] },
  { amount: 1000, paidBy: 'b', participants: ['a', 'b'] },
]);

// Edge 6: Many members (20 members)
const twentyMembers = Array.from({ length: 20 }, (_, i) => `user_${String(i + 1).padStart(2, '0')}`);
runEdgeCase('Many members (20 members)', twentyMembers, [
  { amount: 10001, paidBy: 'user_01', participants: twentyMembers },
  { amount: 7777, paidBy: 'user_10', participants: twentyMembers },
  { amount: 3333, paidBy: 'user_20', participants: twentyMembers.slice(0, 10) },
]);

// ============================================================================
// 6. Fairness Audit: Repeated Rounding Remainders (1,500 equal splits of 100 / 3)
// ============================================================================

console.log('\n=== REMAINDER FAIRNESS AUDIT (1,500 splits of 100 paisa / 3) ===');
const FAIRNESS_SPLITS = 1500;
const fairMembers = ['alice', 'bob', 'charlie'];
const fairTotals: Record<string, number> = { alice: 0, bob: 0, charlie: 0 };

for (let i = 0; i < FAIRNESS_SPLITS; i++) {
  const s = splitEqual(100, fairMembers);
  for (const m of fairMembers) {
    fairTotals[m] += s[m];
  }
}

const exactFairEach = (100 * FAIRNESS_SPLITS) / 3; // 50,000
console.log(`Splits: ${FAIRNESS_SPLITS} x 100 paisa among [${fairMembers.join(', ')}]`);
console.log(`Exact mathematical share per person: ${exactFairEach} paisa`);
for (const m of fairMembers) {
  const diff = fairTotals[m] - exactFairEach;
  const extraPaisa = fairTotals[m] - 33 * FAIRNESS_SPLITS;
  console.log(
    `  ${m}: total=${fairTotals[m]} paisa (extra remainder paisa=${extraPaisa}, bias vs exact=${diff >= 0 ? '+' : ''}${diff} paisa)`,
  );
}
