import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { prepareExpenseData } from '@/lib/api/expenseHelpers';
import { patchExpenseSchema } from '@/lib/api/validation';
import type { ExpenseRow, MemberRow } from '@/lib/api/types';

const uuidSchema = z.string().uuid();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid expense id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: existing, error: lookupError } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', id)
    .maybeSingle<ExpenseRow>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!existing) {
    return jsonError('Expense not found.', 404);
  }

  const auth = await requireMember(existing.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, patchExpenseSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { data: members, error: membersError } = await supabase
    .from('members')
    .select('*')
    .eq('trip_id', existing.trip_id)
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

  const { error: rpcError } = await supabase.rpc('update_expense_with_shares', {
    p_expense_id: id,
    p_trip_id: existing.trip_id,
    p_version: parsed.data.version,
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
    p_override: parsed.data.override,
    p_shares: shareRows,
  });

  if (rpcError) {
    const msg = rpcError.message ?? 'Failed to update expense.';
    if (msg.includes('Conflict: version mismatch')) {
      return jsonError(
        'This expense was just changed by someone else. Reloaded the latest.',
        409,
      );
    }
    if (msg.includes('Trip is closed')) {
      return jsonError('Trip is closed. Reopen the trip to make changes.', 409);
    }
    if (msg.includes('not eligible') || msg.includes('not a member')) {
      return jsonError(msg, 400);
    }
    return jsonError(msg, 500);
  }

  const { data: fullUpdated, error: fetchError } = await supabase
    .from('expenses')
    .select('*, expense_shares(*)')
    .eq('id', id)
    .single<ExpenseRow>();

  if (fetchError || !fullUpdated) {
    return jsonError(fetchError?.message ?? 'Failed to load updated expense.', 500);
  }

  return NextResponse.json({ expense: fullUpdated });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid expense id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: existing, error: lookupError } = await supabase
    .from('expenses')
    .select('id, trip_id')
    .eq('id', id)
    .maybeSingle<{ id: string; trip_id: string }>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!existing) {
    return jsonError('Expense not found.', 404);
  }

  const auth = await requireMember(existing.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const { error: deleteError } = await supabase
    .from('expenses')
    .delete()
    .eq('id', id);

  if (deleteError) {
    return jsonError(deleteError.message, 500);
  }

  return NextResponse.json({ deleted: true, id });
}
