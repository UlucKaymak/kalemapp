import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import {
  CREATED_TIME_FORMAT_OPTIONS,
  type NoteTemplate,
} from '@/lib/noteTemplates';
import {
  Database,
  FileText,
  FolderPlus,
  LayoutDashboard,
  SlidersHorizontal,
} from 'lucide-react';

interface NewPageQuickMenuProps {
  anchorEl: HTMLElement;
  templates?: NoteTemplate[];
  onClose: () => void;
  onNewNote: () => void;
  onNewNoteFromTemplate?: (templateId: string) => void;
  onManageTemplates?: () => void;
  onNewCanvas: () => void;
  onNewBase: () => void;
  onNewFolder: () => void;
}

export const NewPageQuickMenu: React.FC<NewPageQuickMenuProps> = ({
  anchorEl,
  templates = [],
  onClose,
  onNewNote,
  onNewNoteFromTemplate,
  onManageTemplates,
  onNewCanvas,
  onNewBase,
  onNewFolder,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useDismissable(true, onClose, menuRef);

  const quickTemplates = useMemo(
    () => templates.filter((t) => t.showInQuickMenu),
    [templates]
  );

  useEffect(() => {
    const width = 236;
    const estHeight = 176 + (quickTemplates.length > 0 ? quickTemplates.length * 30 + 62 : 0);
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.left),
        window.innerWidth - width - 10
      );
      const fitsBelow = rect.bottom + 6 + estHeight <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(10, rect.top - estHeight - 6);
      setCoords({ top, left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, quickTemplates.length]);

  if (!coords) return null;

  const items = [
    {
      id: 'note',
      label: isEn ? 'New Note' : 'Yeni Not',
      hint: '.md',
      Icon: FileText,
      run: onNewNote,
    },
    {
      id: 'canvas',
      label: isEn ? 'New Canvas' : 'Yeni Canvas',
      hint: '.canvas',
      Icon: LayoutDashboard,
      run: onNewCanvas,
    },
    {
      id: 'base',
      label: isEn ? 'New Base' : 'Yeni Base',
      hint: '.base',
      Icon: Database,
      run: onNewBase,
    },
    {
      id: 'folder',
      label: isEn ? 'New Folder' : 'Yeni Klasör',
      hint: '',
      Icon: FolderPlus,
      run: onNewFolder,
    },
  ];

  const getFormatBadge = (tpl: NoteTemplate) => {
    const found = CREATED_TIME_FORMAT_OPTIONS.find((o) => o.value === tpl.createdFormat);
    if (!found) return '';
    return isEn ? found.badgeEn : found.badgeTr;
  };

  return createPortal(
    <div
      ref={menuRef}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width: 236,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="fixed z-[170] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none notion-font-sans space-y-0.5 max-h-[80vh] overflow-y-auto"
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

      {quickTemplates.length > 0 && onNewNoteFromTemplate && (
        <>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {isEn ? 'From Template' : 'Şablondan Yeni Not'}
          </div>
          {quickTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onClose();
                onNewNoteFromTemplate(tpl.id);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <AppIcon
                  icon={tpl.icon}
                  fallback="file-text"
                  size={13}
                  className="text-[var(--accent)] shrink-0"
                />
                <span className="truncate">{tpl.name}</span>
              </span>
              <span className="text-[9.5px] font-mono-code text-[var(--text-muted)] shrink-0">
                {getFormatBadge(tpl)}
              </span>
            </button>
          ))}
        </>
      )}

      {onManageTemplates && (
        <>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
          <button
            type="button"
            onClick={() => {
              onClose();
              onManageTemplates();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
          >
            <SlidersHorizontal size={12} className="shrink-0" />
            <span className="truncate">
              {isEn ? 'Manage Templates...' : 'Şablonları Yönet...'}
            </span>
          </button>
        </>
      )}
    </div>,
    document.body
  );
};
