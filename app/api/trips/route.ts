import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { jsonError, parseJsonBody } from '@/lib/api/auth';
import { generateJoinCode } from '@/lib/api/joinCode';
import { createTripSchema } from '@/lib/api/validation';
import type { MemberRow, TripRow } from '@/lib/api/types';

export async function POST(req: NextRequest) {
  const parsed = await parseJsonBody(req, createTripSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { name, origin, destination, start_date, end_date, currency, creator_name } =
    parsed.data;

  const supabase = getSupabaseAdmin();

  let trip: TripRow | null = null;
  let lastError: string | null = null;

  // Retry a few times in case of a rare join_code collision
  for (let attempt = 0; attempt < 5; attempt++) {
    const joinCode = generateJoinCode();
    const { data, error } = await supabase
      .from('trips')
      .insert({
        name,
        origin,
        destination,
        start_date,
        end_date,
        currency: currency.toUpperCase(),
        join_code: joinCode,
        status: 'open',
      })
      .select('*')
      .single<TripRow>();

    if (!error && data) {
      trip = data;
      break;
    }

    lastError = error?.message ?? 'Failed to create trip.';
    if (error?.code !== '23505') {
      break;
    }
  }

  if (!trip) {
    return jsonError(lastError ?? 'Failed to create trip.', 500);
  }

  const { data: adminMember, error: memberError } = await supabase
    .from('members')
    .insert({
      trip_id: trip.id,
      name: creator_name,
      role: 'admin',
      joined_on: start_date,
    })
    .select('*')
    .single<MemberRow>();

  if (memberError || !adminMember) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(memberError?.message ?? 'Failed to create admin member.', 500);
  }

  const { error: stopsError } = await supabase.from('stops').insert([
    {
      trip_id: trip.id,
      position: 0,
      name: origin,
      mode_to_next: 'car',
    },
    {
      trip_id: trip.id,
      position: 1,
      name: destination,
      mode_to_next: null,
    },
  ]);

  if (stopsError) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(stopsError.message, 500);
  }

  return NextResponse.json(
    {
      tripId: trip.id,
      memberId: adminMember.id,
      joinCode: trip.join_code,
    },
    { status: 201 },
  );
}
