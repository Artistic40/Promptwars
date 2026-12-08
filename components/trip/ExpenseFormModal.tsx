'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Badge,
  BottomSheet,
  Button,
  Chip,
  Input,
  Select,
} from '@/components/ui';
import {
  EXPENSE_CATEGORIES,
  formatMinor,
  isMemberEligible,
  parseAmount,
  splitEqual,
  type ExpenseCategory,
} from '@/lib/money';
import { ApiError, apiFetch } from '@/lib/client/api';
import { formatCurrency, formatDateShort } from '@/lib/client/format';
import type { ExpenseRow, MemberRow, TripRow } from '@/lib/api/types';

function clampDate(date: string, min: string, max: string): string {
  if (date < min) return min;
  if (date > max) return max;
  return date;
}

export function ExpenseFormModal({
  open,
  onClose,
  trip,
  currentMember,
  members,
  editingExpense,
  memberId,
  onRefresh,
  showToast,
}: {
  open: boolean;
  onClose: () => void;
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  editingExpense: ExpenseRow | null;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const defaultDate = clampDate(today, trip.start_date, trip.end_date);
  const isAdmin = currentMember.role === 'admin';

  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [expenseDate, setExpenseDate] = useState(defaultDate);
  const [paidBy, setPaidBy] = useState(currentMember.id);
  const [splitType, setSplitType] = useState<'equal' | 'exact'>('equal');
  const [isFixed, setIsFixed] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overrideIds, setOverrideIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setRequestId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountStr(formatMinor(Number(editingExpense.amount_minor), trip.currency));
      setCategory(editingExpense.category);
      setExpenseDate(editingExpense.expense_date);
      setPaidBy(editingExpense.paid_by);
      setSplitType(editingExpense.split_type);
      setIsFixed(editingExpense.is_fixed);

      const shares = editingExpense.expense_shares ?? [];
      setSelectedIds(shares.map((s) => s.member_id));
      setOverrideIds(shares.filter((s) => s.is_override).map((s) => s.member_id));

      const exactMap: Record<string, string> = {};
      for (const s of shares) {
        exactMap[s.member_id] = formatMinor(Number(s.share_minor), trip.currency);
      }
      setExactInputs(exactMap);
    } else {
      setTitle('');
      setAmountStr('');
      setCategory('food');
      setExpenseDate(defaultDate);
      setPaidBy(currentMember.id);
      setSplitType('equal');
      setIsFixed(false);
      setOverrideIds([]);
      setExactInputs({});
      const eligible = members
        .filter((m) => isMemberEligible(m, defaultDate))
        .map((m) => m.id);
      setSelectedIds(eligible);
    }
  }, [open, editingExpense, currentMember.id, defaultDate, members, trip.currency]);

  function handleDateChange(nextDate: string) {
    setExpenseDate(nextDate);
    if (!editingExpense) {
      const eligible = members
        .filter((m) => isMemberEligible(m, nextDate))
        .map((m) => m.id);
      setSelectedIds(eligible);
      setOverrideIds([]);
    }
  }

  function toggleParticipant(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleOverride(id: string) {
    setOverrideIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (!prev.includes(id) && !selectedIds.includes(id)) {
        setSelectedIds((s) => [...s, id]);
      }
      if (prev.includes(id)) {
        setSelectedIds((s) => s.filter((x) => x !== id));
      }
      return next;
    });
  }

  const parsedTotalMinor = useMemo(() => {
    try {
      return parseAmount(amountStr.trim(), trip.currency);
    } catch {
      return null;
    }
  }, [amountStr, trip.currency]);

  const equalPreviewShares = useMemo(() => {
    if (splitType !== 'equal' || !parsedTotalMinor || selectedIds.length === 0) {
      return null;
    }
    try {
      return splitEqual(parsedTotalMinor, selectedIds);
    } catch {
      return null;
    }
  }, [splitType, parsedTotalMinor, selectedIds]);

  const exactRemainingMinor = useMemo(() => {
    if (splitType !== 'exact' || parsedTotalMinor === null) return null;
    let sum = 0;
    for (const id of selectedIds) {
      const raw = (exactInputs[id] ?? '').trim();
      if (raw === '' || raw === '0' || raw === '0.00') {
        continue;
      }
      try {
        sum += parseAmount(raw, trip.currency);
      } catch {
        return null;
      }
    }
    return parsedTotalMinor - sum;
  }, [splitType, parsedTotalMinor, selectedIds, exactInputs, trip.currency]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (parsedTotalMinor === null) {
      setError('Enter a valid positive amount.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one participant.');
      return;
    }

    const hasOverride = selectedIds.some((id) => {
      const m = members.find((mem) => mem.id === id);
      return m ? !isMemberEligible(m, expenseDate) : false;
    });

    let sharesPayload: Record<string, number> | undefined;
    if (splitType === 'exact') {
      if (exactRemainingMinor !== 0) {
        setError('Exact shares must add up to the total (remaining must be 0).');
        return;
      }
      sharesPayload = {};
      for (const id of selectedIds) {
        const raw = (exactInputs[id] ?? '').trim();
        sharesPayload[id] =
          raw === '' || raw === '0' || raw === '0.00'
            ? 0
            : parseAmount(raw, trip.currency);
      }
    }

    setSaving(true);
    try {
      const body = {
        title,
        amount: amountStr.trim(),
        category,
        expense_date: expenseDate,
        paid_by: paidBy,
        split_type: splitType,
        is_fixed: isFixed,
        participant_ids: splitType === 'equal' ? selectedIds : undefined,
        shares: splitType === 'exact' ? sharesPayload : undefined,
        override: hasOverride,
        ...(editingExpense
          ? { version: editingExpense.version }
          : { requestId }),
      };

      if (editingExpense) {
        await apiFetch(
          `/api/expenses/${editingExpense.id}`,
          { method: 'PATCH', body: JSON.stringify(body) },
          memberId,
        );
        showToast('success', 'Expense updated.');
      } else {
        await apiFetch(
          `/api/trips/${trip.id}/expenses`,
          { method: 'POST', body: JSON.stringify(body) },
          memberId,
        );
        showToast('success', 'Expense saved.');
      }

      await onRefresh();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await onRefresh();
        onClose();
        showToast('error', err.message);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save expense. Check the fields and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit expense' : 'Add expense'}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          id="exp-title"
          label="Title"
          placeholder="Jaipur hotel"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <div className="grid grid-cols-2 gap-2.5">
          <Input
            id="exp-amount"
            label={`Amount (${trip.currency})`}
            placeholder="2400.50"
            inputMode="decimal"
            className="tabular-amount text-right"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            required
          />
          <Input
            id="exp-date"
            type="date"
            label="Date"
            value={expenseDate}
            min={trip.start_date}
            max={trip.end_date}
            onChange={(e) => handleDateChange(e.target.value)}
            required
          />
        </div>

        {/* Category chips */}
        <div className="space-y-1">
          <span className="block text-[14px] font-medium text-[var(--muted)]">
            Category
          </span>
          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((cat) => (
              <Chip
                key={cat}
                active={category === cat}
                onClick={() => setCategory(cat)}
                className="capitalize"
              >
                {cat}
              </Chip>
            ))}
          </div>
        </div>

        <Select
          id="exp-paid-by"
          label="Paid by"
          value={paidBy}
          onChange={(e) => setPaidBy(e.target.value)}
        >
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>

        <label className="flex items-center gap-2 min-h-[44px] text-[16px] text-[var(--ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={isFixed}
            onChange={(e) => setIsFixed(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border)] accent-[var(--ink)]"
          />
          <span>This is a pre-booked fixed cost</span>
        </label>

        {/* Split type toggle */}
        <div className="space-y-1">
          <span className="block text-[14px] font-medium text-[var(--muted)]">
            Split type
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--bg)] p-1">
            {(['equal', 'exact'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSplitType(mode)}
                className={`min-h-[44px] rounded-[var(--radius-pill)] text-[14px] font-medium capitalize cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                  splitType === mode
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Participants */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-medium text-[var(--muted)]">
              Split between
            </span>
            {splitType === 'exact' && exactRemainingMinor !== null && (
              <Badge variant={exactRemainingMinor === 0 ? 'positive' : 'accent'}>
                <span className="tabular-amount">
                  Remaining: {formatCurrency(exactRemainingMinor, trip.currency)}
                </span>
              </Badge>
            )}
          </div>

          <div className="divide-y divide-[var(--border)] rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)]">
            {members.map((member) => {
              const eligible = isMemberEligible(member, expenseDate);
              const checked = selectedIds.includes(member.id);
              const overridden = overrideIds.includes(member.id);
              const reason =
                member.joined_on > expenseDate
                  ? `Joined ${formatDateShort(member.joined_on)}`
                  : member.left_on && expenseDate > member.left_on
                    ? `Left ${formatDateShort(member.left_on)}`
                    : null;

              return (
                <div
                  key={member.id}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 ${
                    !eligible && !overridden ? 'opacity-55' : ''
                  }`}
                >
                  <label className="flex items-center gap-2 min-h-[44px] text-[16px] text-[var(--ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!eligible && !overridden}
                      onChange={() => toggleParticipant(member.id)}
                      className="h-4 w-4 rounded border-[var(--border)] accent-[var(--ink)]"
                    />
                    <span className="font-medium">{member.name}</span>
                    {reason && (
                      <span className="text-[14px] text-[var(--muted)]">
                        ({reason})
                      </span>
                    )}
                  </label>

                  <div className="flex items-center gap-2">
                    {!eligible && isAdmin && (
                      <label className="flex items-center gap-1.5 min-h-[44px] text-[14px] font-medium text-[var(--ink)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overridden}
                          onChange={() => toggleOverride(member.id)}
                          className="h-4 w-4 accent-[var(--ink)]"
                        />
                        Include anyway
                      </label>
                    )}

                    {splitType === 'equal' &&
                      checked &&
                      equalPreviewShares &&
                      equalPreviewShares[member.id] !== undefined && (
                        <span className="tabular-amount text-[14px] font-bold text-[var(--muted)]">
                          {formatCurrency(
                            equalPreviewShares[member.id],
                            trip.currency,
                          )}
                        </span>
                      )}

                    {splitType === 'exact' && checked && (
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0"
                        value={exactInputs[member.id] ?? ''}
                        onChange={(e) =>
                          setExactInputs((prev) => ({
                            ...prev,
                            [member.id]: e.target.value,
                          }))
                        }
                        className="w-24 min-h-[44px] rounded-[var(--radius-input)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-right tabular-amount text-[14px] font-bold text-[var(--ink)]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-[var(--radius-inner)] border border-[var(--negative-text)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative-text)]">
            {error}
          </p>
        )}

        <div className="sticky bottom-0 -mx-5 px-5 py-3 bg-[var(--surface)] border-t border-[var(--border)] flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saving}
            disabled={splitType === 'exact' && exactRemainingMinor !== 0}
          >
            {editingExpense ? 'Save changes' : 'Save expense'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
