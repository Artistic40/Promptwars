import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { prepareExpenseData } from '@/lib/api/expenseHelpers';
import { expenseInputSchema } from '@/lib/api/validation';
import type { ExpenseRow, MemberRow } from '@/lib/api/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireMember(id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, expenseInputSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  const { data: members, error: membersError } = await supabase
    .from('members')
    .select('*')
    .eq('trip_id', id)
    .returns<MemberRow[]>();

  if (membersError || !members) {
    return jsonError(membersError?.message ?? 'Failed to load trip members.', 500);
  }

  const prepared = prepareExpenseData(parsed.data, members, auth.ctx.member);
  if (!prepared.ok) {
    return jsonError(prepared.error, prepared.status);
  }

  const { data: inserted, error: insertError } = await supabase
    .from('expenses')
    .insert({
      trip_id: id,
      title: parsed.data.title,
      amount_minor: prepared.data.amount_minor,
      category: parsed.data.category,
      expense_date: parsed.data.expense_date,
      paid_by: parsed.data.paid_by,
      split_type: parsed.data.split_type,
      is_fixed: parsed.data.is_fixed,
      created_by: auth.ctx.member.id,
    })
    .select('*')
    .single<ExpenseRow>();

  if (insertError || !inserted) {
    return jsonError(insertError?.message ?? 'Failed to create expense.', 500);
  }

  const shareRows = prepared.data.shares.map((s) => ({
    expense_id: inserted.id,
    member_id: s.member_id,
    share_minor: s.share_minor,
    is_override: s.is_override,
  }));

  const { data: insertedShares, error: sharesError } = await supabase
    .from('expense_shares')
    .insert(shareRows)
    .select('*');

  if (sharesError) {
    await supabase.from('expenses').delete().eq('id', inserted.id);
    return jsonError(sharesError.message, 500);
  }

  return NextResponse.json(
    {
      expense: {
        ...inserted,
        expense_shares: insertedShares ?? [],
      },
    },
    { status: 201 },
  );
}
