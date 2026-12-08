'use client';

import {
  Bike,
  Bus,
  Car,
  Footprints,
  Plane,
  TrainFront,
} from 'lucide-react';
import type { TravelMode } from '@/lib/api/types';
import { formatDuration } from '@/lib/client/format';

export const TRAVEL_MODES: Array<{
  value: TravelMode;
  label: string;
  icon: typeof Car;
}> = [
  { value: 'car', label: 'Cab', icon: Car },
  { value: 'bus', label: 'Bus', icon: Bus },
  { value: 'train', label: 'Train', icon: TrainFront },
  { value: 'flight', label: 'Flight', icon: Plane },
  { value: 'bike', label: 'Bike', icon: Bike },
  { value: 'walk', label: 'Walk', icon: Footprints },
];

export function LegPill({
  mode,
  durationMinutes,
  disabled = false,
  onClick,
}: {
  mode: TravelMode | null;
  durationMinutes: number | null;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const info = TRAVEL_MODES.find((m) => m.value === mode) ?? TRAVEL_MODES[0];
  const Icon = info.icon;
  const durationLabel = formatDuration(durationMinutes);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--blue)] px-3.5 py-1.5 text-[14px] font-medium text-[var(--ink)] hover:border-[var(--ink)] disabled:opacity-70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
    >
      <Icon className="h-4 w-4 text-[var(--ink)]" strokeWidth={1.75} />
      <span>{mode ? info.label : 'Set mode'}</span>
      {durationLabel && (
        <span className="tabular-amount text-[var(--muted)]">· {durationLabel}</span>
      )}
    </button>
  );
}
