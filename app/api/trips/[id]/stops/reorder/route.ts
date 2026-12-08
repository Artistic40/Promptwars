import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { reorderStopSchema } from '@/lib/api/validation';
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

  const parsed = await parseJsonBody(req, reorderStopSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  const { data: stops, error } = await supabase
    .rpc('move_stop', {
      p_trip_id: id,
      p_stop_id: parsed.data.stopId,
      p_new_position: parsed.data.newPosition,
    })
    .returns<StopRow[]>();

  if (error) {
    const status = error.message.includes('not found') ? 404 : 400;
    return jsonError(error.message, status);
  }

  return NextResponse.json({ stops: stops ?? [] });
}
