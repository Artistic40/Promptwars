'use client';

import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Modal,
} from '@/components/ui';
import { apiFetch } from '@/lib/client/api';
import { formatDateShort } from '@/lib/client/format';
import type { MemberRow, TripRow } from '@/lib/api/types';

export function PeopleTab({
  trip,
  currentMember,
  members,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isAdmin = currentMember.role === 'admin';
  const isClosed = trip.status === 'closed';
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editingMember, setEditingMember] = useState<MemberRow | null>(null);
  const [joinedOn, setJoinedOn] = useState('');
  const [leftOn, setLeftOn] = useState('');
  const [saving, setSaving] = useState(false);

  function copyCode() {
    navigator.clipboard?.writeText(trip.join_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  function copyLink() {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    navigator.clipboard?.writeText(`${origin}/join?code=${trip.join_code}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function openEditDates(member: MemberRow) {
    setEditingMember(member);
    setJoinedOn(member.joined_on);
    setLeftOn(member.left_on ?? '');
  }

  async function handleSaveDates(e: FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/members/${editingMember.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            joined_on: joinedOn,
            left_on: leftOn ? leftOn : null,
          }),
        },
        memberId,
      );
      setEditingMember(null);
      await onRefresh();
      showToast('success', 'Member dates updated.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update member dates.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Invite block */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[12px] uppercase tracking-wider text-[var(--text-muted)]">
              Trip Invite Code
            </p>
            <p className="font-money text-[20px] font-semibold tracking-widest text-[var(--text-ink)]">
              {trip.join_code}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={copyCode}>
              {copiedCode ? 'Copied code' : 'Copy code'}
            </Button>
            <Button size="sm" onClick={copyLink}>
              {copiedLink ? 'Copied link' : 'Copy invite link'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Member roster */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
            Members
          </h2>
          <span className="font-money text-[12px] text-[var(--text-muted)]">
            {members.length} total
          </span>
        </div>

        <Card>
          <div className="divide-y divide-[var(--border-rule)]">
            {members.map((member) => (
              <div
                key={member.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[16px] font-medium text-[var(--text-ink)]">
                      {member.name}
                    </span>
                    <Badge
                      variant={member.role === 'admin' ? 'primary' : 'neutral'}
                    >
                      {member.role === 'admin' ? 'Admin' : 'Member'}
                    </Badge>
                    {member.id === currentMember.id && (
                      <Badge variant="success">You</Badge>
                    )}
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Joined {formatDateShort(member.joined_on)}
                    {member.left_on
                      ? ` · Left ${formatDateShort(member.left_on)}`
                      : ''}
                  </p>
                </div>

                {isAdmin && !isClosed && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditDates(member)}
                  >
                    Edit dates
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Admin edit member dates modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Edit dates for ${editingMember?.name ?? ''}`}
      >
        <form onSubmit={handleSaveDates} className="space-y-4">
          <Input
            id="member-joined"
            type="date"
            label="Joined on"
            value={joinedOn}
            onChange={(e) => setJoinedOn(e.target.value)}
            required
          />
          <Input
            id="member-left"
            type="date"
            label="Left on (optional)"
            value={leftOn}
            min={joinedOn}
            onChange={(e) => setLeftOn(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditingMember(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save dates
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
