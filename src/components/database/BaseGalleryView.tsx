import React, { useState } from 'react';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  computeOptionRenameNotePatches,
  noteMatchesBase,
  renameOptionInBaseConfig,
} from '@shared/baseEngine';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import {
  getFallbackCoverUrl,
  resolveHdCoverUrl,
} from '@/components/editor/metMuseumCovers';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { BasePropertyCell } from './BasePropertyCell';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import { PropertyEditPopover } from './PropertyEditPopover';
import { slugifyPropertyKey } from './AddPropertyPopover';
import { Pencil } from 'lucide-react';

function hasDisplayValue(rec: NoteSummary, prop: BasePropertyDef): boolean {
  if (prop.type === 'checkbox') return true;
  if (prop.type === 'tags') return rec.tags.length > 0;
  if (
    prop.type === 'created_time' ||
    prop.type === 'last_edited_time' ||
    prop.type === 'id' ||
    prop.type === 'formula' ||
    prop.type === 'rollup' ||
    prop.type === 'button'
  ) {
    return true;
  }
  const raw = rec.frontmatter[prop.key];
  if (raw === undefined || raw === null || raw === '') return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

export interface BaseGalleryViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  inline?: boolean;
  readOnly?: boolean;
  canRenameRecord?: boolean;
  editingRecordId?: string | null;
  onEditingRecordChange?: (noteId: string | null) => void;
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onOpenRecordFull?: (noteId: string) => void;
  onRenameRecord?: (noteId: string, newTitle: string) => Promise<void>;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
  onAddOption: (propKey: string, option: BaseOption) => void;
  onUpdateBase: (nextBase: BaseConfig) => void;
}

