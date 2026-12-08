'use client';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  size = 'md',
  className = '',
}: {
  name: string;
  seed?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-7 w-7 text-[14px]'
      : size === 'sm'
        ? 'h-9 w-9 text-[14px]'
        : 'h-10 w-10 text-[14px]';

  return (
    <span
      title={name}
      className={`inline-flex shrink-0 items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--elevated)] text-[var(--ink)] font-bold select-none ${sizeClass} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}
