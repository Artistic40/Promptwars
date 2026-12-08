import type { HTMLAttributes } from 'react';

type BadgeVariant = 'neutral' | 'accent' | 'danger';

const badgeClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--bg)] text-[var(--muted)] border-[var(--border)]',
  accent: 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/40',
  danger: 'bg-[var(--red)]/15 text-[var(--red)] border-[var(--red)]/40',
};

export function Badge({
  variant = 'neutral',
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius)] border px-2 py-0.5 text-xs font-medium ${badgeClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
