'use client';

import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
} from '@/components/ui';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/money';
import { apiFetch } from '@/lib/client/api';
import { formatCurrency, formatDateShort } from '@/lib/client/format';
import type { ExpenseRow, MemberRow, TripRow } from '@/lib/api/types';
import { ExpenseFormModal } from './ExpenseFormModal';

export function ExpensesTab({
  trip,
  currentMember,
  members,
  expenses,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  expenses: ExpenseRow[];
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isClosed = trip.status === 'closed';
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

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

  async function handleDelete(expense: ExpenseRow) {
    setDeletingId(expense.id);
    try {
      await apiFetch(`/api/expenses/${expense.id}`, { method: 'DELETE' }, memberId);
      await onRefresh();
      showToast('success', `Deleted ${expense.title}.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete expense. Try again.',
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between border-b border-[var(--border-rule)] pb-2">
        <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          Expense Ledger
        </h2>
        {!isClosed && (
          <Button
            size="sm"
            onClick={() => {
              setEditingExpense(null);
              setModalOpen(true);
            }}
            className="hidden sm:inline-flex"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add expense
          </Button>
        )}
      </div>

      {/* Category filter tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFilterCategory('all')}
          className={`min-h-[36px] rounded-[6px] border px-3 text-[12px] font-medium cursor-pointer shrink-0 ${
            filterCategory === 'all'
              ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--bg-paper)]'
              : 'border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[#EDE6D8]'
          }`}
        >
          All ({expenses.length})
        </button>
        {EXPENSE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCategory(cat)}
            className={`min-h-[36px] rounded-[6px] border px-3 text-[12px] font-medium capitalize cursor-pointer shrink-0 ${
              filterCategory === cat
                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--bg-paper)]'
                : 'border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[#EDE6D8]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {groupedByDate.length === 0 ? (
        <EmptyState
          title="No expenses yet. Add the first one."
          description={
            filterCategory === 'all'
              ? 'Shared costs recorded here update balances and the settlement plan.'
              : `No ${filterCategory} expenses recorded.`
          }
          action={
            !isClosed && filterCategory === 'all' ? (
              <Button
                onClick={() => {
                  setEditingExpense(null);
                  setModalOpen(true);
                }}
              >
                Add expense
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([date, items]) => (
            <div key={date} className="space-y-1.5">
              <div className="flex items-baseline justify-between px-1">
                <h3 className="text-[12px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  {formatDateShort(date)}
                </h3>
                <span className="font-money text-[12px] text-[var(--text-muted)]">
                  {date}
                </span>
              </div>

              <Card>
                <div className="divide-y divide-[var(--border-rule)]">
                  {items.map((exp) => {
                    const shares = exp.expense_shares ?? [];
                    const hasOverride = shares.some((s) => s.is_override);
                    const payerName = memberNameById.get(exp.paid_by) ?? 'Member';

                    return (
                      <div
                        key={exp.id}
                        className="px-4 py-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[16px] font-medium text-[var(--text-ink)]">
                              {exp.title}
                            </span>
                            <Badge variant="neutral" className="capitalize">
                              {exp.category}
                            </Badge>
                            {exp.is_fixed && (
                              <Badge variant="primary">Fixed</Badge>
                            )}
                            {hasOverride && (
                              <Badge variant="warning">Included by admin</Badge>
                            )}
                          </div>
                          <p className="text-[12px] text-[var(--text-muted)]">
                            Paid by <span className="text-[var(--text-ink)] font-medium">{payerName}</span> ·{' '}
                            {exp.split_type} split among {shares.length}{' '}
                            {shares.length === 1 ? 'person' : 'people'}
                          </p>
                        </div>

                        <div className="shrink-0 text-right space-y-1">
                          <p className="font-money text-[16px] font-semibold text-[var(--text-ink)]">
                            {formatCurrency(Number(exp.amount_minor), trip.currency)}
                          </p>
                          {!isClosed && (
                            <div className="flex items-center justify-end gap-0.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingExpense(exp);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit ${exp.title}`}
                              >
                                <Pencil className="h-4 w-4" strokeWidth={1.5} />
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={deletingId === exp.id}
                                onClick={() => handleDelete(exp)}
                                aria-label={`Delete ${exp.title}`}
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          ))}
        </div>
      )}

      {/* Mobile Add expense button */}
      {!isClosed && (
        <div className="sm:hidden fixed bottom-16 right-4 z-20">
          <Button
            onClick={() => {
              setEditingExpense(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add expense
          </Button>
        </div>
      )}

      <ExpenseFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        trip={trip}
        currentMember={currentMember}
        members={members}
        editingExpense={editingExpense}
        memberId={memberId}
        onRefresh={onRefresh}
        showToast={showToast}
      />
    </div>
  );
}
