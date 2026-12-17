import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CanvasNode,
  CanvasPrototypeAnimation,
  CanvasPrototypeInteraction,
} from '@shared/types';
import { getAllGroupDescendants } from '@/lib/canvasLayout';
import {
  STICKY_PAPER_COLORS,
  getCanvasColorMeta,
} from '@/lib/canvasColors';
import { CroppedImage } from '@/components/common/ImageCropModal';
import { CanvasRichText } from './CanvasRichTextEditor';
import { useI18n } from '@/lib/i18n';
import { openExternalHref } from '@/lib/vaultClient';
import {
  ArrowLeft,
  FileText,
  Frame,
  Link2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';

interface CanvasPrototypePlayerProps {
  nodes: CanvasNode[];
  initialFrameId?: string | null;
  resolveAssetUrl: (rel: string) => string;
  onClose: () => void;
}

export const CanvasPrototypePlayer: React.FC<CanvasPrototypePlayerProps> = ({
  nodes,
  initialFrameId,
  resolveAssetUrl,
  onClose,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const frames = useMemo(
    () => nodes.filter((n) => n.type === 'group' && !n.hidden),
    [nodes]
  );

  const startFrameId = useMemo(() => {
    if (initialFrameId && frames.some((f) => f.id === initialFrameId)) {
      return initialFrameId;
    }
    const flowStart = frames.find((f) => f.isFlowStart);
    if (flowStart) return flowStart.id;
    return frames[0]?.id ?? null;
  }, [frames, initialFrameId]);

  const [history, setHistory] = useState<string[]>(() =>
    startFrameId ? [startFrameId] : []
  );
  const [overlayFrameId, setOverlayFrameId] = useState<string | null>(null);
  const [transitionAnim, setTransitionAnim] =
    useState<CanvasPrototypeAnimation>('instant');
  const [showHotspots, setShowHotspots] = useState(false);

  const activeFrameId = history[history.length - 1] ?? null;
  const activeFrame = useMemo(
    () => frames.find((f) => f.id === activeFrameId) ?? null,
    [frames, activeFrameId]
  );
  const overlayFrame = useMemo(
    () =>
      overlayFrameId ? frames.find((f) => f.id === overlayFrameId) ?? null : null,
    [frames, overlayFrameId]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (overlayFrameId) {
          setOverlayFrameId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlayFrameId, onClose]);

  const runInteraction = useCallback(
    (interaction: CanvasPrototypeInteraction) => {
      setTransitionAnim(interaction.animation || 'dissolve');
      if (interaction.action === 'back') {
        if (overlayFrameId) {
          setOverlayFrameId(null);
          return;
        }
        setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
        return;
      }
      if (interaction.action === 'url' && interaction.url) {
        openExternalHref(interaction.url);
        return;
      }
      if (interaction.action === 'overlay' && interaction.targetNodeId) {
        setOverlayFrameId(interaction.targetNodeId);
        return;
      }
      if (interaction.action === 'navigate' && interaction.targetNodeId) {
        setOverlayFrameId(null);
        setHistory((prev) => [...prev, interaction.targetNodeId!]);
      }
    },
    [overlayFrameId]
  );

  const renderFrameContent = (frame: CanvasNode) => {
    const descendants = getAllGroupDescendants(nodes, frame).filter(
      (n) => !n.hidden
    );
    // Order by z-index in original nodes array
    const zIndexMap = new Map(nodes.map((n, idx) => [n.id, idx]));
    const sortedDesc = [...descendants].sort(
      (a, b) => (zIndexMap.get(a.id) ?? 0) - (zIndexMap.get(b.id) ?? 0)
    );

    const frameColor = getCanvasColorMeta(frame.color);

    return (
      <div
        style={{
          width: frame.width,
          height: frame.height,
          backgroundColor:
            frame.color && frame.color !== 'default'
              ? frameColor.bg
              : 'var(--vsc-editor-bg)',
        }}
        className="relative rounded-xl border border-[var(--vsc-border-strong)] shadow-2xl overflow-hidden shrink-0"
      >
        {sortedDesc.map((node) => {
          const relX = node.x - frame.x;
          const relY = node.y - frame.y;
          const colorMeta = getCanvasColorMeta(node.color);
          const interactions = node.interactions || [];
          const clickInt = interactions.find((i) => i.trigger === 'click');
          const hoverInt = interactions.find((i) => i.trigger === 'hover');
          const pressInt = interactions.find((i) => i.trigger === 'press');
          const hasAnyInt = interactions.length > 0;

          const isGroup = node.type === 'group';
          const isShape = node.type === 'shape';
          const isFile = node.type === 'file';
          const isLink = node.type === 'link';
          const isImage = node.type === 'image';
          const isSticky = Boolean(node.sticky);
          const isPlainText = node.type === 'text' && !isSticky;
          const isTransparentText =
            isPlainText && (!node.color || node.color === 'default');
          const isTintedText =
            isPlainText && Boolean(node.color && node.color !== 'default');
          const isDiamondShape = isShape && node.shape === 'diamond';
          const isFlatFilled = isShape || isTintedText;

          const shapeRadius =
            isShape && (node.shape === 'circle' || node.shape === 'pill')
              ? '9999px'
              : '2px';

          const stickyBg =
            STICKY_PAPER_COLORS[node.color || '3'] || STICKY_PAPER_COLORS['3'];

          const nodeBg =
            isSticky || isDiamondShape || isTransparentText
              ? 'transparent'
              : isShape || isTintedText
                ? colorMeta.flatBg
                : isImage
                  ? 'var(--vsc-elevated)'
                  : isGroup
                    ? node.color && node.color !== 'default'
                      ? colorMeta.bg
                      : 'var(--vsc-sidebar-bg)'
                    : colorMeta.bg;

          const hasSurfaceBorder =
            isGroup ||
            isFile ||
            isLink ||
            isImage ||
            isTintedText;

          return (
            <div
              key={node.id}
              onClick={(e) => {
                if (!clickInt) return;
                e.stopPropagation();
                runInteraction(clickInt);
              }}
              onMouseEnter={() => {
                if (hoverInt) runInteraction(hoverInt);
              }}
              onPointerDown={(e) => {
                if (!pressInt) return;
                e.stopPropagation();
                runInteraction(pressInt);
              }}
              style={{
                left: relX,
                top: relY,
                width: node.width,
                height: node.height,
                borderRadius: isTintedText
                  ? '8px'
                  : isDiamondShape
                    ? '4px'
                    : isGroup || isFile || isLink || isImage
                      ? '8px'
                      : shapeRadius,
                backgroundColor: nodeBg,
                color: isFlatFilled ? colorMeta.flatFg : undefined,
                borderColor: hasSurfaceBorder
                  ? isTintedText
                    ? colorMeta.border
                    : 'var(--vsc-border)'
                  : 'transparent',
                boxShadow: isTintedText
                  ? '0 1px 3px rgba(0, 0, 0, 0.08)'
                  : undefined,
              }}
              className={`absolute transition-transform ${
                hasSurfaceBorder ? 'border border-solid' : 'border-0'
              } ${isSticky ? 'terracota-sticky-note' : ''} ${
                isFlatFilled ? 'terracota-flat-fill' : ''
              } ${isGroup ? 'opacity-95' : ''} ${
                hasAnyInt
                  ? 'cursor-pointer hover:brightness-105 active:scale-[0.985]'
                  : ''
              } ${
                showHotspots && hasAnyInt
                  ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent'
                  : ''
              } overflow-hidden`}
            >
              {isImage && node.src ? (
                <div className="w-full h-full flex flex-col rounded-lg overflow-hidden bg-[var(--vsc-sidebar-bg)]">
                  <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                    <CroppedImage
                      src={resolveAssetUrl(node.src)}
                      alt={node.caption || node.label || ''}
                      crop={node.crop}
                      fillContainer
                      className="pointer-events-none"
                    />
                  </div>
                  {node.caption && (
                    <div className="shrink-0 px-2.5 py-1.5 border-t border-[var(--vsc-border)] bg-[var(--vsc-elevated)]/90 text-center text-[11.5px] text-[var(--text-secondary)] truncate">
                      {node.caption}
                    </div>
                  )}
                </div>
              ) : isGroup ? (
                <span className="absolute top-1.5 left-2.5 text-[10px] font-semibold text-[var(--text-secondary)] opacity-75 pointer-events-none">
                  {node.label || ''}
                </span>
              ) : isLink ? (
                <div className="w-full h-full p-3 flex flex-col justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] truncate">
                    <Link2 size={12} className="text-[var(--accent)] shrink-0" />
                    <span className="truncate">{node.label || (isEn ? 'Link' : 'Bağlantı')}</span>
                  </span>
                  <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate">
                    {node.url || ''}
                  </div>
                </div>
              ) : isFile ? (
                <div className="w-full h-full flex flex-col overflow-hidden rounded-lg">
                  <div className="px-3 py-2 border-b border-[var(--vsc-border)] flex items-center gap-1.5 bg-[var(--vsc-sidebar-bg)]/60 shrink-0">
                    <FileText size={13} className="text-[var(--text-secondary)] shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {node.file?.replace(/\.(md|base)$/i, '') || (isEn ? 'Note' : 'Not')}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  {isSticky && (
                    <div className="terracota-sticky-paper absolute inset-0 pointer-events-none">
                      <div
                        className="terracota-sticky-sheet absolute inset-0"
                        style={{ backgroundColor: stickyBg }}
                      />
                      <div
                        className="terracota-sticky-fold absolute bottom-0 right-0 w-[20px] h-[20px]"
                        style={{
                          backgroundColor: stickyBg,
                          backgroundImage:
                            'linear-gradient(135deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.18) 100%)',
                        }}
                      />
                    </div>
                  )}
                  {isDiamondShape && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <path
                        d="M 45 5 Q 50 0 55 5 L 95 45 Q 100 50 95 55 L 55 95 Q 50 100 45 95 L 5 55 Q 0 50 5 45 Z"
                        fill={colorMeta.flatBg}
                      />
                    </svg>
                  )}
                  <div
                    className={`relative z-10 w-full h-full flex ${
                      isSticky
                        ? 'px-3.5 pt-5 pb-4'
                        : isDiamondShape
                          ? 'px-7 py-5'
                          : 'p-3'
                    } ${
                      isShape
                        ? 'items-center justify-center text-center'
                        : 'flex-col items-stretch'
                    } overflow-hidden pointer-events-none`}
                  >
                    <CanvasRichText
                      value={node.text || ''}
                      isEditing={false}
                      centered={isShape}
                      placeholder=""
                      onChange={() => {}}
                      onExitEdit={() => {}}
                    />
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const animClass =
    transitionAnim === 'dissolve'
      ? 'animate-fade-in'
      : transitionAnim === 'slide-left'
        ? 'transition-all duration-200'
        : '';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[500] bg-black/55 backdrop-blur-[2px] flex flex-col"
    >
      {/* Interactive Stage */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-8 pb-16 relative">
        {activeFrame ? (
          <div
            key={activeFrame.id}
            onClick={(e) => e.stopPropagation()}
            className={`relative ${animClass}`}
          >
            {renderFrameContent(activeFrame)}
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="text-center text-[var(--text-primary)] bg-[var(--vsc-elevated)] border border-[var(--vsc-border-strong)] rounded-lg px-6 py-5 shadow-lg space-y-2 max-w-sm"
          >
            <Frame size={24} className="mx-auto text-[var(--text-muted)]" />
            <div className="text-xs font-semibold">
              {isEn ? 'No Frames / Boards found' : 'Henüz Çerçeve (Frame) yok'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {isEn
                ? 'Create Frames (F) and add Prototype interactions in the Right Panel to preview interactive flows.'
                : 'Etkileşimli akışları önizlemek için Çerçeve (F) oluşturup Sağ Panelden Prototip etkileşimleri ekleyin.'}
            </div>
          </div>
        )}

        {/* Overlay Modal Frame */}
        {overlayFrame && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setOverlayFrameId(null);
            }}
            className="fixed inset-0 z-20 bg-black/45 flex items-center justify-center p-6"
          >
            <div onClick={(e) => e.stopPropagation()} className="relative">
              {renderFrameContent(overlayFrame)}
            </div>
          </div>
        )}
      </div>

      {/* Compact Floating Control Bar (matching Canvas bar design) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-md)' }}
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
      >
        {frames.length > 1 && (
          <>
            <select
              value={activeFrameId || ''}
              onChange={(e) => {
                if (!e.target.value) return;
                setOverlayFrameId(null);
                setHistory([e.target.value]);
              }}
              className="h-6 px-1.5 rounded bg-transparent hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] outline-none cursor-pointer max-w-[140px] truncate"
              title={isEn ? 'Switch Frame' : 'Çerçeve Değiştir'}
            >
              {frames.map((f) => (
                <option
                  key={f.id}
                  value={f.id}
                  className="bg-[var(--vsc-elevated)] text-[var(--text-primary)]"
                >
                  {f.label || (isEn ? 'Frame' : 'Çerçeve')}
                  {f.isFlowStart ? ' ★' : ''}
                </option>
              ))}
            </select>
            <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
          </>
        )}

        <button
          type="button"
          disabled={history.length <= 1 && !overlayFrameId}
          onClick={() => {
            if (overlayFrameId) {
              setOverlayFrameId(null);
            } else {
              setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
            }
          }}
          className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer outline-none"
          title={isEn ? 'Back' : 'Geri'}
        >
          <ArrowLeft size={12} />
        </button>

        <button
          type="button"
          onClick={() => {
            setOverlayFrameId(null);
            if (startFrameId) setHistory([startFrameId]);
          }}
          className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          title={isEn ? 'Restart flow' : 'Baştan başlat'}
        >
          <RotateCcw size={11.5} />
        </button>

        <button
          type="button"
          onClick={() => setShowHotspots((v) => !v)}
          className={`w-6 h-6 rounded flex items-center justify-center transition cursor-pointer outline-none ${
            showHotspots
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
          title={isEn ? 'Highlight interactive elements' : 'Etkileşimli alanları göster'}
        >
          <Sparkles size={11.5} />
        </button>

        <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />

        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          title={isEn ? 'Close (Esc)' : 'Kapat (Esc)'}
        >
          <X size={12.5} />
        </button>
      </div>
    </div>
  );
};
