import type { HTMLAttributes } from 'react';

type BadgeVariant = 'neutral' | 'primary' | 'success' | 'danger' | 'warning';

const badgeClasses: Record<BadgeVariant, string> = {
  neutral:
    'bg-[var(--bg-paper)] text-[var(--text-ink)] border-[var(--border-rule)]',
  primary:
    'bg-[#E7EFEA] text-[var(--color-primary)] border-[#B8CEC1]',
  success:
    'bg-[#E7EFEA] text-[var(--color-positive)] border-[#B8CEC1]',
  danger:
    'bg-[#F7E9E6] text-[var(--color-negative)] border-[#E2BEB7]',
  warning:
    'bg-[#F8ECE6] text-[var(--color-accent)] border-[#E4C2B2]',
};

export function Badge({
  variant = 'neutral',
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[12px] font-medium ${badgeClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
