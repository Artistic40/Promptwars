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

  const { data: updated, error: updateError } = await supabase
    .from('expenses')
    .update({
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
      updated_at: new Date().toISOString(),
      version: parsed.data.version + 1,
    })
    .eq('id', id)
    .eq('version', parsed.data.version)
    .select('*')
    .maybeSingle<ExpenseRow>();

  if (updateError) {
    return jsonError(updateError.message, 500);
  }

  if (!updated) {
    return jsonError(
      'This expense was just changed by someone else. Reloaded the latest.',
      409,
    );
  }

  const { error: deleteSharesError } = await supabase
    .from('expense_shares')
    .delete()
    .eq('expense_id', id);

  if (deleteSharesError) {
    return jsonError(deleteSharesError.message, 500);
  }

  const shareRows = prepared.data.shares.map((s) => ({
    expense_id: id,
    member_id: s.member_id,
    share_minor: s.share_minor,
    is_override: s.is_override,
  }));

  const { data: insertedShares, error: sharesError } = await supabase
    .from('expense_shares')
    .insert(shareRows)
    .select('*');

  if (sharesError) {
    return jsonError(sharesError.message, 500);
  }

  return NextResponse.json({
    expense: {
      ...updated,
      expense_shares: insertedShares ?? [],
    },
  });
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
