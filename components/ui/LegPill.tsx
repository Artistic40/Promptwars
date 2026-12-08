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
      className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs font-medium text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)] disabled:opacity-70 cursor-pointer"
    >
      <Icon className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} />
      <span>{mode ? info.label : 'Set mode'}</span>
      {durationLabel && (
        <span className="font-money text-[var(--muted)]">· {durationLabel}</span>
      )}
    </button>
  );
}
