import type { ValidationResult } from './types';

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Split totalMinor equally among participantIds.
 * Sorts participantIds deterministically (alphabetical by id);
 * the first `remainder` participants receive `base + 1` and the rest receive `base`.
 */
export function splitEqual(
  totalMinor: number,
  participantIds: readonly string[],
): Record<string, number> {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
    throw new Error(`totalMinor must be a non-negative integer, got ${totalMinor}.`);
  }

  if (participantIds.length === 0) {
    throw new Error('At least one participant is required for splitEqual.');
  }

  const sortedIds = [...participantIds].sort(compareIds);
  for (let i = 1; i < sortedIds.length; i++) {
    if (sortedIds[i] === sortedIds[i - 1]) {
      throw new Error(`Duplicate participant id in splitEqual: "${sortedIds[i]}".`);
    }
  }

  const n = sortedIds.length;
  const base = Math.floor(totalMinor / n);
  const remainder = totalMinor - base * n;

  const shares: Record<string, number> = {};
  let sum = 0;

  for (let i = 0; i < n; i++) {
    const share = i < remainder ? base + 1 : base;
    shares[sortedIds[i]] = share;
    sum += share;
  }

  if (sum !== totalMinor) {
    throw new Error(
      `splitEqual invariant violated: shares sum to ${sum}, expected ${totalMinor}.`,
    );
  }

  return shares;
}

/**
 * Validate that exact shares are non-negative integers and sum exactly to totalMinor.
 */
export function validateExact(
  totalMinor: number,
  sharesMap: Record<string, number>,
): ValidationResult {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
    return {
      valid: false,
      error: `Total must be a non-negative integer, got ${totalMinor}.`,
    };
  }

  const entries = Object.entries(sharesMap);
  if (entries.length === 0) {
    return {
      valid: false,
      error: 'At least one participant share is required.',
    };
  }

  let sum = 0;
  for (const [memberId, share] of entries) {
    if (!Number.isSafeInteger(share) || share < 0) {
      return {
        valid: false,
        error: `Share for "${memberId}" must be a non-negative integer, got ${share}.`,
      };
    }
    sum += share;
  }

  if (sum !== totalMinor) {
    return {
      valid: false,
      error: `Shares add up to ${sum} but total is ${totalMinor}`,
    };
  }

  return { valid: true };
}
