'use client';

import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Textarea,
} from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/client/api';
import type { StopRow, TravelMode, TripRow } from '@/lib/api/types';

const MODE_OPTIONS: Array<{ value: TravelMode; label: string }> = [
  { value: 'car', label: 'CAB' },
  { value: 'bus', label: 'BUS' },
  { value: 'train', label: 'TRAIN' },
  { value: 'flight', label: 'FLIGHT' },
  { value: 'bike', label: 'BIKE' },
  { value: 'walk', label: 'WALK' },
];

function formatStay(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function formatDateTimeShort(iso: string | null): string | null {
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
  memberId,
  onRefresh,
  showToast,
}: {
  trip: TripRow;
  stops: StopRow[];
  memberId: string;
  onRefresh: () => Promise<void>;
  showToast: (type: 'success' | 'error', text: string) => void;
}) {
  const isClosed = trip.status === 'closed';
  const [modePickerStopId, setModePickerStopId] = useState<string | null>(null);
  const [busyStopId, setBusyStopId] = useState<string | null>(null);

  // Add stop modal
  const [addAfterStop, setAddAfterStop] = useState<StopRow | null>(null);
  const [newName, setNewName] = useState('');
  const [newStay, setNewStay] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [addLoading, setAddLoading] = useState(false);

  // Edit stop modal
  const [editingStop, setEditingStop] = useState<StopRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editStay, setEditStay] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editLoading, setEditLoading] = useState(false);

  async function handleModeChange(stop: StopRow, mode: TravelMode) {
    setModePickerStopId(null);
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
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await onRefresh();
      }
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update travel mode. Reload and try again.',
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

  async function handleDelete(stop: StopRow) {
    setBusyStopId(stop.id);
    try {
      await apiFetch(`/api/stops/${stop.id}`, { method: 'DELETE' }, memberId);
      await onRefresh();
      showToast('success', `Removed ${stop.name} from the route.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not delete stop.',
      );
    } finally {
      setBusyStopId(null);
    }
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
            stay_minutes: newStay ? Number.parseInt(newStay, 10) : null,
            notes: newNotes.trim() || null,
          }),
        },
        memberId,
      );
      setAddAfterStop(null);
      setNewName('');
      setNewStay('');
      setNewNotes('');
      await onRefresh();
      showToast('success', 'Stop added.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not add stop. Check the name and try again.',
      );
    } finally {
      setAddLoading(false);
    }
  }

  function openEditModal(stop: StopRow) {
    setEditingStop(stop);
    setEditName(stop.name);
    setEditStay(stop.stay_minutes !== null ? String(stop.stay_minutes) : '');
    setEditNotes(stop.notes ?? '');
  }

  async function handleEditStop(e: FormEvent) {
    e.preventDefault();
    if (!editingStop) return;
    setEditLoading(true);
    try {
      await apiFetch(
        `/api/stops/${editingStop.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            version: editingStop.version,
            name: editName,
            stay_minutes: editStay ? Number.parseInt(editStay, 10) : null,
            notes: editNotes.trim() || null,
          }),
        },
        memberId,
      );
      setEditingStop(null);
      await onRefresh();
      showToast('success', 'Stop updated.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setEditingStop(null);
        await onRefresh();
      }
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not update stop.',
      );
    } finally {
      setEditLoading(false);
    }
  }

  if (stops.length === 0) {
    return (
      <EmptyState
        title="No stops on this route yet"
        description="Stops will appear here once the route is initialized."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between border-b border-[var(--border-rule)] pb-2">
        <h2 className="font-serif text-[20px] font-semibold text-[var(--text-ink)]">
          Route Timetable
        </h2>
        <span className="font-money text-[12px] text-[var(--text-muted)]">
          {stops.length} stops
        </span>
      </div>

      {/* Transit-line diagram */}
      <div className="rounded-[8px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 py-2">
        {stops.map((stop, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === stops.length - 1;
          const stayLabel = formatStay(stop.stay_minutes);
          const arriveLabel = formatDateTimeShort(stop.arrive_at);
          const departLabel = formatDateTimeShort(stop.depart_at);
          const modeLabel =
            MODE_OPTIONS.find((m) => m.value === stop.mode_to_next)?.label ??
            'SET MODE';
          const isBusy = busyStopId === stop.id;

          return (
            <div key={stop.id} className="relative pl-6">
              {/* Vertical transit line segment */}
              {!isLast && (
                <div
                  className="absolute left-[7px] top-6 bottom-0 w-[2px] bg-[var(--border-rule)]"
                  aria-hidden="true"
                />
              )}
              {!isFirst && (
                <div
                  className="absolute left-[7px] top-0 h-5 w-[2px] bg-[var(--border-rule)]"
                  aria-hidden="true"
                />
              )}

              {/* Filled station dot */}
              <div
                className={`absolute left-[2px] top-5 h-3 w-3 rounded-full ${
                  isFirst || isLast
                    ? 'bg-[var(--color-primary)]'
                    : 'bg-[var(--text-ink)]'
                }`}
                aria-hidden="true"
              />

              {/* Flat stop row */}
              <div
                className={`py-3.5 ${
                  !isLast ? 'border-b border-dashed border-[var(--border-rule)]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-[16px] font-semibold text-[var(--text-ink)]">
                        {stop.name}
                      </h3>
                      <span className="text-[12px] uppercase tracking-wider text-[var(--text-muted)]">
                        {isFirst ? 'Origin' : isLast ? 'Destination' : `Stop ${idx + 1}`}
                      </span>
                      {stayLabel && (
                        <span className="font-money text-[12px] text-[var(--text-muted)]">
                          · {stayLabel}
                        </span>
                      )}
                    </div>

                    {(arriveLabel || departLabel) && (
                      <p className="font-money text-[12px] text-[var(--text-muted)]">
                        {arriveLabel ? `Arr ${arriveLabel}` : ''}
                        {arriveLabel && departLabel ? ' · ' : ''}
                        {departLabel ? `Dep ${departLabel}` : ''}
                      </p>
                    )}

                    {stop.notes && (
                      <p className="text-[14px] text-[var(--text-muted)]">
                        {stop.notes}
                      </p>
                    )}

                    {!isClosed && !isLast && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setAddAfterStop(stop)}
                          className="inline-flex items-center gap-1 min-h-[36px] text-[12px] font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                        >
                          <Plus className="h-4 w-4" strokeWidth={1.5} />
                          Add stop after
                        </button>
                      </div>
                    )}
                  </div>

                  {!isClosed && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isFirst || isBusy}
                        onClick={() => handleMove(stop, idx - 1)}
                        aria-label={`Move ${stop.name} up`}
                      >
                        <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isLast || isBusy}
                        onClick={() => handleMove(stop, idx + 1)}
                        aria-label={`Move ${stop.name} down`}
                      >
                        <ArrowDown className="h-4 w-4" strokeWidth={1.5} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => openEditModal(stop)}
                        aria-label={`Edit ${stop.name}`}
                      >
                        <Pencil className="h-4 w-4" strokeWidth={1.5} />
                      </Button>
                      {!isFirst && !isLast && (
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleDelete(stop)}
                          aria-label={`Delete ${stop.name}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Travel mode small-caps label on the transit line */}
                {!isLast && (
                  <div className="mt-2 pt-1">
                    <button
                      type="button"
                      disabled={isClosed || isBusy}
                      onClick={() =>
                        setModePickerStopId(
                          modePickerStopId === stop.id ? null : stop.id,
                        )
                      }
                      className="min-h-[36px] text-[12px] font-medium uppercase tracking-widest text-[var(--color-primary)] hover:underline disabled:text-[var(--text-muted)] disabled:no-underline cursor-pointer"
                    >
                      {modeLabel}
                      {stayLabel ? ` · ${stayLabel}` : ''}
                    </button>

                    {modePickerStopId === stop.id && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-paper)] p-2">
                        {MODE_OPTIONS.map((opt) => {
                          const active = stop.mode_to_next === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleModeChange(stop, opt.value)}
                              className={`min-h-[36px] rounded-[6px] border px-2.5 text-[12px] font-medium tracking-wider cursor-pointer ${
                                active
                                  ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--bg-paper)]'
                                  : 'border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[#EDE6D8]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add stop modal */}
      <Modal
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
          <Input
            id="new-stop-stay"
            label="Planned stay (minutes, optional)"
            type="number"
            min={0}
            placeholder="180"
            value={newStay}
            onChange={(e) => setNewStay(e.target.value)}
          />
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
      </Modal>

      {/* Edit stop modal */}
      <Modal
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
          <Input
            id="edit-stop-stay"
            label="Planned stay (minutes, optional)"
            type="number"
            min={0}
            value={editStay}
            onChange={(e) => setEditStay(e.target.value)}
          />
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
      </Modal>
    </div>
  );
}
