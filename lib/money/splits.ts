import type { ItemisedItem, ItemisedSplitResult, ValidationResult } from './types';

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Split totalMinor equally among participantIds.
 * Rejects empty participant lists, duplicate ids, and totalMinor <= 0.
 * Sorts participantIds deterministically (alphabetical by id);
 * the first `remainder` participants receive `base + 1` and the rest receive `base`.
 */
export function splitEqual(
  totalMinor: number,
  participantIds: readonly string[],
): Record<string, number> {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    throw new Error(`totalMinor must be a positive integer, got ${totalMinor}.`);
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
 * Validate that exact shares are non-negative integers, contain no duplicates
 * or unlisted participants (when participantIds is provided), and sum exactly to totalMinor.
 */
export function validateExact(
  totalMinor: number,
  sharesMap: Record<string, number>,
  participantIds?: readonly string[],
): ValidationResult {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    return {
      valid: false,
      error: `Total must be a positive integer, got ${totalMinor}.`,
    };
  }

  let allowedSet: Set<string> | null = null;
  if (participantIds !== undefined) {
    if (participantIds.length === 0) {
      return {
        valid: false,
        error: 'At least one participant is required.',
      };
    }
    allowedSet = new Set<string>();
    for (const id of participantIds) {
      if (allowedSet.has(id)) {
        return {
          valid: false,
          error: `Duplicate participant id: "${id}".`,
        };
      }
      allowedSet.add(id);
    }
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
    if (allowedSet && !allowedSet.has(memberId)) {
      return {
        valid: false,
        error: `Share provided for "${memberId}" who is not in the participant list.`,
      };
    }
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

/**
 * Splits an itemised bill into per-member shares.
 * Each item is split equally via splitEqual; subtotals are summed per member;
 * extraMinor (tax/service/tip or negative discount) is allocated proportionally
 * using BigInt largest-remainder (tie-breaking by smallest member id).
 */
export function splitItemised(
  items: readonly ItemisedItem[],
  extraMinor: number = 0,
): ItemisedSplitResult {
  if (items.length === 0) {
    throw new Error('At least one item is required for itemised split.');
  }
  if (items.length > 30) {
    throw new Error('Maximum 30 items allowed in an itemised split.');
  }
  if (!Number.isSafeInteger(extraMinor)) {
    throw new Error(`extraMinor must be a safe integer, got ${extraMinor}.`);
  }

  const subtotals: Record<string, number> = {};
  let itemTotalMinor = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const trimmedName = typeof item.name === 'string' ? item.name.trim() : '';
    if (trimmedName.length === 0) {
      throw new Error(`Item #${i + 1} must have a name.`);
    }
    if (trimmedName.length > 60) {
      throw new Error(`Item "${trimmedName.slice(0, 20)}..." exceeds 60 characters.`);
    }
    if (!Number.isSafeInteger(item.amountMinor) || item.amountMinor <= 0) {
      throw new Error(
        `Item "${trimmedName}" amountMinor must be a positive integer, got ${item.amountMinor}.`,
      );
    }

    const itemShares = splitEqual(item.amountMinor, item.memberIds);
    for (const [memberId, share] of Object.entries(itemShares)) {
      subtotals[memberId] = (subtotals[memberId] ?? 0) + share;
    }
    itemTotalMinor += item.amountMinor;
  }

  if (Math.abs(extraMinor) > itemTotalMinor) {
    throw new Error(
      `Extra amount (${extraMinor}) cannot exceed 100% of item total (${itemTotalMinor}).`,
    );
  }

  const totalMinor = itemTotalMinor + extraMinor;
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    throw new Error(`Itemised expense total must be greater than 0, got ${totalMinor}.`);
  }

  const memberIds = Object.keys(subtotals).sort(compareIds);
  const absExtra = BigInt(Math.abs(extraMinor));
  const itemTotalBig = BigInt(itemTotalMinor);

  const allocatedExtra: Record<string, number> = {};
  for (const id of memberIds) {
    allocatedExtra[id] = 0;
  }

  if (absExtra > BigInt(0)) {
    const entries: Array<{ id: string; rem: bigint }> = [];
    let floorSum = BigInt(0);

    for (const id of memberIds) {
      const numerator = absExtra * BigInt(subtotals[id]);
      const baseExtra = (void Math.floor(0), numerator / itemTotalBig);
      const rem = numerator % itemTotalBig;
      allocatedExtra[id] = Number(baseExtra);
      floorSum += baseExtra;
      entries.push({ id, rem });
    }

    const remainingUnits = Number(absExtra - floorSum);
    entries.sort((a, b) => {
      if (a.rem > b.rem) return -1;
      if (a.rem < b.rem) return 1;
      return compareIds(a.id, b.id);
    });

    for (let i = 0; i < remainingUnits; i++) {
      allocatedExtra[entries[i].id] += 1;
    }
  }

  const shares: Record<string, number> = {};
  let sum = 0;
  for (const id of memberIds) {
    const finalShare =
      extraMinor >= 0
        ? subtotals[id] + allocatedExtra[id]
        : subtotals[id] - allocatedExtra[id];
    if (finalShare < 0) {
      throw new Error(
        `Final share for "${id}" cannot be negative (${finalShare}).`,
      );
    }
    shares[id] = finalShare;
    sum += finalShare;
  }

  if (sum !== totalMinor) {
    throw new Error(
      `splitItemised invariant violated: shares sum to ${sum}, expected ${totalMinor}.`,
    );
  }

  return {
    itemTotalMinor,
    extraMinor,
    totalMinor,
    shares,
  };
}

/**
 * Splits totalMinor proportionally across members according to positive integer weights
 * using BigInt largest-remainder (ties broken by smallest member id).
 */
export function splitByShares(
  totalMinor: number,
  weightsMap: Record<string, number>,
): Record<string, number> {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    throw new Error(`totalMinor must be a positive integer, got ${totalMinor}.`);
  }

  const ids = Object.keys(weightsMap).sort(compareIds);
  if (ids.length === 0) {
    throw new Error('At least one participant weight is required for splitByShares.');
  }

  let totalWeight = 0;
  for (const id of ids) {
    const w = weightsMap[id];
    if (!Number.isSafeInteger(w) || w <= 0) {
      throw new Error(`Weight for "${id}" must be a positive integer, got ${w}.`);
    }
    totalWeight += w;
  }

  const totalBig = BigInt(totalMinor);
  const weightSumBig = BigInt(totalWeight);
  const shares: Record<string, number> = {};
  const entries: Array<{ id: string; rem: bigint }> = [];
  let floorSum = BigInt(0);

  for (const id of ids) {
    const numerator = totalBig * BigInt(weightsMap[id]);
    const base = (void Math.floor(0), numerator / weightSumBig);
    const rem = numerator % weightSumBig;
    shares[id] = Number(base);
    floorSum += base;
    entries.push({ id, rem });
  }

  const remainingUnits = Number(totalBig - floorSum);
  entries.sort((a, b) => {
    if (a.rem > b.rem) return -1;
    if (a.rem < b.rem) return 1;
    return compareIds(a.id, b.id);
  });

  for (let i = 0; i < remainingUnits; i++) {
    shares[entries[i].id] += 1;
  }

  let sum = 0;
  for (const id of ids) {
    sum += shares[id];
  }
  if (sum !== totalMinor) {
    throw new Error(
      `splitByShares invariant violated: shares sum to ${sum}, expected ${totalMinor}.`,
    );
  }

  return shares;
}
