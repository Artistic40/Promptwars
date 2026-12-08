'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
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
        err instanceof Error ? err.message : 'Could not join trip. Verify the code and try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Join trip</CardTitle>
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
            className="font-mono uppercase tracking-widest"
            required
          />
          <Input
            id="invite-name"
            label="Your display name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="Riya"
            required
          />
          {error && (
            <p className="rounded-[6px] border border-[var(--color-negative)] bg-[#F7E9E6] px-3 py-2 text-[12px] text-[var(--color-negative)]">
              {error}
            </p>
          )}
          <Button type="submit" loading={loading} className="w-full">
            Join trip
          </Button>
          <div className="pt-1">
            <Link
              href="/"
              className="text-[12px] text-[var(--color-primary)] hover:underline"
            >
              Return to home
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export default function JoinPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-paper)] px-4 py-8">
      <div className="mx-auto max-w-md space-y-6">
        <Link href="/" className="inline-block font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          TripSplit
        </Link>
        <Suspense fallback={<Skeleton className="h-72 w-full max-w-md" />}>
          <JoinFormInner />
        </Suspense>
      </div>
    </div>
  );
}
