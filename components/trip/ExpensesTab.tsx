'use client';

import { useMemo, useState } from 'react';
import {
  BedDouble,
  Car,
  Plus,
  Receipt,
  ShoppingBag,
  Ticket,
  Utensils,
} from 'lucide-react';
import {
  AmountText,
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  ConfirmSheet,
  DayHeader,
  EmptyState,
  Input,
} from '@/components/ui';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/money';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import { formatCurrency, formatDayHeader } from '@/lib/client/format';
import type { ExpenseRow, MemberRow, TripRow } from '@/lib/api/types';
import { ExpenseFormModal } from './ExpenseFormModal';

const CATEGORY_ICONS: Record<ExpenseCategory, typeof Receipt> = {
  stay: BedDouble,
  food: Utensils,
  transport: Car,
  activities: Ticket,
  shopping: ShoppingBag,
  other: Receipt,
};

export function ExpensesTab({
  trip,
  currentMember,
  members,
  expenses,
  summary,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  expenses: ExpenseRow[];
  summary: SummaryPayload | undefined;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isClosed = trip.status === 'closed';
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRow | null>(null);
  const [detailExpense, setDetailExpense] = useState<ExpenseRow | null>(null);
  const [confirmDeleteExpense, setConfirmDeleteExpense] =
    useState<ExpenseRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [queryOpen, setQueryOpen] = useState(false);
  const [queryNote, setQueryNote] = useState('');
  const [querySaving, setQuerySaving] = useState(false);
  const [resolvingFlagId, setResolvingFlagId] = useState<string | null>(null);

  async function handleSubmitQuery() {
    if (!detailExpense) return;
    setQuerySaving(true);
    try {
      await apiFetch(
        `/api/expenses/${detailExpense.id}/flag`,
        {
          method: 'POST',
          body: JSON.stringify({ note: queryNote.trim() || null }),
        },
        memberId,
      );
      setQueryOpen(false);
      setQueryNote('');
      await onRefresh();
      setDetailExpense(null);
      showToast('success', 'Query posted.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not post query.',
      );
    } finally {
      setQuerySaving(false);
    }
  }

  async function handleResolveFlag(expenseId: string, flagId: string) {
    setResolvingFlagId(flagId);
    try {
      await apiFetch(
        `/api/expenses/${expenseId}/flag`,
        {
          method: 'PATCH',
          body: JSON.stringify({ flagId }),
        },
        memberId,
      );
      await onRefresh();
      setDetailExpense(null);
      showToast('success', 'Query resolved.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not resolve query.',
      );
    } finally {
      setResolvingFlagId(null);
    }
  }

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = { all: expenses.length };
    for (const c of EXPENSE_CATEGORIES) map[c] = 0;
    for (const e of expenses) {
      map[e.category] = (map[e.category] ?? 0) + 1;
    }
    return map;
  }, [expenses]);

  const filtered = useMemo(() => {
    if (filterCategory === 'all') return expenses;
    return expenses.filter((e) => e.category === filterCategory);
  }, [expenses, filterCategory]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, ExpenseRow[]>();
    for (const exp of filtered) {
      const list = groups.get(exp.expense_date) ?? [];
      list.push(exp);
      groups.set(exp.expense_date, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) =>
      a > b ? -1 : a < b ? 1 : 0,
    );
  }, [filtered]);

  async function handleConfirmDelete() {
    if (!confirmDeleteExpense) return;
    setDeleting(true);
    try {
      await apiFetch(
        `/api/expenses/${confirmDeleteExpense.id}`,
        { method: 'DELETE' },
        memberId,
      );
      setConfirmDeleteExpense(null);
      setDetailExpense(null);
      await onRefresh();
      showToast('success', `Deleted ${confirmDeleteExpense.title}.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete expense. Try again.',
      );
    } finally {
      setDeleting(false);
    }
  }

  const totalCount = summary?.expenseCount ?? expenses.length;
  const totalCostMinor = summary?.totalCostMinor ?? 0;

  return (
    <div className="space-y-3 pb-24 sm:pb-8">
      {/* Sticky total line */}
      <div className="sticky top-[80px] sm:top-[132px] z-20 bg-[var(--bg)] py-2 border-b border-[var(--border)] flex items-center justify-between">
        <span className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
          {totalCount} {totalCount === 1 ? 'expense' : 'expenses'} ·{' '}
          {formatCurrency(totalCostMinor, trip.currency)}
        </span>
      </div>

      {/* Category filter chips */}
      <div className="chip-edge-fade -mx-1 px-1">
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-2 py-0.5">
          <Chip
            active={filterCategory === 'all'}
            tone="yellow"
            onClick={() => setFilterCategory('all')}
          >
            All ({countsByCategory.all})
          </Chip>
          {EXPENSE_CATEGORIES.map((cat) => (
            <Chip
              key={cat}
              active={filterCategory === cat}
              tone="yellow"
              onClick={() => setFilterCategory(cat)}
              className="capitalize"
            >
              {cat} ({countsByCategory[cat] ?? 0})
            </Chip>
          ))}
        </div>
      </div>

      {groupedByDate.length === 0 ? (
        <EmptyState
          title="No expenses yet. Add the first one."
          description={
            filterCategory === 'all'
              ? 'Tap + Add expense to record a shared expense.'
              : `No ${filterCategory} expenses recorded.`
          }
        />
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([date, items]) => (
            <div key={date} className="space-y-2">
              <DayHeader
                label={formatDayHeader(date)}
                subtotalMinor={summary?.daySubtotalsMinor[date]}
                currency={trip.currency}
              />

              <Card>
                <div className="divide-y divide-[var(--border)]">
                  {items.map((exp) => {
                    const Icon = CATEGORY_ICONS[exp.category] ?? Receipt;
                    const shares = exp.expense_shares ?? [];
                    const hasOverride = shares.some((s) => s.is_override);
                    const payer = memberById.get(exp.paid_by);

                    return (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() => setDetailExpense(exp)}
                        className="w-full min-h-[44px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--blue)] text-[var(--ink)]">
                            <Icon className="h-4 w-4" strokeWidth={1.75} />
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[16px] font-bold leading-snug text-[var(--ink)] truncate">
                                {exp.title}
                              </span>
                              {hasOverride && (
                                <Badge variant="accent">Included by admin</Badge>
                              )}
                            </div>
                            <p className="text-[14px] font-medium text-[var(--muted)]">
                              {payer?.name ?? 'Member'} paid
                              {trip.large_expense_minor &&
                              Number(exp.amount_minor) >= Number(trip.large_expense_minor)
                                ? ' · Large'
                                : ''}
                              {(exp.expense_flags ?? [])
                                .filter((f) => f.status === 'open')
                                .map((f) => ` · Queried by ${memberById.get(f.member_id)?.name ?? 'Member'}`)
                                .join('')}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-1.5">
                          <AmountText
                            amountMinor={Number(exp.amount_minor)}
                            currency={trip.currency}
                            className="text-[16px]"
                          />
                          <div className="flex -space-x-1.5">
                            {shares.slice(0, 4).map((s) => {
                              const m = memberById.get(s.member_id);
                              return (
                                <Avatar
                                  key={s.id}
                                  name={m?.name ?? '?'}
                                  seed={s.member_id}
                                  size="xs"
                                />
                              );
                            })}
                            {shares.length > 4 && (
                              <span className="h-7 w-7 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--blue)] text-[14px] font-bold tabular-amount flex items-center justify-center text-[var(--ink)]">
                                +{shares.length - 4}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Card>
            </div>
          ))}
        </div>
      )}

      {/* Single Vanila FAB */}
      {!isClosed && (
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setFormOpen(true);
          }}
          aria-label="Add expense"
          className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] sm:bottom-6 right-4 sm:right-6 z-20 inline-flex min-h-[48px] items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--accent)] bg-[var(--accent)] px-5 text-[16px] font-bold text-[var(--accent-ink)] hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          Add expense
        </button>
      )}

      {/* Expense detail bottom sheet */}
      <BottomSheet
        open={Boolean(detailExpense)}
        onClose={() => setDetailExpense(null)}
        title={detailExpense?.title ?? 'Expense'}
        maxWidthClass="max-w-md"
      >
        {detailExpense && (
          <div className="space-y-4">
            <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-3">
              <div className="space-y-0.5">
                <p className="text-[14px] font-medium text-[var(--muted)] capitalize">
                  {detailExpense.category} · {formatDayHeader(detailExpense.expense_date)}
                  {detailExpense.is_fixed ? ' · Fixed cost' : ''}
                </p>
                <p className="text-[16px] text-[var(--ink)]">
                  Paid by {memberById.get(detailExpense.paid_by)?.name ?? 'Member'}
                  {detailExpense.payment_method ? (
                    <span className="text-[14px] text-[var(--muted)]">
                      {' '}
                      · Paid via {detailExpense.payment_method.toUpperCase()}
                    </span>
                  ) : null}
                </p>
              </div>
              <AmountText
                amountMinor={Number(detailExpense.amount_minor)}
                currency={trip.currency}
                className="text-[20px]"
              />
            </div>

            {detailExpense.split_type === 'itemised' &&
              detailExpense.items &&
              detailExpense.items.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[14px] font-medium text-[var(--muted)]">
                    Items ({detailExpense.items.length})
                  </p>
                  <div className="divide-y divide-[var(--border)] rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)]">
                    {detailExpense.items.map((item, idx) => (
                      <div
                        key={`${item.name}-${idx}`}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[15px] font-medium text-[var(--ink)] truncate">
                            {item.name}
                          </p>
                          <p className="text-[13px] text-[var(--muted)] truncate">
                            {item.member_ids
                              .map((id) => memberById.get(id)?.name ?? 'Member')
                              .join(', ')}
                          </p>
                        </div>
                        <AmountText
                          amountMinor={Number(item.amount_minor)}
                          currency={trip.currency}
                          className="text-[15px]"
                        />
                      </div>
                    ))}
                    {typeof detailExpense.extra_minor === 'number' &&
                      detailExpense.extra_minor !== 0 && (
                        <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-[14px]">
                          <span className="text-[var(--muted)]">
                            {detailExpense.extra_minor > 0 ? 'Tax / service / tip' : 'Discount'}
                          </span>
                          <AmountText
                            amountMinor={Number(detailExpense.extra_minor)}
                            currency={trip.currency}
                            signed
                            className="text-[14px]"
                          />
                        </div>
                      )}
                  </div>
                </div>
              )}

            <div className="space-y-2">
              <p className="text-[14px] font-medium text-[var(--muted)]">
                Split shares ({detailExpense.split_type})
              </p>
              <div className="divide-y divide-[var(--border)] rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)]">
                {(detailExpense.expense_shares ?? []).map((s) => {
                  const m = memberById.get(s.member_id);
                  return (
                    <div
                      key={s.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={m?.name ?? '?'}
                          seed={s.member_id}
                          size="xs"
                        />
                        <span className="text-[16px] text-[var(--ink)]">
                          {m?.name ?? 'Member'}
                        </span>
                        {s.is_override && (
                          <Badge variant="accent">Included by admin</Badge>
                        )}
                      </div>
                      <AmountText
                        amountMinor={Number(s.share_minor)}
                        currency={trip.currency}
                        className="text-[16px]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Queries */}
            {((detailExpense.expense_flags ?? []).length > 0 ||
              detailExpense.paid_by !== currentMember.id) && (
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-medium text-[var(--muted)]">Queries</p>
                  {detailExpense.paid_by !== currentMember.id &&
                    !(detailExpense.expense_flags ?? []).some(
                      (f) => f.member_id === currentMember.id && f.status === 'open',
                    ) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setQueryNote('');
                          setQueryOpen((v) => !v);
                        }}
                      >
                        Query
                      </Button>
                    )}
                </div>

                {queryOpen && (
                  <div className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                    <Input
                      id="expense-query-note"
                      label="Note (optional, max 140 chars)"
                      maxLength={140}
                      placeholder="Double-check the bill total?"
                      value={queryNote}
                      onChange={(e) => setQueryNote(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setQueryOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        loading={querySaving}
                        onClick={handleSubmitQuery}
                      >
                        Submit query
                      </Button>
                    </div>
                  </div>
                )}

                {(detailExpense.expense_flags ?? []).map((flag) => {
                  const who = memberById.get(flag.member_id)?.name ?? 'Member';
                  const canResolve =
                    flag.status === 'open' &&
                    (currentMember.role === 'admin' ||
                      detailExpense.paid_by === currentMember.id);
                  return (
                    <div
                      key={flag.id}
                      className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[var(--ink)]">
                          {flag.status === 'open'
                            ? `Queried by ${who}`
                            : `Resolved (${who})`}
                        </p>
                        {flag.note && (
                          <p className="text-[13px] text-[var(--muted)]">{flag.note}</p>
                        )}
                      </div>
                      {canResolve && (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={resolvingFlagId === flag.id}
                          onClick={() => handleResolveFlag(detailExpense.id, flag.id)}
                        >
                          Resolve
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!isClosed && (
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="danger-outline"
                  onClick={() => setConfirmDeleteExpense(detailExpense)}
                >
                  Delete
                </Button>
                <Button
                  onClick={() => {
                    const target = detailExpense;
                    setDetailExpense(null);
                    setEditingExpense(target);
                    setFormOpen(true);
                  }}
                >
                  Edit
                </Button>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Delete confirm sheet */}
      <ConfirmSheet
        open={Boolean(confirmDeleteExpense)}
        onClose={() => setConfirmDeleteExpense(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${confirmDeleteExpense?.title ?? 'expense'}?`}
        message="Balances and settlement transfers will update immediately."
        confirmLabel="Delete expense"
        loading={deleting}
      />

      <ExpenseFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        trip={trip}
        currentMember={currentMember}
        members={members}
        expenses={expenses}
        editingExpense={editingExpense}
        memberId={memberId}
        onRefresh={onRefresh}
        showToast={showToast}
      />
    </div>
  );
}
