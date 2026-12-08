import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { patchPaymentSchema } from '@/lib/api/validation';
import type { PaymentRow } from '@/lib/api/types';

const uuidSchema = z.string().uuid();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid payment id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: existing, error: lookupError } = await supabase
    .from('payments')
    .select('*')
    .eq('id', id)
    .maybeSingle<PaymentRow>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!existing) {
    return jsonError('Payment not found.', 404);
  }

  const auth = await requireMember(existing.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  if (
    auth.ctx.member.role !== 'admin' &&
    auth.ctx.member.id !== existing.to_member_id
  ) {
    return jsonError('Only the receiver or trip admin can confirm this payment.', 403);
  }

  const parsed = await parseJsonBody(req, patchPaymentSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { data: updated, error: updateError } = await supabase
    .from('payments')
    .update({
      status: parsed.data.status,
      confirmed_at: parsed.data.status === 'confirmed' ? new Date().toISOString() : null,
    })
    .eq('id', id)
    .select('*')
    .single<PaymentRow>();

  if (updateError || !updated) {
    return jsonError(updateError?.message ?? 'Failed to update payment.', 500);
  }

  return NextResponse.json({ payment: updated });
}
