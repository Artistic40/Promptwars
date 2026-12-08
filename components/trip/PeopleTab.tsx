'use client';

import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import {
  AmountText,
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  Input,
  OverflowMenu,
  Select,
} from '@/components/ui';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import { formatDateRange, formatDateShort } from '@/lib/client/format';
import type { MemberRow, TripRow } from '@/lib/api/types';

export function PeopleTab({
  trip,
  currentMember,
  members,
  hasExpenses,
  summary,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  hasExpenses: boolean;
  summary: SummaryPayload | undefined;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isAdmin = currentMember.role === 'admin';
  const isClosed = trip.status === 'closed';

  const [inviteOpen, setInviteOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Edit trip sheet (admin only)
  const [editTripOpen, setEditTripOpen] = useState(false);
  const [tripName, setTripName] = useState(trip.name);
  const [tripStart, setTripStart] = useState(trip.start_date);
  const [tripEnd, setTripEnd] = useState(trip.end_date);
  const [tripCurrency, setTripCurrency] = useState(trip.currency);
  const [tripSaving, setTripSaving] = useState(false);

  const [editingMember, setEditingMember] = useState<MemberRow | null>(null);
  const [joinedOn, setJoinedOn] = useState('');
  const [leftOn, setLeftOn] = useState('');
  const [saving, setSaving] = useState(false);

  // Mark as left sheet
  const [leavingMember, setLeavingMember] = useState<MemberRow | null>(null);
  const [leaveDate, setLeaveDate] = useState(trip.end_date);
  const [leavingSaving, setLeavingSaving] = useState(false);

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

  function openEditTrip() {
    setTripName(trip.name);
    setTripStart(trip.start_date);
    setTripEnd(trip.end_date);
    setTripCurrency(trip.currency);
    setEditTripOpen(true);
  }

  async function handleSaveTrip(e: FormEvent) {
    e.preventDefault();
    setTripSaving(true);
    try {
      await apiFetch(
        `/api/trips/${trip.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: tripName,
            start_date: tripStart,
            end_date: tripEnd,
            ...(hasExpenses ? {} : { currency: tripCurrency }),
          }),
        },
        memberId,
      );
      setEditTripOpen(false);
      await onRefresh();
      showToast('success', 'Trip settings updated.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update trip settings.',
      );
    } finally {
      setTripSaving(false);
    }
  }

  function openEditDates(member: MemberRow) {
    setEditingMember(member);
    setJoinedOn(member.joined_on);
    setLeftOn(member.left_on ?? '');
  }

  function openMarkLeft(member: MemberRow) {
    setLeavingMember(member);
    setLeaveDate(member.left_on ?? trip.end_date);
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

  async function handleConfirmMarkLeft(e: FormEvent) {
    e.preventDefault();
    if (!leavingMember) return;
    setLeavingSaving(true);
    try {
      await apiFetch(
        `/api/members/${leavingMember.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            joined_on: leavingMember.joined_on,
            left_on: leaveDate,
          }),
        },
        memberId,
      );
      setLeavingMember(null);
      await onRefresh();
      showToast('success', `Marked ${leavingMember.name} as left.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update leave date.',
      );
    } finally {
      setLeavingSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
        <h2 className="font-serif text-xl text-[var(--text)]">
          People ({members.length})
        </h2>
        <div className="flex items-center gap-2">
          {isAdmin && !isClosed && (
            <Button variant="secondary" size="sm" onClick={openEditTrip}>
              Edit trip
            </Button>
          )}
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Invite
          </Button>
        </div>
      </div>

      {/* Members list */}
      <Card>
        <div className="divide-y divide-[var(--border)]">
          {members.map((member) => {
            const netMinor = summary?.balances[member.id]?.netMinor ?? 0;
            const stayWindow = formatDateRange(
              member.joined_on,
              member.left_on ?? trip.end_date,
            );

            return (
              <div
                key={member.id}
                className="px-4 py-3 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={member.name} seed={member.id} size="sm" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-[var(--text)] truncate">
                        {member.name}
                      </span>
                      {member.role === 'admin' && (
                        <Badge variant="accent">Admin</Badge>
                      )}
                      {member.id === currentMember.id && (
                        <Badge variant="neutral">You</Badge>
                      )}
                    </div>
                    {isAdmin && !isClosed ? (
                      <button
                        type="button"
                        onClick={() => openEditDates(member)}
                        className="min-h-[44px] inline-flex items-center font-money text-xs text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        {stayWindow}
                        {member.left_on ? ` · Left ${formatDateShort(member.left_on)}` : ''}
                      </button>
                    ) : (
                      <p className="font-money text-xs text-[var(--muted)]">
                        {stayWindow}
                        {member.left_on ? ` · Left ${formatDateShort(member.left_on)}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <AmountText
                    amountMinor={netMinor}
                    currency={trip.currency}
                    signed
                    colored
                    className="text-sm font-bold"
                  />
                  {isAdmin && !isClosed && (
                    <OverflowMenu
                      label={`Actions for ${member.name}`}
                      items={[
                        {
                          label: 'Edit dates',
                          onClick: () => openEditDates(member),
                        },
                        {
                          label: 'Mark as left',
                          disabled: member.role === 'admin',
                          onClick: () => openMarkLeft(member),
                        },
                      ]}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Admin edit trip sheet */}
      <BottomSheet
        open={editTripOpen}
        onClose={() => setEditTripOpen(false)}
        title="Edit trip settings"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTrip} className="space-y-4">
          <Input
            id="edit-trip-name"
            label="Trip name"
            value={tripName}
            onChange={(e) => setTripName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              id="edit-trip-start"
              type="date"
              label="Start date"
              value={tripStart}
              onChange={(e) => setTripStart(e.target.value)}
              required
            />
            <Input
              id="edit-trip-end"
              type="date"
              label="End date"
              value={tripEnd}
              min={tripStart}
              onChange={(e) => setTripEnd(e.target.value)}
              required
            />
          </div>
          <Select
            id="edit-trip-currency"
            label="Currency"
            value={tripCurrency}
            disabled={hasExpenses}
            hint={
              hasExpenses
                ? 'Currency is locked once an expense has been added.'
                : undefined
            }
            onChange={(e) => setTripCurrency(e.target.value)}
          >
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="JPY">JPY (¥)</option>
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditTripOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={tripSaving}>
              Save trip
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Invite bottom sheet */}
      <BottomSheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite to trip"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-1">
            <p className="text-xs text-[var(--muted)]">Join code</p>
            <p className="font-money text-2xl font-bold tracking-widest text-[var(--text)]">
              {trip.join_code}
            </p>
          </div>
          <div className="space-y-2">
            <Button onClick={copyLink} className="w-full">
              {copiedLink ? 'Link copied' : 'Copy link'}
            </Button>
            <button
              type="button"
              onClick={copyCode}
              className="w-full min-h-[44px] text-center text-sm text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
            >
              {copiedCode ? 'Code copied' : 'Copy code'}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Admin edit member dates sheet */}
      <BottomSheet
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Edit dates for ${editingMember?.name ?? ''}`}
        maxWidthClass="max-w-md"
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
      </BottomSheet>

      {/* Admin mark as left sheet */}
      <BottomSheet
        open={Boolean(leavingMember)}
        onClose={() => setLeavingMember(null)}
        title={`Mark ${leavingMember?.name ?? ''} as left`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConfirmMarkLeft} className="space-y-4">
          <Input
            id="member-mark-left"
            type="date"
            label="Last day on trip"
            value={leaveDate}
            min={leavingMember?.joined_on}
            onChange={(e) => setLeaveDate(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLeavingMember(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={leavingSaving}>
              Save leave date
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
