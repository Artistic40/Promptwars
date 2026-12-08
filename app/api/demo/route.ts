import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { parseAmount, splitEqual } from '@/lib/money';
import { jsonError } from '@/lib/api/auth';
import { generateJoinCode } from '@/lib/api/joinCode';
import type { MemberRow, TripRow } from '@/lib/api/types';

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

  // Route: Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur (batched in one insert)
  // Travel legs: Delhi->Jaipur 5h (train), Jaipur->Ajmer 2.5h (cab), Ajmer->Pushkar 45m (cab), Pushkar->Udaipur 6h (bus)
  const stopsRows = [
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
      name: 'Jaipur',
      arrive_at: '2026-12-01T11:00:00Z',
      depart_at: '2026-12-02T11:00:00Z',
      stay_minutes: 1440,
      mode_to_next: 'car',
      notes: 'Amber Fort & Pink City',
    },
    {
      trip_id: trip.id,
      position: 2,
      name: 'Ajmer',
      arrive_at: '2026-12-02T13:30:00Z',
      depart_at: '2026-12-02T16:30:00Z',
      stay_minutes: 180,
      mode_to_next: 'car',
      notes: 'Quick stopover en route to Pushkar',
    },
    {
      trip_id: trip.id,
      position: 3,
      name: 'Pushkar',
      arrive_at: '2026-12-02T17:15:00Z',
      depart_at: '2026-12-03T08:00:00Z',
      stay_minutes: 720,
      mode_to_next: 'bus',
      notes: 'Pushkar Lake & evening aarti',
    },
    {
      trip_id: trip.id,
      position: 4,
      name: 'Udaipur',
      arrive_at: '2026-12-03T14:00:00Z',
      stay_minutes: 2880,
      mode_to_next: null,
      notes: 'Lake Pichola & Old City',
    },
  ];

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

  const [stopsRes, ...expenseResults] = await Promise.all([
    supabase.from('stops').insert(stopsRows),
    ...demoExpenses.map((item, idx) => {
      const sharesMap = splitEqual(item.amount_minor, item.participants);
      const shareRows = Object.entries(sharesMap).map(([memberId, shareMinor]) => ({
        member_id: memberId,
        share_minor: shareMinor,
        is_override: false,
      }));
      return supabase.rpc('create_expense_with_shares', {
        p_trip_id: trip.id,
        p_title: item.title,
        p_amount_minor: item.amount_minor,
        p_category: item.category,
        p_expense_date: item.expense_date,
        p_paid_by: item.paid_by,
        p_split_type: item.split_type,
        p_is_fixed: item.is_fixed,
        p_items: null,
        p_extra_minor: null,
        p_payment_method: null,
        p_stay_from: null,
        p_stay_to: null,
        p_created_by: aman.id,
        p_request_id: `demo-${trip.id}-${idx}`,
        p_override: false,
        p_shares: shareRows,
      });
    }),
  ]);

  if (stopsRes.error) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(stopsRes.error.message, 500);
  }

  const failedExpense = expenseResults.find((r) => r.error);
  if (failedExpense?.error) {
    await supabase.from('trips').delete().eq('id', trip.id);
    return jsonError(failedExpense.error.message, 500);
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
