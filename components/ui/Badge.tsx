import type { HTMLAttributes } from 'react';

type BadgeVariant = 'neutral' | 'positive' | 'accent' | 'danger';

const badgeClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--blue)] text-[var(--muted)] border-transparent',
  positive: 'bg-[var(--green)] text-[var(--positive-text)] border-transparent',
  accent: 'bg-[var(--yellow)] text-[var(--ink)] border-transparent',
  danger: 'bg-[var(--surface)] text-[var(--negative-text)] border-[var(--negative-text)]',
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
