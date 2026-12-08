'use client';

// Deterministic non-semantic palette (never red or teal)
const AVATAR_PALETTE = [
  { bg: '#2B3548', fg: '#ECE8DF' },
  { bg: '#3B3347', fg: '#ECE8DF' },
  { bg: '#2E3B33', fg: '#ECE8DF' },
  { bg: '#45382B', fg: '#ECE8DF' },
  { bg: '#363D4D', fg: '#ECE8DF' },
  { bg: '#43353D', fg: '#ECE8DF' },
];

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  seed,
  size = 'md',
  className = '',
}: {
  name: string;
  seed?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const color = AVATAR_PALETTE[hashString(seed ?? name) % AVATAR_PALETTE.length];
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5 text-[9px]'
      : size === 'sm'
        ? 'h-7 w-7 text-[11px]'
        : 'h-9 w-9 text-xs';

  return (
    <span
      title={name}
      style={{ backgroundColor: color.bg, color: color.fg }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border)] font-semibold select-none ${sizeClass} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}
