'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
} from '@/components/ui';
import { apiFetch } from '@/lib/client/api';
import { normalizeJoinCode } from '@/lib/client/expense-ux';
import { saveTripSession } from '@/lib/client/storage';

function JoinFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCode = normalizeJoinCode(searchParams.get('code') ?? '');

  const [joinCode, setJoinCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [stops, setStops] = useState<Array<{ id: string; name: string; position: number }>>([]);
  const [boardStopId, setBoardStopId] = useState('');
  const [alightStopId, setAlightStopId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (joinCode.length !== 6) return;
    let cancelled = false;
    apiFetch<{ stops: Array<{ id: string; name: string; position: number }> }>(
      `/api/join?code=${encodeURIComponent(joinCode)}`,
    )
      .then((res) => {
        if (cancelled) return;
        const ordered = [...res.stops].sort((a, b) => a.position - b.position);
        setStops(ordered);
        if (ordered.length > 0) {
          setBoardStopId(ordered[0].id);
          setAlightStopId(ordered[ordered.length - 1].id);
        } else {
          setBoardStopId('');
          setAlightStopId('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStops([]);
          setBoardStopId('');
          setAlightStopId('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [joinCode]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        joinCode: joinCode.trim().toUpperCase(),
        name,
      };
      if (stops.length > 0) {
        payload.board_stop_id = boardStopId || stops[0].id;
        payload.alight_stop_id = alightStopId || stops[stops.length - 1].id;
      }
      const data = await apiFetch<{ tripId: string; memberId: string }>(
        '/api/join',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      saveTripSession(data.tripId, data.memberId);
      router.push(`/trip/${data.tripId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not join trip. Verify the code and try again.',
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
            onChange={(e) => {
              const next = normalizeJoinCode(e.target.value);
              setJoinCode(next);
              if (next.length < 6) {
                setStops([]);
                setBoardStopId('');
                setAlightStopId('');
              }
            }}
            placeholder="6-character code"
            className="tabular-amount uppercase tracking-widest"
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
          {stops.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                id="invite-board-stop"
                label="Boarded at"
                value={boardStopId}
                onChange={(e) => setBoardStopId(e.target.value)}
              >
                {stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select
                id="invite-alight-stop"
                label="Got off at"
                value={alightStopId}
                onChange={(e) => setAlightStopId(e.target.value)}
              >
                {stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {error && (
            <p className="rounded-[var(--radius-inner)] border border-[var(--negative-text)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative-text)]">
              {error}
            </p>
          )}
          <Button type="submit" loading={loading} className="w-full">
            Join trip
          </Button>
          <div className="pt-1">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-[var(--ink)] underline rounded-[var(--radius-pill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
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
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8">
      <div className="mx-auto max-w-md space-y-6">
        <Link
          href="/"
          className="inline-block text-[28px] font-bold text-[var(--ink)] rounded-[var(--radius-pill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
        >
          TripSplit
        </Link>
        <Suspense fallback={<Skeleton className="h-72 w-full max-w-md" />}>
          <JoinFormInner />
        </Suspense>
      </div>
    </div>
  );
}
