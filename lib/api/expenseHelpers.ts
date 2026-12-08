import {
  isMemberEligible,
  nightsPerMember,
  parseAmount,
  splitByShares,
  splitEqual,
  splitItemised,
  validateExact,
} from '@/lib/money';
import type { z } from 'zod';
import type { ExpenseItemStored, MemberRow, TripRow } from './types';
import type { expenseInputSchema } from './validation';

export type ExpenseInput = z.infer<typeof expenseInputSchema>;

export interface PreparedShare {
  member_id: string;
  share_minor: number;
  is_override: boolean;
}

export interface PreparedExpense {
  amount_minor: number;
  shares: PreparedShare[];
  items?: ExpenseItemStored[] | null;
  extra_minor?: number | null;
  stay_from?: string | null;
  stay_to?: string | null;
}

function parseSignedExtra(raw: string, currency: string): number {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '0' || trimmed === '0.0' || trimmed === '0.00') {
    return 0;
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1).trim() : trimmed;
  if (unsigned === '0' || unsigned === '0.0' || unsigned === '0.00') {
    return 0;
  }
  const absMinor = parseAmount(unsigned, currency);
  return negative ? -absMinor : absMinor;
}

export function prepareExpenseData(
  input: ExpenseInput,
  members: readonly MemberRow[],
  actingMember: MemberRow,
  trip?: Pick<TripRow, 'currency' | 'start_date' | 'end_date'>,
): { ok: true; data: PreparedExpense } | { ok: false; status: number; error: string } {
  const currency = trip?.currency ?? 'INR';

  if (trip) {
    if (input.expense_date < trip.start_date || input.expense_date > trip.end_date) {
      return {
        ok: false,
        status: 400,
        error: `Expense date must be between ${trip.start_date} and ${trip.end_date}.`,
      };
    }
  }

  const memberMap = new Map(members.map((m) => [m.id, m]));
  if (!memberMap.has(input.paid_by)) {
    return {
      ok: false,
      status: 400,
      error: 'paid_by must be a member of this trip.',
    };
  }

  let amountMinor = 0;
  let storedItems: ExpenseItemStored[] | null = null;
  let storedExtraMinor: number | null = null;
  let storedStayFrom: string | null = null;
  let storedStayTo: string | null = null;
  let rawSharesMap: Record<string, number>;
  let participantIds: string[];

  if (input.split_type === 'itemised') {
    if (!input.items || input.items.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'At least one item is required for itemised split.',
      };
    }

    const parsedItems: Array<{ name: string; amountMinor: number; memberIds: string[] }> = [];
    for (const item of input.items) {
      let itemMinor: number;
      if (item.amount !== undefined) {
        try {
          itemMinor = parseAmount(item.amount, currency);
        } catch (err) {
          return {
            ok: false,
            status: 400,
            error: err instanceof Error ? err.message : 'Invalid item amount.',
          };
        }
      } else if (item.amount_minor !== undefined) {
        itemMinor = item.amount_minor;
      } else {
        return {
          ok: false,
          status: 400,
          error: `Amount is required for item "${item.name}".`,
        };
      }

      for (const mId of item.member_ids) {
        if (!memberMap.has(mId)) {
          return {
            ok: false,
            status: 400,
            error: `Participant "${mId}" is not a member of this trip.`,
          };
        }
      }

      parsedItems.push({
        name: item.name.trim(),
        amountMinor: itemMinor,
        memberIds: [...item.member_ids],
      });
    }

    let extraMinor = 0;
    if (input.extra !== undefined) {
      try {
        extraMinor = parseSignedExtra(input.extra, currency);
      } catch (err) {
        return {
          ok: false,
          status: 400,
          error: err instanceof Error ? err.message : 'Invalid extra/discount amount.',
        };
      }
    } else if (input.extra_minor !== undefined) {
      extraMinor = input.extra_minor;
    }

    try {
      const result = splitItemised(parsedItems, extraMinor);
      amountMinor = result.totalMinor;
      rawSharesMap = result.shares;
      participantIds = Object.keys(result.shares);
      storedItems = parsedItems.map((it) => ({
        name: it.name,
        amount_minor: it.amountMinor,
        member_ids: it.memberIds,
      }));
      storedExtraMinor = extraMinor;
    } catch (err) {
      return {
        ok: false,
        status: 400,
        error: err instanceof Error ? err.message : 'Invalid itemised split.',
      };
    }
  } else {
    if (input.amount !== undefined) {
      try {
        amountMinor = parseAmount(input.amount, currency);
      } catch (err) {
        return {
          ok: false,
          status: 400,
          error: err instanceof Error ? err.message : 'Invalid amount.',
        };
      }
    } else if (input.amount_minor !== undefined) {
      amountMinor = input.amount_minor;
    } else {
      return {
        ok: false,
        status: 400,
        error: 'Either amount or amount_minor is required.',
      };
    }

    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      return {
        ok: false,
        status: 400,
        error: 'Expense amount must be greater than 0.',
      };
    }

    if (input.split_type === 'nights') {
      if (!input.stay_from || !input.stay_to) {
        return {
          ok: false,
          status: 400,
          error: 'stay_from and stay_to are required for nights split.',
        };
      }
      try {
        const weights = nightsPerMember(input.stay_from, input.stay_to, members);
        const presentIds = Object.keys(weights);
        if (presentIds.length === 0) {
          return {
            ok: false,
            status: 400,
            error: 'No trip members were present during those stay dates.',
          };
        }
        rawSharesMap = splitByShares(amountMinor, weights);
        participantIds = presentIds;
        storedStayFrom = input.stay_from;
        storedStayTo = input.stay_to;
      } catch (err) {
        return {
          ok: false,
          status: 400,
          error: err instanceof Error ? err.message : 'Invalid stay dates.',
        };
      }
    } else if (input.split_type === 'equal') {
      if (!input.participant_ids || input.participant_ids.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'At least one participant is required for equal split.',
        };
      }
      const seen = new Set<string>();
      for (const id of input.participant_ids) {
        if (seen.has(id)) {
          return {
            ok: false,
            status: 400,
            error: `Duplicate participant id: "${id}".`,
          };
        }
        if (!memberMap.has(id)) {
          return {
            ok: false,
            status: 400,
            error: `Participant "${id}" is not a member of this trip.`,
          };
        }
        seen.add(id);
      }
      participantIds = [...input.participant_ids];
      rawSharesMap = splitEqual(amountMinor, participantIds);
    } else {
      if (!input.shares || Object.keys(input.shares).length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'shares map is required for exact split.',
        };
      }
      for (const id of Object.keys(input.shares)) {
        if (!memberMap.has(id)) {
          return {
            ok: false,
            status: 400,
            error: `Participant "${id}" is not a member of this trip.`,
          };
        }
      }
      const validation = validateExact(
        amountMinor,
        input.shares,
        input.participant_ids,
      );
      if (!validation.valid) {
        return {
          ok: false,
          status: 400,
          error: validation.error,
        };
      }
      rawSharesMap = input.shares;
      participantIds = Object.keys(input.shares);
    }
  }

  const preparedShares: PreparedShare[] = [];
  for (const memberId of participantIds) {
    const member = memberMap.get(memberId)!;
    const eligible =
      input.split_type === 'nights'
        ? true
        : isMemberEligible(member, input.expense_date);

    if (!eligible) {
      if (!input.override) {
        const reason =
          member.joined_on > input.expense_date
            ? `joined on ${member.joined_on}`
            : `left on ${member.left_on}`;
        return {
          ok: false,
          status: 400,
          error: `${member.name} is not eligible for an expense on ${input.expense_date} (${reason}).`,
        };
      }
      if (actingMember.role !== 'admin') {
        return {
          ok: false,
          status: 403,
          error: 'Only the trip admin can override member eligibility.',
        };
      }
    }

    preparedShares.push({
      member_id: memberId,
      share_minor: rawSharesMap[memberId],
      is_override: !eligible && Boolean(input.override),
    });
  }

  return {
    ok: true,
    data: {
      amount_minor: amountMinor,
      shares: preparedShares,
      items: storedItems,
      extra_minor: storedExtraMinor,
      stay_from: storedStayFrom,
      stay_to: storedStayTo,
    },
  };
}
