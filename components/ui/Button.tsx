'use client';

import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[var(--color-primary)] text-[var(--bg-paper)] border border-[var(--color-primary)] hover:opacity-90 disabled:opacity-50',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--text-ink)] border border-[var(--border-rule)] hover:bg-[var(--bg-paper)] disabled:text-[var(--text-muted)]',
  ghost:
    'bg-transparent text-[var(--text-ink)] border border-transparent hover:bg-[#EDE6D8] disabled:text-[var(--text-muted)]',
  danger:
    'bg-transparent text-[var(--color-accent)] border border-transparent hover:bg-[#F5E6DF] disabled:opacity-50',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-[44px] sm:min-h-[34px] px-3 text-[12px] rounded-[6px] gap-1.5',
  md: 'min-h-[44px] px-4 text-[14px] rounded-[6px] gap-2',
  lg: 'min-h-[44px] px-5 text-[14px] rounded-[6px] gap-2',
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
      className={`inline-flex items-center justify-center font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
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
