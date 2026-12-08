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
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[var(--radius-pill)] text-[var(--muted)] hover:bg-[var(--blue)]/50 hover:text-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
      >
        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-1 z-30 min-w-[172px] rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--surface)] py-1.5"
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
              className={`w-full min-h-[44px] px-4 text-left text-[14px] font-medium flex items-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                item.destructive
                  ? 'text-[var(--negative-text)] hover:bg-[var(--bg)]'
                  : 'text-[var(--ink)] hover:bg-[var(--bg)]'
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
