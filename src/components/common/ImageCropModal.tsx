import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ImageCropRect } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import { Check, Crop, RotateCcw, X } from 'lucide-react';

export function isCropped(crop?: ImageCropRect | null): crop is ImageCropRect {
  if (!crop) return false;
  return (
    crop.x > 0.2 ||
    crop.y > 0.2 ||
    crop.w < 99.8 ||
    crop.h < 99.8
  );
}

export function normalizeCrop(crop?: ImageCropRect | null): ImageCropRect | null {
  if (!crop) return null;
  const x = Math.round(Math.min(95, Math.max(0, crop.x)) * 10) / 10;
  const y = Math.round(Math.min(95, Math.max(0, crop.y)) * 10) / 10;
  const w = Math.round(Math.min(100 - x, Math.max(5, crop.w)) * 10) / 10;
  const h = Math.round(Math.min(100 - y, Math.max(5, crop.h)) * 10) / 10;
  const next = { x, y, w, h };
  return isCropped(next) ? next : null;
}

export function parseImageCrop(raw?: string | null): ImageCropRect | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^crop=/i, '');
  const parts = cleaned.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  return normalizeCrop({ x: parts[0], y: parts[1], w: parts[2], h: parts[3] });
}

export function serializeImageCrop(crop?: ImageCropRect | null): string {
  const norm = normalizeCrop(crop);
  if (!norm) return '';
  return `${norm.x},${norm.y},${norm.w},${norm.h}`;
}

interface CroppedImageProps {
  src: string;
  alt?: string;
  crop?: ImageCropRect | null;
  maxHeight?: number;
  fillContainer?: boolean;
  className?: string;
}

/**
 * Renders an image with pixel-accurate non-destructive percentage cropping.
 * Works identically for local _assets files, data URIs, and remote HTTPS URLs.
 */
