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
  Textarea,
} from '@/components/ui';
import { formatMinor } from '@/lib/money';
import { getCurrencySymbol } from '@/lib/client/format';
import { sanitizeAmountInput } from '@/lib/client/expense-ux';
import { apiFetch, type SummaryPayload } from '@/lib/client/api';
import { formatDateRange, formatDateShort } from '@/lib/client/format';
import { formatMemberJourney } from '@/lib/client/journey';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import type { ExpenseRow, MemberRow, StopRow, TripRow } from '@/lib/api/types';

export function PeopleTab({
  trip,
  currentMember,
  members,
  stops,
  expenses,
  hasExpenses,
  summary,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  stops: StopRow[];
  expenses: ExpenseRow[];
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

  const [editTripOpen, setEditTripOpen] = useState(false);
  const [tripName, setTripName] = useState(trip.name);
  const [tripStart, setTripStart] = useState(trip.start_date);
  const [tripEnd, setTripEnd] = useState(trip.end_date);
  const [tripCurrency, setTripCurrency] = useState(trip.currency);
  const [tripLargeLimit, setTripLargeLimit] = useState('');
  const [tripPinnedNote, setTripPinnedNote] = useState('');
  const [tripSaving, setTripSaving] = useState(false);

  const [editingMember, setEditingMember] = useState<MemberRow | null>(null);
  const [joinedOn, setJoinedOn] = useState('');
  const [leftOn, setLeftOn] = useState('');
  const [boardStopId, setBoardStopId] = useState('');
  const [alightStopId, setAlightStopId] = useState('');
  const [saving, setSaving] = useState(false);

  const orderedStops = [...stops].sort((a, b) => a.position - b.position);

  const [leavingMember, setLeavingMember] = useState<MemberRow | null>(null);
  const [leaveDate, setLeaveDate] = useState(trip.end_date);
  const [leavingSaving, setLeavingSaving] = useState(false);

  const [renamingOpen, setRenamingOpen] = useState(false);
  const [displayName, setDisplayName] = useState(currentMember.name);
  const [renameSaving, setRenameSaving] = useState(false);

  const [guestOpen, setGuestOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestCoveredBy, setGuestCoveredBy] = useState(currentMember.id);
  const [guestJoinedOn, setGuestJoinedOn] = useState(trip.start_date);
  const [guestSaving, setGuestSaving] = useState(false);

  const realMembers = members.filter((m) => !m.is_guest);
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));

  async function handleAddGuest(e: FormEvent) {
    e.preventDefault();
    setGuestSaving(true);
    try {
      await apiFetch(
        `/api/trips/${trip.id}/guests`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: guestName.trim(),
            covered_by: guestCoveredBy,
            joined_on: guestJoinedOn,
          }),
        },
        memberId,
      );
      setGuestOpen(false);
      setGuestName('');
      await onRefresh();
      showToast('success', 'Guest added.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not add guest.',
      );
    } finally {
      setGuestSaving(false);
    }
  }

  function countOutsideWindow(mId: string, nextJoined: string, nextLeft: string | null): number {
    return expenses.filter((exp) => {
      const inExpense =
        exp.paid_by === mId ||
        (exp.expense_shares ?? []).some((s) => s.member_id === mId);
      if (!inExpense) return false;
      if (exp.expense_date < nextJoined) return true;
      if (nextLeft && exp.expense_date > nextLeft) return true;
      return false;
    }).length;
  }

  function getInviteOrigin(): string {
    const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (configured) return configured.replace(/\/+$/, '');
    return typeof window !== 'undefined' ? window.location.origin : '';
  }

  async function shareInvite() {
    const origin = getInviteOrigin();
    const url = `${origin}/join?code=${trip.join_code}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${trip.name} on TripSplit`,
          text: `Join ${trip.name} with code ${trip.join_code}`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    copyLink();
  }

  async function handleMakeAdmin(member: MemberRow) {
    try {
      await apiFetch(
        `/api/members/${member.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: 'admin' }),
        },
        memberId,
      );
      await onRefresh();
      showToast('success', `${member.name} is now an admin.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update role.',
      );
    }
  }

  async function handleSaveDisplayName(e: FormEvent) {
    e.preventDefault();
    setRenameSaving(true);
    try {
      await apiFetch(
        `/api/members/${currentMember.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ name: displayName }),
        },
        memberId,
      );
      setRenamingOpen(false);
      await onRefresh();
      showToast('success', 'Display name updated.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update display name.',
      );
    } finally {
      setRenameSaving(false);
    }
  }

  function copyCode() {
    navigator.clipboard?.writeText(trip.join_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  function copyLink() {
    const origin = getInviteOrigin();
    navigator.clipboard?.writeText(`${origin}/join?code=${trip.join_code}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function openEditTrip() {
    setTripName(trip.name);
    setTripStart(trip.start_date);
    setTripEnd(trip.end_date);
    setTripCurrency(trip.currency);
    setTripLargeLimit(
      trip.large_expense_minor
        ? formatMinor(Number(trip.large_expense_minor), trip.currency)
        : '',
    );
    setTripPinnedNote(trip.pinned_note ?? '');
    setEditTripOpen(true);
  }

  function applyGroundRulesTemplate() {
    const cur = hasExpenses ? trip.currency : tripCurrency;
    const sym = getCurrencySymbol(cur);
    const cleanedLimit = sanitizeAmountInput(tripLargeLimit);
    const limitDisplay = cleanedLimit
      ? `${sym}${Number(cleanedLimit).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US')}`
      : `${sym}1,000`;
    const text = `Ground rules: log every expense the same day, cash too. Ask the group before spending over ${limitDisplay}. Drinks and personal items are paid separately. Settle within 2 days of the trip.`;
    setTripPinnedNote(text.slice(0, 300));
  }

  async function handleSaveTrip(e: FormEvent) {
    e.preventDefault();
    setTripSaving(true);
    try {
      const cleanedLimit = sanitizeAmountInput(tripLargeLimit);
      await apiFetch(
        `/api/trips/${trip.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: tripName,
            start_date: tripStart,
            end_date: tripEnd,
            large_expense_limit: cleanedLimit || null,
            pinned_note: tripPinnedNote.trim() || null,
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
    if (orderedStops.length > 0) {
      setBoardStopId(member.board_stop_id ?? orderedStops[0].id);
      setAlightStopId(
        member.alight_stop_id ?? orderedStops[orderedStops.length - 1].id,
      );
    } else {
      setBoardStopId('');
      setAlightStopId('');
    }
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
      const body: Record<string, unknown> = {
        joined_on: joinedOn,
        left_on: leftOn ? leftOn : null,
      };
      if (orderedStops.length > 0) {
        body.board_stop_id = boardStopId || orderedStops[0].id;
        body.alight_stop_id =
          alightStopId || orderedStops[orderedStops.length - 1].id;
      }
      await apiFetch(
        `/api/members/${editingMember.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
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
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <h2 className="text-[20px] font-bold text-[var(--ink)]">
          People ({members.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && !isClosed && (
            <Button variant="secondary" size="sm" onClick={openEditTrip}>
              Edit trip
            </Button>
          )}
          {!isClosed && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setGuestName('');
                setGuestCoveredBy(currentMember.id);
                setGuestJoinedOn(trip.start_date);
                setGuestOpen(true);
              }}
            >
              Add someone without the app
            </Button>
          )}
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Invite
          </Button>
        </div>
      </div>

      {/* Members list */}
      <Card className="overflow-hidden">
        <div className="divide-y divide-[var(--border)]">
          {members.map((member) => {
            const netMinor = summary?.balances[member.id]?.netMinor ?? 0;
            const stayWindow = formatDateRange(
              member.joined_on,
              member.left_on ?? trip.end_date,
            );
            const journeyLabel = formatMemberJourney(member, orderedStops);
            const isOwed = netMinor > 0;

            return (
              <div
                key={member.id}
                className={`px-4 py-3 flex items-center justify-between gap-2 ${
                  isOwed ? 'bg-[var(--green)]' : 'bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={member.name} seed={member.id} size="sm" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[16px] font-bold text-[var(--ink)] truncate">
                        {member.name}
                      </span>
                      {member.role === 'admin' && !member.is_guest && (
                        <Badge variant="accent">Admin</Badge>
                      )}
                      {member.is_guest && (
                        <Badge variant="neutral">
                          Guest · covered by {memberNameById.get(member.covered_by ?? '') ?? 'member'}
                        </Badge>
                      )}
                      {member.id === currentMember.id && (
                        <Badge variant="neutral">You</Badge>
                      )}
                    </div>
                    {isAdmin && !isClosed ? (
                      <button
                        type="button"
                        onClick={() => openEditDates(member)}
                        className="min-h-[44px] inline-flex items-center tabular-amount text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer rounded-[var(--radius-pill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                      >
                        {stayWindow}
                        {member.left_on ? ` · Left ${formatDateShort(member.left_on)}` : ''}
                      </button>
                    ) : (
                      <p className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
                        {stayWindow}
                        {member.left_on ? ` · Left ${formatDateShort(member.left_on)}` : ''}
                      </p>
                    )}
                    {journeyLabel && (
                      <p className="text-[13px] font-medium text-[var(--muted)]">
                        {journeyLabel}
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
                    className="text-[16px]"
                  />
                  {!isClosed && (isAdmin || member.id === currentMember.id) && (
                    <OverflowMenu
                      label={`Actions for ${member.name}`}
                      items={[
                        ...(member.id === currentMember.id
                          ? [
                              {
                                label: 'Edit my name',
                                onClick: () => {
                                  setDisplayName(currentMember.name);
                                  setRenamingOpen(true);
                                },
                              },
                            ]
                          : []),
                        ...(isAdmin
                          ? [
                              {
                                label: 'Edit dates',
                                onClick: () => openEditDates(member),
                              },
                              ...(member.role !== 'admin' && !member.is_guest
                                ? [
                                    {
                                      label: 'Make admin',
                                      onClick: () => handleMakeAdmin(member),
                                    },
                                  ]
                                : []),
                              {
                                label: 'Mark as left',
                                disabled: member.role === 'admin',
                                onClick: () => openMarkLeft(member),
                              },
                            ]
                          : []),
                      ]}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Appearance */}
      <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[16px] font-bold text-[var(--ink)]">Appearance</p>
          <p className="text-[14px] text-[var(--muted)]">Choose light, dark, or system theme</p>
        </div>
        <ThemeSwitcher />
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
          <Input
            id="edit-trip-large-limit"
            label={`Large-expense limit (${trip.currency}, optional)`}
            placeholder="1000"
            inputMode="decimal"
            className="tabular-amount text-right"
            value={tripLargeLimit}
            onChange={(e) => setTripLargeLimit(e.target.value)}
          />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-trip-pinned-note"
                className="block text-[14px] font-medium text-[var(--muted)]"
              >
                Pinned note (optional)
              </label>
              <button
                type="button"
                onClick={applyGroundRulesTemplate}
                className="text-[13px] font-medium text-[var(--ink)] underline cursor-pointer"
              >
                Use ground rules template
              </button>
            </div>
            <Textarea
              id="edit-trip-pinned-note"
              maxLength={300}
              placeholder="Trip ground rules or shared reminders"
              value={tripPinnedNote}
              onChange={(e) => setTripPinnedNote(e.target.value)}
            />
            <p className="text-[12px] text-[var(--muted)] text-right tabular-amount">
              {tripPinnedNote.length}/300
            </p>
          </div>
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
          <div className="rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--blue)] p-4 space-y-1">
            <p className="text-[14px] font-medium text-[var(--muted)]">Join code</p>
            <p className="tabular-amount text-[28px] font-bold tracking-widest text-[var(--ink)]">
              {trip.join_code}
            </p>
          </div>
          <div className="space-y-2">
            <Button onClick={shareInvite} className="w-full">
              {copiedLink ? 'Link copied' : 'Share invite'}
            </Button>
            <Button variant="secondary" onClick={copyLink} className="w-full">
              {copiedLink ? 'Link copied' : 'Copy link'}
            </Button>
            <button
              type="button"
              onClick={copyCode}
              className="w-full min-h-[44px] text-center text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer rounded-[var(--radius-pill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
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
          {orderedStops.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                id="member-board-stop"
                label="Boarded at"
                value={boardStopId}
                onChange={(e) => setBoardStopId(e.target.value)}
              >
                {orderedStops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select
                id="member-alight-stop"
                label="Got off at"
                value={alightStopId}
                onChange={(e) => setAlightStopId(e.target.value)}
              >
                {orderedStops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {editingMember &&
            (() => {
              const count = countOutsideWindow(
                editingMember.id,
                joinedOn,
                leftOn ? leftOn : null,
              );
              if (count === 0) return null;
              return (
                <p className="rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink)]">
                  {count} existing {count === 1 ? 'expense includes' : 'expenses include'}{' '}
                  {editingMember.name} outside these dates. They will not change; edit them if needed.
                </p>
              );
            })()}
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
          {leavingMember &&
            (() => {
              const count = countOutsideWindow(
                leavingMember.id,
                leavingMember.joined_on,
                leaveDate || null,
              );
              if (count === 0) return null;
              return (
                <p className="rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink)]">
                  {count} existing {count === 1 ? 'expense includes' : 'expenses include'}{' '}
                  {leavingMember.name} outside these dates. They will not change; edit them if needed.
                </p>
              );
            })()}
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

      {/* Self display name sheet */}
      <BottomSheet
        open={renamingOpen}
        onClose={() => setRenamingOpen(false)}
        title="Edit display name"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveDisplayName} className="space-y-4">
          <Input
            id="self-display-name"
            label="Display name"
            value={displayName}
            maxLength={40}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRenamingOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={renameSaving}>
              Save name
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Add guest without the app sheet */}
      <BottomSheet
        open={guestOpen}
        onClose={() => setGuestOpen(false)}
        title="Add someone without the app"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddGuest} className="space-y-4">
          <Input
            id="guest-name"
            label="Guest name"
            placeholder="Aarav"
            maxLength={40}
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            required
          />
          <Select
            id="guest-covered-by"
            label="Covered by"
            value={guestCoveredBy}
            onChange={(e) => setGuestCoveredBy(e.target.value)}
          >
            {realMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
          <Input
            id="guest-joined-on"
            type="date"
            label="Joined on"
            value={guestJoinedOn}
            min={trip.start_date}
            max={trip.end_date}
            onChange={(e) => setGuestJoinedOn(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setGuestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={guestSaving}>
              Add guest
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
