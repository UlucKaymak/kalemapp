import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDismissable } from '@/hooks/useDismissable';

export type CanvasContextMenuItem =
  | {
      kind: 'divider';
      id: string;
    }
  | {
      kind?: 'item';
      id: string;
      label: string;
      shortcut?: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      onClick: () => void;
    };

/**
 * Viewport-clamped right-click context menu for Canvas background, nodes, and edges.
 */
export const CanvasContextMenu: React.FC<{
  position: { x: number; y: number } | null;
  items: CanvasContextMenuItem[];
  onClose: () => void;
}> = ({ position, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: -9999,
    top: -9999,
    ready: false,
  });

  useDismissable(Boolean(position), onClose, menuRef);

  useLayoutEffect(() => {
    if (!position) return;
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 216;
    const h = el?.offsetHeight ?? 260;
    const pad = 10;
    const left = Math.min(
      Math.max(pad, position.x),
      Math.max(pad, window.innerWidth - w - pad)
    );
    const top = Math.min(
      Math.max(pad, position.y),
      Math.max(pad, window.innerHeight - h - pad)
    );
    setCoords({ left, top, ready: true });
  }, [position, items.length]);

  if (!position || items.length === 0) return null;

  return createPortal(
    <div
      ref={menuRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: coords.left,
        top: coords.top,
        zIndex: 270,
        boxShadow: 'var(--shadow-lg)',
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="fixed min-w-[208px] max-w-[260px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none kalem-font-sans"
    >
      {items.map((item) => {
        if (item.kind === 'divider') {
          return (
            <div
              key={item.id}
              className="my-1 border-t border-[var(--vsc-border)]"
            />
          );
        }
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick();
            }}
            className={`w-full flex items-center justify-between gap-3 px-2 py-1.5 rounded-md text-left text-[11.5px] transition outline-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              item.danger
                ? 'bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20'
                : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {item.icon && (
                <span className="shrink-0 opacity-85">{item.icon}</span>
              )}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
                {item.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>,
    document.body
  );
};
