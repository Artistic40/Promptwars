'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import {
  BottomSheet,
  Button,
  ConfirmSheet,
  DayHeader,
  Input,
  LegPill,
  OverflowMenu,
  TRAVEL_MODES,
  Textarea,
} from '@/components/ui';
import { ApiError, apiFetch, type SummaryPayload } from '@/lib/client/api';
import { formatDateShort, formatDuration } from '@/lib/client/format';
import type { StopRow, TravelMode, TripRow } from '@/lib/api/types';

function getStopIsoDate(stop: StopRow, fallbackDate: string): string {
  const ts = stop.arrive_at ?? stop.depart_at;
  if (ts && ts.length >= 10) {
    return ts.slice(0, 10);
  }
  return fallbackDate;
}

function dayNumber(startIso: string, dateIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [dy, dm, dd] = dateIso.split('-').map(Number);
  const diff = Math.floor(
    (Date.UTC(dy, dm - 1, dd) - Date.UTC(sy, sm - 1, sd)) / 86_400_000,
  );
  return Math.max(1, diff + 1);
}

function legMinutes(cur: StopRow, nxt: StopRow): number | null {
  if (!cur.depart_at || !nxt.arrive_at) return null;
  const mins = Math.floor(
    (new Date(nxt.arrive_at).getTime() - new Date(cur.depart_at).getTime()) /
      60_000,
  );
  return mins > 0 ? mins : null;
}

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatStopTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function RouteTab({
  trip,
  stops,
  summary,
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  stops: StopRow[];
  summary: SummaryPayload | undefined;
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isClosed = trip.status === 'closed';
  const [modePickerStop, setModePickerStop] = useState<StopRow | null>(null);
  const [busyStopId, setBusyStopId] = useState<string | null>(null);

  const [addAfterStop, setAddAfterStop] = useState<StopRow | null>(null);
  const [newName, setNewName] = useState('');
  const [newStayDays, setNewStayDays] = useState('');
  const [newStayHours, setNewStayHours] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [addLoading, setAddLoading] = useState(false);

  const [editingStop, setEditingStop] = useState<StopRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editArrive, setEditArrive] = useState('');
  const [editDepart, setEditDepart] = useState('');
  const [editStayDays, setEditStayDays] = useState('');
  const [editStayHours, setEditStayHours] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);

  const [modeHint, setModeHint] = useState<{ stopId: string; text: string } | null>(null);

  const [deletingStop, setDeletingStop] = useState<StopRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const groupedStops = useMemo(() => {
    const groups: Array<{
      date: string;
      dayNum: number;
      items: Array<{ stop: StopRow; index: number }>;
    }> = [];
    let currentDate = trip.start_date;

    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      const d = getStopIsoDate(stop, currentDate);
      currentDate = d;
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.date === d) {
        lastGroup.items.push({ stop, index: i });
      } else {
        groups.push({
          date: d,
          dayNum: dayNumber(trip.start_date, d),
          items: [{ stop, index: i }],
        });
      }
    }
    return groups;
  }, [stops, trip.start_date]);

  async function handleModeChange(stop: StopRow, mode: TravelMode) {
    setModePickerStop(null);
    setBusyStopId(stop.id);
    try {
      await apiFetch(
        `/api/stops/${stop.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ version: stop.version, mode_to_next: mode }),
        },
        memberId,
      );
      if (modeHint?.stopId === stop.id) {
        setModeHint(null);
      }
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await onRefresh();
      }
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not update travel mode. Reload and try again.',
      );
    } finally {
      setBusyStopId(null);
    }
  }

  async function handleMove(stop: StopRow, newPosition: number) {
    setBusyStopId(stop.id);
    try {
      await apiFetch(
        `/api/trips/${trip.id}/stops/reorder`,
        {
          method: 'POST',
          body: JSON.stringify({ stopId: stop.id, newPosition }),
        },
        memberId,
      );
      await onRefresh();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not reorder stop. Try again.',
      );
    } finally {
      setBusyStopId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingStop) return;
    setDeleteLoading(true);
    try {
      const idx = stops.findIndex((s) => s.id === deletingStop.id);
      const prev = idx > 0 ? stops[idx - 1] : null;
      const next = idx >= 0 && idx < stops.length - 1 ? stops[idx + 1] : null;
      await apiFetch(`/api/stops/${deletingStop.id}`, { method: 'DELETE' }, memberId);
      setDeletingStop(null);
      await onRefresh();
      if (prev && next) {
        setModeHint({
          stopId: prev.id,
          text: `Check the travel mode for ${prev.name} → ${next.name}`,
        });
      }
      showToast('success', `Removed ${deletingStop.name} from route.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete stop.',
      );
    } finally {
      setDeleteLoading(false);
    }
  }

  function parseDaysHoursToMinutes(daysStr: string, hoursStr: string): number | null {
    const d = daysStr.trim() === '' ? 0 : Number.parseInt(daysStr, 10);
    const h = hoursStr.trim() === '' ? 0 : Number.parseInt(hoursStr, 10);
    if (daysStr.trim() === '' && hoursStr.trim() === '') return null;
    const safeD = Number.isFinite(d) && d >= 0 ? d : 0;
    const safeH = Number.isFinite(h) && h >= 0 ? h : 0;
    return safeD * 1440 + safeH * 60;
  }

  async function handleAddStop(e: FormEvent) {
    e.preventDefault();
    if (!addAfterStop) return;
    setAddLoading(true);
    try {
      await apiFetch(
        `/api/trips/${trip.id}/stops`,
        {
          method: 'POST',
          body: JSON.stringify({
            afterStopId: addAfterStop.id,
            name: newName,
            stay_minutes: parseDaysHoursToMinutes(newStayDays, newStayHours),
            notes: newNotes.trim() || null,
          }),
        },
        memberId,
      );
      const fromName = addAfterStop.name;
      const toName = newName.trim();
      const parentStopId = addAfterStop.id;
      setAddAfterStop(null);
      setNewName('');
      setNewStayDays('');
      setNewStayHours('');
      setNewNotes('');
      await onRefresh();
      setModeHint({
        stopId: parentStopId,
        text: `Check the travel mode for ${fromName} → ${toName}`,
      });
      showToast('success', 'Stop added.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not add stop. Check the name and try again.',
      );
    } finally {
      setAddLoading(false);
    }
  }

  function openEditSheet(stop: StopRow) {
    setEditingStop(stop);
    setEditError(null);
    setEditName(stop.name);
    setEditArrive(toLocalDateTimeInput(stop.arrive_at));
    setEditDepart(toLocalDateTimeInput(stop.depart_at));
    if (stop.stay_minutes !== null && stop.stay_minutes >= 0) {
      setEditStayDays(String(Math.floor(stop.stay_minutes / 1440)));
      setEditStayHours(String(Math.floor((stop.stay_minutes % 1440) / 60)));
    } else {
      setEditStayDays('');
      setEditStayHours('');
    }
    setEditNotes(stop.notes ?? '');
  }

  async function handleEditStop(e: FormEvent) {
    e.preventDefault();
    if (!editingStop) return;
    setEditError(null);
    setEditLoading(true);
    try {
      const latestStop = stops.find((s) => s.id === editingStop.id) ?? editingStop;
      await apiFetch(
        `/api/stops/${editingStop.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            version: editingStop.version,
            name: editName,
            arrive_at: editArrive ? new Date(editArrive).toISOString() : null,
            depart_at: editDepart ? new Date(editDepart).toISOString() : null,
            stay_minutes: parseDaysHoursToMinutes(editStayDays, editStayHours),
            notes: editNotes.trim() || null,
          }),
        },
        memberId,
      );
      setEditingStop(null);
      await onRefresh();
      showToast('success', 'Stop updated.');
      void latestStop;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await onRefresh();
        setEditError('Someone else changed this. Your changes are still here.');
        return;
      }
      setEditError(err instanceof Error ? err.message : 'Could not update stop.');
    } finally {
      setEditLoading(false);
    }
  }

  if (stops.length === 0) {
    return (
      <div className="py-10 flex items-center gap-3 px-5 rounded-[var(--radius-card)] border border-dashed border-[var(--ink)]/35 bg-[var(--surface)]">
        <span className="h-6 w-6 rounded-full border border-dashed border-[var(--muted)] shrink-0" />
        <span className="text-[16px] text-[var(--muted)]">Add your first stop</span>
      </div>
    );
  }

  const travelHours = summary?.travelHours ?? 0;
  const tripDays = summary?.tripDays ?? 1;

  return (
    <div className="space-y-4">
      {/* Sticky summary line on plain --surface */}
      <div className="sticky top-[80px] sm:top-[132px] z-20 rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 flex items-center justify-between">
        <p className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
          {stops.length} stops · {travelHours}h travel · {tripDays}{' '}
          {tripDays === 1 ? 'day' : 'days'}
        </p>
      </div>

      <div className="space-y-4">
        {groupedStops.map((group) => (
          <div key={group.date} className="space-y-2">
            <DayHeader
              label={`Day ${group.dayNum} · ${formatDateShort(group.date)}`}
            />

            <div className="space-y-0">
              {group.items.map(({ stop, index }) => {
                const isFirst = index === 0;
                const isLast = index === stops.length - 1;
                const nextStop = !isLast ? stops[index + 1] : null;
                const stayLabel = formatDuration(stop.stay_minutes);
                const arriveLabel = formatStopTime(stop.arrive_at);
                const departLabel = formatStopTime(stop.depart_at);
                const durationMins = nextStop ? legMinutes(stop, nextStop) : null;
                const isBusy = busyStopId === stop.id;

                const menuItems = [
                  {
                    label: 'Edit',
                    onClick: () => openEditSheet(stop),
                  },
                  ...(!isLast
                    ? [
                        {
                          label: 'Add stop after',
                          onClick: () => setAddAfterStop(stop),
                        },
                      ]
                    : []),
                  ...(!isFirst && !isLast
                    ? [
                        {
                          label: 'Move up',
                          disabled: index <= 1 || isBusy,
                          onClick: () => handleMove(stop, index - 1),
                        },
                        {
                          label: 'Move down',
                          disabled: index >= stops.length - 2 || isBusy,
                          onClick: () => handleMove(stop, index + 1),
                        },
                        {
                          label: 'Delete',
                          destructive: true,
                          onClick: () => setDeletingStop(stop),
                        },
                      ]
                    : []),
                ];

                return (
                  <div key={stop.id} className="relative pl-11">
                    {!isLast && (
                      <div
                        className="absolute left-[17px] top-7 bottom-0 w-px bg-[var(--border)]"
                        aria-hidden="true"
                      />
                    )}
                    {!isFirst && (
                      <div
                        className="absolute left-[17px] top-0 h-5 w-px bg-[var(--border)]"
                        aria-hidden="true"
                      />
                    )}

                    {/* Stop node */}
                    <div
                      className={`absolute flex items-center justify-center rounded-[var(--radius-pill)] tabular-amount font-bold text-[14px] ${
                        isLast
                          ? 'left-[1px] top-3 h-8 w-8 bg-[var(--accent)] text-[var(--accent-ink)] border border-[var(--accent)]'
                          : 'left-[3px] top-3.5 h-7 w-7 bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)]'
                      }`}
                      aria-hidden="true"
                    >
                      {index + 1}
                    </div>

                    {/* Stop card */}
                    <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-[20px] font-bold leading-snug text-[var(--ink)] truncate">
                          {stop.name}
                        </h3>
                        {stop.notes && (
                          <p className="text-[16px] text-[var(--muted)] truncate">
                            {stop.notes}
                          </p>
                        )}
                        {(arriveLabel || departLabel || stayLabel) && (
                          <p className="tabular-amount text-[14px] font-medium text-[var(--muted)]">
                            {arriveLabel ? `Arr ${arriveLabel}` : ''}
                            {arriveLabel && departLabel ? ' · ' : ''}
                            {departLabel ? `Dep ${departLabel}` : ''}
                            {(arriveLabel || departLabel) && stayLabel ? ' · ' : ''}
                            {stayLabel ? `Stay ${stayLabel}` : ''}
                          </p>
                        )}
                      </div>

                      {!isClosed && (
                        <OverflowMenu
                          items={menuItems}
                          label={`Actions for ${stop.name}`}
                        />
                      )}
                    </div>

                    {/* Leg pill + "+" node */}
                    {!isLast && (
                      <div className="py-2.5 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <LegPill
                            mode={stop.mode_to_next}
                            durationMinutes={durationMins}
                            disabled={isClosed || isBusy}
                            onClick={() => setModePickerStop(stop)}
                          />
                          {!isClosed && (
                            <button
                              type="button"
                              onClick={() => setAddAfterStop(stop)}
                              aria-label={`Add stop after ${stop.name}`}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                            >
                              <Plus className="h-4 w-4" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                        {modeHint?.stopId === stop.id && (
                          <p className="text-[13px] font-medium text-[var(--muted)] pl-1">
                            {modeHint.text}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Mode picker bottom sheet */}
      <BottomSheet
        open={Boolean(modePickerStop)}
        onClose={() => setModePickerStop(null)}
        title={`Travel mode from ${modePickerStop?.name ?? ''}`}
        maxWidthClass="max-w-md"
      >
        <div className="grid grid-cols-2 gap-2">
          {TRAVEL_MODES.map((opt) => {
            const Icon = opt.icon;
            const active = modePickerStop?.mode_to_next === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  modePickerStop && handleModeChange(modePickerStop, opt.value)
                }
                className={`min-h-[44px] flex items-center gap-2 rounded-[var(--radius-pill)] border px-4 text-[14px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {opt.label}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Add stop sheet */}
      <BottomSheet
        open={Boolean(addAfterStop)}
        onClose={() => setAddAfterStop(null)}
        title={`Add stop after ${addAfterStop?.name ?? ''}`}
      >
        <form onSubmit={handleAddStop} className="space-y-4">
          <Input
            id="new-stop-name"
            label="Stop name"
            placeholder="Ajmer"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              id="new-stop-days"
              label="Stay days (optional)"
              type="number"
              min={0}
              placeholder="0"
              value={newStayDays}
              onChange={(e) => setNewStayDays(e.target.value)}
            />
            <Input
              id="new-stop-hours"
              label="Stay hours (optional)"
              type="number"
              min={0}
              max={23}
              placeholder="3"
              value={newStayHours}
              onChange={(e) => setNewStayHours(e.target.value)}
            />
          </div>
          <Textarea
            id="new-stop-notes"
            label="Notes (optional)"
            placeholder="Quick stopover or booking details"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddAfterStop(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={addLoading}>
              Add stop
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Edit stop sheet */}
      <BottomSheet
        open={Boolean(editingStop)}
        onClose={() => setEditingStop(null)}
        title={`Edit ${editingStop?.name ?? 'stop'}`}
      >
        <form onSubmit={handleEditStop} className="space-y-4">
          <Input
            id="edit-stop-name"
            label="Stop name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="edit-stop-arrive"
              type="datetime-local"
              label="Planned arrival (optional)"
              value={editArrive}
              onChange={(e) => setEditArrive(e.target.value)}
            />
            <Input
              id="edit-stop-depart"
              type="datetime-local"
              label="Planned departure (optional)"
              value={editDepart}
              onChange={(e) => setEditDepart(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              id="edit-stop-days"
              label="Stay days (optional)"
              type="number"
              min={0}
              value={editStayDays}
              onChange={(e) => setEditStayDays(e.target.value)}
            />
            <Input
              id="edit-stop-hours"
              label="Stay hours (optional)"
              type="number"
              min={0}
              max={23}
              value={editStayHours}
              onChange={(e) => setEditStayHours(e.target.value)}
            />
          </div>
          {(() => {
            const warnings: string[] = [];
            if (editArrive && editDepart && editDepart < editArrive) {
              warnings.push('Departure is earlier than arrival on this stop.');
            }
            if (editingStop && editArrive) {
              const idx = stops.findIndex((s) => s.id === editingStop.id);
              const prevStop = idx > 0 ? stops[idx - 1] : null;
              if (
                prevStop?.depart_at &&
                new Date(editArrive).getTime() < new Date(prevStop.depart_at).getTime()
              ) {
                warnings.push(`Arrival is earlier than departure from ${prevStop.name}.`);
              }
            }
            if (warnings.length === 0) return null;
            return (
              <div className="rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink)] space-y-1">
                {warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            );
          })()}
          {editError && (
            <p className="rounded-[var(--radius-inner)] border border-[var(--negative)] bg-[var(--negative-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--negative)]">
              {editError}
            </p>
          )}
          <Textarea
            id="edit-stop-notes"
            label="Notes (optional)"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditingStop(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editLoading}>
              Save changes
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Delete stop confirm sheet */}
      <ConfirmSheet
        open={Boolean(deletingStop)}
        onClose={() => setDeletingStop(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${deletingStop?.name ?? 'stop'}?`}
        message="This stop will be removed from the route and remaining stops will renumber."
        confirmLabel="Delete stop"
        loading={deleteLoading}
      />
    </div>
  );
}
