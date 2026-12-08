import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';
import type { MemberRow, TripRow } from './types';

const uuidSchema = z.string().uuid();

export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export async function parseJsonBody<T>(
  req: NextRequest,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: jsonError('Invalid JSON request body.', 400) };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue?.path.join('.') || 'body';
    return {
      ok: false,
      response: jsonError(
        `${field}: ${firstIssue?.message ?? 'Invalid input'}`,
        400,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

export interface AuthContext {
  member: MemberRow;
  trip: TripRow;
}

/**
 * Verifies the `x-member-id` header belongs to `tripId`.
 */
export async function requireMember(
  tripId: string,
  req: NextRequest,
): Promise<{ ok: true; ctx: AuthContext } | { ok: false; response: NextResponse }> {
  if (!uuidSchema.safeParse(tripId).success) {
    return { ok: false, response: jsonError('Invalid trip id.', 400) };
  }

  const memberId = req.headers.get('x-member-id')?.trim();
  if (!memberId || !uuidSchema.safeParse(memberId).success) {
    return {
      ok: false,
      response: jsonError('Missing or invalid x-member-id header.', 401),
    };
  }

  const supabase = getSupabaseAdmin();

  const { data: trip, error: tripError } = await supabase
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .maybeSingle<TripRow>();

  if (tripError) {
    return { ok: false, response: jsonError(tripError.message, 500) };
  }
  if (!trip) {
    return { ok: false, response: jsonError('Trip not found.', 404) };
  }

  const { data: member, error: memberError } = await supabase
    .from('members')
    .select('*')
    .eq('id', memberId)
    .eq('trip_id', tripId)
    .maybeSingle<MemberRow>();

  if (memberError) {
    return { ok: false, response: jsonError(memberError.message, 500) };
  }
  if (!member) {
    return {
      ok: false,
      response: jsonError('Member does not belong to this trip.', 403),
    };
  }

  return { ok: true, ctx: { member, trip } };
}

export function requireAdmin(member: MemberRow): NextResponse | null {
  if (member.role !== 'admin') {
    return jsonError('Only the trip admin can perform this action.', 403);
  }
  return null;
}

export function requireOpenTrip(trip: TripRow): NextResponse | null {
  if (trip.status === 'closed') {
    return jsonError('Trip is closed. Reopen the trip to make changes.', 409);
  }
  return null;
}

import { todayInTz } from '@/lib/time';

/**
 * Returns today's date in YYYY-MM-DD in APP_TIMEZONE (default Asia/Kolkata).
 */
export function todayIsoDate(): string {
  return todayInTz();
}
