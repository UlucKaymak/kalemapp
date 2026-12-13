import React from 'react';
import type { CanvasStroke, InkToolKind } from '@shared/types';
import {
  HIGHLIGHTER_OPACITY,
  HIGHLIGHTER_WIDTH_PRESETS,
  INK_COLORS,
  PEN_WIDTH_PRESETS,
  hasPressureVariation,
  strokeToPressureOutlinePath,
  strokeToSvgPath,
  type InkToolSettings,
} from '@/lib/inkEngine';
import { useI18n } from '@/lib/i18n';
import {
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
 * pressure-sensitive calligraphic pen ribbon, and translucent highlighter).
 */
export const InkStrokePath: React.FC<{
  stroke: CanvasStroke;
  dimmed?: boolean;
}> = React.memo(({ stroke, dimmed = false }) => {
  const isHighlighter = stroke.tool === 'highlighter';
  const baseOpacity = isHighlighter
    ? stroke.opacity ?? HIGHLIGHTER_OPACITY
    : stroke.opacity ?? 1;
  const finalOpacity = dimmed ? baseOpacity * 0.28 : baseOpacity;

  if (
    !isHighlighter &&
    stroke.pressures &&
    stroke.pressures.length === stroke.points.length &&
    hasPressureVariation(stroke.pressures)
  ) {
    const d = strokeToPressureOutlinePath(
      stroke.points,
      stroke.width,
      stroke.pressures
    );
    return <path d={d} fill={stroke.color} fillOpacity={finalOpacity} />;
  }

  return (
    <path
      d={strokeToSvgPath(stroke.points)}
      fill="none"
      stroke={stroke.color}
      strokeWidth={stroke.width}
      strokeOpacity={finalOpacity}
      strokeLinecap="round"
      strokeLinejoin="round"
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
  className = '',
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const widthPresets =
    settings.tool === 'highlighter' ? HIGHLIGHTER_WIDTH_PRESETS : PEN_WIDTH_PRESETS;
  const activeWidth =
    settings.tool === 'highlighter' ? settings.highlighterWidth : settings.penWidth;

  const selectTool = (tool: InkToolKind) => {
    if (tool === 'pen' || tool === 'highlighter') {
      onUpdateSettings({ tool, lastDrawTool: tool, visible: true });
    } else {
      onUpdateSettings({ tool, visible: true });
    }
  };

  const selectColor = (colorCode: string) => {
    if (settings.tool === 'eraser') {
      onUpdateSettings({
        colorCode,
        tool: settings.lastDrawTool,
        visible: true,
      });
    } else {
      onUpdateSettings({ colorCode, visible: true });
    }
  };

  const selectWidth = (width: number) => {
    if (settings.tool === 'highlighter') {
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
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 backdrop-blur-md text-xs select-none ${className}`}
    >
      {/* Tool Switcher: Pen / Highlighter / Eraser */}
      <div className="flex items-center gap-0.5 rounded-xl bg-[var(--vsc-sidebar-bg)] p-0.5 border border-[var(--vsc-border)]">
        <button
          type="button"
          onClick={() => selectTool('pen')}
          title={isEn ? 'Pen (P)' : 'Kalem (P)'}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition cursor-pointer outline-none ${
            settings.tool === 'pen'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <PenTool size={12} />
          <span className="text-[11px]">{isEn ? 'Pen' : 'Kalem'}</span>
        </button>
        <button
          type="button"
          onClick={() => selectTool('highlighter')}
          title={isEn ? 'Highlighter (H)' : 'Fosforlu Kalem (H)'}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition cursor-pointer outline-none ${
            settings.tool === 'highlighter'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <Highlighter size={12} />
          <span className="text-[11px]">{isEn ? 'Highlight' : 'Fosforlu'}</span>
        </button>
        <button
          type="button"
          onClick={() => selectTool('eraser')}
          title={isEn ? 'Object Eraser (E)' : 'Silgi (E)'}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition cursor-pointer outline-none ${
            settings.tool === 'eraser'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <Eraser size={12} />
          <span className="text-[11px]">{isEn ? 'Eraser' : 'Silgi'}</span>
        </button>
      </div>

      <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

      {/* Color Swatches */}
      <div
        className={`flex items-center gap-1.5 px-0.5 transition-opacity ${
          settings.tool === 'eraser' ? 'opacity-45 hover:opacity-100' : ''
        }`}
      >
        {INK_COLORS.map((c) => {
          const isSelected =
            settings.colorCode === c.code && settings.tool !== 'eraser';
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

      {/* Thickness Presets (when Pen or Highlighter active) */}
      {settings.tool !== 'eraser' && (
        <>
          <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
          <div className="flex items-center gap-1">
            {widthPresets.map((preset, idx) => {
              const isSelected = Math.abs(activeWidth - preset.width) < 0.5;
              const dotSize = idx === 0 ? 5 : idx === 1 ? 8 : 11;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectWidth(preset.width)}
                  title={isEn ? preset.labelEn : preset.labelTr}
                  className={`w-6 h-6 rounded-lg flex items-center justify-center transition cursor-pointer outline-none ${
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
                      backgroundColor: isSelected
                        ? 'var(--accent)'
                        : 'var(--text-secondary)',
                    }}
                  />
                </button>
              );
            })}
          </div>
        </>
      )}

      <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

      {/* Undo / Redo */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title={isEn ? 'Undo (⌘Z)' : 'Geri Al (⌘Z)'}
          className={`p-1.5 rounded-lg transition outline-none ${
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
          className={`p-1.5 rounded-lg transition outline-none ${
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
          className={`p-1.5 rounded-lg transition cursor-pointer outline-none ${
            settings.visible
              ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              : 'text-[var(--accent)] bg-[var(--accent-soft)]'
          }`}
        >
          {settings.visible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
      )}

      {/* Clear All Strokes */}
      {strokeCount > 0 && (
        <button
          type="button"
          onClick={onClearAll}
          title={
            isEn
              ? `Clear all ${strokeCount} drawings`
              : `Tüm çizimleri temizle (${strokeCount})`
          }
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] text-[var(--crimson)] hover:bg-[var(--crimson)]/10 transition cursor-pointer outline-none"
        >
          <Trash2 size={12} />
          <span className="tabular-nums">{strokeCount}</span>
        </button>
      )}

      {/* Close Draw Mode */}
      {onClose && (
        <>
          <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
          <button
            type="button"
            onClick={onClose}
            title={isEn ? 'Exit Pen Mode (Esc)' : 'Kalem Modundan Çık (Esc)'}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          >
            <X size={13} />
          </button>
        </>
      )}
    </div>
  );
};
