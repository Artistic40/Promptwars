import {
  isMemberEligible,
  parseAmount,
  splitEqual,
  validateExact,
} from '@/lib/money';
import type { z } from 'zod';
import type { MemberRow } from './types';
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
}

export function prepareExpenseData(
  input: ExpenseInput,
  members: readonly MemberRow[],
  actingMember: MemberRow,
): { ok: true; data: PreparedExpense } | { ok: false; status: number; error: string } {
  let amountMinor: number;
  if (input.amount !== undefined) {
    try {
      amountMinor = parseAmount(input.amount);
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

  if (amountMinor <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'Expense amount must be greater than 0.',
    };
  }

  const memberMap = new Map(members.map((m) => [m.id, m]));
  if (!memberMap.has(input.paid_by)) {
    return {
      ok: false,
      status: 400,
      error: 'paid_by must be a member of this trip.',
    };
  }

  let rawSharesMap: Record<string, number>;
  let participantIds: string[];

  if (input.split_type === 'equal') {
    if (!input.participant_ids || input.participant_ids.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'At least one participant is required for equal split.',
      };
    }
    const uniqueIds = Array.from(new Set(input.participant_ids));
    for (const id of uniqueIds) {
      if (!memberMap.has(id)) {
        return {
          ok: false,
          status: 400,
          error: `Participant "${id}" is not a member of this trip.`,
        };
      }
    }
    participantIds = uniqueIds;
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
    const validation = validateExact(amountMinor, input.shares);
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

  const preparedShares: PreparedShare[] = [];
  for (const memberId of participantIds) {
    const member = memberMap.get(memberId)!;
    const eligible = isMemberEligible(member, input.expense_date);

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
    },
  };
}
