import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { patchStopSchema } from '@/lib/api/validation';
import type { StopRow } from '@/lib/api/types';

const uuidSchema = z.string().uuid();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid stop id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: existing, error: lookupError } = await supabase
    .from('stops')
    .select('*')
    .eq('id', id)
    .maybeSingle<StopRow>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!existing) {
    return jsonError('Stop not found.', 404);
  }

  const auth = await requireMember(existing.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, patchStopSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  if (parsed.data.mode_to_next !== undefined && parsed.data.mode_to_next !== null) {
    const { data: lastStop } = await supabase
      .from('stops')
      .select('id, position')
      .eq('trip_id', existing.trip_id)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string; position: number }>();

    if (lastStop && lastStop.id === id) {
      return jsonError('The last stop cannot have a travel mode to next.', 400);
    }
  }

  const updates: Record<string, unknown> = {
    version: parsed.data.version + 1,
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.arrive_at !== undefined) updates.arrive_at = parsed.data.arrive_at;
  if (parsed.data.depart_at !== undefined) updates.depart_at = parsed.data.depart_at;
  if (parsed.data.stay_minutes !== undefined) updates.stay_minutes = parsed.data.stay_minutes;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;
  if (parsed.data.mode_to_next !== undefined) updates.mode_to_next = parsed.data.mode_to_next;
  if (parsed.data.lat !== undefined) updates.lat = parsed.data.lat;
  if (parsed.data.lng !== undefined) updates.lng = parsed.data.lng;

  const { data: updated, error: updateError } = await supabase
    .from('stops')
    .update(updates)
    .eq('id', id)
    .eq('version', parsed.data.version)
    .select('*')
    .maybeSingle<StopRow>();

  if (updateError) {
    return jsonError(updateError.message, 500);
  }

  if (!updated) {
    return jsonError(
      'This stop was just changed by someone else. Reloaded the latest.',
      409,
    );
  }

  if (parsed.data.name !== undefined) {
    const { data: orderedStops } = await supabase
      .from('stops')
      .select('id, name')
      .eq('trip_id', existing.trip_id)
      .order('position', { ascending: true });
    if (orderedStops && orderedStops.length > 0) {
      const tripUpdates: Record<string, string> = {};
      if (orderedStops[0].id === updated.id) {
        tripUpdates.origin = updated.name;
      }
      if (orderedStops[orderedStops.length - 1].id === updated.id) {
        tripUpdates.destination = updated.name;
      }
      if (Object.keys(tripUpdates).length > 0) {
        await supabase
          .from('trips')
          .update(tripUpdates)
          .eq('id', existing.trip_id);
      }
    }
  }

  return NextResponse.json({ stop: updated });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid stop id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: existing, error: lookupError } = await supabase
    .from('stops')
    .select('id, trip_id')
    .eq('id', id)
    .maybeSingle<{ id: string; trip_id: string }>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!existing) {
    return jsonError('Stop not found.', 404);
  }

  const auth = await requireMember(existing.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const { data: stops, error } = await supabase
    .rpc('delete_stop', {
      p_trip_id: existing.trip_id,
      p_stop_id: id,
    })
    .returns<StopRow[]>();

  if (error) {
    const status = error.message.includes('not found') ? 404 : 400;
    return jsonError(error.message, status);
  }

  return NextResponse.json({ stops: stops ?? [] });
}
