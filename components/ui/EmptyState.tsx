'use client';

import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--ink)]/35 bg-[var(--surface)] p-6 text-left space-y-2">
      <p className="text-[16px] font-medium text-[var(--ink)]">{title}</p>
      {description && (
        <p className="text-[14px] text-[var(--muted)] max-w-md">{description}</p>
      )}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
