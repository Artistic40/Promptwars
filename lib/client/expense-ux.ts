import type { ExpenseCategory } from '@/lib/money';

/**
 * Strips spaces, thousands commas, and leading currency symbols/codes before parseAmount.
 */
export function sanitizeAmountInput(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^(?:rs\.?|inr|usd|eur|gbp|jpy|aed|aud|cad|sgd|thb|chf|myr|idr|lkr|npr|vnd|krw|[₹$€£¥₫₩฿])\s*/i, '')
    .replace(/[\s,]/g, '');
  return cleaned;
}

/**
 * Formats a sanitized decimal string with locale grouping (en-IN for INR, en-US otherwise).
 */
export function formatGroupedAmount(sanitized: string, currency: string): string | null {
  if (!sanitized || !/^\d+(?:\.\d*)?$/.test(sanitized)) return null;
  const [intPart, decPart] = sanitized.split('.');
  const num = Number(intPart);
  if (!Number.isFinite(num)) return null;
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  const grouped = num.toLocaleString(locale);
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
}

const CATEGORY_KEYWORDS: Array<{ category: ExpenseCategory; keywords: string[] }> = [
  {
    category: 'stay',
    keywords: ['hotel', 'hostel', 'stay', 'room', 'resort', 'villa', 'airbnb', 'lodge', 'inn', 'camp', 'homestay'],
  },
  {
    category: 'transport',
    keywords: ['cab', 'taxi', 'uber', 'ola', 'auto', 'bus', 'train', 'flight', 'metro', 'fuel', 'petrol', 'diesel', 'toll', 'parking', 'bike', 'car', 'ticket'],
  },
  {
    category: 'food',
    keywords: ['dinner', 'lunch', 'breakfast', 'coffee', 'chai', 'tea', 'meal', 'food', 'snack', 'drinks', 'bar', 'cafe', 'restaurant', 'pizza', 'thali', 'biryani'],
  },
  {
    category: 'activities',
    keywords: ['fort', 'museum', 'safari', 'boating', 'boat', 'entry', 'trek', 'show', 'zoo', 'park', 'tour', 'temple', 'palace', 'activity'],
  },
  {
    category: 'shopping',
    keywords: ['shop', 'souvenir', 'market', 'clothes', 'gift', 'bag', 'bazaar', 'mall'],
  },
];

/**
 * Deterministic keyword-based category suggestion from an expense title.
 */
export function suggestCategory(title: string): ExpenseCategory | null {
  const lower = title.trim().toLowerCase();
  if (!lower) return null;
  for (const group of CATEGORY_KEYWORDS) {
    for (const kw of group.keywords) {
      const re = new RegExp(`\\b${kw}s?\\b`, 'i');
      if (re.test(lower)) {
        return group.category;
      }
    }
  }
  return null;
}

export interface DuplicateCandidate {
  title: string;
  amountMinor: number;
  expenseDate: string;
  paidBy: string;
}

export interface ExistingExpenseLike {
  id: string;
  title: string;
  amount_minor: number;
  expense_date: string;
  paid_by: string;
}

export function isDuplicateExpense(
  candidate: DuplicateCandidate,
  existing: ExistingExpenseLike[],
  editingId?: string | null,
): boolean {
  const normTitle = candidate.title.trim().toLowerCase();
  if (!normTitle) return false;
  return existing.some(
    (e) =>
      e.id !== editingId &&
      Number(e.amount_minor) === candidate.amountMinor &&
      e.expense_date === candidate.expenseDate &&
      e.paid_by === candidate.paidBy &&
      e.title.trim().toLowerCase() === normTitle,
  );
}

/**
 * Formats HTTP 409 error messages in ExpenseFormModal so closed-trip errors
 * surface their real reason instead of a generic optimistic-lock conflict.
 */
export function formatConflictErrorMessage(message: string): string {
  if (message.toLowerCase().includes('closed')) {
    return message;
  }
  return 'Someone else changed this. Your changes are still here.';
}

/**
 * Strips all whitespace, uppercases, and caps trip join codes at 6 characters.
 */
export function normalizeJoinCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase().slice(0, 6);
}
