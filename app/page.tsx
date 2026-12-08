'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Compass, MapPin, Sparkles, Users } from 'lucide-react';
import {
  Badge,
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
        err instanceof Error ? err.message : 'Could not create trip. Please try again.',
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
        err instanceof Error ? err.message : 'Could not join trip. Check your code.',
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
        err instanceof Error ? err.message : 'Could not load demo trip.',
      );
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                TripSplit
              </span>
              <p className="text-xs text-slate-500 hidden sm:block">
                Collaborative routes &amp; fair group expenses
              </p>
            </div>
          </div>
          <Badge variant="primary">Multi-User Live</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 space-y-8">
        {/* Hero + Demo CTA */}
        <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-600 to-indigo-700 p-6 sm:p-8 text-white shadow-sm">
          <div className="max-w-2xl space-y-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Plan the route together. Split every rupee fairly.
            </h1>
            <p className="text-sm sm:text-base text-indigo-100">
              Build a multi-stop itinerary, handle late joiners or early leavers
              automatically, and settle up in the fewest possible payments.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                size="lg"
                onClick={handleDemoTrip}
                loading={demoLoading}
                className="bg-white text-indigo-700 border-0 hover:bg-indigo-50"
              >
                <Sparkles className="h-4 w-4" />
                Try the demo trip
              </Button>
              <span className="text-xs text-indigo-100">
                Loads 6-day Rajasthan Trip as Aman (4 members, 5 stops, 7 expenses)
              </span>
            </div>
            {demoError && (
              <p className="rounded-xl bg-rose-500/20 border border-rose-300/40 px-3 py-2 text-xs text-white">
                {demoError}
              </p>
            )}
          </div>
        </section>

        {/* Create + Join grid */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Create Trip Form */}
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-indigo-600" />
                Create a trip
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTrip} className="space-y-4">
                <Input
                  id="trip-name"
                  label="Trip name"
                  placeholder="e.g. Rajasthan Roadtrip"
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    id="trip-origin"
                    label="Origin"
                    placeholder="e.g. Delhi"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    required
                  />
                  <Input
                    id="trip-destination"
                    label="Destination"
                    placeholder="e.g. Udaipur"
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
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </Select>
                </div>
                <Input
                  id="creator-name"
                  label="Your name"
                  placeholder="e.g. Aman"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  required
                />
                {createError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {createError}
                  </p>
                )}
                <Button type="submit" loading={createLoading} className="w-full">
                  Create trip &amp; get invite code
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Join with code */}
          <Card className="lg:col-span-2 h-fit">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                Join with code
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleJoinTrip} className="space-y-4">
                <Input
                  id="join-code"
                  label="6-character trip code"
                  placeholder="e.g. RAJ26A"
                  value={joinCode}
                  maxLength={6}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="uppercase tracking-widest font-mono"
                  required
                />
                <Input
                  id="join-name"
                  label="Your display name"
                  placeholder="e.g. Neha"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  required
                />
                {joinError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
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
