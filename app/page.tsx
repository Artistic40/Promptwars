'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
} from '@/components/ui';
import { apiFetch } from '@/lib/client/api';
import { saveTripSession } from '@/lib/client/storage';

export default function LandingPage() {
  const router = useRouter();

  // Create trip state
  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setStartDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
  }, []);

  const [currency, setCurrency] = useState('INR');
  const [creatorName, setCreatorName] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join trip state
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Demo trip state
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function handleCreateTrip(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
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
      saveTripSession(data.tripId, data.memberId);
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Could not create trip. Check the fields and try again.',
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
      saveTripSession(data.tripId, data.memberId);
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : 'Could not join trip. Verify the 6-character code.',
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
      saveTripSession(data.tripId, data.memberId);
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setDemoError(
        err instanceof Error ? err.message : 'Could not load demo trip. Try again.',
      );
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-paper)]">
      <header className="border-b border-[var(--border-rule)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <div className="flex items-baseline gap-3">
            <span className="font-serif text-[20px] font-semibold tracking-tight text-[var(--text-ink)]">
              TripSplit
            </span>
            <span className="hidden sm:inline text-[12px] uppercase tracking-wider text-[var(--text-muted)]">
              Route &amp; Expense Ledger
            </span>
          </div>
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

      <main className="mx-auto max-w-4xl px-4 py-6 sm:py-8 space-y-6">
        <section className="border-b border-[var(--border-rule)] pb-5 space-y-1.5">
          <h1 className="font-serif text-[28px] leading-tight font-semibold text-[var(--text-ink)]">
            Group trip timetable and shared ledger
          </h1>
          <p className="text-[14px] text-[var(--text-muted)] max-w-2xl">
            Track stops, split expenses by who was actually on the trip each day, and settle in minimal payments.
          </p>
          {demoError && (
            <p className="pt-1 text-[12px] text-[var(--color-negative)]">
              {demoError}
            </p>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          {/* Create Trip Form */}
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Create a trip</CardTitle>
              <span className="text-[12px] text-[var(--text-muted)]">
                New ledger
              </span>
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
                  <Select
                    id="trip-currency"
                    label="Currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    <option value="INR">INR</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="JPY">JPY</option>
                  </Select>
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
                  <p className="rounded-[6px] border border-[var(--color-negative)] bg-[#F7E9E6] px-3 py-2 text-[12px] text-[var(--color-negative)]">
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
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Join with code</CardTitle>
              <span className="text-[12px] text-[var(--text-muted)]">
                Existing trip
              </span>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinTrip} className="space-y-4">
                <Input
                  id="join-code"
                  label="6-character trip code"
                  placeholder="RAJ26A"
                  value={joinCode}
                  maxLength={6}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="font-mono uppercase tracking-widest"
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
                  <p className="rounded-[6px] border border-[var(--color-negative)] bg-[#F7E9E6] px-3 py-2 text-[12px] text-[var(--color-negative)]">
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
      </main>
    </div>
  );
}
