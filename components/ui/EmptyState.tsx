'use client';

import type { ReactNode } from 'react';
import { Card, CardContent } from './Card';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Card>
      <CardContent className="py-8 text-left space-y-2">
        <p className="text-[14px] font-semibold text-[var(--text-ink)]">
          {title}
        </p>
        <p className="text-[14px] text-[var(--text-muted)] max-w-md">
          {description}
        </p>
        {action && <div className="pt-2">{action}</div>}
      </CardContent>
    </Card>
  );
}
