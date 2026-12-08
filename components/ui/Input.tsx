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
  'w-full min-h-[44px] rounded-[var(--radius-input)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:bg-[var(--blue)]/50 disabled:text-[var(--muted)]';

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
        <label htmlFor={id} className="block text-[14px] font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <input
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--negative-text)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-[14px] text-[var(--negative-text)]">{error}</p>}
      {!error && hint && <p className="text-[14px] text-[var(--muted)]">{hint}</p>}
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
        <label htmlFor={id} className="block text-[14px] font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--negative-text)]' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-[14px] text-[var(--negative-text)]">{error}</p>}
      {!error && hint && <p className="text-[14px] text-[var(--muted)]">{hint}</p>}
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
        <label htmlFor={id} className="block text-[14px] font-medium text-[var(--muted)]">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`${baseInputClass} min-h-[88px] ${error ? 'border-[var(--negative-text)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-[14px] text-[var(--negative-text)]">{error}</p>}
      {!error && hint && <p className="text-[14px] text-[var(--muted)]">{hint}</p>}
    </div>
  );
}
