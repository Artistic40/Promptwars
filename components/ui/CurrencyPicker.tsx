'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
}

export const CURRENCIES: CurrencyOption[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
  { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee' },
  { code: 'NPR', symbol: 'Rs', name: 'Nepalese Rupee' },
  { code: 'VND', symbol: '₫', name: 'Vietnamese Dong' },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won' },
];

export function CurrencyPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = CURRENCIES.find((c) => c.code === value) ?? CURRENCIES[0];
  const q = query.trim().toLowerCase();
  const filtered = q
    ? CURRENCIES.filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q),
      )
    : CURRENCIES;

  return (
    <div className="relative space-y-1.5">
      <label htmlFor={id} className="block text-[14px] font-medium text-[var(--muted)]">
        Currency
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
      >
        <span className="truncate font-medium">
          {selected.code} ({selected.symbol})
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 rounded-[var(--radius-inner)] border border-[var(--border-strong)] bg-[var(--surface)] p-2 shadow-sm">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search currency..."
            aria-label="Search currency"
            autoFocus
            className="w-full min-h-[40px] rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--elevated)] px-3 py-1.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] mb-1.5"
          />
          <ul role="listbox" className="max-h-48 overflow-y-auto divide-y divide-[var(--border)]">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-[14px] text-[var(--muted)]">No matching currency</li>
            ) : (
              filtered.map((c) => (
                <li key={c.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={c.code === value}
                    onClick={() => {
                      onChange(c.code);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full text-left px-3 py-2 text-[14px] flex items-center justify-between rounded-[var(--radius-input)] cursor-pointer ${
                      c.code === value
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-bold'
                        : 'text-[var(--ink)] hover:bg-[var(--elevated)]'
                    }`}
                  >
                    <span>
                      {c.code} · {c.name}
                    </span>
                    <span className="tabular-amount">{c.symbol}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
