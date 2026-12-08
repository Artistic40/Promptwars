import { describe, expect, it } from 'vitest';
import { buildShareableSummaryText } from '@/lib/client/journey';

describe('Step 4: Shareable summary Journey section', () => {
  const trip = {
    name: 'Patna trio',
    origin: 'Darbhanga',
    destination: 'Patna',
    currency: 'INR',
  };

  const stops = [
    { id: 's1', name: 'Darbhanga', position: 0 },
    { id: 's2', name: 'Muzaffarpur', position: 1 },
    { id: 's3', name: 'Patna', position: 2 },
  ];

  const members = [
    {
      id: 'm1',
      name: 'Adm',
      board_stop_id: null,
      alight_stop_id: null,
    },
    {
      id: 'm2',
      name: 'Gsm',
      board_stop_id: 's2',
      alight_stop_id: 's3',
    },
  ];

  const summary = {
    totalCostMinor: 74000,
    balances: {
      m1: { memberId: 'm1', paidMinor: 74000, consumedMinor: 37000, netMinor: 37000 },
      m2: { memberId: 'm2', paidMinor: 0, consumedMinor: 37000, netMinor: -37000 },
    },
    settlements: [{ from: 'm2', to: 'm1', amountMinor: 37000 }],
  };

  it('includes Journey section after Members and before Settlement for 2-member trip (default + custom)', () => {
    const text = buildShareableSummaryText({ trip, members, stops, summary });
    const membersIdx = text.indexOf('Members:');
    const journeyIdx = text.indexOf('Journey:');
    const settlementIdx = text.indexOf('Settlement:');
    expect(membersIdx).toBeGreaterThan(-1);
    expect(journeyIdx).toBeGreaterThan(membersIdx);
    expect(settlementIdx).toBeGreaterThan(journeyIdx);
    expect(text).toContain('Journey:\n- Adm: Darbhanga → Patna\n- Gsm: Muzaffarpur → Patna');
  });

  it('omits Journey section when route has no stops', () => {
    const text = buildShareableSummaryText({ trip, members, stops: [], summary });
    expect(text).not.toContain('Journey:');
  });
});
