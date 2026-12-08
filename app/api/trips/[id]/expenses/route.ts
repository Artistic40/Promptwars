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
  const requestId = parsed.data.requestId ?? null;

  // Idempotency check: if requestId was already used for this trip, return the original expense
  if (requestId) {
    const { data: existingExp, error: lookupError } = await supabase
      .from('expenses')
      .select('*, expense_shares(*)')
      .eq('trip_id', id)
      .eq('request_id', requestId)
      .maybeSingle<ExpenseRow>();

    if (lookupError) {
      return jsonError(lookupError.message, 500);
    }
    if (existingExp) {
      return NextResponse.json({ expense: existingExp }, { status: 200 });
    }
  }

  const { data: members, error: membersError } = await supabase
    .from('members')
    .select('*')
    .eq('trip_id', id)
    .returns<MemberRow[]>();

  if (membersError || !members) {
    return jsonError(membersError?.message ?? 'Failed to load trip members.', 500);
  }

  const prepared = prepareExpenseData(
    parsed.data,
    members,
    auth.ctx.member,
    auth.ctx.trip,
  );
  if (!prepared.ok) {
    return jsonError(prepared.error, prepared.status);
  }

  const shareRows = prepared.data.shares.map((s) => ({
    member_id: s.member_id,
    share_minor: s.share_minor,
    is_override: s.is_override,
  }));

  const { data: rpcExpenseId, error: rpcError } = await supabase.rpc(
    'create_expense_with_shares',
    {
      p_trip_id: id,
      p_title: parsed.data.title,
      p_amount_minor: prepared.data.amount_minor,
      p_category: parsed.data.category,
      p_expense_date: parsed.data.expense_date,
      p_paid_by: parsed.data.paid_by,
      p_split_type: parsed.data.split_type,
      p_is_fixed: parsed.data.is_fixed,
      p_items: prepared.data.items ?? null,
      p_extra_minor: prepared.data.extra_minor ?? null,
      p_payment_method: parsed.data.payment_method ?? null,
      p_stay_from: prepared.data.stay_from ?? null,
      p_stay_to: prepared.data.stay_to ?? null,
      p_created_by: auth.ctx.member.id,
      p_request_id: requestId,
      p_override: parsed.data.override,
      p_shares: shareRows,
    },
  );

  if (rpcError) {
    const msg = rpcError.message ?? 'Failed to create expense.';
    if (msg.includes('Trip is closed')) return jsonError('Trip is closed. Reopen the trip to make changes.', 409);
    if (msg.includes('not eligible') || msg.includes('not a member')) return jsonError(msg, 400);
    if (msg.includes('Trip not found')) return jsonError(msg, 404);
    if (rpcError.code === '23505' && requestId) {
      const { data: racedExp } = await supabase
        .from('expenses')
        .select('*, expense_shares(*)')
        .eq('trip_id', id)
        .eq('request_id', requestId)
        .maybeSingle<ExpenseRow>();
      if (racedExp) {
        return NextResponse.json({ expense: racedExp }, { status: 200 });
      }
    }
    return jsonError(msg, 500);
  }

  const { data: fullExpense, error: fetchError } = await supabase
    .from('expenses')
    .select('*, expense_shares(*)')
    .eq('id', rpcExpenseId)
    .single<ExpenseRow>();

  if (fetchError || !fullExpense) {
    return jsonError(fetchError?.message ?? 'Failed to load created expense.', 500);
  }

  if (
    auth.ctx.trip.large_expense_minor &&
    prepared.data.amount_minor >= Number(auth.ctx.trip.large_expense_minor)
  ) {
    await supabase
      .from('trip_updates')
      .insert({
        trip_id: id,
        member_id: auth.ctx.member.id,
        kind: 'large_expense',
        message: `${auth.ctx.member.name} logged Large expense "${parsed.data.title}"`,
      })
      .then(() => undefined);
  }

  return NextResponse.json({ expense: fullExpense }, { status: 201 });
}
