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
      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
      : 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]';

  const inactiveClass =
    tone === 'blue'
      ? 'border-[var(--border-strong)] bg-[var(--elevated)] text-[var(--ink)]'
      : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]';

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
