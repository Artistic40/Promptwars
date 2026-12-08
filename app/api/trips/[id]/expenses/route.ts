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
      items: prepared.data.items ?? null,
      extra_minor: prepared.data.extra_minor ?? null,
      stay_from: prepared.data.stay_from ?? null,
      stay_to: prepared.data.stay_to ?? null,
      payment_method: parsed.data.payment_method ?? null,
      created_by: auth.ctx.member.id,
      ...(requestId ? { request_id: requestId } : {}),
    })
    .select('*')
    .single<ExpenseRow>();

  if (insertError) {
    // Handle concurrent duplicate requestId race condition
    if (insertError.code === '23505' && requestId) {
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
    return jsonError(insertError.message, 500);
  }

  if (!inserted) {
    return jsonError('Failed to create expense.', 500);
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
