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
  Play,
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
    <div className="fixed inset-0 z-[500] bg-black/80 backdrop-blur-sm flex flex-col">
      {/* Top Prototype Toolbar */}
      <div className="h-11 px-4 border-b border-white/10 bg-[#141416] text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Play size={14} className="text-[var(--accent)] shrink-0" />
          <span className="text-xs font-semibold tracking-wide">
            {isEn ? 'Prototype Player' : 'Prototip Oynatıcı'}
          </span>

          {frames.length > 0 && (
            <select
              value={activeFrameId || ''}
              onChange={(e) => {
                if (!e.target.value) return;
                setOverlayFrameId(null);
                setHistory([e.target.value]);
              }}
              className="ml-2 px-2 py-1 rounded bg-white/10 border border-white/15 text-xs text-white outline-none cursor-pointer"
            >
              {frames.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#1e1e22] text-white">
                  {f.label || (isEn ? 'Frame' : 'Çerçeve')}
                  {f.isFlowStart ? ' ★' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5">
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
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs bg-white/10 hover:bg-white/20 disabled:opacity-35 cursor-pointer"
          >
            <ArrowLeft size={12} />
            <span>{isEn ? 'Back' : 'Geri'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOverlayFrameId(null);
              if (startFrameId) setHistory([startFrameId]);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>{isEn ? 'Restart' : 'Yeniden'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer transition ${
              showHotspots
                ? 'bg-sky-500/30 text-sky-300 border border-sky-400/50'
                : 'bg-white/10 hover:bg-white/20'
            }`}
            title={isEn ? 'Highlight interactive elements' : 'Etkileşimli alanları göster'}
          >
            <Sparkles size={12} />
            <span>{isEn ? 'Hotspots' : 'Alanlar'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="ml-2 p-1.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Esc"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Interactive Stage */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-8 relative">
        {activeFrame ? (
          <div key={activeFrame.id} className={`relative ${animClass}`}>
            {renderFrameContent(activeFrame)}
          </div>
        ) : (
          <div className="text-center text-white/70 space-y-2 max-w-sm">
            <Frame size={28} className="mx-auto opacity-60" />
            <div className="text-sm font-medium">
              {isEn ? 'No Frames / Boards found' : 'Henüz Çerçeve (Frame) yok'}
            </div>
            <div className="text-xs text-white/50">
              {isEn
                ? 'Create Frames (F) and add Prototype interactions in the Right Panel to preview interactive flows.'
                : 'Etkileşimli akışları önizlemek için Çerçeve (F) oluşturup Sağ Panelden Prototip etkileşimleri ekleyin.'}
            </div>
          </div>
        )}

        {/* Overlay Modal Frame */}
        {overlayFrame && (
          <div
            onClick={() => setOverlayFrameId(null)}
            className="fixed inset-0 top-11 z-20 bg-black/55 flex items-center justify-center p-6"
          >
            <div onClick={(e) => e.stopPropagation()} className="relative">
              {renderFrameContent(overlayFrame)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
