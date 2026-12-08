import type { MemberRow, StopRow, TripRow } from '@/lib/api/types';
import { formatCurrency, formatSignedCurrency } from '@/lib/client/format';
import type { SummaryPayload } from '@/lib/client/api';

/**
 * Resolves a member's display-only journey string ("BoardStop → AlightStop")
 * in route order. Returns null if the trip has no stops.
 */
export function formatMemberJourney(
  member: Pick<MemberRow, 'board_stop_id' | 'alight_stop_id'>,
  stops: readonly Pick<StopRow, 'id' | 'name' | 'position'>[],
): string | null {
  if (stops.length === 0) return null;
  const ordered = [...stops].sort((a, b) => a.position - b.position);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const boardStop =
    (member.board_stop_id
      ? ordered.find((s) => s.id === member.board_stop_id)
      : undefined) ?? first;
  const alightStop =
    (member.alight_stop_id
      ? ordered.find((s) => s.id === member.alight_stop_id)
      : undefined) ?? last;
  return `${boardStop.name} → ${alightStop.name}`;
}

/**
 * Builds the shareable plain-text trip summary, including the Journey section
 * between Members and Settlement whenever the route has at least one stop.
 */
export function buildShareableSummaryText(params: {
  trip: Pick<TripRow, 'name' | 'origin' | 'destination' | 'currency'>;
  members: readonly Pick<
    MemberRow,
    'id' | 'name' | 'board_stop_id' | 'alight_stop_id'
  >[];
  stops: readonly Pick<StopRow, 'id' | 'name' | 'position'>[];
  summary: Pick<SummaryPayload, 'totalCostMinor' | 'balances' | 'settlements'>;
}): string {
  const { trip, members, stops, summary } = params;
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));

  const lines: string[] = [
    `${trip.name} (${trip.origin} → ${trip.destination})`,
    `Total: ${formatCurrency(summary.totalCostMinor, trip.currency)}`,
    '',
    'Members:',
    ...members.map((m) => {
      const b = summary.balances[m.id];
      if (!b) return `- ${m.name}: 0`;
      return `- ${m.name}: Paid ${formatCurrency(b.paidMinor, trip.currency)}, Share ${formatCurrency(b.consumedMinor, trip.currency)}, Net ${formatSignedCurrency(b.netMinor, trip.currency)}`;
    }),
  ];

  if (stops.length > 0) {
    lines.push('', 'Journey:');
    for (const m of members) {
      const journey = formatMemberJourney(m, stops);
      if (journey) {
        lines.push(`- ${m.name}: ${journey}`);
      }
    }
  }

  lines.push(
    '',
    'Settlement:',
    ...(summary.settlements.length === 0
      ? ['All settled.']
      : summary.settlements.map(
          (s) =>
            `- ${memberNameById.get(s.from) ?? s.from} → ${memberNameById.get(s.to) ?? s.to} ${formatCurrency(s.amountMinor, trip.currency)}`,
        )),
  );

  return lines.join('\n');
}
