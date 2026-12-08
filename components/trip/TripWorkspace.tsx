'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ToastBanner,
  TripSkeleton,
  type ToastMessage,
} from '@/components/ui';
import {
  apiFetch,
  type SummaryPayload,
  type TripPayload,
} from '@/lib/client/api';
import { formatDateShort } from '@/lib/client/format';
import { getTripMemberId } from '@/lib/client/storage';
import { RouteTab } from './RouteTab';
import { ExpensesTab } from './ExpensesTab';
import { BalancesTab } from './BalancesTab';
import { PeopleTab } from './PeopleTab';
import { SummaryTab } from './SummaryTab';

type TabId = 'route' | 'expenses' | 'balances' | 'people' | 'summary';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'route', label: 'Route' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'balances', label: 'Balances' },
  { id: 'people', label: 'People' },
  { id: 'summary', label: 'Summary' },
];

export function TripWorkspace({ tripId }: { tripId: string }) {
  const [memberId, setMemberId] = useState<string | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<TabId>('route');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    setMemberId(getTripMemberId(tripId));
  }, [tripId]);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const tripKey = memberId ? `/api/trips/${tripId}` : null;
  const summaryKey = memberId ? `/api/trips/${tripId}/summary` : null;

  const {
    data: tripData,
    error: tripError,
    isLoading: tripLoading,
    mutate: mutateTrip,
  } = useSWR<TripPayload>(
    tripKey,
    (url: string) => apiFetch<TripPayload>(url, {}, memberId),
    { refreshInterval: 4000, revalidateOnFocus: true },
  );

  const {
    data: summaryData,
    error: summaryError,
    mutate: mutateSummary,
  } = useSWR<SummaryPayload>(
    summaryKey,
    (url: string) => apiFetch<SummaryPayload>(url, {}, memberId),
    { refreshInterval: 4000, revalidateOnFocus: true },
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([mutateTrip(), mutateSummary()]);
  }, [mutateTrip, mutateSummary]);

  if (memberId === undefined || (memberId && tripLoading && !tripData)) {
    return (
      <div className="min-h-screen bg-[var(--bg-paper)]">
        <TripSkeleton />
      </div>
    );
  }

  if (!memberId) {
    return (
      <div className="min-h-screen bg-[var(--bg-paper)] flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-6 space-y-4">
            <div className="space-y-1">
              <h1 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
                Join this trip to view it
              </h1>
              <p className="text-[14px] text-[var(--text-muted)]">
                No member session was found on this device. Join with your 6-character trip code or return home.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/join">
                <Button>Join with code</Button>
              </Link>
              <Link href="/">
                <Button variant="secondary">Return home</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tripError && !tripData) {
    return (
      <div className="min-h-screen bg-[var(--bg-paper)] flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-6 space-y-3">
            <h1 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
              Could not load trip
            </h1>
            <p className="text-[14px] text-[var(--color-negative)]">
              {tripError instanceof Error
                ? tripError.message
                : 'Request failed. Try reloading the trip.'}
            </p>
            <div className="flex gap-2 pt-1">
              <Button onClick={() => mutateTrip()}>Retry</Button>
              <Link href="/">
                <Button variant="secondary">Home</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!tripData) return null;

  const { trip, currentMember, members, stops, expenses } = tripData;
  const isClosed = trip.status === 'closed';

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] pb-20 sm:pb-10">
      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-rule)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-4xl px-4 py-3 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/"
                className="text-[12px] uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              >
                TripSplit
              </Link>
              <span className="text-[var(--border-rule)]">/</span>
              <Badge variant={isClosed ? 'neutral' : 'success'}>
                {isClosed ? 'Closed' : 'Open'}
              </Badge>
            </div>
            <h1 className="truncate font-serif text-[20px] sm:text-[24px] font-semibold text-[var(--text-ink)]">
              {trip.name}
            </h1>
            <p className="truncate text-[12px] text-[var(--text-muted)]">
              {trip.origin} to {trip.destination} · {formatDateShort(trip.start_date)} –{' '}
              {formatDateShort(trip.end_date)} ·{' '}
              <span className="font-money">{trip.currency}</span>
            </p>
          </div>

          <div className="shrink-0 pt-1">
            <Badge variant={currentMember.role === 'admin' ? 'primary' : 'neutral'}>
              {currentMember.name}
              {currentMember.role === 'admin' ? ' · Admin' : ''}
            </Badge>
          </div>
        </div>

        {/* Desktop top tabs */}
        <nav
          className="hidden sm:flex mx-auto max-w-4xl px-4 gap-6 border-t border-[var(--border-rule)]"
          aria-label="Trip sections"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] text-[14px] font-medium border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main tab content */}
      <main className="mx-auto max-w-4xl px-4 py-5">
        {activeTab === 'route' && (
          <RouteTab
            trip={trip}
            stops={stops}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab
            trip={trip}
            currentMember={currentMember}
            members={members}
            expenses={expenses}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}

        {activeTab === 'balances' && (
          <BalancesTab
            trip={trip}
            members={members}
            summary={summaryData}
            summaryError={summaryError}
            onRetry={() => mutateSummary()}
          />
        )}

        {activeTab === 'people' && (
          <PeopleTab
            trip={trip}
            currentMember={currentMember}
            members={members}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}

        {activeTab === 'summary' && (
          <SummaryTab
            trip={trip}
            currentMember={currentMember}
            members={members}
            summary={summaryData}
            summaryError={summaryError}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}
      </main>

      {/* Mobile bottom tab bar: text labels with thin active underline */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-rule)] bg-[var(--bg-surface)] grid grid-cols-5"
        aria-label="Mobile trip navigation"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex items-center justify-center text-[12px] font-medium border-t-2 cursor-pointer ${
                active
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
