import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireAdmin,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { patchTripSchema } from '@/lib/api/validation';
import type { ExpenseRow, MemberRow, StopRow, TripRow } from '@/lib/api/types';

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

  const [membersRes, stopsRes, expensesRes] = await Promise.all([
    supabase
      .from('members')
      .select('*')
      .eq('trip_id', id)
      .order('created_at', { ascending: true })
      .returns<MemberRow[]>(),
    supabase
      .from('stops')
      .select('*')
      .eq('trip_id', id)
      .order('position', { ascending: true })
      .returns<StopRow[]>(),
    supabase
      .from('expenses')
      .select('*, expense_shares(*)')
      .eq('trip_id', id)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .returns<ExpenseRow[]>(),
  ]);

  if (membersRes.error) return jsonError(membersRes.error.message, 500);
  if (stopsRes.error) return jsonError(stopsRes.error.message, 500);
  if (expensesRes.error) return jsonError(expensesRes.error.message, 500);

  return NextResponse.json({
    trip: auth.ctx.trip,
    currentMember: auth.ctx.member,
    members: membersRes.data ?? [],
    stops: stopsRes.data ?? [],
    expenses: expensesRes.data ?? [],
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireMember(id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const adminError = requireAdmin(auth.ctx.member);
  if (adminError) {
    return adminError;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, patchTripSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { trip } = auth.ctx;
  const nextStart = parsed.data.start_date ?? trip.start_date;
  const nextEnd = parsed.data.end_date ?? trip.end_date;

  if (nextEnd < nextStart) {
    return jsonError('end_date must be on or after start_date.', 400);
  }

  const supabase = getSupabaseAdmin();

  if (
    parsed.data.currency !== undefined &&
    parsed.data.currency.toUpperCase() !== trip.currency
  ) {
    const { count, error: countError } = await supabase
      .from('expenses')
      .select('id', { count: 'exact', head: true })
      .eq('trip_id', id);

    if (countError) {
      return jsonError(countError.message, 500);
    }
    if ((count ?? 0) > 0) {
      return jsonError(
        'Currency cannot be changed after the first expense is added.',
        400,
      );
    }
  }

  const updates: Partial<TripRow> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.start_date !== undefined) updates.start_date = parsed.data.start_date;
  if (parsed.data.end_date !== undefined) updates.end_date = parsed.data.end_date;
  if (parsed.data.currency !== undefined) {
    updates.currency = parsed.data.currency.toUpperCase();
  }

  const { data: updated, error } = await supabase
    .from('trips')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single<TripRow>();

  if (error || !updated) {
    return jsonError(error?.message ?? 'Failed to update trip.', 500);
  }

  return NextResponse.json({ trip: updated });
}
