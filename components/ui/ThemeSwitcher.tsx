'use client';

import { useEffect, useState } from 'react';
import {
  ThemePreference,
  applyTheme,
  getThemePreference,
  setThemePreference,
} from '@/lib/client/theme';

const OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    const initial = getThemePreference();
    setPref(initial);
    applyTheme(initial);

    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (getThemePreference() === 'system') {
        applyTheme('system');
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  function handleSelect(next: ThemePreference) {
    setPref(next);
    setThemePreference(next);
  }

  return (
    <div
      role="group"
      aria-label="Appearance"
      className={`inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface)] p-0.5 ${
        compact ? 'text-[12px]' : 'text-[13px]'
      }`}
    >
      {OPTIONS.map((opt) => {
        const active = pref === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => handleSelect(opt.value)}
            aria-pressed={active}
            className={`rounded-[var(--radius-pill)] font-medium transition-colors ${
              compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
            } ${
              active
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
