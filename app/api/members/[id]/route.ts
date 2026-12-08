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

  const adminError = requireAdmin(auth.ctx.member);
  if (adminError) {
    return adminError;
  }

  const openError = requireOpenTrip(auth.ctx.trip);
  if (openError) {
    return openError;
  }

  const parsed = await parseJsonBody(req, patchMemberSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const nextJoinedOn = parsed.data.joined_on ?? targetMember.joined_on;
  const nextLeftOn =
    parsed.data.left_on !== undefined ? parsed.data.left_on : targetMember.left_on;

  if (nextLeftOn !== null && nextLeftOn < nextJoinedOn) {
    return jsonError('left_on cannot be before joined_on.', 400);
  }

  if (targetMember.role === 'admin' && nextLeftOn !== null) {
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
      return jsonError('The only admin cannot be marked as left.', 400);
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from('members')
    .update({
      joined_on: nextJoinedOn,
      left_on: nextLeftOn,
    })
    .eq('id', id)
    .select('*')
    .single<MemberRow>();

  if (updateError || !updated) {
    return jsonError(updateError?.message ?? 'Failed to update member.', 500);
  }

  return NextResponse.json({ member: updated });
}
