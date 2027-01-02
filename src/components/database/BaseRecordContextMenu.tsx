import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BasePropertyDef, NoteSummary } from '@shared/types';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { useDismissable } from '@/hooks/useDismissable';
import {
  ClipboardCopy,
  Copy,
  CornerDownRight,
  Link2,
  Maximize2,
  PanelRightOpen,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';

export interface BaseRecordContextMenuTarget {
  record: NoteSummary;
  x: number;
  y: number;
  cellProp?: { prop: BasePropertyDef; anchorEl: HTMLElement | null };
}

interface BaseRecordContextMenuProps {
  target: BaseRecordContextMenuTarget | null;
  isMembersBase?: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onOpenSidePeek: (noteId: string) => void;
  onOpenFullPage: (noteId: string) => void;
  onRename?: (noteId: string) => void;
  onAddSubItem?: (record: NoteSummary) => void;
  onEditCellProperty?: (prop: BasePropertyDef, anchorEl: HTMLElement | null) => void;
  onCopyCellValue?: (record: NoteSummary, prop?: BasePropertyDef) => void;
  onCopyRow?: (record: NoteSummary) => void;
}

export const BaseRecordContextMenu: React.FC<BaseRecordContextMenuProps> = ({
  target,
  isMembersBase = false,
  readOnly,
  onClose,
  onOpenSidePeek,
  onOpenFullPage,
  onRename,
  onAddSubItem,
  onEditCellProperty,
  onCopyCellValue,
  onCopyRow,
}) => {
  const {
    members,
    favoriteNoteIds = [],
    onToggleFavoriteNote,
    onEditMemberPermissions,
    onDuplicateNote,
    onDeleteNote,
    readOnly: workspaceReadOnly = false,
  } = useWorkspace();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);

  useDismissable(Boolean(target), onClose, menuRef);

  useLayoutEffect(() => {
    if (!target) {
      setCoords(null);
      return;
    }
    const pad = 8;
    const el = menuRef.current;
    const width = el?.offsetWidth || 216;
    const height = el?.offsetHeight || 260;
    const left = Math.max(pad, Math.min(target.x, window.innerWidth - width - pad));
    const top = Math.max(pad, Math.min(target.y, window.innerHeight - height - pad));
    setCoords({ left, top });
  }, [target]);

  if (!target) return null;

  const { record, cellProp } = target;
  const isReadOnly = readOnly ?? workspaceReadOnly;
  const canMutate = !isReadOnly && !isMembersBase;
  const isFavorite = !isMembersBase && favoriteNoteIds.includes(record.id);

  const handleCopyLink = () => {
    let text = `[[${record.name || stripInlineLinksToPlainText(record.title)}]]`;
    if (isMembersBase) {
      const m = members.find((mem) => mem.id === record.id);
      if (m) {
        text = `@[${m.name}](member:${m.handle})`;
      }
    }
    void navigator.clipboard?.writeText(text).catch(() => {});
    onClose();
  };

  const posLeft = coords?.left ?? Math.min(target.x, window.innerWidth - 224);
  const posTop = coords?.top ?? Math.min(target.y, window.innerHeight - 268);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        left: posLeft,
        top: posTop,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="kalem-pop-in fixed z-[var(--z-context-menu)] w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none"
    >
      {/* Open actions */}
      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenSidePeek(record.id);
        }}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
      >
        <PanelRightOpen size={13} className="text-[var(--text-secondary)] shrink-0" />
        <span className="truncate">
          {isEn ? 'Open in side peek' : 'Yan panelde aç'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenFullPage(record.id);
        }}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
      >
        <Maximize2 size={13} className="text-[var(--text-secondary)] shrink-0" />
        <span className="truncate">
          {isEn ? 'Open in full page' : 'Tam sayfada aç'}
        </span>
      </button>

      <div className="my-1 border-t border-[var(--vsc-border)]" />

      {/* Edit / Organization actions */}
      {isMembersBase && !isReadOnly && onEditMemberPermissions && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onEditMemberPermissions(record.id);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <ShieldCheck size={13} className="text-[var(--accent)] shrink-0" />
          <span className="truncate">
            {isEn ? 'Permissions & Member' : 'Yetkiler & Üyeyi Düzenle'}
          </span>
        </button>
      )}
      {canMutate && onRename && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onRename(record.id);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <Pencil size={13} className="text-[var(--text-secondary)] shrink-0" />
          <span className="truncate">{t('common.rename')}</span>
        </button>
      )}

      {canMutate && onAddSubItem && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onAddSubItem(record);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <CornerDownRight size={13} className="text-[var(--text-secondary)] shrink-0" />
          <span className="truncate">
            {isEn ? 'Add sub-item' : 'Alt öğe ekle'}
          </span>
        </button>
      )}

      {!isMembersBase && onToggleFavoriteNote && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onToggleFavoriteNote(record.id);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <Star
            size={13}
            fill={isFavorite ? 'currentColor' : 'none'}
            className={
              isFavorite
                ? 'text-[var(--accent)] shrink-0'
                : 'text-[var(--text-secondary)] shrink-0'
            }
          />
          <span className="truncate">
            {isFavorite
              ? isEn
                ? 'Remove from Favorites'
                : 'Favorilerden Çıkar'
              : isEn
                ? 'Add to Favorites'
                : 'Favorilere Ekle'}
          </span>
        </button>
      )}

      {onCopyCellValue && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onCopyCellValue(record, cellProp?.prop);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <ClipboardCopy size={13} className="text-[var(--text-secondary)] shrink-0" />
          <span className="truncate">
            {isEn ? 'Copy cell value' : 'Hücre değerini kopyala'}
          </span>
        </button>
      )}

      {onCopyRow && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onCopyRow(record);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <Copy size={13} className="text-[var(--text-secondary)] shrink-0" />
          <span className="truncate">
            {isEn ? 'Copy row' : 'Satırı kopyala'}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={handleCopyLink}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
      >
        <Link2 size={13} className="text-[var(--text-secondary)] shrink-0" />
        <span className="truncate">
          {isEn ? 'Copy link' : 'Bağlantıyı kopyala'}
        </span>
      </button>

      {canMutate && onDuplicateNote && (
        <button
          type="button"
          onClick={() => {
            onClose();
            void onDuplicateNote(record.id, { openTab: false });
          }}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
        >
          <Copy size={13} className="text-[var(--text-secondary)] shrink-0" />
          <span className="truncate">{t('common.duplicate')}</span>
        </button>
      )}

      {!isReadOnly && cellProp && onEditCellProperty && (
        <>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
          <button
            type="button"
            onClick={() => {
              onClose();
              onEditCellProperty(cellProp.prop, cellProp.anchorEl);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none text-left"
          >
            <SlidersHorizontal
              size={13}
              className="text-[var(--text-secondary)] shrink-0"
            />
            <span className="truncate">
              {isEn
                ? `Edit "${cellProp.prop.label}"`
                : `"${cellProp.prop.label}" özelliğini düzenle`}
            </span>
          </button>
        </>
      )}

      {canMutate && onDeleteNote && (
        <>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
          <button
            type="button"
            onClick={() => {
              onClose();
              void onDeleteNote(record.id);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 cursor-pointer outline-none text-left transition"
          >
            <Trash2 size={13} className="shrink-0" />
            <span className="truncate">{t('common.delete')}</span>
          </button>
        </>
      )}
    </div>,
    document.body
  );
};
