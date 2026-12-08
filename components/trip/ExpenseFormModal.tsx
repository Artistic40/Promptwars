'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
} from '@/components/ui';
import {
  EXPENSE_CATEGORIES,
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
      setAmountStr((Number(editingExpense.amount_minor) / 100).toString());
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
        exactMap[s.member_id] = (Number(s.share_minor) / 100).toString();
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
  }, [open, editingExpense, currentMember.id, defaultDate, members]);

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
        err instanceof Error ? err.message : 'Could not save expense. Check the fields and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit expense' : 'Add expense'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="exp-title"
          label="Title"
          placeholder="Jaipur hotel"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="exp-amount"
            label={`Amount (${trip.currency})`}
            placeholder="2400.50"
            inputMode="decimal"
            className="font-money"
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
        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-[var(--text-ink)]">
            Category
          </span>
          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[36px] rounded-[6px] border px-3 text-[12px] font-medium capitalize cursor-pointer ${
                  category === cat
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--bg-paper)]'
                    : 'border-[var(--border-rule)] bg-[var(--bg-paper)] text-[var(--text-ink)] hover:bg-[#EDE6D8]'
                }`}
              >
                {cat}
              </button>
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

        <label className="flex items-center gap-2 min-h-[36px] text-[14px] text-[var(--text-ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={isFixed}
            onChange={(e) => setIsFixed(e.target.checked)}
            className="h-4 w-4 rounded-[4px] border-[var(--border-rule)] accent-[var(--color-primary)]"
          />
          <span>Pre-booked fixed cost</span>
        </label>

        {/* Split type toggle */}
        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-[var(--text-ink)]">
            Split type
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-paper)] p-1">
            {(['equal', 'exact'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSplitType(mode)}
                className={`min-h-[36px] rounded-[4px] text-[14px] font-medium capitalize cursor-pointer ${
                  splitType === mode
                    ? 'bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-rule)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Participants */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-[var(--text-ink)]">
              Split between
            </span>
            {splitType === 'exact' && exactRemainingMinor !== null && (
              <Badge variant={exactRemainingMinor === 0 ? 'success' : 'warning'}>
                <span className="font-money">
                  Remaining: {formatCurrency(exactRemainingMinor, trip.currency)}
                </span>
              </Badge>
            )}
          </div>

          <div className="divide-y divide-[var(--border-rule)] rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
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
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${
                    !eligible && !overridden ? 'bg-[var(--bg-paper)] opacity-60' : ''
                  }`}
                >
                  <label className="flex items-center gap-2 text-[14px] text-[var(--text-ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!eligible && !overridden}
                      onChange={() => toggleParticipant(member.id)}
                      className="h-4 w-4 rounded-[4px] border-[var(--border-rule)] accent-[var(--color-primary)]"
                    />
                    <span className="font-medium">{member.name}</span>
                    {reason && (
                      <span className="text-[12px] text-[var(--text-muted)]">
                        ({reason})
                      </span>
                    )}
                  </label>

                  <div className="flex items-center gap-2">
                    {!eligible && isAdmin && (
                      <label className="flex items-center gap-1 text-[12px] text-[var(--color-primary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overridden}
                          onChange={() => toggleOverride(member.id)}
                          className="h-3.5 w-3.5 rounded-[4px] accent-[var(--color-primary)]"
                        />
                        Include anyway
                      </label>
                    )}

                    {splitType === 'equal' &&
                      checked &&
                      equalPreviewShares &&
                      equalPreviewShares[member.id] !== undefined && (
                        <span className="font-money text-[12px] text-[var(--text-muted)]">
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
                        className="w-24 min-h-[36px] rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-paper)] px-2 py-1 text-right font-money text-[12px] text-[var(--text-ink)]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-[6px] border border-[var(--color-negative)] bg-[#F7E9E6] px-3 py-2 text-[12px] text-[var(--color-negative)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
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
    </Modal>
  );
}
