import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  applyConfirmedPayments,
  categoryBreakdown,
  computeBalances,
  dayWiseTrend,
  perPersonConsumed,
  perPersonPaid,
  rollupGuests,
  simplifyDebts,
  totalTripCost,
  type MoneyExpense,
} from '@/lib/money';
import { jsonError, requireMember } from '@/lib/api/auth';
import type { ExpenseRow, MemberRow, PaymentRow, StopRow } from '@/lib/api/types';

function diffDaysInclusive(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.floor((endMs - startMs) / 86_400_000) + 1);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireMember(id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const supabase = getSupabaseAdmin();

  const [membersRes, expensesRes, stopsRes] = await Promise.all([
    supabase
      .from('members')
      .select('*')
      .eq('trip_id', id)
      .order('created_at', { ascending: true })
      .returns<MemberRow[]>(),
    supabase
      .from('expenses')
      .select('*, expense_shares(*)')
      .eq('trip_id', id)
      .order('expense_date', { ascending: true })
      .returns<ExpenseRow[]>(),
    supabase
      .from('stops')
      .select('*')
      .eq('trip_id', id)
      .order('position', { ascending: true })
      .returns<StopRow[]>(),
  ]);

  if (membersRes.error) return jsonError(membersRes.error.message, 500);
  if (expensesRes.error) return jsonError(expensesRes.error.message, 500);
  if (stopsRes.error) return jsonError(stopsRes.error.message, 500);

  const members = membersRes.data ?? [];
  const rawExpenses = expensesRes.data ?? [];
  const stops = stopsRes.data ?? [];
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));

  const moneyExpenses: MoneyExpense[] = rawExpenses.map((exp) => ({
    id: exp.id,
    title: exp.title,
    amount_minor: Number(exp.amount_minor),
    category: exp.category,
    expense_date: exp.expense_date,
    paid_by: exp.paid_by,
    shares: (exp.expense_shares ?? []).map((s) => ({
      member_id: s.member_id,
      share_minor: Number(s.share_minor),
      is_override: s.is_override,
    })),
  }));

  const balances = computeBalances(members, moneyExpenses);
  const rawNetMap: Record<string, number> = {};
  for (const [memberId, b] of Object.entries(balances)) {
    rawNetMap[memberId] = b.netMinor;
  }

  const { data: paymentsData } = await supabase
    .from('payments')
    .select('*')
    .eq('trip_id', id)
    .order('created_at', { ascending: false })
    .returns<PaymentRow[]>();

  const paymentsList = paymentsData ?? [];
  const afterPaymentsNets = applyConfirmedPayments(
    rawNetMap,
    paymentsList
      .filter((p) => p.status === 'confirmed')
      .map((p) => ({
        from_member_id: p.from_member_id,
        to_member_id: p.to_member_id,
        amount_minor: Number(p.amount_minor),
        status: 'confirmed' as const,
        kind: p.kind,
      })),
  );

  const guestRollups: Record<
    string,
    Array<{ guestId: string; guestName: string; netMinor: number }>
  > = {};
  for (const m of members) {
    if (m.is_guest && m.covered_by) {
      if (!guestRollups[m.covered_by]) {
        guestRollups[m.covered_by] = [];
      }
      guestRollups[m.covered_by].push({
        guestId: m.id,
        guestName: m.name,
        netMinor: afterPaymentsNets[m.id] ?? 0,
      });
    }
  }

  const rolledNets = rollupGuests(afterPaymentsNets, members);
  for (const [mId, net] of Object.entries(rolledNets)) {
    if (balances[mId]) {
      balances[mId] = { ...balances[mId], netMinor: net };
    }
  }

  const settlements = simplifyDebts(rolledNets);
  const totalCostMinor = totalTripCost(moneyExpenses);
  const paidByMember = perPersonPaid(members, moneyExpenses);
  const consumedByMember = perPersonConsumed(members, moneyExpenses);
  const dayTrend = dayWiseTrend(
    moneyExpenses,
    auth.ctx.trip.start_date,
    auth.ctx.trip.end_date,
  );

  // Additive summary fields computed server-side
  const daySubtotalsMinor: Record<string, number> = {};
  for (const d of dayTrend) {
    daySubtotalsMinor[d.date] = d.totalMinor;
  }

  const tripDays = diffDaysInclusive(
    auth.ctx.trip.start_date,
    auth.ctx.trip.end_date,
  );
  const perDayAverageMinor = Math.floor(totalCostMinor / tripDays);

  let topSpender: { memberId: string; name: string; paidMinor: number } | null =
    null;
  for (const m of members) {
    const paidMinor = paidByMember[m.id] ?? 0;
    if (
      paidMinor > 0 &&
      (!topSpender ||
        paidMinor > topSpender.paidMinor ||
        (paidMinor === topSpender.paidMinor && m.id < topSpender.memberId))
    ) {
      topSpender = { memberId: m.id, name: m.name, paidMinor };
    }
  }

  let biggestExpense: {
    id: string;
    title: string;
    amountMinor: number;
    expenseDate: string;
    paidByName: string;
  } | null = null;
  for (const exp of rawExpenses) {
    const amt = Number(exp.amount_minor);
    if (!biggestExpense || amt > biggestExpense.amountMinor) {
      biggestExpense = {
        id: exp.id,
        title: exp.title,
        amountMinor: amt,
        expenseDate: exp.expense_date,
        paidByName: memberNameById.get(exp.paid_by) ?? 'Member',
      };
    }
  }

  // Compute leg durations from stop depart_at -> next stop arrive_at
  let totalTravelMinutes = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const cur = stops[i];
    const nxt = stops[i + 1];
    if (cur.depart_at && nxt.arrive_at) {
      const mins = Math.floor(
        (new Date(nxt.arrive_at).getTime() - new Date(cur.depart_at).getTime()) /
          60_000,
      );
      if (mins > 0) {
        totalTravelMinutes += mins;
      }
    }
  }
  const travelHours = Math.round(totalTravelMinutes / 60);

  return NextResponse.json(
    {
      trip: auth.ctx.trip,
      totalCostMinor,
      expenseCount: rawExpenses.length,
      tripDays,
      perDayAverageMinor,
      daySubtotalsMinor,
      topSpender,
      biggestExpense,
      travelMinutes: totalTravelMinutes,
      travelHours,
      balances,
      rolledNets,
      guestRollups,
      payments: paymentsList,
      settlements,
      perPersonConsumedMinor: consumedByMember,
      perPersonPaidMinor: paidByMember,
      categoryBreakdownMinor: categoryBreakdown(moneyExpenses),
      dayWiseTrend: dayTrend,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
