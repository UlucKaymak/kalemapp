import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { Database, FileText, FolderPlus, LayoutDashboard } from 'lucide-react';

interface NewPageQuickMenuProps {
  anchorEl: HTMLElement;
  onClose: () => void;
  onNewNote: () => void;
  onNewCanvas: () => void;
  onNewBase: () => void;
  onNewFolder: () => void;
}

export const NewPageQuickMenu: React.FC<NewPageQuickMenuProps> = ({
  anchorEl,
  onClose,
  onNewNote,
  onNewCanvas,
  onNewBase,
  onNewFolder,
}) => {
  const { locale } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useDismissable(true, onClose, menuRef);

  useEffect(() => {
    const width = 196;
    const height = 164;
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.left),
        window.innerWidth - width - 10
      );
      const fitsBelow = rect.bottom + 6 + height <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(10, rect.top - height - 6);
      setCoords({ top, left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl]);

  if (!coords) return null;

  const items = [
    {
      id: 'note',
      label: locale === 'en' ? 'New Note' : 'Yeni Not',
      hint: '.md',
      Icon: FileText,
      run: onNewNote,
    },
    {
      id: 'canvas',
      label: locale === 'en' ? 'New Canvas' : 'Yeni Canvas',
      hint: '.canvas',
      Icon: LayoutDashboard,
      run: onNewCanvas,
    },
    {
      id: 'base',
      label: locale === 'en' ? 'New Base' : 'Yeni Base',
      hint: 'DB',
      Icon: Database,
      run: onNewBase,
    },
    {
      id: 'folder',
      label: locale === 'en' ? 'New Folder' : 'Yeni Klasör',
      hint: '',
      Icon: FolderPlus,
      run: onNewFolder,
    },
  ];

  return createPortal(
    <div
      ref={menuRef}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width: 196,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="fixed z-[170] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none notion-font-sans space-y-0.5"
    >
      {items.map((item) => {
        const Icon = item.Icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onClose();
              item.run();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Icon size={13} className="text-[var(--accent)] shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.hint && (
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
                {item.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>,
    document.body
  );
};
