'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  BarChart3,
  Compass,
  Lock,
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
import { formatDateShort } from '@/lib/client/format';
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
      <div className="min-h-screen bg-slate-50">
        <TripSkeleton />
      </div>
    );
  }

  if (!memberId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Users className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900">
                Join this trip to view it
              </h1>
              <p className="text-sm text-slate-500">
                We couldn&apos;t find your member session on this device. Join with
                your 6-character trip code or open the demo trip.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/join">
                <Button>Join with code</Button>
              </Link>
              <Link href="/">
                <Button variant="secondary">Back to home</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tripError && !tripData) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-8 text-center space-y-4">
            <p className="text-base font-semibold text-slate-900">
              Could not load trip
            </p>
            <p className="text-sm text-rose-600">
              {tripError instanceof Error
                ? tripError.message
                : 'Something went wrong while loading this trip.'}
            </p>
            <div className="flex justify-center gap-2">
              <Button onClick={() => mutateTrip()}>Try again</Button>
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
    <div className="min-h-screen bg-slate-50 pb-20 sm:pb-10">
      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-4xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <Link
              href="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
              aria-label="TripSplit Home"
            >
              <Compass className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base sm:text-lg font-bold text-slate-900">
                  {trip.name}
                </h1>
                <Badge variant={isClosed ? 'neutral' : 'success'}>
                  {isClosed ? (
                    <>
                      <Lock className="h-3 w-3" /> Closed
                    </>
                  ) : (
                    'Open'
                  )}
                </Badge>
              </div>
              <p className="truncate text-xs text-slate-500">
                {trip.origin} → {trip.destination} · {formatDateShort(trip.start_date)} –{' '}
                {formatDateShort(trip.end_date)} · {trip.currency}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <Badge variant={currentMember.role === 'admin' ? 'primary' : 'neutral'}>
              {currentMember.name}
              {currentMember.role === 'admin' ? ' · Admin' : ''}
            </Badge>
          </div>
        </div>

        {/* Desktop top tabs */}
        <nav
          className="hidden sm:flex mx-auto max-w-4xl px-4 gap-1 border-t border-slate-100"
          aria-label="Trip sections"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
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

      {/* Mobile bottom tab bar */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-xs grid grid-cols-5"
        aria-label="Mobile trip navigation"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center py-2 text-[11px] font-medium cursor-pointer ${
                active ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
