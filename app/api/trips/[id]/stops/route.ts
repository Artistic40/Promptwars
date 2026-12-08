import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { createStopSchema } from '@/lib/api/validation';
import type { StopRow } from '@/lib/api/types';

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

  const parsed = await parseJsonBody(req, createStopSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  const { data: stop, error } = await supabase
    .rpc('insert_stop_after', {
      p_trip_id: id,
      p_after_stop_id: parsed.data.afterStopId,
      p_name: parsed.data.name,
      p_arrive_at: parsed.data.arrive_at ?? null,
      p_depart_at: parsed.data.depart_at ?? null,
      p_stay_minutes: parsed.data.stay_minutes ?? null,
      p_notes: parsed.data.notes ?? null,
      p_lat: parsed.data.lat ?? null,
      p_lng: parsed.data.lng ?? null,
    })
    .single<StopRow>();

  if (error || !stop) {
    const status = error?.message.includes('not found') ? 404 : 400;
    return jsonError(error?.message ?? 'Failed to insert stop.', status);
  }

  return NextResponse.json({ stop }, { status: 201 });
}
