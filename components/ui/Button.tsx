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
    'bg-[var(--accent)] text-[var(--accent-ink)] border border-[var(--accent)] hover:opacity-90 disabled:opacity-45',
  secondary:
    'bg-transparent text-[var(--ink)] border border-[var(--border-strong)] hover:bg-[var(--elevated)]/60 disabled:opacity-45',
  ghost:
    'bg-transparent text-[var(--ink)] border border-transparent hover:bg-[var(--elevated)]/60 disabled:text-[var(--muted)]',
  danger:
    'bg-transparent text-[var(--negative)] border border-[var(--negative)] hover:bg-[var(--negative-bg)] disabled:opacity-45',
  'danger-outline':
    'bg-transparent text-[var(--negative)] border border-[var(--negative)] hover:bg-[var(--negative-bg)] disabled:opacity-45',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-[44px] px-4 text-[14px] rounded-[var(--radius-pill)] gap-1.5',
  md: 'min-h-[44px] px-5 text-[16px] rounded-[var(--radius-pill)] gap-2',
  lg: 'min-h-[48px] px-6 text-[16px] rounded-[var(--radius-pill)] gap-2',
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
      className={`inline-flex items-center justify-center font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
