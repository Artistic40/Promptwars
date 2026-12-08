import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { parseAmount } from '@/lib/money';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { createPaymentSchema } from '@/lib/api/validation';
import type { MemberRow, PaymentRow } from '@/lib/api/types';

function isMissingPaymentsTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    (err.message ?? '').includes('public.payments')
  );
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
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('trip_id', id)
    .order('created_at', { ascending: false })
    .returns<PaymentRow[]>();

  if (error) {
    if (isMissingPaymentsTable(error)) {
      return NextResponse.json({ payments: [] });
    }
    return jsonError(error.message, 500);
  }

  return NextResponse.json({ payments: data ?? [] });
}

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

  const parsed = await parseJsonBody(req, createPaymentSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  const requestId = parsed.data.requestId ?? null;

  if (requestId) {
    const { data: existing, error: lookupError } = await supabase
      .from('payments')
      .select('*')
      .eq('trip_id', id)
      .eq('request_id', requestId)
      .maybeSingle<PaymentRow>();

    if (lookupError) {
      if (isMissingPaymentsTable(lookupError)) {
        return jsonError(
          'Payments table is not enabled in Supabase yet. Run migration 002_extras / create payments table first.',
          503,
        );
      }
      return jsonError(lookupError.message, 500);
    }
    if (existing) {
      return NextResponse.json({ payment: existing }, { status: 200 });
    }
  }

  let amountMinor: number;
  if (parsed.data.amount !== undefined) {
    try {
      amountMinor = parseAmount(parsed.data.amount, auth.ctx.trip.currency);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : 'Invalid amount.', 400);
    }
  } else if (parsed.data.amount_minor !== undefined) {
    amountMinor = parsed.data.amount_minor;
  } else {
    return jsonError('Either amount or amount_minor is required.', 400);
  }

  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return jsonError('Amount must be greater than 0.', 400);
  }

  const { data: members, error: membersError } = await supabase
    .from('members')
    .select('*')
    .eq('trip_id', id)
    .returns<MemberRow[]>();

  if (membersError || !members) {
    return jsonError(membersError?.message ?? 'Failed to load trip members.', 500);
  }

  const fromMember = members.find((m) => m.id === parsed.data.from_member_id);
  const toMember = members.find((m) => m.id === parsed.data.to_member_id);
  if (!fromMember || !toMember) {
    return jsonError('Both members must belong to this trip.', 400);
  }

  if (parsed.data.auto_confirm && auth.ctx.member.role !== 'admin') {
    return jsonError('Only the trip admin can record an already-confirmed payment.', 403);
  }

  const status = parsed.data.auto_confirm ? 'confirmed' : 'pending';
  const { data: inserted, error: insertError } = await supabase
    .from('payments')
    .insert({
      trip_id: id,
      from_member_id: fromMember.id,
      to_member_id: toMember.id,
      amount_minor: amountMinor,
      kind: parsed.data.kind,
      status,
      note: parsed.data.note ?? null,
      request_id: requestId,
      created_by: auth.ctx.member.id,
      confirmed_at: status === 'confirmed' ? new Date().toISOString() : null,
    })
    .select('*')
    .single<PaymentRow>();

  if (insertError) {
    if (isMissingPaymentsTable(insertError)) {
      return jsonError(
        'Payments table is not enabled in Supabase yet.',
        503,
      );
    }
    return jsonError(insertError.message, 500);
  }

  return NextResponse.json({ payment: inserted }, { status: 201 });
}
