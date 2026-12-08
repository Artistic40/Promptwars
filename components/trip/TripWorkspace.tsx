'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  BarChart3,
  MapPin,
  Receipt,
  Scale,
  Users,
} from 'lucide-react';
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
import { formatDateRange, getCurrencySymbol } from '@/lib/client/format';
import { getTripMemberId } from '@/lib/client/storage';
import { RouteTab } from './RouteTab';
import { ExpensesTab } from './ExpensesTab';
import { BalancesTab } from './BalancesTab';
import { PeopleTab } from './PeopleTab';
import { SummaryTab } from './SummaryTab';

type TabId = 'route' | 'expenses' | 'balances' | 'people' | 'summary';

const TABS: Array<{ id: TabId; label: string; icon: typeof MapPin }> = [
  { id: 'route', label: 'Route', icon: MapPin },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'balances', label: 'Balances', icon: Scale },
  { id: 'people', label: 'People', icon: Users },
  { id: 'summary', label: 'Summary', icon: BarChart3 },
];

function parseTabFromHash(hash: string): TabId | null {
  const clean = hash.replace(/^#/, '') as TabId;
  return TABS.some((t) => t.id === clean) ? clean : null;
}

export function TripWorkspace({ tripId }: { tripId: string }) {
  const [memberId, setMemberId] = useState<string | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<TabId>('route');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [dismissedNoteText, setDismissedNoteText] = useState<string | null>(null);

  useEffect(() => {
    setMemberId(getTripMemberId(tripId));
  }, [tripId]);

  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseTabFromHash(window.location.hash);
      if (parsed) setActiveTab(parsed);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const selectTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `#${tab}`);
    }
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const [isVisible, setIsVisible] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    setMemberId(getTripMemberId(tripId));
    if (typeof document !== 'undefined') {
      setIsVisible(document.visibilityState !== 'hidden');
    }
    if (typeof navigator !== 'undefined') {
      setIsOnline(navigator.onLine);
    }
  }, [tripId]);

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
    {
      refreshInterval: isVisible && isOnline ? 4000 : 0,
      revalidateOnFocus: true,
      onSuccess: () => setLastUpdatedAt(Date.now()),
    },
  );

  const {
    data: summaryData,
    error: summaryError,
    mutate: mutateSummary,
  } = useSWR<SummaryPayload>(
    summaryKey,
    (url: string) => apiFetch<SummaryPayload>(url, {}, memberId),
    {
      refreshInterval: isVisible && isOnline ? 4000 : 0,
      revalidateOnFocus: true,
      onSuccess: () => setLastUpdatedAt(Date.now()),
    },
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([mutateTrip(), mutateSummary()]);
    setLastUpdatedAt(Date.now());
  }, [mutateTrip, mutateSummary]);

  useEffect(() => {
    const onVis = () => {
      const visible = document.visibilityState !== 'hidden';
      setIsVisible(visible);
      if (visible && memberId) {
        void refreshAll();
      }
    };
    const onOnline = () => {
      setIsOnline(true);
      if (memberId) void refreshAll();
    };
    const onOffline = () => setIsOnline(false);

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [memberId, refreshAll]);

  if (memberId === undefined || (memberId && tripLoading && !tripData)) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <TripSkeleton />
      </div>
    );
  }

  if (!memberId) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-6 space-y-4">
            <div className="space-y-1">
              <h1 className="text-[20px] font-bold text-[var(--ink)]">
                Join this trip to view it
              </h1>
              <p className="text-[16px] text-[var(--muted)]">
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
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-6 space-y-3">
            <h1 className="text-[20px] font-bold text-[var(--ink)]">
              Could not load trip
            </h1>
            <p className="text-[16px] text-[var(--negative-text)]">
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
  const currencySym = getCurrencySymbol(trip.currency).trim();

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-[calc(88px+env(safe-area-inset-bottom))] sm:pb-12">
      {/* 2-line Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-4xl px-4 py-3 space-y-1">
          {!isOnline && (
            <div className="mb-1 rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink)]">
              Offline · Showing last synced data
            </div>
          )}
          {/* Line 1: Trip name (28px bold) + status badge */}
          <div className="flex items-center justify-between gap-3">
            <h1 className="truncate text-[28px] leading-tight font-bold text-[var(--ink)]">
              {trip.name}
            </h1>
            <Badge variant={isClosed ? 'neutral' : 'positive'}>
              {isClosed ? 'Closed' : 'Active'}
            </Badge>
          </div>
          {/* Line 2: Delhi -> Udaipur · Dec 1-6 · ₹ · Updated just now */}
          <div className="flex items-center justify-between gap-2 text-[14px] font-medium text-[var(--muted)]">
            <p className="truncate">
              {stops[0]?.name ?? trip.origin} → {stops[stops.length - 1]?.name ?? trip.destination} ·{' '}
              <span className="tabular-amount">
                {formatDateRange(trip.start_date, trip.end_date)}
              </span>{' '}
              · <span className="tabular-amount">{currencySym}</span>
            </p>
            {lastUpdatedAt !== null && (
              <span className="shrink-0 text-[12px] text-[var(--muted)]">
                Updated just now
              </span>
            )}
          </div>
        </div>

        {/* Desktop top nav */}
        <nav
          className="hidden sm:flex mx-auto max-w-4xl px-4 py-2 gap-2 border-t border-[var(--border)]"
          aria-label="Trip sections"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-pill)] px-4 text-[14px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--elevated)]/50'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main tab content */}
      <main className="mx-auto max-w-4xl px-4 py-4">
        {trip.pinned_note && dismissedNoteText !== trip.pinned_note && (
          <div
            role="status"
            data-testid="pinned-note-banner"
            className="mb-3 flex items-start justify-between gap-3 rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink)]"
          >
            <p className="min-w-0 flex-1 break-words">{trip.pinned_note}</p>
            <button
              type="button"
              onClick={() => setDismissedNoteText(trip.pinned_note ?? null)}
              aria-label="Dismiss pinned note"
              className="shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[12px] font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {activeTab === 'route' && (
          <RouteTab
            trip={trip}
            stops={stops}
            summary={summaryData}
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
            summary={summaryData}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}

        {activeTab === 'balances' && (
          <BalancesTab
            trip={trip}
            currentMember={currentMember}
            members={members}
            summary={summaryData}
            summaryError={summaryError}
            memberId={memberId}
            onRefresh={refreshAll}
            onRetry={() => mutateSummary()}
            showToast={showToast}
          />
        )}

        {activeTab === 'people' && (
          <PeopleTab
            trip={trip}
            currentMember={currentMember}
            members={members}
            stops={stops}
            expenses={expenses}
            hasExpenses={expenses.length > 0}
            summary={summaryData}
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
            stops={stops}
            summary={summaryData}
            summaryError={summaryError}
            memberId={memberId}
            onRefresh={refreshAll}
            showToast={showToast}
          />
        )}
      </main>

      {/* Mobile bottom nav */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] grid grid-cols-5 gap-1 px-1.5 py-1.5"
        aria-label="Mobile trip navigation"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={`min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-inner)] px-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                  : 'text-[var(--muted)]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="text-[12px] leading-none font-medium truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
