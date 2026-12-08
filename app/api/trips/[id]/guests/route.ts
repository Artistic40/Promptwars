import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { createGuestSchema } from '@/lib/api/validation';
import type { MemberRow } from '@/lib/api/types';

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

  const parsed = await parseJsonBody(req, createGuestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  const { data: members, error: membersError } = await supabase
    .from('members')
    .select('*')
    .eq('trip_id', id)
    .returns<MemberRow[]>();

  if (membersError || !members) {
    return jsonError(membersError?.message ?? 'Failed to load trip members.', 500);
  }

  const covering = members.find((m) => m.id === parsed.data.covered_by);
  if (!covering) {
    return jsonError('Covering member not found in this trip.', 400);
  }
  if (covering.is_guest) {
    return jsonError('A guest cannot be covered by another guest.', 400);
  }

  const normName = parsed.data.name.trim().toLowerCase();
  if (members.some((m) => m.name.trim().toLowerCase() === normName)) {
    return jsonError('A member with that name already exists in this trip.', 409);
  }

  const joinedOn = parsed.data.joined_on ?? auth.ctx.trip.start_date;
  if (joinedOn < auth.ctx.trip.start_date || joinedOn > auth.ctx.trip.end_date) {
    return jsonError(
      `joined_on must be between ${auth.ctx.trip.start_date} and ${auth.ctx.trip.end_date}.`,
      400,
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from('members')
    .insert({
      trip_id: id,
      name: parsed.data.name.trim(),
      role: 'member',
      joined_on: joinedOn,
      is_guest: true,
      covered_by: covering.id,
    })
    .select('*')
    .single<MemberRow>();

  if (insertError || !inserted) {
    return jsonError(insertError?.message ?? 'Failed to create guest.', 500);
  }

  return NextResponse.json({ member: inserted }, { status: 201 });
}
