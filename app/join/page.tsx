'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Compass, Users } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from '@/components/ui';
import { apiFetch } from '@/lib/client/api';
import { saveTripSession } from '@/lib/client/storage';

function JoinFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get('code') ?? '').toUpperCase().slice(0, 6);

  const [joinCode, setJoinCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ tripId: string; memberId: string }>(
        '/api/join',
        {
          method: 'POST',
          body: JSON.stringify({
            joinCode: joinCode.trim().toUpperCase(),
            name,
          }),
        },
      );
      saveTripSession(data.tripId, data.memberId);
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not join trip. Please check the code.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-600" />
          Join a TripSplit trip
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="invite-code"
            label="Trip code"
            value={joinCode}
            maxLength={6}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="6-character code"
            className="uppercase tracking-widest font-mono"
            required
          />
          <Input
            id="invite-name"
            label="Your display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Riya"
            required
          />
          {error && (
            <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}
          <Button type="submit" loading={loading} className="w-full">
            Join trip
          </Button>
          <div className="text-center">
            <Link href="/" className="text-xs text-indigo-600 hover:underline">
              Back to home
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export default function JoinPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-8 gap-6">
      <Link href="/" className="flex items-center gap-2 text-slate-900">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <Compass className="h-5 w-5" />
        </div>
        <span className="text-lg font-bold">TripSplit</span>
      </Link>
      <Suspense fallback={<Skeleton className="h-72 w-full max-w-md" />}>
        <JoinFormInner />
      </Suspense>
    </div>
  );
}
