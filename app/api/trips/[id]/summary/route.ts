import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  categoryBreakdown,
  computeBalances,
  dayWiseTrend,
  perPersonConsumed,
  perPersonPaid,
  simplifyDebts,
  totalTripCost,
  type MoneyExpense,
} from '@/lib/money';
import { jsonError, requireMember } from '@/lib/api/auth';
import type { ExpenseRow, MemberRow } from '@/lib/api/types';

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

  const [membersRes, expensesRes] = await Promise.all([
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
  ]);

  if (membersRes.error) return jsonError(membersRes.error.message, 500);
  if (expensesRes.error) return jsonError(expensesRes.error.message, 500);

  const members = membersRes.data ?? [];
  const rawExpenses = expensesRes.data ?? [];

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
  const netBalancesMap: Record<string, number> = {};
  for (const [memberId, b] of Object.entries(balances)) {
    netBalancesMap[memberId] = b.netMinor;
  }

  const settlements = simplifyDebts(netBalancesMap);

  return NextResponse.json({
    trip: auth.ctx.trip,
    totalCostMinor: totalTripCost(moneyExpenses),
    balances,
    settlements,
    perPersonConsumedMinor: perPersonConsumed(members, moneyExpenses),
    perPersonPaidMinor: perPersonPaid(members, moneyExpenses),
    categoryBreakdownMinor: categoryBreakdown(moneyExpenses),
    dayWiseTrend: dayWiseTrend(
      moneyExpenses,
      auth.ctx.trip.start_date,
      auth.ctx.trip.end_date,
    ),
  });
}