export const BaseGalleryView: React.FC<BaseGalleryViewProps> = ({
  base,
  allBases,
  allNotes,
  records,
  visibleProps,
  inline = false,
  readOnly = false,
  canRenameRecord = false,
  editingRecordId,
  onEditingRecordChange,
  onOpenRecord,
  onOpenRecordFull,
  onRenameRecord,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onUpdateBase,
}) => {
  const { resolveAssetUrl, onOpenNote: workspaceOpenNote } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const activeView =
    base.views.find((v) => v.id === base.activeViewId) || base.views[0];
  const showCardCover = activeView?.cardPreview !== 'none';
  const cardSize = activeView?.cardSize || 'medium';
  const isMasonry = Boolean(activeView?.masonry);
  const showPageIcon = activeView?.showPageIcon !== false;
  const wrapTitle = activeView?.wrapTitle !== false;

  const minColWidth =
    cardSize === 'small'
      ? inline
        ? '155px'
        : '175px'
      : cardSize === 'large'
        ? inline
          ? '280px'
          : '320px'
        : inline
          ? '205px'
          : '235px';

  const placeholderCoverHeight =
    cardSize === 'small'
      ? 'h-24'
      : cardSize === 'large'
        ? 'h-44'
        : inline
          ? 'h-28'
          : 'h-32';

  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const [editingPropAnchor, setEditingPropAnchor] = useState<{
    key: string;
    anchorEl: HTMLElement | null;
  } | null>(null);
  const [internalEditingId, setInternalEditingId] = useState<string | null>(null);
  const activeEditingId =
    editingRecordId !== undefined ? editingRecordId : internalEditingId;
  const setEditingId = (nextId: string | null) => {
    if (onEditingRecordChange) onEditingRecordChange(nextId);
    else setInternalEditingId(nextId);
  };

  const handleUpdateOptions = (propKey: string, nextOptions: BaseOption[]) => {
    onUpdateBase({
      ...base,
      properties: base.properties.map((p) =>
        p.key === propKey ? { ...p, options: nextOptions } : p
      ),
    });
  };

  const handleRenameOption = (
    propKey: string,
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => {
    const targetProp = base.properties.find((p) => p.key === propKey);
    onUpdateBase(
      renameOptionInBaseConfig(base, propKey, nextOptions, oldValue, newValue)
    );
    if (!targetProp) return;
    const scoped = allNotes.filter((n) => noteMatchesBase(n, base));
    const patches = computeOptionRenameNotePatches(
      scoped,
      propKey,
      targetProp.type,
      oldValue,
      newValue
    );
    for (const { noteId, patch } of patches) {
      void onUpdateNoteFrontmatter(noteId, patch);
    }
  };

  const activeEditProp = editingPropAnchor
    ? base.properties.find((p) => p.key === editingPropAnchor.key) || null
    : null;

  return (
    <>
      {records.length === 0 && readOnly ? (
        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No records in this view.' : 'Bu görünümde kayıt yok.'}
        </div>
      ) : (
        <div
          style={
            isMasonry
              ? {
                  columnWidth: minColWidth,
                  columnGap: inline ? '10px' : '14px',
                }
              : {
                  gridTemplateColumns: `repeat(auto-fill, minmax(${minColWidth}, 1fr))`,
                }
          }
          className={isMasonry ? '' : `grid ${inline ? 'gap-2.5' : 'gap-4'}`}
        >
          {records.map((card) => {
            const coverVal = String(card.cover || card.frontmatter.cover || '').trim();
            const isImgCover =
              Boolean(coverVal) &&
              (coverVal.includes('/') ||
                coverVal.startsWith('http') ||
                coverVal.startsWith('data:'));
            const isEditingCard = canRenameRecord && activeEditingId === card.id;
            const displayProps = visibleProps.filter((p) => hasDisplayValue(card, p));

            return (
              <div
                key={card.id}
                data-inline-base-record-id={card.id}
                data-inline-base-record-kind="card"
                onClick={(e) => {
                  if (isEditingCard) return;
                  onOpenRecord(card.id, e);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setRecordMenuTarget({
                    record: card,
                    x: e.clientX,
                    y: e.clientY,
                  });
                }}
                className={`${
                  isMasonry ? `break-inside-avoid ${inline ? 'mb-2.5' : 'mb-3.5'}` : ''
                } rounded-md border bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group/card flex flex-col relative ${
                  recordMenuTarget?.record.id === card.id
                    ? 'border-[var(--accent)]'
                    : 'border-[var(--vsc-border)]'
                }`}
                style={{ boxShadow: 'var(--shadow-sm)' }}
              >
                {showCardCover && (
                  <div
                    className={`w-full relative overflow-hidden flex items-center justify-center ${
                      isMasonry
                        ? isImgCover
                          ? 'bg-[var(--vsc-sidebar-bg)]'
                          : coverVal
                            ? `${placeholderCoverHeight} cover-${coverVal}`
                            : `${placeholderCoverHeight} bg-[var(--vsc-sidebar-bg)]`
                        : `${placeholderCoverHeight} ${
                            coverVal && !isImgCover
                              ? `cover-${coverVal}`
                              : 'bg-[var(--vsc-sidebar-bg)]'
                          }`
                    }`}
                  >
                    {isImgCover ? (
                      <img
                        src={resolveHdCoverUrl(resolveAssetUrl(coverVal))}
                        onError={(e) => {
                          const fallback = getFallbackCoverUrl(e.currentTarget.src);
                          if (fallback && e.currentTarget.src !== fallback) {
                            e.currentTarget.src = fallback;
                          }
                        }}
                        alt={stripInlineLinksToPlainText(card.title)}
                        draggable={false}
                        className={isMasonry ? 'w-full h-auto block' : 'w-full h-full object-cover'}
                      />
                    ) : !coverVal ? (
                      <AppIcon
                        icon={card.icon}
                        fallback="file-text"
                        size={inline ? 26 : 32}
                        strokeWidth={1.5}
                        className="text-[var(--text-muted)] opacity-75"
                      />
                    ) : null}
                  </div>
                )}

                <div className={`${inline ? 'p-2.5' : 'p-3.5'} flex-1 flex flex-col`}>
                  <div className="flex items-start gap-1.5 mb-2">
                    {showPageIcon && (
                      <AppIcon
                        icon={card.icon}
                        fallback="file-text"
                        size={inline ? 13 : 14}
                        className="text-[var(--text-muted)] shrink-0 mt-0.5"
                      />
                    )}
                    {isEditingCard ? (
                      <div
                        className="flex-1 min-w-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <BaseInlineTitleEditor
                          initialTitle={card.title}
                          placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                          className={`w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] ${
                            inline ? 'text-xs' : 'text-sm'
                          } font-semibold text-[var(--text-primary)] outline-none`}
                          onCommit={async (nextTitle) => {
                            setEditingId(null);
                            await onRenameRecord?.(card.id, nextTitle);
                          }}
                          onCancel={() => setEditingId(null)}
                        />
                      </div>
                    ) : (
                      <>
                        <div
                          onDoubleClick={(e) => {
                            if (!canRenameRecord) return;
                            e.stopPropagation();
                            setEditingId(card.id);
                          }}
                          className={`flex-1 min-w-0 ${
                            inline ? 'text-xs' : 'text-sm'
                          } font-semibold text-[var(--text-primary)] group-hover/card:text-[var(--accent)] ${
                            wrapTitle
                              ? 'whitespace-normal break-words leading-snug'
                              : 'truncate'
                          }`}
                        >
                          <InlineLinkedText text={card.title} iconSize={inline ? 12 : 13} />
                        </div>
                        {canRenameRecord && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingId(card.id);
                            }}
                            className="opacity-0 group-hover/card:opacity-100 p-1 -m-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0 outline-none"
                            title={isEn ? 'Rename' : 'Adını düzenle'}
                          >
                            <Pencil size={10.5} />
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {displayProps.length > 0 && (
                    <div
                      className="flex flex-wrap items-center gap-1.5 mt-auto pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {displayProps.map((prop) => {
                        const isQuickEditable =
                          !readOnly &&
                          (prop.type === 'checkbox' ||
                            prop.type === 'status' ||
                            prop.type === 'select' ||
                            prop.type === 'priority' ||
                            prop.type === 'date');
                        return (
                          <div
                            key={prop.key}
                            className="max-w-full"
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setRecordMenuTarget({
                                record: card,
                                x: e.clientX,
                                y: e.clientY,
                                cellProp: { prop, anchorEl: e.currentTarget },
                              });
                            }}
                          >
                            <BasePropertyCell
                              note={card}
                              prop={prop}
                              allNotes={allNotes}
                              compact={!isQuickEditable}
                              suppressContextMenu
                              hideInlineEditButton
                              onUpdate={(patch) =>
                                onUpdateNoteFrontmatter(card.id, patch)
                              }
                              onAddOption={onAddOption}
                              onUpdateOptions={handleUpdateOptions}
                              onRenameOption={handleRenameOption}
                              onOpenNote={(id) => onOpenRecord(id)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingPropAnchor && activeEditProp && (
        <PropertyEditPopover
          prop={activeEditProp}
          anchorEl={editingPropAnchor.anchorEl}
          bases={allBases}
          ownerBase={base}
          isBaseProperty
          onUpdate={(updated) => {
            onUpdateBase({
              ...base,
              properties: base.properties.map((p) =>
                p.key === updated.key ? updated : p
              ),
            });
          }}
          onRenameOption={(oldVal, newVal, nextOptions) => {
            handleRenameOption(activeEditProp.key, oldVal, newVal, nextOptions);
          }}
          onDuplicate={() => {
            const newLabel = isEn
              ? `${activeEditProp.label} copy`
              : `${activeEditProp.label} kopyası`;
            const newKey = slugifyPropertyKey(
              newLabel,
              base.properties.map((p) => p.key)
            );
            const idx = base.properties.findIndex((p) => p.key === activeEditProp.key);
            const nextProps = [...base.properties];
            nextProps.splice(idx + 1, 0, {
              ...activeEditProp,
              key: newKey,
              label: newLabel,
            });
            onUpdateBase({ ...base, properties: nextProps });
          }}
          onDelete={() => {
            onUpdateBase({
              ...base,
              properties: base.properties.filter((p) => p.key !== activeEditProp.key),
            });
          }}
          onClose={() => setEditingPropAnchor(null)}
        />
      )}

      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) => onOpenRecord(id)}
        onOpenFullPage={(id) =>
          onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
        }
        onRename={canRenameRecord ? (id) => setEditingId(id) : undefined}
        onEditCellProperty={
          !readOnly
            ? (p, anchorEl) => setEditingPropAnchor({ key: p.key, anchorEl })
            : undefined
        }
      />
    </>
  );
};
