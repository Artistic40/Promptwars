import type { MemberBalance, MoneyExpense, MoneyMember, Settlement } from './types';

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Compute paid, consumed, and net balances (in integer minor units) for each member.
 * Positive net = group owes them; negative net = they owe the group.
 * Asserts that the sum of all nets equals 0.
 */
export function computeBalances(
  members: readonly Pick<MoneyMember, 'id'>[],
  expenses: readonly MoneyExpense[],
): Record<string, MemberBalance> {
  const balances: Record<string, MemberBalance> = {};

  for (const member of members) {
    balances[member.id] = {
      memberId: member.id,
      paidMinor: 0,
      consumedMinor: 0,
      netMinor: 0,
    };
  }

  for (const expense of expenses) {
    if (!Number.isSafeInteger(expense.amount_minor) || expense.amount_minor < 0) {
      throw new Error(
        `Expense amount_minor must be a non-negative integer, got ${expense.amount_minor}.`,
      );
    }

    const payer = balances[expense.paid_by];
    if (!payer) {
      throw new Error(`Expense payer "${expense.paid_by}" is not in members list.`);
    }
    payer.paidMinor += expense.amount_minor;

    let sharesSum = 0;
    for (const share of expense.shares) {
      if (!Number.isSafeInteger(share.share_minor) || share.share_minor < 0) {
        throw new Error(
          `Share minor must be a non-negative integer, got ${share.share_minor}.`,
        );
      }
      const participant = balances[share.member_id];
      if (!participant) {
        throw new Error(
          `Expense participant "${share.member_id}" is not in members list.`,
        );
      }
      participant.consumedMinor += share.share_minor;
      sharesSum += share.share_minor;
    }

    if (sharesSum !== expense.amount_minor) {
      const label = expense.title ?? expense.id ?? 'unknown';
      throw new Error(
        `Expense "${label}" shares sum (${sharesSum}) does not match amount_minor (${expense.amount_minor}).`,
      );
    }
  }

  let totalNet = 0;
  for (const balance of Object.values(balances)) {
    balance.netMinor = balance.paidMinor - balance.consumedMinor;
    totalNet += balance.netMinor;
  }

  if (totalNet !== 0) {
    throw new Error(`Net balances invariant violated: sum is ${totalNet}, expected 0.`);
  }

  return balances;
}

/**
 * Greedy settlement simplification:
 * Repeatedly matches the largest debtor with the largest creditor,
 * breaking ties deterministically by member id.
 * Produces at most (people - 1) transactions and eliminates circular debts.
 */
export function simplifyDebts(
  netBalancesMap: Record<string, number>,
): Settlement[] {
  let sum = 0;
  const creditors: Array<{ id: string; amount: number }> = [];
  const debtors: Array<{ id: string; amount: number }> = [];

  for (const [id, net] of Object.entries(netBalancesMap)) {
    if (!Number.isSafeInteger(net)) {
      throw new Error(`Net balance for "${id}" must be an integer, got ${net}.`);
    }
    sum += net;
    if (net > 0) {
      creditors.push({ id, amount: net });
    } else if (net < 0) {
      debtors.push({ id, amount: -net });
    }
  }

  if (sum !== 0) {
    throw new Error(`Net balances must sum to 0, got ${sum}.`);
  }

  const settlements: Settlement[] = [];

  const pickLargest = (list: Array<{ id: string; amount: number }>): number => {
    let bestIdx = 0;
    for (let i = 1; i < list.length; i++) {
      if (
        list[i].amount > list[bestIdx].amount ||
        (list[i].amount === list[bestIdx].amount &&
          compareIds(list[i].id, list[bestIdx].id) < 0)
      ) {
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  while (debtors.length > 0 && creditors.length > 0) {
    const debtorIdx = pickLargest(debtors);
    const creditorIdx = pickLargest(creditors);

    const debtor = debtors[debtorIdx];
    const creditor = creditors[creditorIdx];
    const transfer = Math.min(debtor.amount, creditor.amount);

    settlements.push({
      from: debtor.id,
      to: creditor.id,
      amountMinor: transfer,
    });

    debtor.amount -= transfer;
    creditor.amount -= transfer;

    if (debtor.amount === 0) {
      debtors.splice(debtorIdx, 1);
    }
    if (creditor.amount === 0) {
      creditors.splice(creditorIdx, 1);
    }
  }

  return settlements;
}
