'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Avatar,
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
  nightsPerMember,
  parseAmount,
  splitByShares,
  splitEqual,
  splitItemised,
  type ExpenseCategory,
} from '@/lib/money';
import { ApiError, apiFetch } from '@/lib/client/api';
import {
  formatConflictErrorMessage,
  formatGroupedAmount,
  isDuplicateExpense,
  sanitizeAmountInput,
  suggestCategory,
} from '@/lib/client/expense-ux';
import { formatCurrency, formatDateShort } from '@/lib/client/format';
import { todayLocal } from '@/lib/time';
import type { ExpenseRow, MemberRow, PaymentMethod, TripRow } from '@/lib/api/types';

interface ItemDraft {
  name: string;
  amountStr: string;
  memberIds: string[];
}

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
  expenses = [],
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
  expenses?: ExpenseRow[];
  editingExpense: ExpenseRow | null;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isAdmin = currentMember.role === 'admin';

  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [manualCategory, setManualCategory] = useState(false);
  const [expenseDate, setExpenseDate] = useState(trip.start_date);
  const [paidBy, setPaidBy] = useState(currentMember.id);
  const [splitType, setSplitType] = useState<'equal' | 'exact' | 'itemised' | 'nights'>('equal');
  const [isFixed, setIsFixed] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overrideIds, setOverrideIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [extraStr, setExtraStr] = useState('');
  const [stayFrom, setStayFrom] = useState(trip.start_date);
  const [stayTo, setStayTo] = useState(trip.end_date);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [requestId, setRequestId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [largeLimitWarning, setLargeLimitWarning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDuplicateWarning(false);
    setLargeLimitWarning(false);
    setRequestId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountStr(formatMinor(Number(editingExpense.amount_minor), trip.currency));
      setCategory(editingExpense.category);
      setManualCategory(true);
      setExpenseDate(editingExpense.expense_date);
      setPaidBy(editingExpense.paid_by);
      setSplitType(
        editingExpense.split_type === 'itemised'
          ? 'itemised'
          : editingExpense.split_type === 'nights'
            ? 'nights'
            : editingExpense.split_type === 'exact'
              ? 'exact'
              : 'equal',
      );
      setStayFrom(editingExpense.stay_from ?? trip.start_date);
      setStayTo(editingExpense.stay_to ?? trip.end_date);
      setPaymentMethod(editingExpense.payment_method ?? null);
      setIsFixed(editingExpense.is_fixed);

      const shares = editingExpense.expense_shares ?? [];
      setSelectedIds(shares.map((s) => s.member_id));
      setOverrideIds(shares.filter((s) => s.is_override).map((s) => s.member_id));

      const exactMap: Record<string, string> = {};
      for (const s of shares) {
        exactMap[s.member_id] = formatMinor(Number(s.share_minor), trip.currency);
      }
      setExactInputs(exactMap);

      if (editingExpense.split_type === 'itemised' && editingExpense.items?.length) {
        setItems(
          editingExpense.items.map((it) => ({
            name: it.name,
            amountStr: formatMinor(Number(it.amount_minor), trip.currency),
            memberIds: [...it.member_ids],
          })),
        );
        const ex = Number(editingExpense.extra_minor ?? 0);
        setExtraStr(
          ex === 0
            ? ''
            : ex < 0
              ? `-${formatMinor(-ex, trip.currency)}`
              : formatMinor(ex, trip.currency),
        );
      } else {
        setItems([
          {
            name: '',
            amountStr: '',
            memberIds: shares.map((s) => s.member_id),
          },
        ]);
        setExtraStr('');
      }
    } else {
      const defaultDate = clampDate(todayLocal(), trip.start_date, trip.end_date);
      setTitle('');
      setAmountStr('');
      setCategory('food');
      setManualCategory(false);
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
      setItems([{ name: '', amountStr: '', memberIds: eligible }]);
      setExtraStr('');
      setStayFrom(trip.start_date);
      setStayTo(trip.end_date);
      setPaymentMethod(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingExpense?.id]);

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

  const sanitizedAmountStr = useMemo(() => sanitizeAmountInput(amountStr), [amountStr]);
  const groupedAmountPreview = useMemo(
    () => formatGroupedAmount(sanitizedAmountStr, trip.currency),
    [sanitizedAmountStr, trip.currency],
  );

  const parsedTotalMinor = useMemo(() => {
    try {
      return parseAmount(sanitizedAmountStr, trip.currency);
    } catch {
      return null;
    }
  }, [sanitizedAmountStr, trip.currency]);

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

  const roundingNote = useMemo(() => {
    if (!equalPreviewShares) return null;
    const entries = Object.entries(equalPreviewShares);
    if (entries.length < 2) return null;
    const values = entries.map(([, v]) => v);
    const minShare = Math.min(...values);
    const maxShare = Math.max(...values);
    if (maxShare <= minShare) return null;
    const extraMinor = maxShare - minShare;
    const extraRecipients = entries
      .filter(([, v]) => v === maxShare)
      .map(([id]) => members.find((m) => m.id === id)?.name ?? 'member');
    const names =
      extraRecipients.length === 1
        ? extraRecipients[0]
        : `${extraRecipients.slice(0, -1).join(', ')} & ${extraRecipients[extraRecipients.length - 1]}`;
    return `${formatCurrency(extraMinor, trip.currency)} extra goes to ${names} (rounding)`;
  }, [equalPreviewShares, members, trip.currency]);

  const exactRemainingMinor = useMemo(() => {
    if (splitType !== 'exact' || parsedTotalMinor === null) return null;
    let sum = 0;
    for (const id of selectedIds) {
      const raw = sanitizeAmountInput(exactInputs[id] ?? '');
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

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    setDuplicateWarning(false);
    if (!manualCategory && !editingExpense) {
      const suggested = suggestCategory(nextTitle);
      if (suggested) setCategory(suggested);
    }
  }

  function handleFixedToggle(checked: boolean) {
    setIsFixed(checked);
    if (checked && !editingExpense) {
      handleDateChange(trip.start_date);
    }
  }

  const itemisedPreview = useMemo(() => {
    if (splitType !== 'itemised') return null;
    try {
      const parsedItems = items.map((it, idx) => ({
        name: it.name.trim() || `Item ${idx + 1}`,
        amountMinor: parseAmount(sanitizeAmountInput(it.amountStr), trip.currency),
        memberIds: it.memberIds,
      }));
      const rawExtra = extraStr.trim();
      let extraMinor = 0;
      if (rawExtra !== '' && rawExtra !== '0' && rawExtra !== '0.0' && rawExtra !== '0.00' && rawExtra !== '-') {
        const neg = rawExtra.startsWith('-');
        const cleaned = sanitizeAmountInput(neg ? rawExtra.slice(1) : rawExtra);
        if (cleaned !== '' && cleaned !== '0' && cleaned !== '0.0' && cleaned !== '0.00') {
          const absVal = parseAmount(cleaned, trip.currency);
          extraMinor = neg ? -absVal : absVal;
        }
      }
      return { ok: true as const, result: splitItemised(parsedItems, extraMinor) };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Enter item amounts and members.',
      };
    }
  }, [splitType, items, extraStr, trip.currency]);

  const nightsPreview = useMemo(() => {
    if (splitType !== 'nights') return null;
    try {
      const weights = nightsPerMember(stayFrom, stayTo, members);
      const ids = Object.keys(weights);
      if (ids.length === 0) {
        return { ok: false as const, error: 'No trip members were present during those dates.' };
      }
      const shares = parsedTotalMinor ? splitByShares(parsedTotalMinor, weights) : null;
      return { ok: true as const, weights, shares };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Check-out must be after check-in.',
      };
    }
  }, [splitType, stayFrom, stayTo, members, parsedTotalMinor]);

  async function submitExpense(ignoreDuplicate: boolean, ignoreLarge: boolean = false) {
    setError(null);

    if (splitType === 'itemised') {
      if (!itemisedPreview || !itemisedPreview.ok) {
        setError(itemisedPreview?.error ?? 'Check your items and extra amount.');
        return;
      }
      const missingName = items.some((it) => it.name.trim().length === 0);
      if (missingName) {
        setError('Give every item a name.');
        return;
      }
    } else if (splitType === 'nights') {
      if (parsedTotalMinor === null) {
        setError('Enter a valid positive amount.');
        return;
      }
      if (!nightsPreview || !nightsPreview.ok) {
        setError(nightsPreview?.error ?? 'Check stay dates.');
        return;
      }
    } else {
      if (parsedTotalMinor === null) {
        setError('Enter a valid positive amount.');
        return;
      }
      if (selectedIds.length === 0) {
        setError('Select at least one participant.');
        return;
      }
    }

    const effectiveTotalMinor =
      splitType === 'itemised'
        ? itemisedPreview!.ok
          ? itemisedPreview!.result.totalMinor
          : 0
        : parsedTotalMinor!;

    if (
      !ignoreDuplicate &&
      !editingExpense &&
      isDuplicateExpense(
        {
          title,
          amountMinor: effectiveTotalMinor,
          expenseDate,
          paidBy,
        },
        expenses,
        null,
      )
    ) {
      setDuplicateWarning(true);
      return;
    }

    if (
      !ignoreLarge &&
      trip.large_expense_minor &&
      effectiveTotalMinor >= Number(trip.large_expense_minor)
    ) {
      setLargeLimitWarning(true);
      return;
    }

    const involvedIds =
      splitType === 'itemised'
        ? Array.from(new Set(items.flatMap((it) => it.memberIds)))
        : selectedIds;

    const hasOverride =
      splitType === 'nights'
        ? false
        : involvedIds.some((id) => {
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
        const raw = sanitizeAmountInput(exactInputs[id] ?? '');
        sharesPayload[id] =
          raw === '' || raw === '0' || raw === '0.00'
            ? 0
            : parseAmount(raw, trip.currency);
      }
    }

    setSaving(true);
    try {
      const cleanedExtra = extraStr.trim();
      const extraPayload =
        cleanedExtra === '' || cleanedExtra === '-'
          ? '0'
          : cleanedExtra.startsWith('-')
            ? `-${sanitizeAmountInput(cleanedExtra.slice(1)) || '0'}`
            : sanitizeAmountInput(cleanedExtra) || '0';

      const body = {
        title,
        amount: splitType === 'itemised' ? undefined : sanitizedAmountStr,
        category,
        expense_date: expenseDate,
        paid_by: paidBy,
        split_type: splitType,
        is_fixed: isFixed,
        participant_ids: splitType === 'equal' ? selectedIds : undefined,
        shares: splitType === 'exact' ? sharesPayload : undefined,
        items:
          splitType === 'itemised'
            ? items.map((it) => ({
                name: it.name.trim(),
                amount: sanitizeAmountInput(it.amountStr),
                member_ids: it.memberIds,
              }))
            : undefined,
        extra: splitType === 'itemised' ? extraPayload : undefined,
        stay_from: splitType === 'nights' ? stayFrom : undefined,
        stay_to: splitType === 'nights' ? stayTo : undefined,
        payment_method: paymentMethod,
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
        setError(formatConflictErrorMessage(err.message));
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await submitExpense(false);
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
          onChange={(e) => handleTitleChange(e.target.value)}
          required
        />

        <div className={splitType === 'itemised' ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-2.5'}>
          {splitType !== 'itemised' && (
            <Input
              id="exp-amount"
              label={`Amount (${trip.currency})`}
              placeholder="2400.50"
              inputMode="decimal"
              className="tabular-amount text-right"
              value={amountStr}
              hint={groupedAmountPreview ? `= ${groupedAmountPreview} ${trip.currency}` : undefined}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setDuplicateWarning(false);
              }}
              required
            />
          )}
          <Input
            id="exp-date"
            type="date"
            label={isFixed ? 'Applies on' : 'Date'}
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
                onClick={() => {
                  setCategory(cat);
                  setManualCategory(true);
                  if (cat !== 'stay' && splitType === 'nights') {
                    setSplitType('equal');
                  }
                }}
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

        {/* Paid via (optional) */}
        <div className="space-y-1">
          <span className="block text-[14px] font-medium text-[var(--muted)]">
            Paid via (optional)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'cash', label: 'Cash' },
                { id: 'upi', label: 'UPI' },
                { id: 'card', label: 'Card' },
                { id: 'other', label: 'Other' },
              ] as const
            ).map((pm) => (
              <Chip
                key={pm.id}
                active={paymentMethod === pm.id}
                onClick={() =>
                  setPaymentMethod((prev) => (prev === pm.id ? null : pm.id))
                }
              >
                {pm.label}
              </Chip>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 min-h-[44px] text-[16px] text-[var(--ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={isFixed}
            onChange={(e) => handleFixedToggle(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--ink)]"
          />
          <span>This is a pre-booked fixed cost</span>
        </label>

        {/* Split type toggle */}
        <div className="space-y-1">
          <span className="block text-[14px] font-medium text-[var(--muted)]">
            Split type
          </span>
          <div
            className={`grid ${
              category === 'stay' ? 'grid-cols-4' : 'grid-cols-3'
            } gap-1 rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--elevated)] p-1`}
          >
            {(
              [
                { id: 'equal', label: 'Equal' },
                { id: 'exact', label: 'Exact' },
                { id: 'itemised', label: 'By items' },
                ...(category === 'stay'
                  ? [{ id: 'nights' as const, label: 'By nights' }]
                  : []),
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSplitType(mode.id)}
                className={`min-h-[44px] rounded-[var(--radius-pill)] text-[13px] sm:text-[14px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                  splitType === mode.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {splitType === 'nights' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                id="exp-stay-from"
                type="date"
                label="Check-in"
                value={stayFrom}
                onChange={(e) => setStayFrom(e.target.value)}
                required
              />
              <Input
                id="exp-stay-to"
                type="date"
                label="Check-out"
                value={stayTo}
                min={stayFrom}
                onChange={(e) => setStayTo(e.target.value)}
                required
              />
            </div>

            {nightsPreview && nightsPreview.ok ? (
              <div className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  Nights per person (editing recomputes if member dates change later)
                </p>
                <div className="divide-y divide-[var(--border)]">
                  {members.map((m) => {
                    const nights = nightsPreview.weights[m.id] ?? 0;
                    const share = nightsPreview.shares?.[m.id] ?? 0;
                    return (
                      <div
                        key={m.id}
                        className={`py-1.5 flex items-center justify-between text-[14px] ${
                          nights === 0 ? 'opacity-50' : ''
                        }`}
                      >
                        <span className="text-[var(--ink)]">
                          {m.name} ·{' '}
                          <span className="tabular-amount font-medium">
                            {nights} {nights === 1 ? 'night' : 'nights'}
                          </span>
                        </span>
                        <span className="tabular-amount font-bold text-[var(--ink)]">
                          {nights > 0 && nightsPreview.shares
                            ? formatCurrency(share, trip.currency)
                            : 'Excluded'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              nightsPreview && (
                <p className="text-[13px] text-[var(--negative)]">{nightsPreview.error}</p>
              )
            )}
          </div>
        ) : splitType === 'itemised' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-medium text-[var(--muted)]">
                Items ({items.length}/30)
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={items.length >= 30}
                onClick={() => {
                  const eligible = members
                    .filter((m) => isMemberEligible(m, expenseDate))
                    .map((m) => m.id);
                  setItems((prev) => [
                    ...prev,
                    { name: '', amountStr: '', memberIds: eligible },
                  ]);
                }}
              >
                Add item
              </Button>
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const eligibleIds = members
                  .filter((m) => isMemberEligible(m, expenseDate))
                  .map((m) => m.id);
                return (
                  <div
                    key={idx}
                    className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder={`Item ${idx + 1} (e.g. Thali)`}
                        maxLength={60}
                        aria-label={`Item ${idx + 1} name`}
                        value={item.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, name: val } : it)),
                          );
                        }}
                        className="min-w-0 flex-1 min-h-[44px] rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3 py-2 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)]"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={`Item ${idx + 1} amount`}
                        value={item.amountStr}
                        onChange={(e) => {
                          const val = e.target.value;
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, amountStr: val } : it)),
                          );
                        }}
                        className="w-24 shrink-0 min-h-[44px] rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--elevated)] px-2.5 py-2 text-right tabular-amount text-[15px] font-bold text-[var(--ink)]"
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove item ${idx + 1}`}
                          onClick={() =>
                            setItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="min-h-[44px] min-w-[36px] flex items-center justify-center rounded-[var(--radius-pill)] text-[var(--muted)] hover:text-[var(--negative)] cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {members.map((m) => {
                        const eligible = isMemberEligible(m, expenseDate);
                        const selected = item.memberIds.includes(m.id);
                        const disabled = !eligible && !isAdmin;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={disabled}
                            aria-pressed={selected}
                            aria-label={`${m.name} for item ${idx + 1}`}
                            onClick={() => {
                              setItems((prev) =>
                                prev.map((it, i) => {
                                  if (i !== idx) return it;
                                  const next = it.memberIds.includes(m.id)
                                    ? it.memberIds.filter((x) => x !== m.id)
                                    : [...it.memberIds, m.id];
                                  return { ...it, memberIds: next };
                                }),
                              );
                            }}
                            className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-1 text-[13px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                                : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--muted)]'
                            }`}
                          >
                            <Avatar name={m.name} seed={m.id} size="xs" />
                            <span>{m.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? {
                                    ...it,
                                    memberIds:
                                      eligibleIds.length > 0
                                        ? eligibleIds
                                        : members.map((m) => m.id),
                                  }
                                : it,
                            ),
                          )
                        }
                        className="min-h-[36px] rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[13px] font-medium text-[var(--ink)] cursor-pointer hover:bg-[var(--elevated)]"
                      >
                        Everyone
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Input
              id="exp-extra"
              label="Tax, service or tip (use minus for a discount)"
              placeholder="0 or -100"
              value={extraStr}
              onChange={(e) => setExtraStr(e.target.value)}
            />

            {itemisedPreview && itemisedPreview.ok ? (
              <div className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                <p className="tabular-amount text-[14px] font-bold text-[var(--ink)]">
                  Items {formatCurrency(itemisedPreview.result.itemTotalMinor, trip.currency)}, extra{' '}
                  {formatCurrency(itemisedPreview.result.extraMinor, trip.currency)}, total{' '}
                  {formatCurrency(itemisedPreview.result.totalMinor, trip.currency)}
                </p>
                <div className="divide-y divide-[var(--border)]">
                  {Object.entries(itemisedPreview.result.shares).map(([mId, share]) => {
                    const m = members.find((mem) => mem.id === mId);
                    return (
                      <div
                        key={mId}
                        className="py-1.5 flex items-center justify-between text-[14px]"
                      >
                        <span className="text-[var(--ink)]">{m?.name ?? 'Member'}</span>
                        <span className="tabular-amount font-bold text-[var(--ink)]">
                          {formatCurrency(share, trip.currency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              itemisedPreview && (
                <p className="text-[13px] text-[var(--muted)]">{itemisedPreview.error}</p>
              )
            )}
          </div>
        ) : (
        <>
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
                        className="w-24 min-h-[44px] rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--elevated)] px-2.5 py-1 text-right tabular-amount text-[14px] font-bold text-[var(--ink)]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {roundingNote && (
            <p className="text-[13px] text-[var(--muted)]">{roundingNote}</p>
          )}
        </div>
        </>
        )}

        {duplicateWarning && (
          <div className="rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-medium text-[var(--ink)]">
              Looks like a duplicate. Add anyway?
            </p>
            <Button
              type="button"
              size="sm"
              loading={saving}
              onClick={() => submitExpense(true, false)}
            >
              Add anyway
            </Button>
          </div>
        )}

        {largeLimitWarning && trip.large_expense_minor && (
          <div className="rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-medium text-[var(--ink)]">
              This is above the group&apos;s{' '}
              {formatCurrency(Number(trip.large_expense_minor), trip.currency)} limit. Post anyway?
            </p>
            <Button
              type="button"
              size="sm"
              loading={saving}
              onClick={() => submitExpense(true, true)}
            >
              Post anyway
            </Button>
          </div>
        )}

        {error && (
          <p className="rounded-[var(--radius-inner)] border border-[var(--negative)] bg-[var(--negative-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative)]">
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
