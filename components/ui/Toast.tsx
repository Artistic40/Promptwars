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
    <div className="fixed bottom-24 sm:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-50">
      <div
        className={`flex items-center justify-between gap-3 rounded-[var(--radius)] border px-4 py-3 bg-[var(--surface)] ${
          isError
            ? 'border-[var(--red)] text-[var(--red)]'
            : 'border-[var(--teal)] text-[var(--teal)]'
        }`}
        role="status"
      >
        <p className="text-sm font-medium flex-1">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-[var(--radius)] hover:bg-[var(--bg)] cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
