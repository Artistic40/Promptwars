'use client';

import type { ButtonHTMLAttributes } from 'react';

export function Chip({
  active = false,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-[44px] sm:min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
        active
          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
