import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import { jsonError, parseJsonBody, requireMember } from '@/lib/api/auth';
import { createFlagSchema, resolveFlagSchema } from '@/lib/api/validation';
import type { ExpenseFlagRow, ExpenseRow } from '@/lib/api/types';

const uuidSchema = z.string().uuid();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid expense id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: expense, error: lookupError } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', id)
    .maybeSingle<ExpenseRow>();

  if (lookupError) return jsonError(lookupError.message, 500);
  if (!expense) return jsonError('Expense not found.', 404);

  // Works on closed trips too (flagging/querying is allowed after close)
  const auth = await requireMember(expense.trip_id, req);
  if (!auth.ok) return auth.response;

  if (auth.ctx.member.id === expense.paid_by) {
    return jsonError('The payer cannot query their own expense.', 403);
  }

  const parsed = await parseJsonBody(req, createFlagSchema);
  if (!parsed.ok) return parsed.response;

  const { data: existing } = await supabase
    .from('expense_flags')
    .select('*')
    .eq('expense_id', id)
    .eq('member_id', auth.ctx.member.id)
    .maybeSingle<ExpenseFlagRow>();

  if (existing && existing.status === 'open') {
    return jsonError('You already have an open query on this expense.', 409);
  }

  let flag: ExpenseFlagRow | null = null;
  if (existing) {
    const { data: reopened, error: reopenErr } = await supabase
      .from('expense_flags')
      .update({
        note: parsed.data.note ?? null,
        status: 'open',
        resolved_by: null,
        resolved_at: null,
      })
      .eq('id', existing.id)
      .select('*')
      .single<ExpenseFlagRow>();
    if (reopenErr) return jsonError(reopenErr.message, 500);
    flag = reopened;
  } else {
    const { data: inserted, error: insertErr } = await supabase
      .from('expense_flags')
      .insert({
        expense_id: id,
        trip_id: expense.trip_id,
        member_id: auth.ctx.member.id,
        note: parsed.data.note ?? null,
        status: 'open',
      })
      .select('*')
      .single<ExpenseFlagRow>();
    if (insertErr) return jsonError(insertErr.message, 500);
    flag = inserted;
  }

  await supabase
    .from('trip_updates')
    .insert({
      trip_id: expense.trip_id,
      member_id: auth.ctx.member.id,
      kind: 'expense_flag',
      message: `${auth.ctx.member.name} queried "${expense.title}"`,
    })
    .then(() => undefined);

  return NextResponse.json({ flag }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid expense id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: expense, error: lookupError } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', id)
    .maybeSingle<ExpenseRow>();

  if (lookupError) return jsonError(lookupError.message, 500);
  if (!expense) return jsonError('Expense not found.', 404);

  const auth = await requireMember(expense.trip_id, req);
  if (!auth.ok) return auth.response;

  if (
    auth.ctx.member.role !== 'admin' &&
    auth.ctx.member.id !== expense.paid_by
  ) {
    return jsonError('Only the payer or trip admin can resolve queries.', 403);
  }

  const parsed = await parseJsonBody(req, resolveFlagSchema);
  if (!parsed.ok) return parsed.response;

  const { data: updated, error: updateErr } = await supabase
    .from('expense_flags')
    .update({
      status: 'resolved',
      resolved_by: auth.ctx.member.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', parsed.data.flagId)
    .eq('expense_id', id)
    .select('*')
    .maybeSingle<ExpenseFlagRow>();

  if (updateErr) return jsonError(updateErr.message, 500);
  if (!updated) return jsonError('Query not found.', 404);

  await supabase
    .from('trip_updates')
    .insert({
      trip_id: expense.trip_id,
      member_id: auth.ctx.member.id,
      kind: 'expense_flag_resolved',
      message: `${auth.ctx.member.name} resolved query on "${expense.title}"`,
    })
    .then(() => undefined);

  return NextResponse.json({ flag: updated });
}
