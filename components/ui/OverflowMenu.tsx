'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface OverflowItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

export function OverflowMenu({
  items,
  label = 'Actions',
}: {
  items: OverflowItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={label}
        aria-expanded={open}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[var(--radius)] text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--text)] cursor-pointer"
      >
        <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-1 z-30 min-w-[160px] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-1"
          role="menu"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                item.onClick();
              }}
              className={`w-full min-h-[44px] px-3 text-left text-sm flex items-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                item.destructive
                  ? 'text-[var(--red)] hover:bg-[var(--red)]/10'
                  : 'text-[var(--text)] hover:bg-[var(--bg)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
