'use client';

import { X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const isError = toast.type === 'error';
  return (
    <div className="fixed top-3 right-3 left-3 sm:top-auto sm:bottom-6 sm:right-6 sm:left-auto sm:max-w-md z-50 pointer-events-none">
      <div
        className={`pointer-events-auto flex items-center justify-between gap-3 rounded-[var(--radius-inner)] border px-4 py-3 bg-[var(--surface)] ${
          isError
            ? 'border-[var(--negative-text)] text-[var(--negative-text)]'
            : 'border-[var(--positive-text)] text-[var(--positive-text)]'
        }`}
        role="status"
      >
        <p className="text-[14px] font-medium flex-1">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[var(--radius-pill)] hover:bg-[var(--bg)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
