import { describe, expect, it } from 'vitest';
import {
  formatConflictErrorMessage,
  formatGroupedAmount,
  isDuplicateExpense,
  normalizeJoinCode,
  sanitizeAmountInput,
  suggestCategory,
} from '@/lib/client/expense-ux';

describe('expense UX helpers', () => {
  it('sanitizeAmountInput strips spaces, commas, and leading currency symbols', () => {
    expect(sanitizeAmountInput('₹ 1,200.50')).toBe('1200.50');
    expect(sanitizeAmountInput('$45.00')).toBe('45.00');
    expect(sanitizeAmountInput('INR 10 000')).toBe('10000');
    expect(sanitizeAmountInput('Rs. 2,500')).toBe('2500');
  });

  it('formatGroupedAmount formats en-IN for INR and en-US otherwise', () => {
    expect(formatGroupedAmount('125000.50', 'INR')).toBe('1,25,000.50');
    expect(formatGroupedAmount('125000.50', 'USD')).toBe('125,000.50');
  });

  it('suggestCategory matches deterministic keywords', () => {
    expect(suggestCategory('Jaipur hotel check-in')).toBe('stay');
    expect(suggestCategory('Cab to Pushkar')).toBe('transport');
    expect(suggestCategory('Rajasthani dinner thali')).toBe('food');
    expect(suggestCategory('Amber Fort entry')).toBe('activities');
    expect(suggestCategory('Bapu Bazaar souvenirs')).toBe('shopping');
    expect(suggestCategory('Random item')).toBeNull();
  });

  it('isDuplicateExpense detects same title, amount, date, and payer', () => {
    const existing = [
      {
        id: 'exp-1',
        title: 'Chai stop',
        amount_minor: 12000,
        expense_date: '2026-10-02',
        paid_by: 'm-aman',
      },
    ];
    expect(
      isDuplicateExpense(
        { title: ' chai stop ', amountMinor: 12000, expenseDate: '2026-10-02', paidBy: 'm-aman' },
        existing,
      ),
    ).toBe(true);
    expect(
      isDuplicateExpense(
        { title: ' chai stop ', amountMinor: 12000, expenseDate: '2026-10-02', paidBy: 'm-aman' },
        existing,
        'exp-1',
      ),
    ).toBe(false);
    expect(
      isDuplicateExpense(
        { title: 'Chai stop', amountMinor: 15000, expenseDate: '2026-10-02', paidBy: 'm-aman' },
        existing,
      ),
    ).toBe(false);
  });

  it('formatConflictErrorMessage preserves closed-trip 409 messages and rewrites version conflicts', () => {
    expect(formatConflictErrorMessage('This trip is closed. Reopen it first to edit.')).toBe(
      'This trip is closed. Reopen it first to edit.',
    );
    expect(formatConflictErrorMessage('Version mismatch on expense')).toBe(
      'Someone else changed this. Your changes are still here.',
    );
  });

  it('normalizeJoinCode strips surrounding/internal whitespace, uppercases, and caps at 6 chars', () => {
    expect(normalizeJoinCode(' M4DA5E ')).toBe('M4DA5E');
    expect(normalizeJoinCode(' m4 da 5e x ')).toBe('M4DA5E');
  });
});
