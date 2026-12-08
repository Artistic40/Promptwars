'use client';

import { useState, type FormEvent } from 'react';
import { Check, Copy, Link2, Pencil, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
    <div className="space-y-5">
      {/* Invite section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-indigo-600" />
            Invite friends to this trip
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">Join code</p>
            <p className="font-mono text-xl font-bold tracking-widest text-slate-900">
              {trip.join_code}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={copyCode}>
              {copiedCode ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy code
                </>
              )}
            </Button>
            <Button size="sm" onClick={copyLink}>
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Link copied
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" /> Copy invite link
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Member list */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-600" />
          Members ({members.length})
        </h2>
        <div className="space-y-2">
          {members.map((member) => (
            <Card key={member.id}>
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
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
                  <p className="text-xs text-slate-500">
                    Joined {formatDateShort(member.joined_on)}
                    {member.left_on
                      ? ` · Left ${formatDateShort(member.left_on)}`
                      : ''}
                  </p>
                </div>

                {isAdmin && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditDates(member)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit dates
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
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
            label="Left on (optional — leave blank if still on trip)"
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
