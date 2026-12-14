import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ViewportPopover } from '@/components/database/BaseDropdownSelect';
import { Check, ChevronDown, Pipette, Plus, Search } from 'lucide-react';

// ─── Shared Types ────────────────────────────────────────────────────────────

export interface AppSelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  dotColor?: string;
  disabled?: boolean;
}

// ─── AppSelect ───────────────────────────────────────────────────────────────

/**
 * Unified custom dropdown replacing native <select> across Settings, Sidebar,
 * Members, Teamspace, and Editor blocks. Matches Kalemlique's design language,
 * supports keyboard navigation, optional search filtering, icons, and badges.
 */
export const AppSelect: React.FC<{
  value: string;
  options: AppSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  variant?: 'field' | 'subtle';
  size?: 'xs' | 'sm' | 'md';
  align?: 'left' | 'right';
  menuWidth?: number;
  matchTriggerWidth?: boolean;
  zIndex?: number;
  title?: string;
  className?: string;
  menuClassName?: string;
}> = ({
  value,
  options,
  onChange,
  placeholder,
  searchable,
  searchPlaceholder = 'Search...',
  emptyText = 'No matches',
  disabled = false,
  variant = 'field',
  size = 'sm',
  align = 'left',
  menuWidth,
  matchTriggerWidth = true,
  zIndex = 260,
  title,
  className = '',
  menuClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [triggerWidth, setTriggerWidth] = useState<number | undefined>(undefined);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const showSearch = searchable ?? options.length > 7;
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.description && o.description.toLowerCase().includes(q))
    );
  }, [options, q]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHighlightedIdx(-1);
  }, []);

  const toggleOpen = useCallback(() => {
    if (disabled) return;
    setOpen((prev) => {
      if (!prev && btnRef.current) {
        setTriggerWidth(btnRef.current.getBoundingClientRect().width);
      }
      if (prev) {
        setQuery('');
        setHighlightedIdx(-1);
      }
      return !prev;
    });
  }, [disabled]);

  // Keep highlighted item aligned when opening or filtering
  useEffect(() => {
    if (!open) return;
    const selectedIdx = filtered.findIndex(
      (o) => o.value === value && !o.disabled
    );
    if (selectedIdx >= 0) {
      setHighlightedIdx(selectedIdx);
    } else {
      const firstEnabled = filtered.findIndex((o) => !o.disabled);
      setHighlightedIdx(firstEnabled);
    }
  }, [open, filtered, value]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open || highlightedIdx < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-option-idx="${highlightedIdx}"]`
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIdx]);

  const moveHighlight = useCallback(
    (delta: 1 | -1) => {
      if (filtered.length === 0) return;
      let next = highlightedIdx;
      for (let i = 0; i < filtered.length; i++) {
        next = (next + delta + filtered.length) % filtered.length;
        if (!filtered[next].disabled) {
          setHighlightedIdx(next);
          return;
        }
      }
    },
    [filtered, highlightedIdx]
  );

  const selectHighlighted = useCallback(() => {
    const target = filtered[highlightedIdx];
    if (!target || target.disabled) return;
    onChange(target.value);
    close();
    btnRef.current?.focus();
  }, [filtered, highlightedIdx, onChange, close]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      btnRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectHighlighted();
    }
  };

  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[11px] gap-1'
      : size === 'md'
        ? 'px-3 py-2 text-xs gap-2'
        : 'px-2.5 py-1.5 text-xs gap-1.5';

  const variantClass =
    variant === 'subtle'
      ? `rounded border border-transparent ${
          open
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
            : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]/70'
        }`
      : `rounded-md border bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] ${
          open
            ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/25'
            : 'border-[var(--vsc-border-strong)] hover:border-[var(--text-muted)]/60'
        }`;

  const computedWidth =
    menuWidth ?? (matchTriggerWidth && triggerWidth ? Math.max(triggerWidth, 168) : undefined);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          toggleOpen();
        }}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between outline-none transition cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${sizeClass} ${variantClass} ${className}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {selected?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          {selected?.icon && <span className="shrink-0 opacity-85">{selected.icon}</span>}
          <span
            className={`truncate ${
              !selected && placeholder ? 'text-[var(--text-muted)]' : ''
            }`}
          >
            {selected?.label ?? placeholder ?? value}
          </span>
        </span>
        <ChevronDown
          size={size === 'xs' ? 11 : 12}
          className={`shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--text-primary)]' : ''
          }`}
        />
      </button>

      {open && (
        <ViewportPopover
          anchorEl={btnRef.current}
          width={computedWidth}
          minWidth={172}
          align={align}
          zIndex={zIndex}
          onClose={close}
          className={`p-1 ${menuClassName}`}
        >
          {showSearch && (
            <div className="flex items-center gap-1.5 px-2 py-1.5 mb-1 border-b border-[var(--vsc-border)]">
              <Search size={11} className="text-[var(--text-muted)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
          )}

          <div
            ref={listRef}
            role="listbox"
            className="max-h-60 overflow-y-auto space-y-0.5"
          >
            {filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIdx;
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  data-option-idx={idx}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setHighlightedIdx(idx);
                  }}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    close();
                    btnRef.current?.focus();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-[11.5px] outline-none transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : isHighlighted
                        ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {opt.dotColor && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    )}
                    {opt.icon && <span className="shrink-0 opacity-85">{opt.icon}</span>}
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.description && (
                        <span className="block text-[10px] text-[var(--text-muted)] truncate font-normal">
                          {opt.description}
                        </span>
                      )}
                    </span>
                  </span>
                  {isSelected && (
                    <Check size={12} className="text-[var(--accent)] shrink-0" />
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-2 py-3 text-center text-[11px] text-[var(--text-muted)]">
                {emptyText}
              </div>
            )}
          </div>
        </ViewportPopover>
      )}
    </>
  );
};

// ─── AppCheckbox ─────────────────────────────────────────────────────────────

/**
 * Custom design-aligned checkbox replacing raw <input type="checkbox">.
 * Supports wrapping label content or standalone use.
 */
export const AppCheckbox: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  tone?: 'accent' | 'danger';
  disabled?: boolean;
  className?: string;
  boxClassName?: string;
  ariaLabel?: string;
  children?: React.ReactNode;
}> = ({
  checked,
  onChange,
  tone = 'accent',
  disabled = false,
  className = '',
  boxClassName = '',
  ariaLabel,
  children,
}) => {
  const checkedStyle =
    tone === 'danger'
      ? 'bg-[var(--crimson)] border-[var(--crimson)] text-white'
      : 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]';

  const box = (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center shrink-0 transition outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked
          ? checkedStyle
          : 'bg-[var(--vsc-editor-bg)] border-[var(--vsc-border-strong)] hover:border-[var(--text-muted)]'
      } ${boxClassName}`}
    >
      {checked && <Check size={10.5} strokeWidth={3} />}
    </button>
  );

  if (!children) return box;

  return (
    <div
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`flex items-start gap-2.5 select-none ${
        disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      {box}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};

// ─── Color Math Helpers (HSV <-> HEX) ────────────────────────────────────────

function normalizeHex(input: string, fallback = '#c4623f'): string {
  const raw = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    const expanded = raw
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) {
    return `#${raw.toLowerCase()}`;
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function rgbToHsv(
  r: number,
  g: number,
  b: number
): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function getColorLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

const DEFAULT_COLOR_SWATCHES = [
  '#c4623f', // Terracotta
  '#d97706', // Amber
  '#ca8a04', // Ochre
  '#4d7c5f', // Sage
  '#0d9488', // Teal
  '#2563eb', // Cobalt
  '#4f46e5', // Indigo
  '#7c3aed', // Violet
  '#db2777', // Rose
  '#dc2626', // Crimson
  '#64748b', // Slate
  '#1f2937', // Charcoal
];

// ─── AppColorPicker ──────────────────────────────────────────────────────────

/**
 * Custom popover color picker replacing native <input type="color"> (zero macOS
 * system color wheel). Includes interactive 2D saturation/brightness pad, hue
 * slider, curated swatches, hex input, and optional Chromium EyeDropper support.
 */
export const AppColorPicker: React.FC<{
  value: string;
  active?: boolean;
  onChange: (hex: string) => void;
  title?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  showPlusWhenInactive?: boolean;
  swatches?: string[];
  zIndex?: number;
}> = ({
  value,
  active = false,
  onChange,
  title,
  disabled = false,
  align = 'right',
  size = 'sm',
  showPlusWhenInactive = false,
  swatches = DEFAULT_COLOR_SWATCHES,
  zIndex = 260,
}) => {
  const safeHex = normalizeHex(value);
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState(() => {
    const { r, g, b } = hexToRgb(safeHex);
    return rgbToHsv(r, g, b);
  });
  const [hexDraft, setHexDraft] = useState(safeHex);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);

  // Sync external color updates when closed or changed outside
  useEffect(() => {
    const normalized = normalizeHex(value);
    setHexDraft(normalized);
    const { r, g, b } = hexToRgb(normalized);
    const nextHsv = rgbToHsv(r, g, b);
    setHsv((prev) => ({
      h: nextHsv.s === 0 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
  }, [value]);

  const commitHsv = useCallback(
    (next: { h: number; s: number; v: number }) => {
      setHsv(next);
      const hex = hsvToHex(next.h, next.s, next.v);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange]
  );

  const updateFromPad = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      commitHsv({ h: hsv.h, s, v });
    },
    [hsv.h, commitHsv]
  );

  const updateFromHue = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      commitHsv({ h: ratio * 359.9, s: hsv.s, v: hsv.v });
    },
    [hsv.s, hsv.v, commitHsv]
  );

  const supportsEyeDropper =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper === 'function';

  const handleEyeDropper = async () => {
    try {
      const EyeDropperCtor = (
        window as unknown as {
          EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> };
        }
      ).EyeDropper;
      const dropper = new EyeDropperCtor();
      const result = await dropper.open();
      if (result?.sRGBHex) {
        const picked = normalizeHex(result.sRGBHex);
        setHexDraft(picked);
        onChange(picked);
      }
    } catch {
      // user cancelled eyedropper
    }
  };

  const dimClass = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  const huePureHex = hsvToHex(hsv.h, 1, 1);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((v) => !v);
        }}
        className={`relative ${dimClass} rounded-full flex items-center justify-center transition cursor-pointer outline-none disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
          active || open
            ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]'
            : 'opacity-85 hover:opacity-100 hover:scale-110'
        }`}
        style={{
          background: active
            ? safeHex
            : 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
          border: '1px solid rgba(128,128,128,0.35)',
        }}
      >
        {active ? (
          <Check
            size={size === 'md' ? 10 : 9}
            strokeWidth={3}
            color={getColorLuminance(safeHex) > 0.5 ? '#111111' : '#ffffff'}
          />
        ) : showPlusWhenInactive ? (
          <Plus size={10} strokeWidth={3} color="#ffffff" />
        ) : null}
      </button>

      {open && (
        <ViewportPopover
          anchorEl={triggerRef.current}
          width={236}
          align={align}
          zIndex={zIndex}
          onClose={() => setOpen(false)}
          className="p-2.5 space-y-2.5"
        >
          {/* 2D Saturation / Value Color Pad */}
          <div
            ref={padRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromPad(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) updateFromPad(e.clientX, e.clientY);
            }}
            className="relative w-full h-[118px] rounded-md overflow-hidden cursor-crosshair border border-[var(--vsc-border)] touch-none"
            style={{
              backgroundColor: huePureHex,
              backgroundImage:
                'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
            }}
          >
            <span
              className="absolute w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] pointer-events-none"
              style={{
                left: `calc(${hsv.s * 100}% - 7px)`,
                top: `calc(${(1 - hsv.v) * 100}% - 7px)`,
                backgroundColor: safeHex,
              }}
            />
          </div>

          {/* Hue Spectrum Bar */}
          <div
            ref={hueRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromHue(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) updateFromHue(e.clientX);
            }}
            className="relative w-full h-3 rounded-full cursor-pointer border border-[var(--vsc-border)] touch-none"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <span
              className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border border-black/35 shadow-sm pointer-events-none"
              style={{ left: `calc(${(hsv.h / 360) * 100}% - 7px)` }}
            />
          </div>

          {/* Curated Swatches */}
          <div className="grid grid-cols-6 gap-1.5 pt-0.5">
            {swatches.map((hex) => {
              const isMatch = normalizeHex(hex) === safeHex;
              return (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => {
                    const norm = normalizeHex(hex);
                    setHexDraft(norm);
                    onChange(norm);
                  }}
                  className={`h-5 rounded-[5px] flex items-center justify-center transition cursor-pointer outline-none ${
                    isMatch
                      ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-elevated)]'
                      : 'hover:scale-105 border border-black/15'
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {isMatch && (
                    <Check
                      size={10}
                      strokeWidth={3}
                      color={getColorLuminance(hex) > 0.5 ? '#111111' : '#ffffff'}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Hex Input + Live Swatch + Optional EyeDropper */}
          <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--vsc-border)]">
            <span
              className="w-6 h-6 rounded-md border border-[var(--vsc-border-strong)] shrink-0"
              style={{ backgroundColor: safeHex }}
            />
            <input
              type="text"
              value={hexDraft}
              spellCheck={false}
              maxLength={7}
              onChange={(e) => {
                const raw = e.target.value;
                setHexDraft(raw);
                if (/^#?[0-9a-f]{6}$/i.test(raw.trim())) {
                  onChange(normalizeHex(raw));
                }
              }}
              onBlur={() => setHexDraft(normalizeHex(hexDraft, safeHex))}
              className="flex-1 min-w-0 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
            />
            {supportsEyeDropper && (
              <button
                type="button"
                onClick={() => void handleEyeDropper()}
                title="Pick color from screen"
                className="w-6 h-6 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <Pipette size={11.5} />
              </button>
            )}
          </div>
        </ViewportPopover>
      )}
    </>
  );
};
