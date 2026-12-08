import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { jsonError, parseJsonBody, requireOpenTrip, todayIsoDate } from '@/lib/api/auth';
import { clampIsoDate } from '@/lib/time';
import { joinTripSchema } from '@/lib/api/validation';
import { validateMemberJourneyStops } from '@/lib/api/journey';
import type { MemberRow, StopRow, TripRow } from '@/lib/api/types';

export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get('code') ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return jsonError('Invalid join code.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: trip, error: tripError } = await supabase
    .from('trips')
    .select('id, name, status')
    .eq('join_code', code)
    .maybeSingle<Pick<TripRow, 'id' | 'name' | 'status'>>();

  if (tripError) {
    return jsonError(tripError.message, 500);
  }
  if (!trip) {
    return jsonError('Trip not found.', 404);
  }

  const { data: stops, error: stopsError } = await supabase
    .from('stops')
    .select('id, name, position')
    .eq('trip_id', trip.id)
    .order('position', { ascending: true })
    .returns<Array<Pick<StopRow, 'id' | 'name' | 'position'>>>();

  if (stopsError) {
    return jsonError(stopsError.message, 500);
  }

  return NextResponse.json({
    tripId: trip.id,
    name: trip.name,
    status: trip.status,
    stops: stops ?? [],
  });
}

export async function POST(req: NextRequest) {
  const parsed = await parseJsonBody(req, joinTripSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { joinCode, name, board_stop_id, alight_stop_id } = parsed.data;
  const supabase = getSupabaseAdmin();

  const { data: trip, error: tripError } = await supabase
    .from('trips')
    .select('*')
    .eq('join_code', joinCode)
    .maybeSingle<TripRow>();

  if (tripError) {
    return jsonError(tripError.message, 500);
  }
  if (!trip) {
    return jsonError('Invalid join code. Trip not found.', 404);
  }

  const openError = requireOpenTrip(trip);
  if (openError) {
    return openError;
  }

  const { data: existingMembers, error: existingErr } = await supabase
    .from('members')
    .select('id, name')
    .eq('trip_id', trip.id)
    .returns<Array<{ id: string; name: string }>>();

  if (existingErr) {
    return jsonError(existingErr.message, 500);
  }

  const normalizedName = name.trim().toLowerCase();
  if (
    (existingMembers ?? []).some(
      (m) => m.name.trim().toLowerCase() === normalizedName,
    )
  ) {
    return jsonError(
      'A member with that name already exists in this trip.',
      409,
    );
  }

  if (board_stop_id || alight_stop_id) {
    const journeyCheck = await validateMemberJourneyStops(
      supabase,
      trip.id,
      board_stop_id ?? null,
      alight_stop_id ?? null,
    );
    if (!journeyCheck.ok) {
      return journeyCheck.response;
    }
  }

  const { data: member, error: memberError } = await supabase
    .from('members')
    .insert({
      trip_id: trip.id,
      name,
      role: 'member',
      joined_on: clampIsoDate(todayIsoDate(), trip.start_date, trip.end_date),
      board_stop_id: board_stop_id ?? null,
      alight_stop_id: alight_stop_id ?? null,
    })
    .select('*')
    .single<MemberRow>();

  if (memberError || !member) {
    return jsonError(memberError?.message ?? 'Failed to join trip.', 500);
  }

  return NextResponse.json(
    {
      tripId: trip.id,
      memberId: member.id,
    },
    { status: 201 },
  );
}
