import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { parseAmount, splitEqual } from '@/lib/money';
import { jsonError } from '@/lib/api/auth';
import { generateJoinCode } from '@/lib/api/joinCode';
import type { MemberRow, StopRow, TripRow } from '@/lib/api/types';

export async function POST() {
  const supabase = getSupabaseAdmin();

  const startDate = '2026-12-01';
  const day2 = '2026-12-02';
  const day3 = '2026-12-03';
  const day4 = '2026-12-04';
  const day5 = '2026-12-05';
  const endDate = '2026-12-06';

  let trip: TripRow | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supabase
      .from('trips')
      .insert({
        name: 'Rajasthan Trip',
        origin: 'Delhi',
        destination: 'Udaipur',
        start_date: startDate,
        end_date: endDate,
        currency: 'INR',
        join_code: generateJoinCode(),
        status: 'open',
      })
      .select('*')
      .single<TripRow>();

    if (!error && data) {
      trip = data;
      break;
    }
    if (error?.code !== '23505') {
      return jsonError(error?.message ?? 'Failed to create demo trip.', 500);
    }
  }

  if (!trip) {
    return jsonError('Failed to allocate unique join code for demo trip.', 500);
  }

  // Create members: Aman (admin, Day 1), Riya (Day 1), Karan (Day 1), Neha (Day 4)
  const { data: members, error: membersError } = await supabase
    .from('members')
    .insert([
      { trip_id: trip.id, name: 'Aman', role: 'admin', joined_on: startDate },
      { trip_id: trip.id, name: 'Riya', role: 'member', joined_on: startDate },
      { trip_id: trip.id, name: 'Karan', role: 'member', joined_on: startDate },
      { trip_id: trip.id, name: 'Neha', role: 'member', joined_on: day4 },
    ])
    .select('*')
    .returns<MemberRow[]>();

  if (membersError || !members || members.length < 4) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(membersError?.message ?? 'Failed to create demo members.', 500);
  }

  const aman = members.find((m) => m.name === 'Aman')!;
  const riya = members.find((m) => m.name === 'Riya')!;
  const karan = members.find((m) => m.name === 'Karan')!;
  const neha = members.find((m) => m.name === 'Neha')!;

  // Initial route: Delhi -> Udaipur, then insert Jaipur, Pushkar, and Ajmer (between Jaipur and Pushkar)
  // Travel legs: Delhi->Jaipur 5h (train), Jaipur->Ajmer 2.5h (cab), Ajmer->Pushkar 45m (cab), Pushkar->Udaipur 6h (bus)
  const { data: baseStops, error: baseStopsError } = await supabase
    .from('stops')
    .insert([
      {
        trip_id: trip.id,
        position: 0,
        name: 'Delhi',
        depart_at: '2026-12-01T06:00:00Z',
        mode_to_next: 'train',
        notes: 'Morning Shatabdi Express departure',
      },
      {
        trip_id: trip.id,
        position: 1,
        name: 'Udaipur',
        arrive_at: '2026-12-03T14:00:00Z',
        stay_minutes: 2880,
        mode_to_next: null,
        notes: 'Lake Pichola & Old City',
      },
    ])
    .select('*')
    .order('position', { ascending: true })
    .returns<StopRow[]>();

  if (baseStopsError || !baseStops || baseStops.length < 2) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(baseStopsError?.message ?? 'Failed to create demo stops.', 500);
  }

  const delhiStop = baseStops[0];

  const { data: jaipurStop, error: jaipurErr } = await supabase
    .rpc('insert_stop_after', {
      p_trip_id: trip.id,
      p_after_stop_id: delhiStop.id,
      p_name: 'Jaipur',
      p_arrive_at: '2026-12-01T11:00:00Z',
      p_depart_at: '2026-12-02T11:00:00Z',
      p_stay_minutes: 1440,
      p_notes: 'Amber Fort & Pink City',
    })
    .single<StopRow>();

  if (jaipurErr || !jaipurStop) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(jaipurErr?.message ?? 'Failed to insert Jaipur stop.', 500);
  }

  // Set Jaipur -> next mode to 'car' (cab)
  await supabase
    .from('stops')
    .update({ mode_to_next: 'car', version: jaipurStop.version + 1 })
    .eq('id', jaipurStop.id);

  const { data: pushkarStop, error: pushkarErr } = await supabase
    .rpc('insert_stop_after', {
      p_trip_id: trip.id,
      p_after_stop_id: jaipurStop.id,
      p_name: 'Pushkar',
      p_arrive_at: '2026-12-02T17:15:00Z',
      p_depart_at: '2026-12-03T08:00:00Z',
      p_stay_minutes: 720,
      p_notes: 'Pushkar Lake & evening aarti',
    })
    .single<StopRow>();

  if (pushkarErr || !pushkarStop) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(pushkarErr?.message ?? 'Failed to insert Pushkar stop.', 500);
  }

  // Set Pushkar -> Udaipur mode to 'bus'
  await supabase
    .from('stops')
    .update({ mode_to_next: 'bus', version: pushkarStop.version + 1 })
    .eq('id', pushkarStop.id);

  // Insert Ajmer between Jaipur and Pushkar using the real insert_stop_after RPC
  const { error: ajmerErr } = await supabase.rpc('insert_stop_after', {
    p_trip_id: trip.id,
    p_after_stop_id: jaipurStop.id,
    p_name: 'Ajmer',
    p_arrive_at: '2026-12-02T13:30:00Z',
    p_depart_at: '2026-12-02T16:30:00Z',
    p_stay_minutes: 180,
    p_notes: 'Quick stopover en route to Pushkar',
  });

  if (ajmerErr) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(ajmerErr.message, 500);
  }

  const day1Ids = [aman.id, riya.id, karan.id];
  const allIds = [aman.id, riya.id, karan.id, neha.id];

  const demoExpenses = [
    // Fixture A expenses
    {
      title: 'Jaipur hotel',
      amount_minor: parseAmount('9000'),
      category: 'stay',
      expense_date: startDate,
      paid_by: aman.id,
      split_type: 'equal',
      is_fixed: true,
      participants: day1Ids,
    },
    {
      title: 'Dinner at Chokhi Dhani',
      amount_minor: parseAmount('2400'),
      category: 'food',
      expense_date: day2,
      paid_by: riya.id,
      split_type: 'equal',
      is_fixed: false,
      participants: day1Ids,
    },
    {
      title: 'Scooter rental',
      amount_minor: parseAmount('1200'),
      category: 'transport',
      expense_date: day4,
      paid_by: karan.id,
      split_type: 'equal',
      is_fixed: false,
      participants: allIds,
    },
    // 4 additional varied expenses across the days
    {
      title: 'Delhi to Jaipur Shatabdi tickets',
      amount_minor: parseAmount('3600'),
      category: 'transport',
      expense_date: startDate,
      paid_by: aman.id,
      split_type: 'equal',
      is_fixed: true,
      participants: day1Ids,
    },
    {
      title: 'Amber Fort & City Palace entry',
      amount_minor: parseAmount('1500'),
      category: 'activities',
      expense_date: day3,
      paid_by: karan.id,
      split_type: 'equal',
      is_fixed: false,
      participants: day1Ids,
    },
    {
      title: 'Pushkar market souvenirs',
      amount_minor: parseAmount('1600'),
      category: 'shopping',
      expense_date: day5,
      paid_by: neha.id,
      split_type: 'equal',
      is_fixed: false,
      participants: allIds,
    },
    {
      title: 'Udaipur lakeside farewell dinner',
      amount_minor: parseAmount('3200'),
      category: 'food',
      expense_date: endDate,
      paid_by: riya.id,
      split_type: 'equal',
      is_fixed: false,
      participants: allIds,
    },
  ];

  for (const item of demoExpenses) {
    const { data: exp, error: expErr } = await supabase
      .from('expenses')
      .insert({
        trip_id: trip.id,
        title: item.title,
        amount_minor: item.amount_minor,
        category: item.category,
        expense_date: item.expense_date,
        paid_by: item.paid_by,
        split_type: item.split_type,
        is_fixed: item.is_fixed,
        created_by: aman.id,
      })
      .select('id')
      .single<{ id: string }>();

    if (expErr || !exp) {
      await supabase.from('trips').delete().eq('id', trip.id);
      return jsonError(expErr?.message ?? 'Failed to insert demo expense.', 500);
    }

    const sharesMap = splitEqual(item.amount_minor, item.participants);
    const shareRows = Object.entries(sharesMap).map(([memberId, shareMinor]) => ({
      expense_id: exp.id,
      member_id: memberId,
      share_minor: shareMinor,
      is_override: false,
    }));

    const { error: shareErr } = await supabase
      .from('expense_shares')
      .insert(shareRows);

    if (shareErr) {
      await supabase.from('trips').delete().eq('id', trip.id);
      return jsonError(shareErr.message, 500);
    }
  }

  return NextResponse.json(
    {
      tripId: trip.id,
      memberId: aman.id,
      joinCode: trip.join_code,
    },
    { status: 201 },
  );
}
