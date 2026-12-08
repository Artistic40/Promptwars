'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
} from '@/components/ui';
import { CurrencyPicker } from '@/components/ui/CurrencyPicker';
import { apiFetch } from '@/lib/client/api';
import { normalizeJoinCode } from '@/lib/client/expense-ux';
import { getMyTrips, saveTripSession, type SavedTripEntry } from '@/lib/client/storage';
import { diffDays, todayLocal } from '@/lib/time';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';

export default function LandingPage() {
  const router = useRouter();

  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [myTrips, setMyTrips] = useState<SavedTripEntry[]>([]);

  useEffect(() => {
    const today = todayLocal();
    setStartDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
    setMyTrips(getMyTrips());
  }, []);

  const [currency, setCurrency] = useState('INR');
  const [creatorName, setCreatorName] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function handleCreateTrip(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    if (endDate < startDate) {
      setCreateError('End date must be on or after start date.');
      return;
    }
    if (diffDays(startDate, endDate) > 60) {
      setCreateError('Trip cannot be longer than 60 days.');
      return;
    }
    setCreateLoading(true);
    try {
      const data = await apiFetch<{
        tripId: string;
        memberId: string;
        joinCode: string;
      }>('/api/trips', {
        method: 'POST',
        body: JSON.stringify({
          name: tripName,
          origin,
          destination,
          start_date: startDate,
          end_date: endDate,
          currency,
          creator_name: creatorName,
        }),
      });
      saveTripSession(data.tripId, data.memberId, { name: tripName.trim() || 'Trip' });
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : 'Could not create trip. Check the fields and try again.',
      );
    } finally {
      setCreateLoading(false);
    }
  }

  async function handleJoinTrip(e: FormEvent) {
    e.preventDefault();
    setJoinError(null);
    setJoinLoading(true);
    try {
      const data = await apiFetch<{ tripId: string; memberId: string }>(
        '/api/join',
        {
          method: 'POST',
          body: JSON.stringify({
            joinCode: joinCode.trim().toUpperCase(),
            name: joinName,
          }),
        },
      );
      saveTripSession(data.tripId, data.memberId, { name: `Trip ${joinCode.trim().toUpperCase()}` });
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setJoinError(
        err instanceof Error
          ? err.message
          : 'Could not join trip. Verify the 6-character code.',
      );
    } finally {
      setJoinLoading(false);
    }
  }

  async function handleDemoTrip() {
    setDemoError(null);
    setDemoLoading(true);
    try {
      const data = await apiFetch<{
        tripId: string;
        memberId: string;
        joinCode: string;
      }>('/api/demo', { method: 'POST' });
      saveTripSession(data.tripId, data.memberId, {
        name: 'Rajasthan Roadtrip',
        isDemo: true,
      });
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setDemoError(
        err instanceof Error
          ? err.message
          : 'Could not load demo trip. Try again.',
      );
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-12">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <span className="text-[20px] font-bold text-[var(--ink)]">
            TripSplit
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDemoTrip}
            loading={demoLoading}
          >
            Try the demo trip
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--accent)] p-5 space-y-2 text-[var(--accent-ink)]">
          <h1 className="text-[28px] leading-tight font-bold">
            Plan the route and split every expense fairly
          </h1>
          <p className="text-[16px] max-w-2xl">
            Track stops, respect late joiners and early leavers, and settle up in the fewest transfers.
          </p>
          {demoError && (
            <p className="pt-1 text-[14px] font-medium text-[var(--negative)]">
              {demoError}
            </p>
          )}
        </section>

        {myTrips.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>My trips</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-[var(--border)]">
                {myTrips.map((entry) => (
                  <li key={entry.tripId}>
                    <Link
                      href={`/trip/${entry.tripId}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--elevated)]/50 transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-[16px] font-bold text-[var(--ink)] truncate">
                          {entry.name}
                        </span>
                        {entry.isDemo && <Badge variant="accent">Demo</Badge>}
                      </div>
                      <span className="text-[14px] font-medium text-[var(--muted)] shrink-0">
                        Open →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          {/* Create Trip */}
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Create a trip</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTrip} className="space-y-4">
                <Input
                  id="trip-name"
                  label="Trip name"
                  placeholder="Rajasthan Roadtrip"
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    id="trip-origin"
                    label="Origin"
                    placeholder="Delhi"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    required
                  />
                  <Input
                    id="trip-destination"
                    label="Destination"
                    placeholder="Udaipur"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    id="trip-start"
                    type="date"
                    label="Start date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                  <Input
                    id="trip-end"
                    type="date"
                    label="End date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                  <CurrencyPicker
                    id="trip-currency"
                    value={currency}
                    onChange={setCurrency}
                  />
                </div>
                <Input
                  id="creator-name"
                  label="Your name"
                  placeholder="Aman"
                  maxLength={40}
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  required
                />
                {createError && (
                  <p className="rounded-[var(--radius-inner)] border border-[var(--negative-text)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative-text)]">
                    {createError}
                  </p>
                )}
                <Button type="submit" loading={createLoading} className="w-full">
                  Create trip
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Join with code */}
          <Card className="lg:col-span-2 bg-[var(--elevated)] border-[var(--border)]">
            <CardHeader className="border-[var(--border)]">
              <CardTitle>Join with code</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinTrip} className="space-y-4">
                <Input
                  id="join-code"
                  label="6-character trip code"
                  placeholder="RAJ26A"
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeJoinCode(e.target.value))}
                  className="tabular-amount uppercase tracking-widest"
                  required
                />
                <Input
                  id="join-name"
                  label="Your display name"
                  placeholder="Neha"
                  maxLength={40}
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  required
                />
                {joinError && (
                  <p className="rounded-[var(--radius-inner)] border border-[var(--negative)] bg-[var(--negative-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative)]">
                    {joinError}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="secondary"
                  loading={joinLoading}
                  className="w-full"
                >
                  Join trip
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4 pb-6">
          <span className="text-[14px] font-medium text-[var(--muted)]">
            Appearance
          </span>
          <ThemeSwitcher compact />
        </footer>
      </main>
    </div>
  );
}
