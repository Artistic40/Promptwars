import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  jsonError,
  parseJsonBody,
  requireAdmin,
  requireMember,
  requireOpenTrip,
} from '@/lib/api/auth';
import { patchMemberSchema } from '@/lib/api/validation';
import { validateMemberJourneyStops } from '@/lib/api/journey';
import type { MemberRow } from '@/lib/api/types';

const uuidSchema = z.string().uuid();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return jsonError('Invalid member id.', 400);
  }

  const supabase = getSupabaseAdmin();
  const { data: targetMember, error: lookupError } = await supabase
    .from('members')
    .select('*')
    .eq('id', id)
    .maybeSingle<MemberRow>();

  if (lookupError) {
    return jsonError(lookupError.message, 500);
  }
  if (!targetMember) {
    return jsonError('Member not found.', 404);
  }

  const auth = await requireMember(targetMember.trip_id, req);
  if (!auth.ok) {
    return auth.response;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, patchMemberSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const isOnlySelfUpdate =
    auth.ctx.member.id === id &&
    parsed.data.joined_on === undefined &&
    parsed.data.left_on === undefined &&
    parsed.data.role === undefined;

  if (!isOnlySelfUpdate) {
    const adminError = requireAdmin(auth.ctx.member);
    if (adminError) {
      return adminError;
    }
  }

  if (parsed.data.name !== undefined) {
    const { data: tripMembers, error: namesError } = await supabase
      .from('members')
      .select('id, name')
      .eq('trip_id', targetMember.trip_id)
      .neq('id', id);

    if (namesError) {
      return jsonError(namesError.message, 500);
    }

    const normalized = parsed.data.name.trim().toLowerCase();
    const duplicate = (tripMembers ?? []).some(
      (m) => m.name.trim().toLowerCase() === normalized,
    );
    if (duplicate) {
      return jsonError('Another member in this trip already uses that name.', 409);
    }
  }

  const nextJoinedOn = parsed.data.joined_on ?? targetMember.joined_on;
  const nextLeftOn =
    parsed.data.left_on !== undefined ? parsed.data.left_on : targetMember.left_on;
  const nextRole = parsed.data.role ?? targetMember.role;

  if (nextLeftOn !== null && nextLeftOn < nextJoinedOn) {
    return jsonError('left_on cannot be before joined_on.', 400);
  }

  if (targetMember.is_guest && nextRole === 'admin') {
    return jsonError('Guests cannot be made admins.', 400);
  }

  if (targetMember.role === 'admin' && (nextLeftOn !== null || nextRole !== 'admin')) {
    const { count: otherAdminsCount, error: adminCountError } = await supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('trip_id', targetMember.trip_id)
      .eq('role', 'admin')
      .neq('id', id);

    if (adminCountError) {
      return jsonError(adminCountError.message, 500);
    }
    if ((otherAdminsCount ?? 0) === 0) {
      return jsonError('At least one admin must remain on the trip.', 400);
    }
  }

  const nextBoardStopId =
    parsed.data.board_stop_id !== undefined
      ? parsed.data.board_stop_id
      : (targetMember.board_stop_id ?? null);
  const nextAlightStopId =
    parsed.data.alight_stop_id !== undefined
      ? parsed.data.alight_stop_id
      : (targetMember.alight_stop_id ?? null);

  if (
    parsed.data.board_stop_id !== undefined ||
    parsed.data.alight_stop_id !== undefined
  ) {
    const journeyCheck = await validateMemberJourneyStops(
      supabase,
      targetMember.trip_id,
      nextBoardStopId,
      nextAlightStopId,
    );
    if (!journeyCheck.ok) {
      return journeyCheck.response;
    }
  }

  const updates: Record<string, unknown> = {
    joined_on: nextJoinedOn,
    left_on: nextLeftOn,
    role: nextRole,
    board_stop_id: nextBoardStopId,
    alight_stop_id: nextAlightStopId,
  };
  if (parsed.data.name !== undefined) {
    updates.name = parsed.data.name;
  }

  const { data: updated, error: updateError } = await supabase
    .from('members')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single<MemberRow>();

  if (updateError || !updated) {
    return jsonError(updateError?.message ?? 'Failed to update member.', 500);
  }

  return NextResponse.json({ member: updated });
}
