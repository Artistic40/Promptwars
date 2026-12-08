'use client';

import { useMemo, useState } from 'react';
import { Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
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
      showToast('success', `Deleted "${expense.title}".`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete expense.',
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Category filter chips */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer shrink-0 ${
              filterCategory === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            All ({expenses.length})
          </button>
          {EXPENSE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium capitalize cursor-pointer shrink-0 ${
                filterCategory === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {!isClosed && (
          <Button
            size="sm"
            onClick={() => {
              setEditingExpense(null);
              setModalOpen(true);
            }}
            className="hidden sm:inline-flex"
          >
            <Plus className="h-4 w-4" />
            Add expense
          </Button>
        )}
      </div>

      {groupedByDate.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title="No expenses yet"
          description={
            filterCategory === 'all'
              ? 'Add your first shared expense to start tracking balances.'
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
                <Plus className="h-4 w-4" />
                Add expense
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {groupedByDate.map(([date, items]) => (
            <div key={date} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
                {formatDateShort(date)} ({date})
              </h3>
              <div className="space-y-2">
                {items.map((exp) => {
                  const shares = exp.expense_shares ?? [];
                  const hasOverride = shares.some((s) => s.is_override);
                  const payerName = memberNameById.get(exp.paid_by) ?? 'Member';

                  return (
                    <Card key={exp.id}>
                      <CardContent className="p-4 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {exp.title}
                            </span>
                            <Badge variant="neutral" className="capitalize">
                              {exp.category}
                            </Badge>
                            {exp.is_fixed && (
                              <Badge variant="primary">Fixed cost</Badge>
                            )}
                            {hasOverride && (
                              <Badge variant="warning">Included by admin</Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            Paid by <span className="font-medium">{payerName}</span> ·{' '}
                            Split {exp.split_type} among {shares.length}{' '}
                            {shares.length === 1 ? 'person' : 'people'}
                          </p>
                        </div>

                        <div className="shrink-0 text-right space-y-1">
                          <p className="text-base font-bold text-slate-900">
                            {formatCurrency(Number(exp.amount_minor), trip.currency)}
                          </p>
                          {!isClosed && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingExpense(exp);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit ${exp.title}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={deletingId === exp.id}
                                onClick={() => handleDelete(exp)}
                                className="text-rose-600 hover:bg-rose-50"
                                aria-label={`Delete ${exp.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mobile floating action button */}
      {!isClosed && (
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setModalOpen(true);
          }}
          className="sm:hidden fixed bottom-20 right-4 z-20 flex h-12 items-center gap-1.5 rounded-full bg-indigo-600 px-4 text-sm font-semibold text-white shadow-lg hover:bg-indigo-700 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add expense
        </button>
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
