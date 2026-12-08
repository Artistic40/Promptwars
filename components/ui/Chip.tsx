'use client';

import type { ButtonHTMLAttributes } from 'react';

export function Chip({
  active = false,
  tone = 'ink',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  tone?: 'ink' | 'yellow' | 'blue';
}) {
  const activeClass =
    tone === 'yellow'
      ? 'border-[var(--ink)] bg-[var(--yellow)] text-[var(--ink)]'
      : 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]';

  const inactiveClass =
    tone === 'blue'
      ? 'border-[var(--border)] bg-[var(--blue)] text-[var(--ink)]'
      : 'border-[var(--ink)]/30 bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]';

  return (
    <button
      type="button"
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] border px-4 text-[14px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
        active ? activeClass : inactiveClass
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
