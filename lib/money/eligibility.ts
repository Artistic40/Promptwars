import type { MoneyMember } from './types';

/**
 * A member is eligible for an expense if:
 *   joined_on <= expenseDate AND (left_on is null OR expenseDate <= left_on)
 * Compared at YYYY-MM-DD date granularity.
 */
export function isMemberEligible(
  member: Pick<MoneyMember, 'joined_on' | 'left_on'>,
  expenseDate: string,
): boolean {
  if (member.joined_on > expenseDate) {
    return false;
  }
  if (member.left_on !== null && expenseDate > member.left_on) {
    return false;
  }
  return true;
}

/**
 * Filter members to those eligible on expenseDate (YYYY-MM-DD).
 */
export function getEligibleMembers<T extends Pick<MoneyMember, 'joined_on' | 'left_on'>>(
  members: readonly T[],
  expenseDate: string,
): T[] {
  return members.filter((member) => isMemberEligible(member, expenseDate));
}
