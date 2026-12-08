'use client';

import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Clock,
  Footprints,
  MapPin,
  Pencil,
  Plane,
  Plus,
  TrainFront,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Modal,
  Textarea,
} from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/client/api';
import type { StopRow, TravelMode, TripRow } from '@/lib/api/types';

const MODE_OPTIONS: Array<{
  value: TravelMode;
  label: string;
  icon: typeof Car;
}> = [
  { value: 'car', label: 'Car / Cab', icon: Car },
  { value: 'bus', label: 'Bus', icon: Bus },
  { value: 'train', label: 'Train', icon: TrainFront },
  { value: 'flight', label: 'Flight', icon: Plane },
  { value: 'bike', label: 'Bike', icon: Bike },
  { value: 'walk', label: 'Walk', icon: Footprints },
];

function formatStay(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m stay`;
  if (m === 0) return `${h}h stay`;
  return `${h}h ${m}m stay`;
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
        err instanceof Error ? err.message : 'Could not update travel mode.',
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
        err instanceof Error ? err.message : 'Could not reorder stop.',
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
      showToast('success', `Removed "${stop.name}" from route.`);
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
      showToast('success', 'Stop added to route.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not add stop.',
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
        icon={<MapPin className="h-6 w-6" />}
        title="No stops on this route yet"
        description="Add stops to plan your group itinerary."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Trip Route ({stops.length} stops)
          </h2>
          <p className="text-xs text-slate-500">
            Tap any travel chip between stops to switch transport mode.
          </p>
        </div>
      </div>

      <div className="space-y-1">
        {stops.map((stop, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === stops.length - 1;
          const stayLabel = formatStay(stop.stay_minutes);
          const arriveLabel = formatDateTimeShort(stop.arrive_at);
          const departLabel = formatDateTimeShort(stop.depart_at);
          const modeInfo = MODE_OPTIONS.find((m) => m.value === stop.mode_to_next);
          const ModeIcon = modeInfo?.icon ?? Car;
          const isBusy = busyStopId === stop.id;

          return (
            <div key={stop.id} className="space-y-1">
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isFirst
                            ? 'bg-indigo-600 text-white'
                            : isLast
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {idx + 1}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-slate-900 truncate">
                            {stop.name}
                          </h3>
                          {isFirst && <Badge variant="primary">Origin</Badge>}
                          {isLast && <Badge variant="success">Destination</Badge>}
                          {stayLabel && (
                            <Badge variant="neutral">
                              <Clock className="h-3 w-3" />
                              {stayLabel}
                            </Badge>
                          )}
                        </div>
                        {(arriveLabel || departLabel) && (
                          <p className="text-xs text-slate-500">
                            {arriveLabel ? `Arrive ${arriveLabel}` : ''}
                            {arriveLabel && departLabel ? ' · ' : ''}
                            {departLabel ? `Depart ${departLabel}` : ''}
                          </p>
                        )}
                        {stop.notes && (
                          <p className="text-xs text-slate-600">{stop.notes}</p>
                        )}
                      </div>
                    </div>

                    {!isClosed && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isFirst || isBusy}
                          onClick={() => handleMove(stop, idx - 1)}
                          aria-label={`Move ${stop.name} up`}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isLast || isBusy}
                          onClick={() => handleMove(stop, idx + 1)}
                          aria-label={`Move ${stop.name} down`}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => openEditModal(stop)}
                          aria-label={`Edit ${stop.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {!isFirst && !isLast && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleDelete(stop)}
                            className="text-rose-600 hover:bg-rose-50"
                            aria-label={`Delete ${stop.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {!isClosed && !isLast && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setAddAfterStop(stop)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add stop after this
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Leg connector & travel mode chip */}
              {!isLast && (
                <div className="relative flex flex-col items-center py-1">
                  <div className="h-3 w-0.5 bg-slate-200" />
                  <button
                    type="button"
                    disabled={isClosed || isBusy}
                    onClick={() =>
                      setModePickerStopId(
                        modePickerStopId === stop.id ? null : stop.id,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-70 cursor-pointer"
                  >
                    <ModeIcon className="h-3.5 w-3.5 text-indigo-600" />
                    <span>{modeInfo?.label ?? 'Set travel mode'}</span>
                  </button>

                  {modePickerStopId === stop.id && (
                    <div className="mt-1.5 flex flex-wrap justify-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-md z-10">
                      {MODE_OPTIONS.map((opt) => {
                        const OptIcon = opt.icon;
                        const active = stop.mode_to_next === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleModeChange(stop, opt.value)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                              active
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            <OptIcon className="h-3.5 w-3.5" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="h-3 w-0.5 bg-slate-200" />
                </div>
              )}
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
            placeholder="e.g. Ajmer"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <Input
            id="new-stop-stay"
            label="Planned stay (minutes, optional)"
            type="number"
            min={0}
            placeholder="e.g. 180"
            value={newStay}
            onChange={(e) => setNewStay(e.target.value)}
          />
          <Textarea
            id="new-stop-notes"
            label="Notes (optional)"
            placeholder="Things to see or booking info..."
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
