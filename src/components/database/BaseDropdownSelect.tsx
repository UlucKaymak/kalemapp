import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDismissable } from '@/hooks/useDismissable';
import { Z_INDEX } from '@/lib/zIndex';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface BaseDropdownOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  description?: string;
}

/**
 * Viewport-aware portaled popover that measures its ACTUAL rendered height & width
 * via useLayoutEffect so it never overflows or gets clipped near screen edges.
 */
export const ViewportPopover: React.FC<{
  anchorEl: HTMLElement | null;
  width?: number;
  minWidth?: number;
  align?: 'left' | 'right';
  zIndex?: number;
  className?: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({
  anchorEl,
  width,
  minWidth,
  align = 'left',
  zIndex = Z_INDEX.POPOVER,
  className = '',
  onClose,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    maxHeight: number;
    ready: boolean;
  }>({ top: -9999, left: -9999, maxHeight: 420, ready: false });

  useDismissable(Boolean(anchorEl), onClose, panelRef);

  const reposition = useCallback(() => {
    if (!anchorEl || !anchorEl.isConnected) return;
    const rect = anchorEl.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0) {
      return;
    }
    const pad = 10;
    const minTop = 44;
    const gap = 5;
    const panelEl = panelRef.current;
    const measuredW = width ?? panelEl?.offsetWidth ?? minWidth ?? 220;
    const measuredH = panelEl?.offsetHeight ?? 260;

    const rawLeft = align === 'right' ? rect.right - measuredW : rect.left;
    const left = Math.min(
      Math.max(pad, rawLeft),
      Math.max(pad, window.innerWidth - measuredW - pad)
    );

    const spaceBelow = window.innerHeight - rect.bottom - gap - pad;
    const spaceAbove = rect.top - gap - minTop;

    let top: number;
    let maxHeight: number;
    if (measuredH <= spaceBelow || spaceBelow >= spaceAbove) {
      top = Math.max(
        minTop,
        Math.min(
          rect.bottom + gap,
          Math.max(minTop, window.innerHeight - Math.min(measuredH, spaceBelow) - pad)
        )
      );
      maxHeight = Math.max(140, window.innerHeight - top - pad);
    } else {
      const clampedH = Math.min(measuredH, Math.max(140, spaceAbove));
      top = Math.max(minTop, rect.top - clampedH - gap);
      maxHeight = Math.max(140, spaceAbove);
    }

    setCoords((prev) => {
      if (
        prev.ready &&
        prev.top === top &&
        prev.left === left &&
        prev.maxHeight === maxHeight
      ) {
        return prev;
      }
      return { top, left, maxHeight, ready: true };
    });
  }, [anchorEl, width, minWidth, align]);

  useLayoutEffect(() => {
    if (!anchorEl) return;
    reposition();
    let rafId: number | null = null;
    const scheduleReposition = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        reposition();
      });
    };
    const ro =
      typeof ResizeObserver !== 'undefined' && panelRef.current
        ? new ResizeObserver(scheduleReposition)
        : null;
    if (ro && panelRef.current) ro.observe(panelRef.current);
    window.addEventListener('resize', scheduleReposition);
    window.addEventListener('scroll', scheduleReposition, true);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', scheduleReposition);
      window.removeEventListener('scroll', scheduleReposition, true);
    };
  }, [anchorEl, reposition]);

  useEffect(() => {
    if (!coords.ready || !panelRef.current) return;
    const panel = panelRef.current;
    if (panel.contains(document.activeElement)) return;
    const target =
      panel.querySelector<HTMLElement>('[autofocus]') ||
      panel.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), textarea:not([disabled])'
      );
    target?.focus({ preventScroll: true });
  }, [coords.ready]);

  if (!anchorEl) return null;

  return createPortal(
    <div
      ref={panelRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width: width ? `${width}px` : undefined,
        minWidth: minWidth ? `${minWidth}px` : undefined,
        maxHeight: `${coords.maxHeight}px`,
        zIndex,
        boxShadow: 'var(--shadow-lg)',
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className={`fixed rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none overflow-y-auto kalem-font-sans ${
        coords.ready ? 'kalem-pop-in' : ''
      } ${className}`}
    >
      {children}
    </div>,
    document.body
  );
};

/**
 * Kalem/VS Code styled dropdown replacement for native <select> across Base toolbars & filters.
 */
export const BaseDropdownSelect: React.FC<{
  value: string;
  options: BaseDropdownOption[];
  placeholder?: string;
  prefix?: string;
  icon?: React.ReactNode;
  active?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  align?: 'left' | 'right';
  menuWidth?: number;
  title?: string;
  iconOnly?: boolean;
  disabled?: boolean;
  triggerClassName?: string;
  onChange: (value: string) => void;
}> = ({
  value,
  options,
  placeholder,
  prefix,
  icon,
  active = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  align = 'left',
  menuWidth,
  title,
  iconOnly = false,
  disabled = false,
  triggerClassName = '',
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const selected = options.find((o) => o.value === value);
  const showSearch = searchable || options.length > 7;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          o.value.toLowerCase().includes(q)
      )
    : options;

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        title={
          iconOnly
            ? selected?.value
              ? `${title ? `${title}: ` : ''}${selected.label}`
              : title || placeholder || value
            : title
        }
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs outline-none transition cursor-pointer disabled:opacity-50 disabled:cursor-default ${
          active || open
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'bg-transparent hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        } ${triggerClassName}`}
      >
        {iconOnly ? (
          (icon ?? selected?.icon) && (
            <span className="shrink-0 opacity-80">{icon ?? selected?.icon}</span>
          )
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {(icon ?? selected?.icon) && (
                <span className="shrink-0 opacity-80">{icon ?? selected?.icon}</span>
              )}
              <span className="truncate">
                {prefix && selected?.value ? `${prefix}: ${selected.label}` : selected?.label || placeholder || value}
              </span>
            </span>
            <ChevronDown
              size={11}
              className={`shrink-0 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </>
        )}
      </button>

      {open && (
        <ViewportPopover
          anchorEl={btnRef.current}
          width={menuWidth}
          minWidth={176}
          align={align}
          onClose={close}
          className="p-1"
        >
          {showSearch && (
            <div className="flex items-center gap-1.5 px-2 py-1 mb-1 border-b border-[var(--vsc-border)]">
              <Search size={11} className="text-[var(--text-muted)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    close();
                  } else if (e.key === 'Enter' && filtered.length > 0) {
                    e.preventDefault();
                    onChange(filtered[0].value);
                    close();
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
          )}
          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {filtered.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    close();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-[11.5px] cursor-pointer outline-none transition ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && <Check size={12} className="text-[var(--accent)] shrink-0" />}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-2 py-2.5 text-center text-[11px] text-[var(--text-muted)]">
                —
              </div>
            )}
          </div>
        </ViewportPopover>
      )}
    </>
  );
};
