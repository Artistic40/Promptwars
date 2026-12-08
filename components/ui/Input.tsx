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
  'w-full min-h-[44px] rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] text-[var(--text-ink)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none disabled:bg-[#EDE6D8] disabled:text-[var(--text-muted)]';

export function Input({
  label,
  error,
  hint,
  id,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & FieldWrapperProps) {
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={id} className="block text-[12px] font-medium text-[var(--text-ink)]">
          {label}
        </label>
      )}
      <input
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--color-negative)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-[12px] text-[var(--color-negative)]">{error}</p>}
      {!error && hint && <p className="text-[12px] text-[var(--text-muted)]">{hint}</p>}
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
    <div className="space-y-1">
      {label && (
        <label htmlFor={id} className="block text-[12px] font-medium text-[var(--text-ink)]">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`${baseInputClass} ${error ? 'border-[var(--color-negative)]' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-[12px] text-[var(--color-negative)]">{error}</p>}
      {!error && hint && <p className="text-[12px] text-[var(--text-muted)]">{hint}</p>}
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
    <div className="space-y-1">
      {label && (
        <label htmlFor={id} className="block text-[12px] font-medium text-[var(--text-ink)]">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`${baseInputClass} min-h-[80px] ${error ? 'border-[var(--color-negative)]' : ''} ${className}`}
        {...props}
      />
      {error && <p className="text-[12px] text-[var(--color-negative)]">{error}</p>}
      {!error && hint && <p className="text-[12px] text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}
