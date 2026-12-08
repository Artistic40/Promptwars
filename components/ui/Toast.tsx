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
    <div className="fixed bottom-20 sm:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-50">
      <div
        className={`flex items-center justify-between gap-3 rounded-[6px] border px-4 py-3 bg-[var(--bg-surface)] ${
          isError
            ? 'border-[var(--color-negative)] text-[var(--color-negative)]'
            : 'border-[var(--color-positive)] text-[var(--color-positive)]'
        }`}
        role="status"
      >
        <p className="text-[14px] font-medium flex-1">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-[4px] hover:bg-[var(--bg-paper)] cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
