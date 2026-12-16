import React, { useEffect, useState } from 'react';
import type { CanvasStroke, InkToolKind } from '@shared/types';
import {
  ERASER_RADIUS_PRESETS,
  HIGHLIGHTER_OPACITY,
  HIGHLIGHTER_WIDTH_PRESETS,
  INK_COLORS,
  PEN_WIDTH_PRESETS,
  getActiveInkColorCode,
  strokeToFreehandPath,
  strokeToSvgPath,
  type InkToolSettings,
} from '@/lib/inkEngine';
import { useI18n } from '@/lib/i18n';
import {
  Check,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  PenTool,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

/**
 * Shared SVG renderer for a single ink stroke (supports uniform pen,
 * pressure-sensitive calligraphic pen ribbon, and theme-blended highlighter).
 */
export const InkStrokePath: React.FC<{
  stroke: CanvasStroke;
  dimmed?: boolean;
}> = React.memo(({ stroke, dimmed = false }) => {
  const isHighlighter = stroke.tool === 'highlighter';
  const baseOpacity = isHighlighter
    ? stroke.opacity ?? HIGHLIGHTER_OPACITY
    : stroke.opacity ?? 1;
  const finalOpacity = dimmed ? baseOpacity * 0.24 : baseOpacity;

  if (!isHighlighter) {
    const d = strokeToFreehandPath(
      stroke.points,
      stroke.width,
      stroke.pressures,
      stroke.straight
    );
    if (d) {
      return (
        <path
          d={d}
          fill={dimmed ? 'var(--crimson)' : stroke.color}
          fillOpacity={finalOpacity}
        />
      );
    }
  }

  return (
    <path
      d={strokeToSvgPath(stroke.points)}
      fill="none"
      stroke={dimmed ? 'var(--crimson)' : stroke.color}
      strokeWidth={stroke.width}
      strokeOpacity={finalOpacity}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={isHighlighter && !dimmed ? 'terracota-ink-highlighter' : undefined}
    />
  );
});

InkStrokePath.displayName = 'InkStrokePath';

interface InkToolbarProps {
  settings: InkToolSettings;
  onUpdateSettings: (patch: Partial<InkToolSettings>) => void;
  strokeCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearAll: () => void;
  onClose?: () => void;
  showVisibilityToggle?: boolean;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export const InkToolbar: React.FC<InkToolbarProps> = ({
  settings,
  onUpdateSettings,
  strokeCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearAll,
  onClose,
  showVisibilityToggle = true,
  orientation = 'horizontal',
  className = '',
}) => {
  const isVertical = orientation === 'vertical';
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Auto-cancel 2-step clear confirmation when stroke count changes or after 3.5s
  useEffect(() => {
    setConfirmingClear(false);
  }, [strokeCount]);

  useEffect(() => {
    if (!confirmingClear) return;
    const timer = window.setTimeout(() => setConfirmingClear(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmingClear]);

  const activeColorCode = getActiveInkColorCode(settings);

  const sizePresets =
    settings.tool === 'eraser'
      ? ERASER_RADIUS_PRESETS
      : settings.tool === 'highlighter'
        ? HIGHLIGHTER_WIDTH_PRESETS
        : PEN_WIDTH_PRESETS;
  const activeSize =
    settings.tool === 'eraser'
      ? settings.eraserRadius
      : settings.tool === 'highlighter'
        ? settings.highlighterWidth
        : settings.penWidth;

  const selectTool = (tool: InkToolKind) => {
    setConfirmingClear(false);
    if (tool === 'pen') {
      onUpdateSettings({
        tool: 'pen',
        lastDrawTool: 'pen',
        colorCode: settings.penColorCode || 'default',
        visible: true,
      });
    } else if (tool === 'highlighter') {
      onUpdateSettings({
        tool: 'highlighter',
        lastDrawTool: 'highlighter',
        colorCode: settings.highlighterColorCode || '3',
        visible: true,
      });
    } else {
      onUpdateSettings({ tool: 'eraser', visible: true });
    }
  };

  const selectColor = (colorCode: string) => {
    const targetTool: 'pen' | 'highlighter' =
      settings.tool === 'eraser'
        ? settings.lastDrawTool
        : settings.tool === 'highlighter'
          ? 'highlighter'
          : 'pen';
    onUpdateSettings({
      tool: targetTool,
      lastDrawTool: targetTool,
      colorCode,
      ...(targetTool === 'highlighter'
        ? { highlighterColorCode: colorCode }
        : { penColorCode: colorCode }),
      visible: true,
    });
  };

  const selectSize = (width: number) => {
    if (settings.tool === 'eraser') {
      onUpdateSettings({ eraserRadius: width });
    } else if (settings.tool === 'highlighter') {
      onUpdateSettings({ highlighterWidth: width });
    } else {
      onUpdateSettings({ penWidth: width });
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{ boxShadow: 'var(--shadow-lg)' }}
      className={`inline-flex ${
        isVertical
          ? 'flex-col items-center gap-1.5 p-1.5 rounded-lg'
          : 'flex-nowrap items-center gap-1.5 whitespace-nowrap px-2 py-1 rounded-md'
      } border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none ${className}`}
    >
      {/* Tool Switcher: Pen / Highlighter / Eraser */}
      <div
        className={`flex ${
          isVertical ? 'flex-col' : 'flex-row'
        } items-center gap-0.5 rounded-[5px] bg-[var(--vsc-sidebar-bg)] p-0.5 border border-[var(--vsc-border)]`}
      >
        <button
          type="button"
          onClick={() => selectTool('pen')}
          title={
            isEn
              ? 'Pen (B) — Hold Shift for straight line'
              : 'Kalem (B) — Düz çizgi için Shift basılı tut'
          }
          className={`flex items-center justify-center gap-1 ${
            isVertical ? 'w-7 h-7' : 'px-2 py-1'
          } rounded-[4px] transition cursor-pointer outline-none ${
            settings.tool === 'pen'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <PenTool size={13} />
          {!isVertical && (
            <span className="text-[11px] hidden md:inline">{isEn ? 'Pen' : 'Kalem'}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => selectTool('highlighter')}
          title={
            isEn
              ? 'Highlighter (H) — Hold Shift for straight highlight'
              : 'Fosforlu Kalem (H) — Düz vurgu için Shift basılı tut'
          }
          className={`flex items-center justify-center gap-1 ${
            isVertical ? 'w-7 h-7' : 'px-2 py-1'
          } rounded-[4px] transition cursor-pointer outline-none ${
            settings.tool === 'highlighter'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <Highlighter size={13} />
          {!isVertical && (
            <span className="text-[11px] hidden md:inline">
              {isEn ? 'Highlight' : 'Fosforlu'}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => selectTool('eraser')}
          title={isEn ? 'Object Eraser (E)' : 'Silgi (E)'}
          className={`flex items-center justify-center gap-1 ${
            isVertical ? 'w-7 h-7' : 'px-2 py-1'
          } rounded-[4px] transition cursor-pointer outline-none ${
            settings.tool === 'eraser'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <Eraser size={13} />
          {!isVertical && (
            <span className="text-[11px] hidden md:inline">{isEn ? 'Eraser' : 'Silgi'}</span>
          )}
        </button>
      </div>

      <span className={isVertical ? 'h-px w-5 bg-[var(--vsc-border)]' : 'w-px h-4 bg-[var(--vsc-border)]'} />

      {/* Color Swatches (per-tool color memory: Pen & Highlighter keep separate colors) */}
      <div
        className={`flex ${
          isVertical ? 'flex-col items-center gap-2 py-0.5' : 'items-center gap-1.5 px-0.5'
        } transition-opacity ${
          settings.tool === 'eraser' ? 'opacity-45 hover:opacity-100' : ''
        }`}
      >
        {!INK_COLORS.some((c) => c.code === activeColorCode) &&
          /^(#|rgb|hsl|var\()/i.test(activeColorCode) && (
            <button
              type="button"
              onClick={() => selectColor(activeColorCode)}
              title={isEn ? 'Cursor Color' : 'İmleç Rengi'}
              style={{ backgroundColor: activeColorCode }}
              className={`w-4 h-4 rounded-full cursor-pointer transition outline-none ${
                settings.tool !== 'eraser'
                  ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)] scale-110'
                  : 'opacity-80 hover:opacity-100 hover:scale-105'
              }`}
            />
          )}
        {INK_COLORS.map((c) => {
          const isSelected =
            activeColorCode === c.code && settings.tool !== 'eraser';
          return (
            <button
              key={c.code}
              type="button"
              onClick={() => selectColor(c.code)}
              title={isEn ? c.labelEn : c.labelTr}
              style={{
                backgroundColor:
                  settings.tool === 'highlighter' ? c.highlighter : c.swatch,
              }}
              className={`w-4 h-4 rounded-full cursor-pointer transition outline-none ${
                isSelected
                  ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)] scale-110'
                  : 'opacity-80 hover:opacity-100 hover:scale-105'
              }`}
            />
          );
        })}
      </div>

      {/* Size Presets (Pen thickness / Highlighter thickness / Eraser radius) */}
      <span className={isVertical ? 'h-px w-4 bg-[var(--vsc-border)]' : 'w-px h-4 bg-[var(--vsc-border)]'} />
      <div className={`flex ${isVertical ? 'flex-col' : 'flex-row'} items-center gap-0.5`}>
        {sizePresets.map((preset, idx) => {
          const isSelected = Math.abs(activeSize - preset.width) < 1;
          const dotSize = idx === 0 ? 5 : idx === 1 ? 8 : 11;
          const isEraser = settings.tool === 'eraser';
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => selectSize(preset.width)}
              title={isEn ? preset.labelEn : preset.labelTr}
              className={`w-6 h-6 rounded-[4px] flex items-center justify-center transition cursor-pointer outline-none ${
                isSelected
                  ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/60'
                  : 'hover:bg-[var(--vsc-hover)]'
              }`}
            >
              <span
                className="rounded-full block"
                style={{
                  width: dotSize,
                  height: dotSize,
                  backgroundColor: isEraser
                    ? 'transparent'
                    : isSelected
                      ? 'var(--accent)'
                      : 'var(--text-secondary)',
                  border: isEraser
                    ? `1.5px dashed ${isSelected ? 'var(--crimson)' : 'var(--text-secondary)'}`
                    : undefined,
                }}
              />
            </button>
          );
        })}
      </div>

      <span className={isVertical ? 'h-px w-4 bg-[var(--vsc-border)]' : 'w-px h-4 bg-[var(--vsc-border)]'} />

      {/* Undo / Redo */}
      <div className={`flex ${isVertical ? 'flex-col' : 'flex-row'} items-center gap-0.5`}>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title={isEn ? 'Undo (⌘Z)' : 'Geri Al (⌘Z)'}
          className={`p-1.5 rounded-[4px] transition outline-none ${
            canUndo
              ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer'
              : 'text-[var(--text-muted)]/40 cursor-not-allowed'
          }`}
        >
          <Undo2 size={13} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title={isEn ? 'Redo (⇧⌘Z)' : 'İleri Al (⇧⌘Z)'}
          className={`p-1.5 rounded-[4px] transition outline-none ${
            canRedo
              ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer'
              : 'text-[var(--text-muted)]/40 cursor-not-allowed'
          }`}
        >
          <Redo2 size={13} />
        </button>
      </div>

      {/* Show / Hide Ink Layer */}
      {showVisibilityToggle && (
        <button
          type="button"
          onClick={() => onUpdateSettings({ visible: !settings.visible })}
          title={
            settings.visible
              ? isEn
                ? 'Hide drawings'
                : 'Çizimleri gizle'
              : isEn
                ? 'Show drawings'
                : 'Çizimleri göster'
          }
          className={`p-1.5 rounded-[4px] transition cursor-pointer outline-none ${
            settings.visible
              ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              : 'text-[var(--accent)] bg-[var(--accent-soft)]'
          }`}
        >
          {settings.visible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
      )}

      {/* 2-Step Safe Clear All Strokes */}
      {strokeCount > 0 && (
        <button
          type="button"
          onClick={() => {
            if (confirmingClear) {
              setConfirmingClear(false);
              onClearAll();
            } else {
              setConfirmingClear(true);
            }
          }}
          title={
            confirmingClear
              ? isEn
                ? 'Confirm clear all'
                : 'Tümünü silmeyi onayla'
              : isEn
                ? `Clear all ${strokeCount} drawings`
                : `Tüm çizimleri temizle (${strokeCount})`
          }
          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-[4px] text-[11px] transition cursor-pointer outline-none ${
            confirmingClear
              ? 'bg-[var(--crimson)] text-white'
              : 'text-[var(--crimson)] hover:bg-[var(--crimson)]/10'
          }`}
        >
          {confirmingClear ? <Check size={12} /> : <Trash2 size={12} />}
          <span className="tabular-nums">{strokeCount}</span>
        </button>
      )}

      {/* Close Draw Mode */}
      {onClose && (
        <>
          <span className={isVertical ? 'h-px w-4 bg-[var(--vsc-border)]' : 'w-px h-4 bg-[var(--vsc-border)]'} />
          <button
            type="button"
            onClick={onClose}
            title={isEn ? 'Exit Pen Mode (Esc)' : 'Kalem Modundan Çık (Esc)'}
            className="p-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          >
            <X size={13} />
          </button>
        </>
      )}
    </div>
  );
};
