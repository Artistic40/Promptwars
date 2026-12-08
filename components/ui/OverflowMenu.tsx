'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

export interface OverflowItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

const MENU_MIN_WIDTH = 172;
const VIEWPORT_PADDING = 8;
const MENU_GAP = 4;

function computeMenuPosition(
  triggerRect: DOMRect,
  menuWidth: number,
  menuHeight: number,
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const spaceBelow = vh - triggerRect.bottom - VIEWPORT_PADDING;
  const spaceAbove = triggerRect.top - VIEWPORT_PADDING;

  let top: number;
  if (spaceBelow < menuHeight && spaceAbove >= spaceBelow) {
    top = Math.max(VIEWPORT_PADDING, triggerRect.top - menuHeight - MENU_GAP);
  } else {
    top = Math.min(
      triggerRect.bottom + MENU_GAP,
      Math.max(VIEWPORT_PADDING, vh - menuHeight - VIEWPORT_PADDING),
    );
  }

  const left = Math.max(
    VIEWPORT_PADDING,
    Math.min(triggerRect.right - menuWidth, vw - menuWidth - VIEWPORT_PADDING),
  );

  return { top, left };
}

export function OverflowMenu({
  items,
  label = 'Actions',
}: {
  items: OverflowItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const menuRect = menuRef.current.getBoundingClientRect();
    const pos = computeMenuPosition(
      triggerRect,
      menuRect.width || MENU_MIN_WIDTH,
      menuRect.height || items.length * 44 + 12,
    );
    menuRef.current.style.top = `${pos.top}px`;
    menuRef.current.style.left = `${pos.left}px`;
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }
    function handleViewportChange() {
      setOpen(false);
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!open && triggerRef.current) {
            const estHeight = items.length * 44 + 12;
            setCoords(
              computeMenuPosition(
                triggerRef.current.getBoundingClientRect(),
                MENU_MIN_WIDTH,
                estHeight,
              ),
            );
          }
          setOpen((prev) => !prev);
        }}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[var(--radius-pill)] text-[var(--muted)] hover:bg-[var(--blue)]/50 hover:text-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
      >
        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              zIndex: 1000,
            }}
            className="min-w-[172px] rounded-[var(--radius-inner)] border border-[var(--border)] bg-[var(--surface)] py-1.5 shadow-lg"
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
          </div>,
          document.body,
        )}
    </div>
  );
}
