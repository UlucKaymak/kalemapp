import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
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
  onOpenRecordSidePeek?: (noteId: string) => void;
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
  onOpenRecordSidePeek,
  onRenameRecord,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onUpdateBase,
}) => {
  const { resolveAssetUrl, onOpenNote: workspaceOpenNote } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const altKeyLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      ? 'Option'
      : 'Alt';
  const activeView =
    base.views.find((v) => v.id === base.activeViewId) || base.views[0];
  const showCardCover = activeView?.cardPreview !== 'none';
  const cardSize = activeView?.cardSize || 'medium';
  const isMasonry = Boolean(activeView?.masonry);
  const showPageIcon = activeView?.showPageIcon !== false;
  const wrapTitle = activeView?.wrapTitle !== false;

  const minColPx =
    cardSize === 'small'
      ? inline
        ? 155
        : 175
      : cardSize === 'large'
        ? inline
          ? 280
          : 320
        : inline
          ? 205
          : 235;
  const minColWidth = `${minColPx}px`;

  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(960);

  useEffect(() => {
    const el = galleryContainerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMasonry, records.length]);

  const masonryColumns = useMemo(() => {
    if (!isMasonry || records.length === 0) return [];
    const gapPx = inline ? 10 : 14;
    const maxCols = Math.max(
      1,
      Math.floor((containerWidth + gapPx) / (minColPx + gapPx))
    );
    const colCount = Math.max(1, Math.min(records.length, maxCols));
    const cols: NoteSummary[][] = Array.from({ length: colCount }, () => []);
    records.forEach((rec, idx) => {
      cols[idx % colCount].push(rec);
    });
    return cols;
  }, [isMasonry, records, containerWidth, minColPx, inline]);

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
          ref={galleryContainerRef}
          style={
            isMasonry
              ? undefined
              : {
                  gridTemplateColumns: `repeat(auto-fit, minmax(${minColWidth}, 1fr))`,
                }
          }
          className={
            isMasonry
              ? `flex items-start ${inline ? 'gap-2.5' : 'gap-3.5'}`
              : `grid ${inline ? 'gap-2.5' : 'gap-4'}`
          }
        >
          {(() => {
            const renderCard = (card: NoteSummary) => {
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
                  className={`rounded-md border bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group/card flex flex-col relative ${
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
                        fallback={getNoteFallbackIcon(card)}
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
                        fallback={getNoteFallbackIcon(card)}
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
                          } font-semibold group-hover/card:text-[var(--accent)] ${
                            card.isUnresolved
                              ? 'text-[var(--text-secondary)]'
                              : 'text-[var(--text-primary)]'
                          } ${
                            wrapTitle
                              ? 'whitespace-normal break-words leading-snug'
                              : 'truncate'
                          }`}
                          title={
                            card.isUnresolved
                              ? isEn
                                ? `Unresolved — click to create .md & open full page · ${altKeyLabel}+Click: side view`
                                : `Çözümlenmemiş — açıldığında .md oluşturulur · ${altKeyLabel}+Tık: yan görünüm`
                              : undefined
                          }
                        >
                          <span
                            className={
                              card.isUnresolved
                                ? 'border-b border-dashed border-[var(--text-muted)]/60'
                                : undefined
                            }
                          >
                            <InlineLinkedText text={card.title} iconSize={inline ? 12 : 13} />
                          </span>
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
                              onOpenNote={(id, e) => onOpenRecord(id, e)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                </div>
              );
            };
            return isMasonry
              ? masonryColumns.map((col, colIdx) => (
                  <div
                    key={colIdx}
                    className={`flex-1 min-w-0 flex flex-col ${
                      inline ? 'gap-2.5' : 'gap-3.5'
                    }`}
                  >
                    {col.map(renderCard)}
                  </div>
                ))
              : records.map(renderCard);
          })()}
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
        onOpenSidePeek={(id) =>
          onOpenRecordSidePeek
            ? onOpenRecordSidePeek(id)
            : onOpenRecord(id, { altKey: true } as React.MouseEvent)
        }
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
