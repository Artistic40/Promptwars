'use client';

import { AlertCircle, CheckCircle2, X } from 'lucide-react';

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
        className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 shadow-lg ${
          isError
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}
        role="status"
      >
        {isError ? (
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
        ) : (
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
        )}
        <p className="text-sm font-medium flex-1">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
