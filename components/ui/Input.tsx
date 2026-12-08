'use client';

import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

interface FieldWrapperProps {
  label?: string;
  error?: string;
  hint?: string;
  id?: string;
}

const baseInputClass =
  'w-full min-h-[44px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50';

export function Input({
  label,
  error,
  hint,
  id,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <input
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--red)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-[var(--red)]">{error}</p>}
      {!error && hint && <p className="text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

export function Select({
  label,
  error,
  hint,
  id,
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--red)]' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-[var(--red)]">{error}</p>}
      {!error && hint && <p className="text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  hint,
  id,
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`${baseInputClass} min-h-[84px] ${error ? 'border-[var(--red)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-[var(--red)]">{error}</p>}
      {!error && hint && <p className="text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}
