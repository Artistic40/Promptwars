import type { HTMLAttributes } from 'react';

type BadgeVariant = 'neutral' | 'positive' | 'accent' | 'danger';

const badgeClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--elevated)] text-[var(--muted)] border-transparent',
  positive: 'bg-[var(--positive-bg)] text-[var(--positive)] border-transparent',
  accent: 'bg-[var(--accent)] text-[var(--accent-ink)] border-transparent',
  danger: 'bg-[var(--negative-bg)] text-[var(--negative)] border-[var(--negative)]',
};

export function Badge({
  variant = 'neutral',
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-3 py-1 text-[14px] font-medium ${badgeClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
