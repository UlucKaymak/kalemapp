import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CanvasNode,
  CanvasPrototypeAnimation,
  CanvasPrototypeInteraction,
} from '@shared/types';
import { getAllGroupDescendants } from '@/lib/canvasLayout';
import { useI18n } from '@/lib/i18n';
import { openExternalHref } from '@/lib/vaultClient';
import {
  ArrowLeft,
  Frame,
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

const COLOR_MAP: Record<string, { bg: string; fg: string; border: string }> = {
  default: {
    bg: 'var(--vsc-elevated)',
    fg: 'var(--text-primary)',
    border: 'var(--vsc-border-strong)',
  },
  '1': { bg: '#d96b43', fg: '#ffffff', border: '#c45b36' },
  '2': { bg: '#d99a3a', fg: '#ffffff', border: '#bd832c' },
  '3': { bg: '#5f9e75', fg: '#ffffff', border: '#4e8762' },
  '4': { bg: '#4f86c6', fg: '#ffffff', border: '#3e72af' },
  '5': { bg: '#946bc9', fg: '#ffffff', border: '#7f57b4' },
  '6': { bg: '#d45d79', fg: '#ffffff', border: '#bd4a65' },
};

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

    const frameColor = COLOR_MAP[frame.color || 'default'] || COLOR_MAP.default;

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
          const palette = COLOR_MAP[node.color || 'default'] || COLOR_MAP.default;
          const interactions = node.interactions || [];
          const clickInt = interactions.find((i) => i.trigger === 'click');
          const hoverInt = interactions.find((i) => i.trigger === 'hover');
          const pressInt = interactions.find((i) => i.trigger === 'press');
          const hasAnyInt = interactions.length > 0;

          const plainText = (node.text || '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

          const radius =
            node.type === 'shape' && (node.shape === 'circle' || node.shape === 'pill')
              ? '9999px'
              : node.type === 'group'
                ? '10px'
                : '6px';

          const isTransparentText =
            node.type === 'text' && !node.sticky && (!node.color || node.color === 'default');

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
                borderRadius: radius,
                backgroundColor: isTransparentText
                  ? 'transparent'
                  : node.type === 'group'
                    ? node.color && node.color !== 'default'
                      ? palette.bg
                      : 'var(--vsc-sidebar-bg)'
                    : palette.bg,
                color: isTransparentText ? 'var(--text-primary)' : palette.fg,
                borderColor: isTransparentText ? 'transparent' : palette.border,
              }}
              className={`absolute border transition-transform ${
                hasAnyInt
                  ? 'cursor-pointer hover:brightness-105 active:scale-[0.985]'
                  : ''
              } ${
                showHotspots && hasAnyInt
                  ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent'
                  : ''
              } flex items-center justify-center overflow-hidden`}
            >
              {node.type === 'image' && node.src ? (
                <img
                  src={resolveAssetUrl(node.src)}
                  alt={node.caption || ''}
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : node.type === 'group' ? (
                <span className="absolute top-1.5 left-2.5 text-[10px] font-semibold opacity-60 pointer-events-none">
                  {node.label || ''}
                </span>
              ) : (
                <div
                  className={`w-full h-full p-2.5 text-[13px] leading-snug flex ${
                    node.type === 'shape'
                      ? 'items-center justify-center text-center font-medium'
                      : 'items-start justify-start'
                  } overflow-hidden`}
                >
                  <span className="whitespace-pre-wrap break-words">
                    {plainText || node.caption || node.url || ''}
                  </span>
                </div>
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
