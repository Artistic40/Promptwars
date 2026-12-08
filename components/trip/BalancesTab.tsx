'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  AmountText,
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Select,
  SettlementRow,
  Skeleton,
} from '@/components/ui';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import { formatCurrency, formatSignedCurrency } from '@/lib/client/format';
import { sanitizeAmountInput } from '@/lib/client/expense-ux';
import type { MemberRow, TripRow } from '@/lib/api/types';

export function BalancesTab({
  trip,
  currentMember,
  members,
  summary,
  summaryError,
  memberId,
  onRefresh,
  onRetry,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  summary: SummaryPayload | undefined;
  summaryError: unknown;
  memberId: string;
  onRefresh: () => Promise<void>;
  onRetry: () => void;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isClosed = trip.status === 'closed';
  const isAdmin = currentMember.role === 'admin';
  const realMembers = useMemo(() => members.filter((m) => !m.is_guest), [members]);

  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [advFrom, setAdvFrom] = useState(currentMember.id);
  const [advTo, setAdvTo] = useState(
    () => realMembers.find((m) => m.id !== currentMember.id)?.id ?? currentMember.id,
  );
  const [advAmount, setAdvAmount] = useState('');
  const [advNote, setAdvNote] = useState('');
  const [advConfirmNow, setAdvConfirmNow] = useState(false);
  const [advSaving, setAdvSaving] = useState(false);
  const [advError, setAdvError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const maxAbsNet = useMemo(() => {
    if (!summary) return 1;
    let maxVal = 1;
    for (const b of Object.values(summary.balances)) {
      const abs = Math.abs(b.netMinor);
      if (abs > maxVal) maxVal = abs;
    }
    return maxVal;
  }, [summary]);

  if (summaryError && !summary) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <p className="text-[16px] text-[var(--negative-text)]">
            Could not load live balances. Retry in a moment.
          </p>
          <Button size="sm" onClick={onRetry}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!summary) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const myBalance = summary.balances[currentMember.id] ?? {
    memberId: currentMember.id,
    paidMinor: 0,
    consumedMinor: 0,
    netMinor: 0,
  };

  async function handleSaveAdvance(e: FormEvent) {
    e.preventDefault();
    setAdvError(null);
    if (advFrom === advTo) {
      setAdvError('From and To must be different members.');
      return;
    }
    setAdvSaving(true);
    try {
      const requestId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await apiFetch(
        `/api/trips/${trip.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            from_member_id: advFrom,
            to_member_id: advTo,
            amount: sanitizeAmountInput(advAmount),
            kind: 'advance',
            note: advNote.trim() || null,
            auto_confirm: isAdmin && advConfirmNow,
            requestId,
          }),
        },
        memberId,
      );
      setAdvanceOpen(false);
      setAdvAmount('');
      setAdvNote('');
      await onRefresh();
      showToast('success', 'Advance recorded.');
    } catch (err) {
      setAdvError(err instanceof Error ? err.message : 'Could not record advance.');
    } finally {
      setAdvSaving(false);
    }
  }

  async function handleConfirmPayment(paymentId: string) {
    setConfirmingId(paymentId);
    try {
      await apiFetch(
        `/api/payments/${paymentId}`,
        { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) },
        memberId,
      );
      await onRefresh();
      showToast('success', 'Advance confirmed.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not confirm advance.',
      );
    } finally {
      setConfirmingId(null);
    }
  }

  const advances = (summary.payments ?? []).filter((p) => p.kind === 'advance');

  return (
    <div className="space-y-6">
      {/* Top --accent card: current user's net */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--accent)] text-[var(--accent-ink)] p-5 flex items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[14px] font-medium opacity-80">
            Your net balance ({currentMember.name})
          </p>
          <p className="text-[14px] font-medium tabular-amount">
            Paid {formatCurrency(myBalance.paidMinor, trip.currency)} · Share{' '}
            {formatCurrency(myBalance.consumedMinor, trip.currency)}
          </p>
        </div>
        <AmountText
          amountMinor={myBalance.netMinor}
          currency={trip.currency}
          signed
          colored={false}
          tone="accent"
          className="text-[28px]"
        />
      </div>

      {/* Member rows with --green tint when owed money */}
      <div className="space-y-2">
        <h2 className="text-[20px] font-bold text-[var(--ink)]">Balances</h2>
        <Card className="overflow-hidden">
          <div className="divide-y divide-[var(--border)]">
            {realMembers.map((member) => {
              const b = summary.balances[member.id] ?? {
                memberId: member.id,
                paidMinor: 0,
                consumedMinor: 0,
                netMinor: 0,
              };
              const guestItems = summary.guestRollups?.[member.id] ?? [];
              const pct = Math.min(
                100,
                Math.round((Math.abs(b.netMinor) / maxAbsNet) * 100),
              );
              const isOwed = b.netMinor > 0;

              return (
                <div
                  key={member.id}
                  className={`px-5 py-3.5 space-y-2.5 ${
                    isOwed ? 'bg-[var(--green)]' : 'bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={member.name} seed={member.id} size="sm" />
                      <div className="min-w-0">
                        <p className="text-[16px] font-bold text-[var(--ink)] truncate">
                          {member.name}
                        </p>
                        <p className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
                          Paid {formatCurrency(b.paidMinor, trip.currency)} ·{' '}
                          <span className="whitespace-nowrap">
                            Share {formatCurrency(b.consumedMinor, trip.currency)}
                          </span>
                        </p>
                        {guestItems.map((g) => (
                          <p
                            key={g.guestId}
                            className="tabular-amount text-[13px] text-[var(--muted)]"
                          >
                            Includes {g.guestName} (guest){' '}
                            {formatSignedCurrency(g.netMinor, trip.currency)}
                          </p>
                        ))}
                      </div>
                    </div>

                    <AmountText
                      amountMinor={b.netMinor}
                      currency={trip.currency}
                      signed
                      colored
                      className="text-[20px] shrink-0"
                    />
                  </div>

                  {/* Thin rounded diverging bar centred on zero */}
                  <div className="relative h-2 w-full rounded-[var(--radius-pill)] bg-[var(--bg)] overflow-hidden flex border border-[var(--border)]">
                    <div className="w-1/2 flex justify-end">
                      {b.netMinor < 0 && (
                        <div
                          className="h-full bg-[var(--negative-text)] rounded-l-[var(--radius-pill)]"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                    <div className="w-px h-full bg-[var(--ink)]/25 shrink-0" />
                    <div className="w-1/2 flex justify-start">
                      {b.netMinor > 0 && (
                        <div
                          className="h-full bg-[var(--positive-text)] rounded-r-[var(--radius-pill)]"
                          style={{ width: `${pct}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Settlement plan */}
      <div className="space-y-2">
        <div className="space-y-0.5">
          <h2 className="text-[20px] font-bold text-[var(--ink)]">
            Settlement plan
          </h2>
          <p className="text-[14px] font-medium text-[var(--muted)]">
            Fewest transfers to settle everyone
          </p>
        </div>

        {summary.settlements.length === 0 ? (
          <EmptyState
            title="All settled."
            description="No transfers are needed right now."
          />
        ) : (
          <div className="space-y-2">
            {summary.settlements.map((s, idx) => (
              <SettlementRow
                key={`${s.from}-${s.to}-${idx}`}
                fromName={memberNameById.get(s.from) ?? s.from}
                toName={memberNameById.get(s.to) ?? s.to}
                amountMinor={s.amountMinor}
                currency={trip.currency}
              />
            ))}
          </div>
        )}
      </div>

      {/* Advances and refunds */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[20px] font-bold text-[var(--ink)]">Advances</h2>
          {!isClosed && realMembers.length >= 2 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setAdvError(null);
                setAdvFrom(currentMember.id);
                setAdvTo(
                  realMembers.find((m) => m.id !== currentMember.id)?.id ?? currentMember.id,
                );
                setAdvAmount('');
                setAdvNote('');
                setAdvConfirmNow(false);
                setAdvanceOpen(true);
              }}
            >
              Record advance or refund
            </Button>
          )}
        </div>

        {advances.length === 0 ? (
          <EmptyState
            title="No advances recorded."
            description="Record money handed over before or during the trip."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="divide-y divide-[var(--border)]">
              {advances.map((p) => {
                const canConfirm =
                  !isClosed &&
                  p.status === 'pending' &&
                  (isAdmin || p.to_member_id === currentMember.id);
                return (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[15px] font-bold text-[var(--ink)]">
                        {memberNameById.get(p.from_member_id) ?? 'Member'} →{' '}
                        {memberNameById.get(p.to_member_id) ?? 'Member'}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--muted)]">
                        <Badge variant={p.status === 'confirmed' ? 'positive' : 'neutral'}>
                          {p.status}
                        </Badge>
                        {p.note && <span>{p.note}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <AmountText
                        amountMinor={Number(p.amount_minor)}
                        currency={trip.currency}
                        className="text-[16px]"
                      />
                      {canConfirm && (
                        <Button
                          size="sm"
                          loading={confirmingId === p.id}
                          onClick={() => handleConfirmPayment(p.id)}
                        >
                          Confirm
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      {/* Record advance or refund sheet */}
      <BottomSheet
        open={advanceOpen}
        onClose={() => setAdvanceOpen(false)}
        title="Record advance or refund"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveAdvance} className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <Select
              id="adv-from"
              label="From"
              value={advFrom}
              onChange={(e) => setAdvFrom(e.target.value)}
            >
              {realMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Select
              id="adv-to"
              label="To"
              value={advTo}
              onChange={(e) => setAdvTo(e.target.value)}
            >
              {realMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
          <Input
            id="adv-amount"
            label={`Amount (${trip.currency})`}
            placeholder="2000"
            inputMode="decimal"
            className="tabular-amount text-right"
            value={advAmount}
            onChange={(e) => setAdvAmount(e.target.value)}
            required
          />
          <Input
            id="adv-note"
            label="Short note (optional)"
            placeholder="Hotel booking advance"
            maxLength={140}
            value={advNote}
            onChange={(e) => setAdvNote(e.target.value)}
          />
          {isAdmin && (
            <label className="flex items-center gap-2 min-h-[44px] text-[15px] text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={advConfirmNow}
                onChange={(e) => setAdvConfirmNow(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--ink)]"
              />
              <span>Mark as already confirmed</span>
            </label>
          )}
          {advError && (
            <p className="rounded-[var(--radius-inner)] border border-[var(--negative)] bg-[var(--negative-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative)]">
              {advError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdvanceOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={advSaving}>
              Save advance
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