export const CroppedImage: React.FC<CroppedImageProps> = ({
  src,
  alt = '',
  crop,
  maxHeight = 520,
  fillContainer = false,
  className = '',
}) => {
  const [natRatio, setNatRatio] = useState<number>(16 / 9);
  const activeCrop = normalizeCrop(crop);

  if (!activeCrop) {
    return (
      <img
        src={src}
        alt={alt}
        draggable={false}
        onLoad={(e) => {
          const nw = e.currentTarget.naturalWidth;
          const nh = e.currentTarget.naturalHeight;
          if (nw > 0 && nh > 0) setNatRatio(nw / nh);
        }}
        style={fillContainer ? undefined : { maxHeight }}
        className={
          fillContainer
            ? `w-full h-full object-contain select-none ${className}`
            : `max-w-full mx-auto block object-contain select-none ${className}`
        }
      />
    );
  }

  const croppedRatio = (natRatio * activeCrop.w) / activeCrop.h;

  if (fillContainer) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center overflow-hidden ${className}`}
      >
        <div
          style={{
            aspectRatio: `${croppedRatio}`,
            maxWidth: '100%',
            maxHeight: '100%',
            width: croppedRatio >= 1 ? '100%' : 'auto',
            height: croppedRatio < 1 ? '100%' : 'auto',
          }}
          className="relative overflow-hidden"
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            onLoad={(e) => {
              const nw = e.currentTarget.naturalWidth;
              const nh = e.currentTarget.naturalHeight;
              if (nw > 0 && nh > 0) setNatRatio(nw / nh);
            }}
            style={{
              width: `${(100 / activeCrop.w) * 100}%`,
              height: `${(100 / activeCrop.h) * 100}%`,
              maxWidth: 'none',
              maxHeight: 'none',
              transform: `translate(-${activeCrop.x}%, -${activeCrop.y}%)`,
              transformOrigin: '0 0',
            }}
            className="block select-none pointer-events-none"
          />
        </div>
      </div>
    );
  }

  // Block mode (inside NoteEditor / Canvas rich cards): preserve cropped aspect ratio cleanly
  const maxWidthForHeight = Math.round(maxHeight * croppedRatio);
  return (
    <div
      style={{
        aspectRatio: `${croppedRatio}`,
        maxHeight,
        maxWidth: `min(100%, ${maxWidthForHeight}px)`,
        width: '100%',
      }}
      className={`relative mx-auto overflow-hidden ${className}`}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        onLoad={(e) => {
          const nw = e.currentTarget.naturalWidth;
          const nh = e.currentTarget.naturalHeight;
          if (nw > 0 && nh > 0) setNatRatio(nw / nh);
        }}
        style={{
          width: `${(100 / activeCrop.w) * 100}%`,
          height: `${(100 / activeCrop.h) * 100}%`,
          maxWidth: 'none',
          maxHeight: 'none',
          transform: `translate(-${activeCrop.x}%, -${activeCrop.y}%)`,
          transformOrigin: '0 0',
        }}
        className="block select-none pointer-events-none"
      />
    </div>
  );
};

type AspectPreset = { id: string; label: string; labelEn?: string; ratio: number | null };

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Serbest', labelEn: 'Free', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

type DragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface ImageCropModalProps {
  src: string;
  initialCrop?: ImageCropRect | null;
  onApply: (crop: ImageCropRect | null, naturalAspect?: number) => void;
  onClose: () => void;
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  src,
  initialCrop,
  onApply,
  onClose,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [crop, setCrop] = useState<ImageCropRect>(
    initialCrop ? { ...initialCrop } : { x: 0, y: 0, w: 100, h: 100 }
  );
  const [aspectId, setAspectId] = useState<string>('free');
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 16, h: 9 });
  const stageRef = useRef<HTMLDivElement | null>(null);

  const activePreset = ASPECT_PRESETS.find((p) => p.id === aspectId) || ASPECT_PRESETS[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onApply(normalizeCrop(crop), natSize.w / Math.max(1, natSize.h));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [crop, natSize, onApply, onClose]);

  const applyAspectPreset = (preset: AspectPreset) => {
    setAspectId(preset.id);
    if (!preset.ratio) return;
    const natRatio = natSize.w / Math.max(1, natSize.h);
    // In % coordinates: (w / h) * natRatio = targetRatio  =>  w / h = targetRatio / natRatio
    const pctRatio = preset.ratio / natRatio;
    let w = 100;
    let h = w / pctRatio;
    if (h > 100) {
      h = 100;
      w = h * pctRatio;
    }
    const x = (100 - w) / 2;
    const y = (100 - h) / 2;
    setCrop({
      x: Math.max(0, x),
      y: Math.max(0, y),
      w: Math.min(100, w),
      h: Math.min(100, h),
    });
  };

  const startDrag = (e: React.PointerEvent, handle: DragHandle) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...crop };
    const natRatio = natSize.w / Math.max(1, natSize.h);
    const lockedPctRatio = activePreset.ratio ? activePreset.ratio / natRatio : null;
    const MIN_PCT = 6;

    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;

      if (handle === 'move') {
        const nx = Math.min(100 - orig.w, Math.max(0, orig.x + dx));
        const ny = Math.min(100 - orig.h, Math.max(0, orig.y + dy));
        setCrop({ ...orig, x: nx, y: ny });
        return;
      }

      let left = orig.x;
      let right = orig.x + orig.w;
      let top = orig.y;
      let bottom = orig.y + orig.h;

      if (handle.includes('w')) left = Math.min(right - MIN_PCT, Math.max(0, orig.x + dx));
      if (handle.includes('e')) right = Math.max(left + MIN_PCT, Math.min(100, orig.x + orig.w + dx));
      if (handle.includes('n')) top = Math.min(bottom - MIN_PCT, Math.max(0, orig.y + dy));
      if (handle.includes('s')) bottom = Math.max(top + MIN_PCT, Math.min(100, orig.y + orig.h + dy));

      if (lockedPctRatio) {
        const w = right - left;
        const h = bottom - top;
        const isVerticalOnly = handle === 'n' || handle === 's';
        if (isVerticalOnly) {
          let newW = h * lockedPctRatio;
          const cx = (left + right) / 2;
          if (newW > 100) {
            newW = 100;
            const clampedH = newW / lockedPctRatio;
            if (handle === 'n') top = bottom - clampedH;
            else bottom = top + clampedH;
          }
          left = Math.min(100 - newW, Math.max(0, cx - newW / 2));
          right = left + newW;
        } else {
          let newH = w / lockedPctRatio;
          if (handle.includes('n')) {
            if (bottom - newH < 0) {
              newH = bottom;
              const clampedW = newH * lockedPctRatio;
              if (handle.includes('w')) left = right - clampedW;
              else right = left + clampedW;
            }
            top = bottom - newH;
          } else {
            if (top + newH > 100) {
              newH = 100 - top;
              const clampedW = newH * lockedPctRatio;
              if (handle.includes('w')) left = right - clampedW;
              else right = left + clampedW;
            }
            bottom = top + newH;
          }
        }
      }

      setCrop({
        x: Math.max(0, left),
        y: Math.max(0, top),
        w: Math.max(MIN_PCT, right - left),
        h: Math.max(MIN_PCT, bottom - top),
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 select-none notion-font-sans"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{ boxShadow: 'var(--shadow-lg)' }}
        className="w-full max-w-[740px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden flex flex-col"
      >
        {/* Modal Header */}
        <div className="px-4 py-2.5 border-b border-[var(--vsc-border)] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <Crop size={14} className="text-[var(--accent)]" />
            <span>{isEn ? 'Crop Image' : 'Görseli Kırp'}</span>
          </div>

          {/* Aspect Ratio Presets */}
          <div className="flex items-center gap-1">
            {ASPECT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyAspectPreset(p)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition outline-none ${
                  aspectId === p.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
              >
                {isEn && p.labelEn ? p.labelEn : p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
            title={isEn ? 'Close (Esc)' : 'Kapat (Esc)'}
          >
            <X size={14} />
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div className="p-5 bg-[var(--vsc-bg)]/85 flex items-center justify-center min-h-[300px] max-h-[68vh] overflow-hidden">
          <div ref={stageRef} className="relative inline-block overflow-hidden rounded-md">
            <img
              src={src}
              alt={isEn ? 'Crop preview' : 'Kırpma önizleme'}
              draggable={false}
              onLoad={(e) => {
                const nw = e.currentTarget.naturalWidth;
                const nh = e.currentTarget.naturalHeight;
                if (nw > 0 && nh > 0) setNatSize({ w: nw, h: nh });
              }}
              className="block max-w-[660px] max-h-[58vh] object-contain pointer-events-none"
            />

            {/* Crop Selection Box with Darkened Outer Scrim */}
            <div
              onPointerDown={(e) => startDrag(e, 'move')}
              style={{
                left: `${crop.x}%`,
                top: `${crop.y}%`,
                width: `${crop.w}%`,
                height: `${crop.h}%`,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
              }}
              className="absolute border-[1.5px] border-white cursor-move"
            >
              {/* Rule of Thirds Grid */}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
              </div>

              {/* 4 Corner Handles */}
              <div
                onPointerDown={(e) => startDrag(e, 'nw')}
                className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-black/40 cursor-nwse-resize shadow"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'ne')}
                className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-black/40 cursor-nesw-resize shadow"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'sw')}
                className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-black/40 cursor-nesw-resize shadow"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'se')}
                className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-black/40 cursor-nwse-resize shadow"
              />

              {/* 4 Edge Handles */}
              <div
                onPointerDown={(e) => startDrag(e, 'n')}
                className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white/95 border border-black/30 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 's')}
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white/95 border border-black/30 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'w')}
                className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-6 rounded-full bg-white/95 border border-black/30 cursor-ew-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'e')}
                className="absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-6 rounded-full bg-white/95 border border-black/30 cursor-ew-resize"
              />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--vsc-border)] flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => {
              setAspectId('free');
              setCrop({ x: 0, y: 0, w: 100, h: 100 });
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          >
            <RotateCcw size={12} />
            <span>{isEn ? 'Reset' : 'Sıfırla'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            >
              {isEn ? 'Cancel' : 'İptal'}
            </button>
            <button
              type="button"
              onClick={() =>
                onApply(normalizeCrop(crop), natSize.w / Math.max(1, natSize.h))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:opacity-95 transition cursor-pointer outline-none"
            >
              <Check size={13} />
              <span>{isEn ? 'Apply Crop' : 'Kırpmayı Uygula'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
