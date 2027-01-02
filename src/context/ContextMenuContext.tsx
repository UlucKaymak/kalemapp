import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Z_INDEX } from '@/lib/zIndex';

export interface ContextMenuItem {
  id: string;
  label?: string;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  header?: string;
  items: ContextMenuItem[];
}

interface ContextMenuContextValue {
  openContextMenu: (
    eventOrPos: React.MouseEvent | { clientX: number; clientY: number },
    items: ContextMenuItem[],
    header?: string
  ) => void;
  closeContextMenu: () => void;
}

const ContextMenuContext = createContext<ContextMenuContextValue>({
  openContextMenu: () => {},
  closeContextMenu: () => {},
});

export const useContextMenu = () => useContext(ContextMenuContext);

export const ContextMenuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const closeContextMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const openContextMenu = useCallback(
    (
      eventOrPos: React.MouseEvent | { clientX: number; clientY: number },
      items: ContextMenuItem[],
      header?: string
    ) => {
      if ('preventDefault' in eventOrPos) {
        eventOrPos.preventDefault();
        eventOrPos.stopPropagation();
      }
      const visibleItems = items.filter((item, idx, arr) => {
        if (!item.divider) return true;
        if (idx === 0 || idx === arr.length - 1) return false;
        return !arr[idx - 1].divider;
      });
      if (visibleItems.length === 0) return;

      const x = Math.min(Math.max(8, eventOrPos.clientX), Math.max(8, window.innerWidth - 230));
      const y = Math.min(
        Math.max(8, eventOrPos.clientY),
        Math.max(8, window.innerHeight - Math.min(360, visibleItems.length * 32 + 32))
      );
      setMenu({ x, y, header, items: visibleItems });
    },
    []
  );

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMenu(null);
      }
    };
    const onScroll = () => setMenu(null);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menu]);

  return (
    <ContextMenuContext.Provider value={{ openContextMenu, closeContextMenu }}>
      {children}
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'fixed',
              left: menu.x,
              top: menu.y,
              zIndex: Z_INDEX.CONTEXT_MENU,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="kalem-pop-in min-w-[210px] max-w-[280px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] py-1.5 text-xs select-none"
          >
            {menu.header && (
              <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate border-b border-[var(--vsc-border)] mb-1">
                {menu.header}
              </div>
            )}
            {menu.items.map((item) =>
              item.divider ? (
                <div key={item.id} className="my-1 border-t border-[var(--vsc-border)]" />
              ) : (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    closeContextMenu();
                    item.onClick?.();
                  }}
                  className={`px-3 py-1.5 text-left flex items-center justify-between gap-2 transition outline-none ${
                    item.disabled
                      ? 'w-full opacity-45 cursor-not-allowed text-[var(--text-muted)]'
                      : item.danger
                        ? 'mx-1.5 w-[calc(100%-0.75rem)] px-2 rounded-md bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 cursor-pointer'
                        : 'w-full text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.icon && (
                      <span className="shrink-0 opacity-85 flex items-center justify-center [&>svg]:w-[15px] [&>svg]:h-[15px]">
                        {item.icon}
                      </span>
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.shortcut && (
                    <span className="text-[12px] leading-none text-[var(--text-secondary)] opacity-75 shrink-0 font-sans tracking-wide">
                      {item.shortcut}
                    </span>
                  )}
                </button>
              )
            )}
          </div>,
          document.body
        )}
    </ContextMenuContext.Provider>
  );
};
