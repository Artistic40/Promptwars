import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { jsonError, requireAdmin, requireMember } from '@/lib/api/auth';
import type { TripRow } from '@/lib/api/types';

export async function POST(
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

  const supabase = getSupabaseAdmin();
  const { data: trip, error } = await supabase
    .from('trips')
    .update({ status: 'closed' })
    .eq('id', id)
    .select('*')
    .single<TripRow>();

  if (error || !trip) {
    return jsonError(error?.message ?? 'Failed to close trip.', 500);
  }

  return NextResponse.json({ trip });
}
