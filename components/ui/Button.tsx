'use client';

import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-outline';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[var(--accent)] text-[var(--accent-ink)] border border-[var(--accent)] hover:opacity-90 disabled:opacity-50',
  secondary:
    'bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] hover:bg-[#1E2531] disabled:text-[var(--muted)]',
  ghost:
    'bg-transparent text-[var(--text)] border border-transparent hover:bg-[var(--surface)] disabled:text-[var(--muted)]',
  danger:
    'bg-[var(--red)] text-[#0F1218] border border-[var(--red)] hover:opacity-90 disabled:opacity-50',
  'danger-outline':
    'bg-transparent text-[var(--red)] border border-[var(--red)]/60 hover:bg-[var(--red)]/10 disabled:opacity-50',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 text-xs rounded-[var(--radius)] gap-1.5',
  md: 'min-h-[44px] px-4 text-sm rounded-[var(--radius)] gap-2',
  lg: 'min-h-[44px] px-5 text-sm rounded-[var(--radius)] gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
