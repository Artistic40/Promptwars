import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api/auth';

/**
 * Validates that optional board_stop_id and alight_stop_id belong to the trip
 * and that board stop order is at or before alight stop order.
 * NULL means "first stop" for board and "last stop" for alight.
 */
export async function validateMemberJourneyStops(
  supabase: SupabaseClient,
  tripId: string,
  boardStopId: string | null | undefined,
  alightStopId: string | null | undefined,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (!boardStopId && !alightStopId) {
    return { ok: true };
  }

  const { data: stops, error } = await supabase
    .from('stops')
    .select('id, position')
    .eq('trip_id', tripId)
    .order('position', { ascending: true })
    .returns<Array<{ id: string; position: number }>>();

  if (error) {
    return { ok: false, response: jsonError(error.message, 500) };
  }

  const orderedStops = stops ?? [];
  if (orderedStops.length === 0) {
    return {
      ok: false,
      response: jsonError('Trip has no route stops to assign.', 400),
    };
  }

  const byId = new Map(orderedStops.map((s) => [s.id, s.position]));

  let boardPos = orderedStops[0].position;
  if (boardStopId) {
    const pos = byId.get(boardStopId);
    if (pos === undefined) {
      return {
        ok: false,
        response: jsonError('Board stop does not belong to this trip.', 400),
      };
    }
    boardPos = pos;
  }

  let alightPos = orderedStops[orderedStops.length - 1].position;
  if (alightStopId) {
    const pos = byId.get(alightStopId);
    if (pos === undefined) {
      return {
        ok: false,
        response: jsonError('Alight stop does not belong to this trip.', 400),
      };
    }
    alightPos = pos;
  }

  if (boardPos > alightPos) {
    return {
      ok: false,
      response: jsonError(
        'Board stop must be at or before alight stop in route order.',
        400,
      ),
    };
  }

  return { ok: true };
}
