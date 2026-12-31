import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BacklinkEntry,
  BaseConfig,
  CanvasColorCode,
  CanvasDocument,
  CanvasFlexJustify,
  CanvasLayoutMode,
  CanvasNode,
  CanvasPrototypeAction,
  CanvasPrototypeAnimation,
  CanvasPrototypeInteraction,
  CanvasPrototypeTrigger,
  GoogleCalendarSyncMeta,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  TagCount,
  UnlinkedMentionEntry,
  VaultTaskEntry,
} from '@shared/types';
import {
  applyAutoLayout,
  buildCanvasLayerTree,
  findImmediateParentGroup,
  getAllGroupDescendants,
  groupAndAutoLayout,
  isNodeInsideGroup,
  reflowFramesWithLayout,
  wrapSelectionInGroup,
  type CanvasAutoLayoutAlign,
} from '@/lib/canvasLayout';
import {
  extractLocalAssets,
  extractTasks,
  getNoteLinkTarget,
  resolveNoteByTarget,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import { getBaseSourceFolder, noteMatchesBase } from '@shared/baseEngine';
import { useI18n } from '@/lib/i18n';
import { formatEditedAgo } from '@/lib/timeFormat';
import { AppIcon } from '@/components/common/AppIcon';
import { GoogleCalendarSyncPopover } from '@/components/database/GoogleCalendarSyncPopover';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  CalendarOff,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Columns3,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Frame,
  Group,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  ListTree,
  Lock,
  Minus,
  Network,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';

export type InspectorContext =
  | { kind: 'note'; note: NoteDocument }
  | { kind: 'canvas'; canvas: CanvasDocument }
  | { kind: 'database'; base: BaseConfig }
  | { kind: 'graph' }
  | { kind: 'overview' };

interface InspectorPanelProps {
  width: number;
  context: InspectorContext;
  allNotes: NoteSummary[];
  allBases: BaseConfig[];
  allTags: TagCount[];
  allBacklinks: Record<string, BacklinkEntry[]>;
  allTasks: VaultTaskEntry[];
  unlinkedMentions: UnlinkedMentionEntry[];
  canvasCount: number;
  canEdit?: boolean;
  resolveAssetUrl?: (rel: string) => string;
  onResize: (nextWidth: number) => void;
  onClose: () => void;
  onOpenNote: (noteId: string) => void;
  onNavigateWikilink: (target: string) => void;
  onOpenLocalGraph: () => void;
  onScrollToHeading: (noteId: string, headingIndex: number, headingText: string) => void;
  onLinkUnlinkedMention: (
    sourceNoteId: string,
    targetTitle: string,
    targetPath?: string
  ) => void;
  onToggleTask: (task: VaultTaskEntry) => void;
  onSelectTag?: (tag: string) => void;
  onOpenAsset?: (relPath: string) => void;
  onFocusCanvasNode?: (canvasId: string, nodeId: string) => void;
  onUpdateCanvasNodeColor?: (
    canvasId: string,
    nodeId: string,
    color: CanvasColorCode
  ) => void;
  onUpdateCanvasNodes?: (
    canvasId: string,
    updater: (nodes: CanvasNode[]) => CanvasNode[]
  ) => void;
  onUpdateBaseConfig?: (config: BaseConfig) => void;
  onUpdateNoteFrontmatter?: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateBaseRecord?: (
    base: BaseConfig,
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
  onOpenBottomTab?: (tab: 'tasks' | 'scratchpad' | 'health' | 'activity') => void;
}

const CANVAS_SWATCHES: { code: CanvasColorCode; hex: string }[] = [
  { code: 'default', hex: 'var(--vsc-border-strong)' },
  { code: '1', hex: '#d96b43' },
  { code: '2', hex: '#d99a3a' },
  { code: '3', hex: '#5f9e75' },
  { code: '4', hex: '#4f86c6' },
  { code: '5', hex: '#946bc9' },
  { code: '6', hex: '#d45d79' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  width,
  context,
  allNotes,
  allBases,
  allTags,
  allBacklinks,
  allTasks,
  unlinkedMentions,
  canvasCount,
  canEdit = true,
  resolveAssetUrl,
  onResize,
  onClose,
  onOpenNote,
  onNavigateWikilink,
  onOpenLocalGraph,
  onScrollToHeading,
  onLinkUnlinkedMention,
  onToggleTask,
  onSelectTag,
  onOpenAsset,
  onFocusCanvasNode,
  onUpdateCanvasNodeColor,
  onUpdateCanvasNodes,
  onUpdateBaseConfig,
  onUpdateNoteFrontmatter,
  onCreateBaseRecord,
  onOpenBottomTab,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const resizingRef = useRef(false);

  const [noteSubTab, setNoteSubTab] = useState<'links' | 'outline' | 'info'>('outline');
  const [canvasFilter, setCanvasFilter] = useState('');

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const startX = e.clientX;
    const startW = width;

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(Math.max(startW - (ev.clientX - startX), 230), 420);
      onResize(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const headerTitle = useMemo(() => {
    switch (context.kind) {
      case 'note':
        return isEn ? 'NOTE INSPECTOR' : 'NOT DENETÇİSİ';
      case 'canvas':
        return isEn ? 'LAYERS' : 'KATMANLAR';
      case 'database':
        return isEn ? 'BASE SCHEMA' : 'BASE DENETÇİSİ';
      case 'graph':
        return isEn ? 'GRAPH ANALYTICS' : 'GRAPH ANALİZİ';
      case 'overview':
        return isEn ? 'WORKSPACE' : 'ÇALIŞMA ALANI';
    }
  }, [context.kind, isEn]);

  return (
    <aside
      aria-label={isEn ? 'Right Inspector Panel' : 'Sağ Denetçi Paneli'}
      style={{ width }}
      className="relative shrink-0 h-full border-l border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] select-none flex flex-col"
    >
      {/* Left Resize Sash */}
      <div
        onMouseDown={handleStartResize}
        className="absolute top-0 bottom-0 left-0 w-[4px] -translate-x-[2px] cursor-ew-resize hover:bg-[var(--accent)]/40 transition-colors z-20"
        title={isEn ? 'Resize Inspector Panel' : 'Sağ Paneli Yeniden Boyutlandır'}
      />

      {/* Header */}
      <div className="h-9 px-3.5 flex items-center justify-between gap-2 border-b border-[var(--vsc-border)] text-[11px] font-semibold tracking-[0.06em] text-[var(--text-secondary)] shrink-0">
        <span className="truncate">{headerTitle}</span>
        <div className="flex items-center gap-0.5 shrink-0">
          {context.kind === 'note' && (
            <button
              type="button"
              onClick={onOpenLocalGraph}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--accent)] cursor-pointer transition"
              title={isEn ? 'Open Full Local Graph' : 'Tam Yerel Graph Görünümünü Aç'}
            >
              <Network size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
            title={isEn ? 'Close Right Panel' : 'Sağ Paneli Kapat'}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Mode-Specific Body */}
      {context.kind === 'note' && (
        <NoteInspectorBody
          note={context.note}
          activeSubTab={noteSubTab}
          onChangeSubTab={setNoteSubTab}
          allNotes={allNotes}
          backlinks={allBacklinks[context.note.id] || []}
          unlinkedMentions={unlinkedMentions}
          canEdit={canEdit}
          isEn={isEn}
          locale={locale}
          resolveAssetUrl={resolveAssetUrl}
          onOpenNote={onOpenNote}
          onNavigateWikilink={onNavigateWikilink}
          onOpenLocalGraph={onOpenLocalGraph}
          onScrollToHeading={onScrollToHeading}
          onLinkUnlinkedMention={onLinkUnlinkedMention}
          onToggleTask={onToggleTask}
          onSelectTag={onSelectTag}
          onOpenAsset={onOpenAsset}
        />
      )}

      {context.kind === 'canvas' && (
        <CanvasInspectorBody
          canvas={context.canvas}
          allNotes={allNotes}
          filter={canvasFilter}
          onChangeFilter={setCanvasFilter}
          canEdit={canEdit}
          isEn={isEn}
          onFocusNode={(nodeId) => onFocusCanvasNode?.(context.canvas.id, nodeId)}
          onChangeNodeColor={(nodeId, color) =>
            onUpdateCanvasNodeColor?.(context.canvas.id, nodeId, color)
          }
          onUpdateNodes={(updater) =>
            onUpdateCanvasNodes?.(context.canvas.id, updater)
          }
          onOpenNote={onOpenNote}
        />
      )}

      {context.kind === 'database' && (
        <BaseInspectorBody
          base={context.base}
          allNotes={allNotes}
          canEdit={canEdit}
          isEn={isEn}
          onOpenNote={onOpenNote}
          onUpdateBaseConfig={onUpdateBaseConfig}
          onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
          onCreateBaseRecord={onCreateBaseRecord}
        />
      )}

      {context.kind === 'graph' && (
        <GraphInspectorBody
          allNotes={allNotes}
          allBacklinks={allBacklinks}
          allTags={allTags}
          isEn={isEn}
          onOpenNote={onOpenNote}
          onSelectTag={onSelectTag}
        />
      )}

      {context.kind === 'overview' && (
        <OverviewInspectorBody
          allNotes={allNotes}
          baseCount={allBases.length}
          canvasCount={canvasCount}
          allTasks={allTasks}
          isEn={isEn}
          locale={locale}
          onOpenNote={onOpenNote}
          onOpenBottomTab={onOpenBottomTab}
        />
      )}
    </aside>
  );
};

/* ============================================================================
 * 1. NOTE INSPECTOR (Links + Mini Local Graph | Clickable Outline | Info & Assets)
 * ========================================================================== */

interface NoteInspectorBodyProps {
  note: NoteDocument;
  activeSubTab: 'links' | 'outline' | 'info';
  onChangeSubTab: (tab: 'links' | 'outline' | 'info') => void;
  allNotes: NoteSummary[];
  backlinks: BacklinkEntry[];
  unlinkedMentions: UnlinkedMentionEntry[];
  canEdit: boolean;
  isEn: boolean;
  locale: 'tr' | 'en';
  resolveAssetUrl?: (rel: string) => string;
  onOpenNote: (noteId: string) => void;
  onNavigateWikilink: (target: string) => void;
  onOpenLocalGraph: () => void;
  onScrollToHeading: (noteId: string, headingIndex: number, headingText: string) => void;
  onLinkUnlinkedMention: (
    sourceNoteId: string,
    targetTitle: string,
    targetPath?: string
  ) => void;
  onToggleTask: (task: VaultTaskEntry) => void;
  onSelectTag?: (tag: string) => void;
  onOpenAsset?: (relPath: string) => void;
}

const NoteInspectorBody: React.FC<NoteInspectorBodyProps> = ({
  note,
  activeSubTab,
  onChangeSubTab,
  allNotes,
  backlinks,
  unlinkedMentions,
  canEdit,
  isEn,
  locale,
  resolveAssetUrl,
  onOpenNote,
  onNavigateWikilink,
  onOpenLocalGraph,
  onScrollToHeading,
  onLinkUnlinkedMention,
  onToggleTask,
  onSelectTag,
  onOpenAsset,
}) => {
  const resolveTarget = (target: string) => resolveNoteByTarget(allNotes, target);

  const noteTasks = useMemo<VaultTaskEntry[]>(() => {
    return extractTasks(note.content).map((item) => ({
      id: `${note.id}:${item.lineIndex}`,
      sourceId: note.id,
      sourceTitle: note.title,
      sourceIcon: note.icon,
      lineIndex: item.lineIndex,
      text: item.text,
      checked: item.checked,
      updatedAt: note.updatedAt,
    }));
  }, [note.content, note.id, note.title, note.icon, note.updatedAt]);

  const noteAssets = useMemo(
    () => extractLocalAssets(note.content, note.frontmatter),
    [note.content, note.frontmatter]
  );

  const readingMinutes = Math.max(1, Math.ceil((note.wordCount || 0) / 200));
  const doneTasks = noteTasks.filter((t) => t.checked).length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Sub-tabs */}
      <div className="shrink-0 grid grid-cols-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-activity-bg)]/50 text-[11px]">
        {(
          [
            {
              id: 'links' as const,
              label: isEn ? 'Links' : 'Bağlantılar',
              icon: Link2,
              badge: backlinks.length + note.outgoingLinks.length,
            },
            {
              id: 'outline' as const,
              label: isEn ? 'Outline' : 'İçindekiler',
              icon: ListTree,
              badge: (note.title ? 1 : 0) + note.headings.length,
            },
            {
              id: 'info' as const,
              label: isEn ? 'Info' : 'Bilgi',
              icon: Info,
              badge: noteAssets.length > 0 ? noteAssets.length : undefined,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubTab(tab.id)}
              className={`relative py-2 px-1.5 flex items-center justify-center gap-1 transition cursor-pointer ${
                active
                  ? 'text-[var(--text-primary)] font-medium bg-[var(--vsc-sidebar-bg)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <Icon size={11.5} className={active ? 'text-[var(--accent)]' : ''} />
              <span className="truncate">{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="text-[9.5px] font-mono-code opacity-65">
                  {tab.badge}
                </span>
              )}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-tab Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
        {activeSubTab === 'links' && (
          <>
            {/* Interactive Mini Local Graph */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-1.5">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Network size={11.5} className="text-[var(--accent)]" />
                  <span>{isEn ? 'Mini Local Graph' : 'Mini Yerel Graph'}</span>
                </h3>
                <button
                  type="button"
                  onClick={onOpenLocalGraph}
                  className="text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {isEn ? 'Expand' : 'Büyüt'}
                </button>
              </div>
              <MiniLocalGraph
                note={note}
                backlinks={backlinks}
                allNotes={allNotes}
                isEn={isEn}
                onOpenNote={onOpenNote}
                onNavigateWikilink={onNavigateWikilink}
              />
            </div>

            {/* Backlinks */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ArrowDownLeft size={12} className="text-[var(--accent)]" />
                  <span>{isEn ? 'Backlinks' : 'Geri Bağlantılar'}</span>
                </h3>
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                  {backlinks.length}
                </span>
              </div>

              {backlinks.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn
                    ? 'No backlinks to this page yet.'
                    : 'Bu sayfaya henüz geri bağlantı yok.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {backlinks.map((entry) => (
                    <button
                      key={entry.sourceId}
                      type="button"
                      onClick={() => onOpenNote(entry.sourceId)}
                      className="w-full text-left p-2 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60 hover:border-[var(--accent)] transition cursor-pointer group"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] mb-0.5">
                        <AppIcon
                          icon={entry.sourceIcon}
                          fallback="file-text"
                          size={12}
                          className="text-[var(--text-muted)]"
                        />
                        <span className="truncate">{entry.sourceTitle}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                        {entry.context}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Outgoing Links */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ArrowUpRight size={12} className="text-[var(--sage)]" />
                  <span>{isEn ? 'Outgoing Links' : 'Giden Bağlantılar'}</span>
                </h3>
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                  {note.outgoingLinks.length}
                </span>
              </div>

              {note.outgoingLinks.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn ? (
                    <>
                      Type <code className="font-mono-code">[[Page]]</code> to link notes.
                    </>
                  ) : (
                    <>
                      <code className="font-mono-code">[[Sayfa]]</code> yazarak bağlantı ekle.
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {note.outgoingLinks.map((target) => {
                    const resolved = resolveTarget(target);
                    return (
                      <button
                        key={target}
                        type="button"
                        onClick={() => onNavigateWikilink(target)}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--vsc-hover)] text-xs text-left transition cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 truncate text-[var(--text-primary)]">
                          <AppIcon
                            icon={resolved?.icon}
                            fallback="file-text"
                            size={12}
                            className="text-[var(--text-muted)] shrink-0"
                          />
                          <span className="truncate">
                            {resolved ? resolved.title : target}
                          </span>
                        </span>
                        {!resolved && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--ochre-soft)] text-[var(--ochre)] shrink-0">
                            {isEn ? 'Create' : 'Oluştur'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Unlinked Mentions */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Sparkles size={11.5} className="text-[var(--ochre)]" />
                  <span>
                    {isEn ? 'Unlinked Mentions' : 'Bağlanmamış Bahsetmeler'}
                  </span>
                </h3>
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                  {unlinkedMentions.length}
                </span>
              </div>

              {unlinkedMentions.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn
                    ? 'No unlinked mentions found across your vault.'
                    : 'Diğer notlarda bağlanmamış bahsetme bulunmadı.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {unlinkedMentions.map((entry) => (
                    <div
                      key={entry.sourceId}
                      className="p-2 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/50 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenNote(entry.sourceId)}
                          className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] truncate cursor-pointer"
                        >
                          <AppIcon
                            icon={entry.sourceIcon}
                            fallback="file-text"
                            size={11.5}
                            className="text-[var(--text-muted)] shrink-0"
                          />
                          <span className="truncate">{entry.sourceTitle}</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              onLinkUnlinkedMention(
                                entry.sourceId,
                                note.title,
                                getNoteLinkTarget(note)
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] text-[10px] font-medium transition shrink-0 cursor-pointer"
                            title={
                              isEn
                                ? `Convert mention to [[${note.title}]]`
                                : `Bahsetmeyi [[${note.title}]] bağlantısına çevir`
                            }
                          >
                            {isEn ? 'Link' : 'Bağla'}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                        {entry.context}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeSubTab === 'outline' && (
          <>
            {/* Clickable Table of Contents */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ListTree size={12} />
                  <span>{isEn ? 'Table of Contents' : 'İçindekiler'}</span>
                </h3>
                <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                  {(note.title ? 1 : 0) + note.headings.length}
                </span>
              </div>

              {!note.title && note.headings.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn
                    ? 'Add headings (#, ##) to navigate sections here.'
                    : 'Başlık (#, ##) eklendikçe tıklanabilir içindekiler burada görünür.'}
                </div>
              ) : (
                <ul className="space-y-0.5">
                  {note.title && (
                    <li key="__page_title__">
                      <button
                        type="button"
                        onClick={() => onScrollToHeading(note.id, -1, note.title)}
                        className="w-full text-left text-xs text-[var(--text-primary)] font-medium hover:bg-[var(--vsc-hover)] rounded px-1.5 py-1 truncate transition cursor-pointer flex items-center gap-1.5"
                        style={{ paddingLeft: '6px' }}
                        title={note.title}
                      >
                        <span className="text-[10px] font-mono-code text-[var(--accent)] opacity-85 shrink-0">
                          H1
                        </span>
                        <span className="truncate">{note.title}</span>
                      </button>
                    </li>
                  )}
                  {note.headings.map((h, idx) => (
                    <li key={`${h.text}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onScrollToHeading(note.id, idx, h.text)}
                        className="w-full text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] rounded px-1.5 py-1 truncate transition cursor-pointer flex items-center gap-1.5"
                        style={{ paddingLeft: `${6 + (h.level - 1) * 10}px` }}
                        title={h.text}
                      >
                        <span className="text-[10px] font-mono-code text-[var(--accent)] opacity-75 shrink-0">
                          H{h.level}
                        </span>
                        <span className="truncate">{h.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Page Tasks Checklist */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <CheckSquare size={11.5} className="text-[var(--accent)]" />
                  <span>{isEn ? 'Page Tasks' : 'Sayfa Görevleri'}</span>
                </h3>
                {noteTasks.length > 0 && (
                  <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                    {doneTasks}/{noteTasks.length}
                  </span>
                )}
              </div>

              {noteTasks.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn
                    ? 'No checklist items in this page.'
                    : 'Bu sayfada görev maddesi yok.'}
                </div>
              ) : (
                <div className="space-y-1">
                  {noteTasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => onToggleTask(task)}
                      className="w-full flex items-start gap-2 px-1.5 py-1 rounded hover:bg-[var(--vsc-hover)] text-left text-xs transition cursor-pointer"
                    >
                      <span
                        className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          task.checked
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                            : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]'
                        }`}
                      >
                        {task.checked && <Check size={9} strokeWidth={3} />}
                      </span>
                      <span
                        className={`leading-snug ${
                          task.checked
                            ? 'line-through text-[var(--text-muted)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.text}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeSubTab === 'info' && (
          <>
            {/* Metrics Grid */}
            <div className="p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <StatCard
                  label={isEn ? 'Words' : 'Kelime'}
                  value={String(note.wordCount || 0)}
                />
                <StatCard
                  label={isEn ? 'Read Time' : 'Okuma'}
                  value={`${readingMinutes} ${isEn ? 'min' : 'dk'}`}
                />
                <StatCard
                  label={isEn ? 'Connections' : 'Bağlantı'}
                  value={String(backlinks.length + note.outgoingLinks.length)}
                />
                <StatCard
                  label={isEn ? 'Tasks' : 'Görev'}
                  value={
                    noteTasks.length > 0 ? `${doneTasks}/${noteTasks.length}` : '0'
                  }
                />
              </div>

              <div className="space-y-1 pt-1 text-[11px] text-[var(--text-muted)]">
                <div className="flex items-center justify-between gap-2">
                  <span>{isEn ? 'Updated' : 'Güncellendi'}</span>
                  <span className="text-[var(--text-secondary)]">
                    {formatEditedAgo(note.updatedAt, Date.now(), locale)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{isEn ? 'Created' : 'Oluşturuldu'}</span>
                  <span className="text-[var(--text-secondary)] font-mono-code text-[10.5px]">
                    {new Date(note.createdAt).toLocaleDateString(
                      locale === 'en' ? 'en-US' : 'tr-TR'
                    )}
                  </span>
                </div>
                {typeof note.frontmatter.last_edited_by === 'string' &&
                  note.frontmatter.last_edited_by && (
                    <div className="flex items-center justify-between gap-2">
                      <span>{isEn ? 'Last Editor' : 'Son Düzenleyen'}</span>
                      <span className="text-[var(--text-secondary)]">
                        @{note.frontmatter.last_edited_by}
                      </span>
                    </div>
                  )}
              </div>
            </div>

            {/* Tags */}
            <div className="p-3">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
                <Hash size={11.5} />
                <span>{isEn ? 'Tags' : 'Etiketler'}</span>
              </h3>
              {note.tags.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn ? 'No tags on this note.' : 'Bu notta etiket yok.'}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {note.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onSelectTag?.(tag)}
                      className="px-2 py-0.5 rounded-[4px] bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] transition cursor-pointer"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Media & Attachments */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Paperclip size={11.5} />
                  <span>{isEn ? 'Media & Files' : 'Medya ve Ekler'}</span>
                </h3>
                <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                  {noteAssets.length}
                </span>
              </div>
              {noteAssets.length === 0 ? (
                <div className="text-[11.5px] text-[var(--text-muted)] italic">
                  {isEn
                    ? 'No local images or attachments in this note.'
                    : 'Bu notta yerel görsel veya dosya eki yok.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {noteAssets.map((asset) => {
                    const imgUrl =
                      asset.kind === 'image' && resolveAssetUrl
                        ? resolveAssetUrl(asset.path)
                        : null;
                    return (
                      <button
                        key={asset.path}
                        type="button"
                        onClick={() => onOpenAsset?.(asset.path)}
                        className="w-full flex items-center gap-2 p-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60 hover:border-[var(--accent)] text-left transition cursor-pointer group"
                        title={asset.path}
                      >
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={asset.label}
                            className="w-8 h-8 rounded object-cover shrink-0 border border-[var(--vsc-border)]"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-[var(--vsc-subtle)] flex items-center justify-center shrink-0 text-[var(--text-muted)]">
                            {asset.kind === 'image' ? (
                              <ImageIcon size={13} />
                            ) : (
                              <Paperclip size={13} />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                            {asset.label}
                          </div>
                          <div className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                            {asset.path}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * MINI INTERACTIVE LOCAL GRAPH (SVG 1-hop)
 * ========================================================================== */

const MiniLocalGraph: React.FC<{
  note: NoteDocument;
  backlinks: BacklinkEntry[];
  allNotes: NoteSummary[];
  isEn: boolean;
  onOpenNote: (noteId: string) => void;
  onNavigateWikilink: (target: string) => void;
}> = ({ note, backlinks, allNotes, isEn, onOpenNote, onNavigateWikilink }) => {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const neighbors = useMemo(() => {
    const items: {
      key: string;
      label: string;
      kind: 'backlink' | 'outgoing' | 'missing';
      noteId?: string;
      target?: string;
    }[] = [];
    const seenIds = new Set<string>([note.id]);

    for (const b of backlinks.slice(0, 6)) {
      if (seenIds.has(b.sourceId)) continue;
      seenIds.add(b.sourceId);
      items.push({
        key: `in:${b.sourceId}`,
        label: b.sourceTitle,
        kind: 'backlink',
        noteId: b.sourceId,
      });
    }

    for (const target of note.outgoingLinks.slice(0, 6)) {
      const resolved = resolveNoteByTarget(allNotes, target);
      if (resolved) {
        if (seenIds.has(resolved.id)) continue;
        seenIds.add(resolved.id);
        items.push({
          key: `out:${resolved.id}`,
          label: resolved.title,
          kind: 'outgoing',
          noteId: resolved.id,
        });
      } else {
        items.push({
          key: `miss:${target}`,
          label: target,
          kind: 'missing',
          target,
        });
      }
    }

    return items.slice(0, 10);
  }, [note.id, note.outgoingLinks, backlinks, allNotes]);

  const cx = 116;
  const cy = 62;
  const rx = 80;
  const ry = 42;

  if (neighbors.length === 0) {
    return (
      <div className="h-[84px] rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60 flex flex-col items-center justify-center gap-1 text-[11px] text-[var(--text-muted)] px-3 text-center">
        <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
        <span>
          {isEn ? 'Isolated note — add [[links]]' : 'Henüz bağlantı yok — [[link]] ekle'}
        </span>
      </div>
    );
  }

  return (
    <div className="relative rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/70 overflow-hidden">
      <svg
        viewBox="0 0 232 124"
        className="w-full h-[124px] block"
        role="img"
        aria-label={isEn ? 'Mini Local Graph' : 'Mini Yerel Graph'}
      >
        {neighbors.map((n, idx) => {
          const angle = (idx / neighbors.length) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * rx;
          const y = cy + Math.sin(angle) * ry;
          return (
            <line
              key={`edge:${n.key}`}
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke={
                n.kind === 'missing'
                  ? 'var(--ochre)'
                  : n.kind === 'backlink'
                    ? 'var(--accent)'
                    : 'var(--vsc-border-strong)'
              }
              strokeOpacity={n.kind === 'missing' ? 0.65 : 0.7}
              strokeWidth={1.2}
              strokeDasharray={n.kind === 'missing' ? '3 2' : undefined}
            />
          );
        })}

        {/* Neighbor Nodes */}
        {neighbors.map((n, idx) => {
          const angle = (idx / neighbors.length) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * rx;
          const y = cy + Math.sin(angle) * ry;
          const fill =
            n.kind === 'missing'
              ? 'var(--ochre)'
              : n.kind === 'backlink'
                ? 'var(--sage)'
                : 'var(--text-secondary)';
          return (
            <g
              key={n.key}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredLabel(n.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              onClick={() => {
                if (n.noteId) onOpenNote(n.noteId);
                else if (n.target) onNavigateWikilink(n.target);
              }}
            >
              <circle cx={x} cy={y} r={9} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={4.5}
                fill={fill}
                stroke="var(--vsc-editor-bg)"
                strokeWidth={1.5}
              />
            </g>
          );
        })}

        {/* Center Active Note */}
        <g
          onMouseEnter={() => setHoveredLabel(note.title)}
          onMouseLeave={() => setHoveredLabel(null)}
        >
          <circle
            cx={cx}
            cy={cy}
            r={7}
            fill="var(--accent)"
            stroke="var(--vsc-editor-bg)"
            strokeWidth={2}
          />
        </g>
      </svg>

      <div className="px-2 py-1 border-t border-[var(--vsc-border)]/70 text-[10.5px] text-[var(--text-muted)] truncate flex items-center justify-between gap-2">
        <span className="truncate text-[var(--text-secondary)]">
          {hoveredLabel || note.title}
        </span>
        <span className="font-mono-code text-[9.5px] shrink-0">
          {neighbors.length} {isEn ? 'links' : 'bağ'}
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. CANVAS LAYER SYSTEM & DESIGN INSPECTOR
 * ========================================================================== */

const CanvasInspectorBody: React.FC<{
  canvas: CanvasDocument;
  allNotes: NoteSummary[];
  filter: string;
  onChangeFilter: (val: string) => void;
  canEdit: boolean;
  isEn: boolean;
  onFocusNode: (nodeId: string) => void;
  onChangeNodeColor: (nodeId: string, color: CanvasColorCode) => void;
  onUpdateNodes: (updater: (nodes: CanvasNode[]) => CanvasNode[]) => void;
  onOpenNote: (noteId: string) => void;
}> = ({
  canvas,
  allNotes,
  filter,
  onChangeFilter,
  canEdit,
  isEn,
  onChangeNodeColor,
  onUpdateNodes,
  onOpenNote,
}) => {
  const nodes = canvas.data.nodes || [];
  const edges = canvas.data.edges || [];
  const strokes = canvas.data.strokes || [];

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'design' | 'prototype'>('design');
  const [showIndividualPadding, setShowIndividualPadding] = useState(false);
  const [showIndividualMargin, setShowIndividualMargin] = useState(false);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('kalem:canvas-inspector-tab', {
        detail: { tab: inspectorTab },
      })
    );
  }, [inspectorTab]);
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    nodeId: string;
    position: 'before' | 'after' | 'inside';
  } | null>(null);

  useEffect(() => {
    const onSelectionChange = (e: Event) => {
      const detail = (e as CustomEvent<{
        canvasId?: string;
        selectedNodeIds?: string[];
      }>).detail;
      if (!detail || detail.canvasId !== canvas.id) return;
      setSelectedIds(Array.isArray(detail.selectedNodeIds) ? detail.selectedNodeIds : []);
    };
    window.addEventListener('kalem:canvas-selection-change', onSelectionChange);
    return () =>
      window.removeEventListener('kalem:canvas-selection-change', onSelectionChange);
  }, [canvas.id]);

  const selectOnCanvas = (nextIds: string[], focus = true) => {
    setSelectedIds(nextIds);
    window.dispatchEvent(
      new CustomEvent('kalem:canvas-select-nodes', {
        detail: { canvasId: canvas.id, nodeIds: nextIds, focus },
      })
    );
  };

  const getNodeLabel = (node: CanvasNode): string => {
    if (node.type === 'group') return node.label || (isEn ? 'Frame' : 'Çerçeve');
    if (node.type === 'file') {
      const resolved = node.file ? resolveNoteByTarget(allNotes, node.file) : null;
      return resolved?.title || node.file || (isEn ? 'Note Card' : 'Not Kartı');
    }
    if (node.type === 'image') return node.caption || (isEn ? 'Image' : 'Görsel');
    if (node.type === 'link') return node.url || (isEn ? 'Link' : 'Bağlantı');
    const plain = (node.text || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain) return plain.slice(0, 60);
    return node.sticky
      ? isEn
        ? 'Sticky Note'
        : 'Yapışkan Not'
      : node.type === 'shape'
        ? isEn
          ? 'Shape'
          : 'Şekil'
        : isEn
          ? 'Text Card'
          : 'Metin Kartı';
  };

  const renderNodeIcon = (node: CanvasNode) => {
    switch (node.type) {
      case 'group':
        return <Frame size={12} className="text-[var(--accent)] shrink-0" />;
      case 'file':
        return <FileText size={12} className="text-[var(--sage)] shrink-0" />;
      case 'image':
        return <ImageIcon size={12} className="text-[var(--ochre)] shrink-0" />;
      case 'link':
        return <Link2 size={12} className="text-[var(--text-secondary)] shrink-0" />;
      case 'shape':
        return <Square size={12} className="text-[var(--text-secondary)] shrink-0" />;
      default:
        return node.sticky ? (
          <StickyNote size={12} className="text-[var(--ochre)] shrink-0" />
        ) : (
          <Type size={12} className="text-[var(--text-muted)] shrink-0" />
        );
    }
  };

  const layerTree = useMemo(() => buildCanvasLayerTree(nodes), [nodes]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedNodes = useMemo(
    () => nodes.filter((n) => selectedSet.has(n.id)),
    [nodes, selectedSet]
  );

  const query = filter.trim().toLowerCase();
  const filteredFlatNodes = useMemo(() => {
    if (!query) return null;
    return [...nodes]
      .reverse()
      .filter((n) => getNodeLabel(n).toLowerCase().includes(query));
  }, [nodes, query, allNotes]);

  const moveLayerOrder = (nodeId: string, dir: 'up' | 'down') => {
    if (!canEdit) return;
    onUpdateNodes((prev) => {
      const idx = prev.findIndex((n) => n.id === nodeId);
      if (idx === -1) return prev;
      // In layer list (reversed z-order), "up" means higher index (bring forward)
      const targetIdx = dir === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const commitRename = (node: CanvasNode) => {
    const trimmed = renameText.trim();
    setRenamingId(null);
    if (!canEdit || !trimmed) return;
    onUpdateNodes((prev) =>
      prev.map((n) => {
        if (n.id !== node.id) return n;
        if (n.type === 'group') return { ...n, label: trimmed };
        if (n.type === 'image') return { ...n, caption: trimmed };
        return { ...n, text: trimmed };
      })
    );
  };

  const handleLayerDrop = (
    draggedId: string,
    targetNode: CanvasNode,
    position: 'before' | 'after' | 'inside'
  ) => {
    setDragLayerId(null);
    setDropTarget(null);
    if (!canEdit || draggedId === targetNode.id) return;

    onUpdateNodes((prev) => {
      const dragged = prev.find((n) => n.id === draggedId);
      const target = prev.find((n) => n.id === targetNode.id);
      if (!dragged || !target) return prev;

      // Prevent dropping a group into itself or its own descendants
      if (dragged.type === 'group') {
        const descIds = new Set(getAllGroupDescendants(prev, dragged).map((d) => d.id));
        if (descIds.has(target.id)) return prev;
      }

      // 1. Reposition coordinates if dropping inside a Group/Frame or reordering siblings inside a Layout Frame
      let updatedNodes = [...prev];
      const targetParent =
        position !== 'inside' ? findImmediateParentGroup(prev, target) : null;
      const moveWithDescendants = (
        list: CanvasNode[],
        nodeToMove: CanvasNode,
        nextX: number,
        nextY: number
      ) => {
        const dx = nextX - nodeToMove.x;
        const dy = nextY - nodeToMove.y;
        const descIds =
          nodeToMove.type === 'group'
            ? new Set(getAllGroupDescendants(list, nodeToMove).map((d) => d.id))
            : new Set<string>();
        return list.map((n) => {
          if (n.id === nodeToMove.id) return { ...n, x: nextX, y: nextY };
          if (descIds.has(n.id)) return { ...n, x: n.x + dx, y: n.y + dy };
          return n;
        });
      };

      if (position === 'inside' && target.type === 'group') {
        const alreadyInside = isNodeInsideGroup(dragged, target);
        if (!alreadyInside) {
          const pad = target.layout?.padding ?? 20;
          updatedNodes = moveWithDescendants(
            updatedNodes,
            dragged,
            Math.round(target.x + pad),
            Math.round(target.y + pad)
          );
        }
      } else if (targetParent?.layout) {
        const isVert = targetParent.layout.direction === 'vertical';
        const nextX = isVert
          ? target.x
          : position === 'before'
            ? target.x - 1
            : target.x + target.width + 1;
        const nextY = isVert
          ? position === 'before'
            ? target.y - 1
            : target.y + target.height + 1
          : target.y;
        updatedNodes = moveWithDescendants(updatedNodes, dragged, nextX, nextY);
      }

      // 2. Reorder z-index (Layer panel displays nodes in reverse order: top of list = end of array)
      const movedNode = updatedNodes.find((n) => n.id === draggedId);
      if (!movedNode) return updatedNodes;
      const withoutDragged = updatedNodes.filter((n) => n.id !== draggedId);
      const targetIdx = withoutDragged.findIndex((n) => n.id === targetNode.id);
      if (targetIdx === -1) return updatedNodes;

      const insertIdx =
        position === 'before'
          ? targetIdx + 1 // Higher in UI -> later in array (higher z-index)
          : position === 'inside'
            ? targetIdx + 1 // Inside group -> render above group background
            : targetIdx; // Lower in UI -> earlier in array (lower z-index)

      withoutDragged.splice(insertIdx, 0, movedNode);

      // 3. Re-flow the affected Layout Frame (works for both nested Frames and regular nodes)
      if (position === 'inside' && target.type === 'group' && target.layout) {
        return reflowFramesWithLayout(withoutDragged, new Set([target.id]));
      }
      if (targetParent?.layout) {
        return reflowFramesWithLayout(withoutDragged, new Set([targetParent.id]));
      }
      return withoutDragged;
    });
  };

  const handleGroupSelectedLayers = () => {
    if (!canEdit || selectedIds.length === 0) return;
    onUpdateNodes((prev) => {
      const res = wrapSelectionInGroup(
        prev,
        selectedIds,
        (p) => `${p}-${Date.now().toString(36)}`,
        isEn ? 'Frame' : 'Çerçeve'
      );
      if (res) {
        setTimeout(() => selectOnCanvas([res.groupNode.id], false), 0);
        return res.nodes;
      }
      return prev;
    });
  };

  const handleUngroupSelected = () => {
    if (!canEdit || selectedIds.length === 0) return;
    onUpdateNodes((prev) => {
      const groupIdsToRemove = new Set(
        prev
          .filter((n) => selectedIds.includes(n.id) && n.type === 'group')
          .map((n) => n.id)
      );
      if (groupIdsToRemove.size === 0) return prev;
      return prev.filter((n) => !groupIdsToRemove.has(n.id));
    });
    selectOnCanvas([], false);
  };

  const renderLayerRow = (node: CanvasNode, depth: number) => {
    const isSelected = selectedSet.has(node.id);
    const children = layerTree.childrenByGroupId.get(node.id) || [];
    const isGroup = node.type === 'group';
    const isCollapsed = Boolean(collapsedGroups[node.id]);
    const label = getNodeLabel(node);
    const linkedNote =
      node.type === 'file' && node.file
        ? resolveNoteByTarget(allNotes, node.file)
        : null;
    const isRenaming = renamingId === node.id;
    const isDropTarget = dropTarget?.nodeId === node.id;
    const dropPos = isDropTarget ? dropTarget.position : null;

    return (
      <React.Fragment key={node.id}>
        <div
          draggable={canEdit && !isRenaming}
          onDragStart={(e) => {
            if (!canEdit || isRenaming) return;
            setDragLayerId(node.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', node.id);
          }}
          onDragOver={(e) => {
            if (!canEdit || !dragLayerId || dragLayerId === node.id) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = e.clientY - rect.top;
            const ratio = relY / Math.max(1, rect.height);
            let pos: 'before' | 'after' | 'inside';
            if (isGroup && ratio > 0.25 && ratio < 0.75) {
              pos = 'inside';
            } else if (ratio < 0.5) {
              pos = 'before';
            } else {
              pos = 'after';
            }
            if (!dropTarget || dropTarget.nodeId !== node.id || dropTarget.position !== pos) {
              setDropTarget({ nodeId: node.id, position: pos });
            }
          }}
          onDragLeave={() => {
            if (dropTarget?.nodeId === node.id) {
              setDropTarget(null);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const draggedId = dragLayerId || e.dataTransfer.getData('text/plain');
            const pos = dropTarget?.nodeId === node.id ? dropTarget.position : 'before';
            if (draggedId) {
              handleLayerDrop(draggedId, node, pos);
            } else {
              setDragLayerId(null);
              setDropTarget(null);
            }
          }}
          onDragEnd={() => {
            setDragLayerId(null);
            setDropTarget(null);
          }}
          onClick={(e) => {
            const isMulti = e.metaKey || e.ctrlKey || e.shiftKey;
            if (isMulti) {
              const next = isSelected
                ? selectedIds.filter((id) => id !== node.id)
                : [...selectedIds, node.id];
              selectOnCanvas(next, false);
            } else {
              selectOnCanvas([node.id], true);
            }
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (!canEdit) return;
            setRenamingId(node.id);
            setRenameText(label);
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex items-center justify-between gap-1 pr-1.5 py-1 rounded text-[11.5px] transition cursor-pointer border ${
            isSelected
              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/60 text-[var(--text-primary)] font-medium'
              : 'border-transparent hover:bg-[var(--vsc-hover)]/70 text-[var(--text-secondary)]'
          } ${node.hidden ? 'opacity-45' : ''} ${
            dragLayerId === node.id ? 'opacity-50' : ''
          } ${
            dropPos === 'before'
              ? '!border-t-2 !border-t-[var(--accent)]'
              : dropPos === 'after'
                ? '!border-b-2 !border-b-[var(--accent)]'
                : dropPos === 'inside'
                  ? 'ring-1 ring-[var(--accent)] bg-[var(--accent-soft)]/70'
                  : ''
          }`}
        >
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {isGroup ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCollapsedGroups((prev) => ({
                    ...prev,
                    [node.id]: !prev[node.id],
                  }));
                }}
                className="p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] shrink-0 cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight size={11} />
                ) : (
                  <ChevronDown size={11} />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            {renderNodeIcon(node)}

            {isRenaming ? (
              <input
                autoFocus
                type="text"
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={() => commitRename(node)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(node);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                className="flex-1 min-w-0 px-1 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[11px] text-[var(--text-primary)] outline-none"
              />
            ) : (
              <span className="truncate">{label}</span>
            )}

            {isGroup && node.layout && !isRenaming && (
              <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)] shrink-0">
                {node.layout.direction === 'horizontal' ? '↔' : '↕'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {linkedNote && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenNote(linkedNote.id);
                }}
                className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer opacity-0 group-hover:opacity-100"
                title={isEn ? 'Open linked note' : 'Bağlı notu aç'}
              >
                <ExternalLink size={10.5} />
              </button>
            )}

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateNodes((prev) =>
                      prev.map((n) =>
                        n.id === node.id ? { ...n, locked: !n.locked } : n
                      )
                    );
                  }}
                  className={`p-0.5 rounded cursor-pointer transition ${
                    node.locked
                      ? 'text-[var(--accent)] opacity-100'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100'
                  }`}
                  title={
                    node.locked
                      ? isEn
                        ? 'Unlock layer'
                        : 'Kilidi aç'
                      : isEn
                        ? 'Lock layer'
                        : 'Katmanı kilitle'
                  }
                >
                  {node.locked ? <Lock size={10.5} /> : <Unlock size={10.5} />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateNodes((prev) =>
                      prev.map((n) =>
                        n.id === node.id ? { ...n, hidden: !n.hidden } : n
                      )
                    );
                  }}
                  className={`p-0.5 rounded cursor-pointer transition ${
                    node.hidden
                      ? 'text-[var(--text-muted)] opacity-100'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100'
                  }`}
                  title={
                    node.hidden
                      ? isEn
                        ? 'Show layer'
                        : 'Katmanı göster'
                      : isEn
                        ? 'Hide layer'
                        : 'Katmanı gizle'
                  }
                >
                  {node.hidden ? <EyeOff size={10.5} /> : <Eye size={10.5} />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateNodes((prev) => prev.filter((n) => n.id !== node.id));
                    if (isSelected) {
                      selectOnCanvas(
                        selectedIds.filter((id) => id !== node.id),
                        false
                      );
                    }
                  }}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer opacity-0 group-hover:opacity-100"
                  title={isEn ? 'Delete layer' : 'Katmanı sil'}
                >
                  <Trash2 size={10.5} />
                </button>
              </>
            )}
          </div>
        </div>

        {isGroup &&
          !isCollapsed &&
          children.map((child) => renderLayerRow(child, depth + 1))}
      </React.Fragment>
    );
  };

  const singleSelected = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const frames = useMemo(
    () => nodes.filter((n) => n.type === 'group' && !n.hidden),
    [nodes]
  );
  const singleGroupLayout =
    singleSelected?.type === 'group'
      ? {
          mode: (singleSelected.layout?.mode || 'flex') as CanvasLayoutMode,
          direction: singleSelected.layout?.direction || ('horizontal' as const),
          gap: singleSelected.layout?.gap ?? 16,
          padding: singleSelected.layout?.padding ?? 20,
          paddingTop: singleSelected.layout?.paddingTop ?? singleSelected.layout?.padding ?? 20,
          paddingRight: singleSelected.layout?.paddingRight ?? singleSelected.layout?.padding ?? 20,
          paddingBottom: singleSelected.layout?.paddingBottom ?? singleSelected.layout?.padding ?? 20,
          paddingLeft: singleSelected.layout?.paddingLeft ?? singleSelected.layout?.padding ?? 20,
          align: (singleSelected.layout?.align || 'start') as CanvasAutoLayoutAlign,
          justify: (singleSelected.layout?.justify || 'start') as CanvasFlexJustify,
          wrap: Boolean(singleSelected.layout?.wrap),
          reverse: Boolean(singleSelected.layout?.reverse),
          columns: singleSelected.layout?.columns ?? 3,
          columnGap: singleSelected.layout?.columnGap ?? singleSelected.layout?.gap ?? 16,
          rowGap: singleSelected.layout?.rowGap ?? singleSelected.layout?.gap ?? 16,
          fitFrame: singleSelected.layout?.fitFrame ?? false,
          autoSizeItems: Boolean(singleSelected.layout?.autoSizeItems),
        }
      : null;

  const hasActiveLayout = Boolean(singleSelected?.type === 'group' && singleSelected.layout);

  const parentLayoutFrame = useMemo(() => {
    if (!singleSelected) return null;
    const parent = findImmediateParentGroup(nodes, singleSelected);
    return parent && parent.layout ? parent : null;
  }, [nodes, singleSelected]);

  const updateFlexChild = (
    patch: Partial<
      Pick<
        CanvasNode,
        'layoutPosition' | 'layoutWidth' | 'layoutHeight' | 'layoutAlignSelf' | 'layoutMargin'
      >
    >
  ) => {
    if (!canEdit || !singleSelected || !parentLayoutFrame?.layout) return;
    onUpdateNodes((prev) => {
      const updated = prev.map((n) =>
        n.id === singleSelected.id ? { ...n, ...patch } : n
      );
      return reflowFramesWithLayout(updated, new Set([parentLayoutFrame.id]));
    });
  };

  const clearSingleGroupLayout = () => {
    if (!canEdit || !singleSelected || singleSelected.type !== 'group') return;
    onUpdateNodes((prev) =>
      prev.map((n) => (n.id === singleSelected.id ? { ...n, layout: undefined } : n))
    );
  };

  const updateSingleGroupLayout = (
    patch: Partial<{
      mode: CanvasLayoutMode;
      direction: 'vertical' | 'horizontal';
      gap: number;
      padding: number;
      paddingTop: number;
      paddingRight: number;
      paddingBottom: number;
      paddingLeft: number;
      align: CanvasAutoLayoutAlign;
      justify: CanvasFlexJustify;
      wrap: boolean;
      columns: number;
      columnGap: number;
      rowGap: number;
      fitFrame: boolean;
      autoSizeItems: boolean;
      reverse: boolean;
      reverseOnce: boolean;
    }>
  ) => {
    if (!canEdit || !singleSelected || singleSelected.type !== 'group') return;
    const nextAutoSize =
      patch.autoSizeItems !== undefined
        ? patch.autoSizeItems
        : patch.fitFrame === true
          ? false
          : singleGroupLayout?.autoSizeItems ?? false;
    const nextFitFrame =
      patch.fitFrame !== undefined
        ? patch.fitFrame
        : patch.autoSizeItems === true
          ? false
          : singleGroupLayout?.fitFrame ?? false;
    const nextCfg = {
      mode: patch.mode ?? singleGroupLayout?.mode ?? 'flex',
      direction: patch.direction ?? singleGroupLayout?.direction ?? 'horizontal',
      gap: patch.gap ?? singleGroupLayout?.gap ?? 16,
      padding: patch.padding ?? singleGroupLayout?.padding ?? 20,
      paddingTop: patch.paddingTop ?? singleGroupLayout?.paddingTop,
      paddingRight: patch.paddingRight ?? singleGroupLayout?.paddingRight,
      paddingBottom: patch.paddingBottom ?? singleGroupLayout?.paddingBottom,
      paddingLeft: patch.paddingLeft ?? singleGroupLayout?.paddingLeft,
      align: patch.align ?? singleGroupLayout?.align ?? 'start',
      justify: patch.justify ?? singleGroupLayout?.justify ?? 'start',
      wrap: patch.wrap ?? singleGroupLayout?.wrap ?? false,
      columns: patch.columns ?? singleGroupLayout?.columns ?? 3,
      columnGap: patch.columnGap ?? singleGroupLayout?.columnGap ?? 16,
      rowGap: patch.rowGap ?? singleGroupLayout?.rowGap ?? 16,
      fitFrame: nextFitFrame,
      autoSizeItems: nextAutoSize,
      reverse: patch.reverse ?? singleGroupLayout?.reverse ?? false,
      reverseOnce: Boolean(patch.reverseOnce),
    };
    onUpdateNodes((prev) => applyAutoLayout(prev, [singleSelected.id], nextCfg));
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Top Stats & Search */}
      <div className="p-2.5 border-b border-[var(--vsc-border)] space-y-2 shrink-0">
        <div className="grid grid-cols-3 gap-1.5">
          <StatCard label={isEn ? 'Layers' : 'Katman'} value={String(nodes.length)} />
          <StatCard label={isEn ? 'Edges' : 'Ok'} value={String(edges.length)} />
          <StatCard label={isEn ? 'Ink' : 'Çizim'} value={String(strokes.length)} />
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search
              size={11.5}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={filter}
              onChange={(e) => onChangeFilter(e.target.value)}
              placeholder={isEn ? 'Filter layers…' : 'Katman ara…'}
              className="w-full pl-7 pr-2.5 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          {canEdit && selectedIds.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleGroupSelectedLayers}
                className="p-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer transition shrink-0"
                title={isEn ? 'Group selection (⌘G)' : 'Seçimi Grupla (⌘G)'}
              >
                <Group size={12} />
              </button>
              {selectedNodes.some((n) => n.type === 'group') && (
                <button
                  type="button"
                  onClick={handleUngroupSelected}
                  className="px-1.5 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--crimson)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--crimson)] cursor-pointer transition shrink-0"
                  title={isEn ? 'Ungroup frame' : 'Grubu Çöz'}
                >
                  {isEn ? 'Ungroup' : 'Çöz'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Hierarchical Layer Tree */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {nodes.length === 0 ? (
          <div className="py-8 text-center text-[11.5px] text-[var(--text-muted)] italic">
            {isEn ? 'Canvas is empty.' : 'Canvas henüz boş.'}
          </div>
        ) : filteredFlatNodes ? (
          filteredFlatNodes.length === 0 ? (
            <div className="py-8 text-center text-[11.5px] text-[var(--text-muted)] italic">
              {isEn ? 'No layers match your search.' : 'Aramanıza uyan katman yok.'}
            </div>
          ) : (
            filteredFlatNodes.map((n) => renderLayerRow(n, 0))
          )
        ) : (
          layerTree.rootNodes.map((n) => renderLayerRow(n, 0))
        )}
      </div>

      {/* Selected Layer Design & Layout Inspector */}
      {canEdit && selectedNodes.length > 0 && (
        <div className="border-t border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60 p-2.5 space-y-2.5 shrink-0">
          {singleSelected ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                  {getNodeLabel(singleSelected)}
                </span>
                <div className="flex items-center rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setInspectorTab('design')}
                    className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer transition ${
                      inspectorTab === 'design'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isEn ? 'Design' : 'Tasarım'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('prototype')}
                    className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer transition ${
                      inspectorTab === 'prototype'
                        ? 'bg-sky-500/15 text-sky-400 font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isEn ? 'Prototype' : 'Prototip'}
                  </button>
                </div>
              </div>

              {inspectorTab === 'design' ? (
                <>
                  {/* Exact X / Y / W / H Box Dimensions */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { key: 'x', label: 'X', val: singleSelected.x },
                        { key: 'y', label: 'Y', val: singleSelected.y },
                        { key: 'width', label: 'W', val: singleSelected.width },
                        { key: 'height', label: 'H', val: singleSelected.height },
                      ] as const
                    ).map((field) => (
                      <label
                        key={field.key}
                        className="flex items-center gap-1 px-1.5 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                      >
                        <span className="text-[var(--text-muted)] font-mono-code">
                          {field.label}
                        </span>
                        <DimensionNumberInput
                          value={Math.round(field.val)}
                          min={field.key === 'width' ? 24 : field.key === 'height' ? 20 : undefined}
                          onCommit={(clamped) => {
                            onUpdateNodes((prev) => {
                              let next = prev.map((n) =>
                                n.id === singleSelected.id
                                  ? { ...n, [field.key]: Math.round(clamped) }
                                  : n
                              );
                              if (
                                singleSelected.type === 'group' &&
                                singleSelected.layout &&
                                !singleSelected.layout.fitFrame &&
                                (field.key === 'width' || field.key === 'height')
                              ) {
                                next = applyAutoLayout(next, [singleSelected.id], {
                                  ...singleSelected.layout,
                                  autoSizeItems: Boolean(singleSelected.layout.autoSizeItems),
                                });
                              }
                              return next;
                            });
                          }}
                        />
                      </label>
                    ))}
                  </div>

                  {/* Color Swatches */}
                  <div className="flex items-center gap-1.5">
                    {CANVAS_SWATCHES.map((sw) => {
                      const active = (singleSelected.color || 'default') === sw.code;
                      return (
                        <button
                          key={sw.code}
                          type="button"
                          onClick={() => onChangeNodeColor(singleSelected.id, sw.code)}
                          className={`w-3.5 h-3.5 rounded-full cursor-pointer transition ${
                            active
                              ? 'ring-1 ring-offset-1 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-110'
                              : 'hover:scale-110'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                          title={sw.code}
                        />
                      );
                    })}
                  </div>

                  {/* Penpot Flex & Grid Layout Controls */}
                  {singleSelected.type === 'group' && singleGroupLayout && (
                    <div className="pt-2 border-t border-[var(--vsc-border)] space-y-2">
                      {/* LAYOUT Header */}
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {isEn ? 'Layout' : 'Layout'}
                        </span>
                        <div className="flex items-center gap-1">
                          {hasActiveLayout ? (
                            <>
                              <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5">
                                <button
                                  type="button"
                                  onClick={() => updateSingleGroupLayout({ mode: 'flex' })}
                                  className={`px-1.5 py-0.5 rounded-[4px] text-[10px] cursor-pointer transition ${
                                    singleGroupLayout.mode === 'flex'
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] font-semibold shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  Flex
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSingleGroupLayout({ mode: 'grid' })}
                                  className={`px-1.5 py-0.5 rounded-[4px] text-[10px] cursor-pointer inline-flex items-center gap-0.5 transition ${
                                    singleGroupLayout.mode === 'grid'
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] font-semibold shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <LayoutGrid size={9.5} />
                                  <span>Grid</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={clearSingleGroupLayout}
                                className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                                title={isEn ? 'Remove layout' : 'Düzeni kaldır'}
                              >
                                <Minus size={12} />
                              </button>
                            </>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateSingleGroupLayout({ mode: 'flex' })}
                                className="px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition cursor-pointer inline-flex items-center gap-0.5"
                                title={isEn ? 'Add Flex layout (⇧A)' : 'Flex düzeni ekle (⇧A)'}
                              >
                                <Plus size={10} />
                                <span>Flex</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSingleGroupLayout({ mode: 'grid' })}
                                className="px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition cursor-pointer inline-flex items-center gap-0.5"
                                title={isEn ? 'Add Grid layout (⌘⇧A)' : 'Grid düzeni ekle (⌘⇧A)'}
                              >
                                <Plus size={10} />
                                <span>Grid</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {!hasActiveLayout ? (
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          {isEn
                            ? 'Add Flex or Grid to arrange frame items automatically.'
                            : 'Çerçeve öğelerini otomatik dizmek için Flex veya Grid ekleyin.'}
                        </div>
                      ) : singleGroupLayout.mode === 'flex' ? (
                        <div className="space-y-1.5">
                          {/* Row 1: Align (Start/Center/End) + Direction (→ ← ↓ ↑) + Wrap (↩) */}
                          <div className="flex items-center gap-1">
                            {/* Align items 3-button segmented */}
                            <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5">
                              {(
                                [
                                  {
                                    id: 'start' as const,
                                    title: isEn ? 'Align start' : 'Başa hizala',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="3" x2="13.5" y2="3" />
                                        <rect x="4.5" y="5.5" width="2.5" height="7" rx="0.6" />
                                        <rect x="9" y="5.5" width="2.5" height="4.5" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'center' as const,
                                    title: isEn ? 'Align center' : 'Ortaya hizala',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="8" x2="13.5" y2="8" />
                                        <rect x="4.5" y="4" width="2.5" height="8" rx="0.6" />
                                        <rect x="9" y="5.2" width="2.5" height="5.6" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'end' as const,
                                    title: isEn ? 'Align end' : 'Sona hizala',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="13" x2="13.5" y2="13" />
                                        <rect x="4.5" y="3.5" width="2.5" height="7" rx="0.6" />
                                        <rect x="9" y="6" width="2.5" height="4.5" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateSingleGroupLayout({ align: opt.id })}
                                  title={opt.title}
                                  className={`w-6 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                    singleGroupLayout.align === opt.id
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <span
                                    className={`inline-flex transition-transform ${
                                      singleGroupLayout.direction === 'vertical' ? '-rotate-90' : ''
                                    }`}
                                  >
                                    {opt.icon}
                                  </span>
                                </button>
                              ))}
                            </div>

                            {/* Direction 4-button segmented: → ← ↓ ↑ */}
                            <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 flex-1 justify-between">
                              {(
                                [
                                  {
                                    key: 'row',
                                    dir: 'horizontal' as const,
                                    rev: false,
                                    title: isEn ? 'Row (→)' : 'Yatay (→)',
                                    icon: <ArrowRight size={12.5} />,
                                  },
                                  {
                                    key: 'row-rev',
                                    dir: 'horizontal' as const,
                                    rev: true,
                                    title: isEn ? 'Row reverse (←)' : 'Ters yatay (←)',
                                    icon: <ArrowLeft size={12.5} />,
                                  },
                                  {
                                    key: 'col',
                                    dir: 'vertical' as const,
                                    rev: false,
                                    title: isEn ? 'Column (↓)' : 'Dikey (↓)',
                                    icon: <ArrowDown size={12.5} />,
                                  },
                                  {
                                    key: 'col-rev',
                                    dir: 'vertical' as const,
                                    rev: true,
                                    title: isEn ? 'Column reverse (↑)' : 'Ters dikey (↑)',
                                    icon: <ArrowUp size={12.5} />,
                                  },
                                ] as const
                              ).map((opt) => {
                                const active =
                                  singleGroupLayout.direction === opt.dir &&
                                  singleGroupLayout.reverse === opt.rev;
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() =>
                                      updateSingleGroupLayout({
                                        direction: opt.dir,
                                        reverse: opt.rev,
                                      })
                                    }
                                    title={opt.title}
                                    className={`w-6 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                      active
                                        ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {opt.icon}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Wrap toggle button */}
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleGroupLayout({ wrap: !singleGroupLayout.wrap })
                              }
                              title={isEn ? 'Wrap items onto multiple lines' : 'Öğeleri alt satıra sar (Wrap)'}
                              className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition shrink-0 ${
                                singleGroupLayout.wrap
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <CornerDownLeft size={12.5} />
                            </button>
                          </div>

                          {/* Row 2: Justify-content 6-button segmented + Hug contents toggle */}
                          <div className="flex items-center gap-1">
                            <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 flex-1 justify-between">
                              {(
                                [
                                  {
                                    id: 'start' as const,
                                    title: isEn ? 'Justify start' : 'Başa yasla',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="3" x2="2.5" y2="13" />
                                        <rect x="4.8" y="4.5" width="2.4" height="7" rx="0.6" />
                                        <rect x="8.8" y="4.5" width="2.4" height="7" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'center' as const,
                                    title: isEn ? 'Justify center' : 'Ortala',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="8" y1="2.5" x2="8" y2="13.5" />
                                        <rect x="4" y="4.5" width="2.4" height="7" rx="0.6" />
                                        <rect x="9.6" y="4.5" width="2.4" height="7" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'end' as const,
                                    title: isEn ? 'Justify end' : 'Sona yasla',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="13.5" y1="3" x2="13.5" y2="13" />
                                        <rect x="4.8" y="4.5" width="2.4" height="7" rx="0.6" />
                                        <rect x="8.8" y="4.5" width="2.4" height="7" rx="0.6" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'space-between' as const,
                                    title: isEn ? 'Space between' : 'Araya yay (Space between)',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="3" x2="2.5" y2="13" />
                                        <line x1="13.5" y1="3" x2="13.5" y2="13" />
                                        <rect x="3.5" y="4.5" width="2.3" height="7" rx="0.5" />
                                        <rect x="10.2" y="4.5" width="2.3" height="7" rx="0.5" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'space-around' as const,
                                    title: isEn ? 'Space around' : 'Etrafa yay (Space around)',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2" y1="3" x2="2" y2="13" />
                                        <line x1="14" y1="3" x2="14" y2="13" />
                                        <rect x="4.4" y="4.5" width="2.2" height="7" rx="0.5" />
                                        <rect x="9.4" y="4.5" width="2.2" height="7" rx="0.5" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'space-evenly' as const,
                                    title: isEn ? 'Space evenly' : 'Eşit dağıt (Space evenly)',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2" y1="3" x2="2" y2="13" />
                                        <line x1="14" y1="3" x2="14" y2="13" />
                                        <rect x="4.8" y="4.5" width="2" height="7" rx="0.5" />
                                        <rect x="9.2" y="4.5" width="2" height="7" rx="0.5" />
                                      </svg>
                                    ),
                                  },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateSingleGroupLayout({ justify: opt.id })}
                                  title={opt.title}
                                  className={`w-6 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                    singleGroupLayout.justify === opt.id
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <span
                                    className={`inline-flex transition-transform ${
                                      singleGroupLayout.direction === 'vertical' ? 'rotate-90' : ''
                                    }`}
                                  >
                                    {opt.icon}
                                  </span>
                                </button>
                              ))}
                            </div>

                            {/* Hug contents + Fit items to frame */}
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleGroupLayout({
                                  fitFrame: !singleGroupLayout.fitFrame,
                                })
                              }
                              title={
                                isEn
                                  ? 'Hug contents (fit frame to items)'
                                  : 'İçeriğe sar (çerçeveyi öğelere sığdır)'
                              }
                              className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition shrink-0 ${
                                singleGroupLayout.fitFrame
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="4.5" y="4.5" width="7" height="7" rx="1.2" />
                                <path d="M1.5 5.5L3 8L1.5 10.5" />
                                <path d="M14.5 5.5L13 8L14.5 10.5" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleGroupLayout({
                                  autoSizeItems: !singleGroupLayout.autoSizeItems,
                                })
                              }
                              title={
                                isEn
                                  ? 'Fill frame (stretch items to fit frame)'
                                  : 'Çerçeveye sığdır (öğeleri çerçeve boyutuna çek)'
                              }
                              className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition shrink-0 ${
                                singleGroupLayout.autoSizeItems
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="2" y="2" width="12" height="12" rx="1.2" />
                                <path d="M6.5 6L4.5 8L6.5 10" />
                                <path d="M9.5 6L11.5 8L9.5 10" />
                              </svg>
                            </button>
                          </div>

                          {/* Row 3: Row Gap & Column Gap */}
                          <div className="grid grid-cols-2 gap-1.5">
                            <label
                              className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Row gap' : 'Satır boşluğu'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="3" y1="3.5" x2="13" y2="3.5" />
                                <line x1="5" y1="8" x2="11" y2="8" />
                                <line x1="3" y1="12.5" x2="13" y2="12.5" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={singleGroupLayout.rowGap}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateSingleGroupLayout({
                                    rowGap: v,
                                    ...(singleGroupLayout.direction === 'vertical' ? { gap: v } : {}),
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <label
                              className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Column gap' : 'Sütun boşluğu'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="3.5" y1="3" x2="3.5" y2="13" />
                                <line x1="8" y1="5" x2="8" y2="11" />
                                <line x1="12.5" y1="3" x2="12.5" y2="13" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={singleGroupLayout.columnGap}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateSingleGroupLayout({
                                    columnGap: v,
                                    ...(singleGroupLayout.direction === 'horizontal' ? { gap: v } : {}),
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                          </div>

                          {/* Row 4: Vertical Padding, Horizontal Padding + 4-side toggle */}
                          <div className="flex items-center gap-1.5">
                            <label
                              className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Vertical padding' : 'Dikey iç boşluk'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="3" y1="2.5" x2="13" y2="2.5" />
                                <rect x="4.5" y="5" width="7" height="6" rx="0.8" />
                                <line x1="3" y1="13.5" x2="13" y2="13.5" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                value={singleGroupLayout.paddingTop}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateSingleGroupLayout({
                                    paddingTop: v,
                                    paddingBottom: v,
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <label
                              className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Horizontal padding' : 'Yatay iç boşluk'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="2.5" y1="3" x2="2.5" y2="13" />
                                <rect x="5" y="4.5" width="6" height="7" rx="0.8" />
                                <line x1="13.5" y1="3" x2="13.5" y2="13" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                value={singleGroupLayout.paddingLeft}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateSingleGroupLayout({
                                    paddingLeft: v,
                                    paddingRight: v,
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setShowIndividualPadding((v) => !v)}
                              title={isEn ? 'Individual padding (Top/Right/Bottom/Left)' : 'Tekil iç boşluklar (Üst/Sağ/Alt/Sol)'}
                              className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition shrink-0 ${
                                showIndividualPadding
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                <rect x="4.5" y="4.5" width="7" height="7" rx="0.8" />
                                <line x1="8" y1="1.5" x2="8" y2="3" />
                                <line x1="8" y1="13" x2="8" y2="14.5" />
                                <line x1="1.5" y1="8" x2="3" y2="8" />
                                <line x1="13" y1="8" x2="14.5" y2="8" />
                              </svg>
                            </button>
                          </div>

                          {showIndividualPadding && (
                            <div className="grid grid-cols-4 gap-1">
                              {(
                                [
                                  { key: 'paddingTop' as const, label: 'T', val: singleGroupLayout.paddingTop },
                                  { key: 'paddingRight' as const, label: 'R', val: singleGroupLayout.paddingRight },
                                  { key: 'paddingBottom' as const, label: 'B', val: singleGroupLayout.paddingBottom },
                                  { key: 'paddingLeft' as const, label: 'L', val: singleGroupLayout.paddingLeft },
                                ] as const
                              ).map((p) => (
                                <label
                                  key={p.key}
                                  className="flex items-center gap-1 px-1.5 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10px]"
                                >
                                  <span className="text-[var(--text-muted)] font-mono-code">{p.label}</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={120}
                                    value={p.val}
                                    onChange={(e) =>
                                      updateSingleGroupLayout({
                                        [p.key]: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-full bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                                  />
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Penpot CSS Grid Controls */
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]">
                              <span className="text-[var(--text-muted)]">
                                {isEn ? 'Cols' : 'Sütun'}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={12}
                                value={singleGroupLayout.columns}
                                onChange={(e) =>
                                  updateSingleGroupLayout({
                                    columns: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-10 bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]">
                              <span className="text-[var(--text-muted)]">
                                {isEn ? 'Pad' : 'Dolgu'}
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                value={singleGroupLayout.padding}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  updateSingleGroupLayout({
                                    padding: v,
                                    paddingTop: v,
                                    paddingRight: v,
                                    paddingBottom: v,
                                    paddingLeft: v,
                                  });
                                }}
                                className="w-10 bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]">
                              <span className="text-[var(--text-muted)]">Col Gap</span>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={singleGroupLayout.columnGap}
                                onChange={(e) =>
                                  updateSingleGroupLayout({
                                    columnGap: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-10 bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]">
                              <span className="text-[var(--text-muted)]">Row Gap</span>
                              <input
                                type="number"
                                min={0}
                                max={200}
                                value={singleGroupLayout.rowGap}
                                onChange={(e) =>
                                  updateSingleGroupLayout({
                                    rowGap: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-10 bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleGroupLayout({ fitFrame: !singleGroupLayout.fitFrame })
                              }
                              className={`py-1 rounded-md border text-[10px] cursor-pointer transition ${
                                singleGroupLayout.fitFrame
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {isEn ? 'Hug contents' : 'İçeriğe sar'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleGroupLayout({
                                  autoSizeItems: !singleGroupLayout.autoSizeItems,
                                })
                              }
                              className={`py-1 rounded-md border text-[10px] cursor-pointer transition ${
                                singleGroupLayout.autoSizeItems
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {isEn ? 'Fill frame' : 'Öğeleri sığdır'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Penpot FLEX ELEMENT Controls (when selected item is inside a Layout Frame) */}
                  {parentLayoutFrame?.layout && (
                    <div className="pt-2 border-t border-[var(--vsc-border)] space-y-1.5">
                      <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {isEn ? 'Flex Element' : 'Flex Element'}
                      </span>

                      {/* Row 1: STATIC / ABSOLUTE */}
                      <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5">
                        {(
                          [
                            { id: 'static' as const, label: 'STATIC' },
                            { id: 'absolute' as const, label: 'ABSOLUTE' },
                          ] as const
                        ).map((pos) => {
                          const active = (singleSelected.layoutPosition || 'static') === pos.id;
                          return (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() => updateFlexChild({ layoutPosition: pos.id })}
                              className={`flex-1 py-1 rounded-[4px] text-[10px] font-semibold tracking-wide cursor-pointer transition ${
                                active
                                  ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {pos.label}
                            </button>
                          );
                        })}
                      </div>

                      {(singleSelected.layoutPosition || 'static') === 'static' && (
                        <>
                          {/* Row 2: Width Sizing (Fix / Fill / Hug) + Height Sizing (Fix / Fill / Hug) */}
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 justify-between">
                              {(
                                [
                                  {
                                    id: 'fix' as const,
                                    title: isEn ? 'Fix width' : 'Sabit genişlik',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="2.5" y1="5" x2="2.5" y2="11" />
                                        <line x1="2.5" y1="8" x2="13.5" y2="8" />
                                        <line x1="13.5" y1="5" x2="13.5" y2="11" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'fill' as const,
                                    title: isEn ? 'Fill width' : 'Genişliği doldur',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M5.5 5L2.5 8L5.5 11" />
                                        <path d="M10.5 5L13.5 8L10.5 11" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'hug' as const,
                                    title: isEn ? 'Hug width' : 'İçeriğe sar (genişlik)',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
                                        <rect x="3" y="5" width="10" height="6" rx="3" />
                                      </svg>
                                    ),
                                  },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateFlexChild({ layoutWidth: opt.id })}
                                  title={opt.title}
                                  className={`flex-1 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                    (singleSelected.layoutWidth || 'fix') === opt.id
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {opt.icon}
                                </button>
                              ))}
                            </div>

                            <div className="flex-1 flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 justify-between">
                              {(
                                [
                                  {
                                    id: 'fix' as const,
                                    title: isEn ? 'Fix height' : 'Sabit yükseklik',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                        <line x1="5" y1="2.5" x2="11" y2="2.5" />
                                        <line x1="8" y1="2.5" x2="8" y2="13.5" />
                                        <line x1="5" y1="13.5" x2="11" y2="13.5" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'fill' as const,
                                    title: isEn ? 'Fill height' : 'Yüksekliği doldur',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M5 5.5L8 2.5L11 5.5" />
                                        <path d="M5 10.5L8 13.5L11 10.5" />
                                      </svg>
                                    ),
                                  },
                                  {
                                    id: 'hug' as const,
                                    title: isEn ? 'Hug height' : 'İçeriğe sar (yükseklik)',
                                    icon: (
                                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
                                        <rect x="5" y="3" width="6" height="10" rx="3" />
                                      </svg>
                                    ),
                                  },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => updateFlexChild({ layoutHeight: opt.id })}
                                  title={opt.title}
                                  className={`flex-1 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                    (singleSelected.layoutHeight || 'fix') === opt.id
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {opt.icon}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Row 3: Align Self (Start / Center / End) */}
                          <div className="inline-flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5">
                            {(
                              [
                                {
                                  id: 'start' as const,
                                  title: isEn ? 'Align self start' : 'Kendini başa hizala',
                                  icon: (
                                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                      <line x1="2.5" y1="3" x2="2.5" y2="13" />
                                      <rect x="5" y="6" width="7" height="4" rx="0.8" />
                                    </svg>
                                  ),
                                },
                                {
                                  id: 'center' as const,
                                  title: isEn ? 'Align self center' : 'Kendini ortaya hizala',
                                  icon: (
                                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                      <line x1="8" y1="2.5" x2="8" y2="13.5" />
                                      <rect x="4" y="6" width="8" height="4" rx="0.8" />
                                    </svg>
                                  ),
                                },
                                {
                                  id: 'end' as const,
                                  title: isEn ? 'Align self end' : 'Kendini sona hizala',
                                  icon: (
                                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                      <line x1="13.5" y1="3" x2="13.5" y2="13" />
                                      <rect x="4" y="6" width="7" height="4" rx="0.8" />
                                    </svg>
                                  ),
                                },
                              ] as const
                            ).map((opt) => {
                              const active = singleSelected.layoutAlignSelf === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    updateFlexChild({
                                      layoutAlignSelf: active ? 'auto' : opt.id,
                                    })
                                  }
                                  title={opt.title}
                                  className={`w-7 h-6 rounded-[4px] flex items-center justify-center cursor-pointer transition ${
                                    active
                                      ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <span
                                    className={`inline-flex transition-transform ${
                                      parentLayoutFrame.layout?.direction === 'vertical' ? '' : 'rotate-90'
                                    }`}
                                  >
                                    {opt.icon}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Row 4: Vertical Margin, Horizontal Margin + 4-side toggle */}
                          <div className="flex items-center gap-1.5">
                            <label
                              className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Vertical margin' : 'Dikey dış boşluk (Margin)'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="3" y1="2.5" x2="13" y2="2.5" />
                                <rect x="4.5" y="5" width="7" height="6" rx="0.8" />
                                <line x1="3" y1="13.5" x2="13" y2="13.5" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                placeholder="--"
                                value={singleSelected.layoutMargin?.top ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const v = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
                                  updateFlexChild({
                                    layoutMargin: {
                                      ...(singleSelected.layoutMargin || {}),
                                      top: v,
                                      bottom: v,
                                    },
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <label
                              className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10.5px]"
                              title={isEn ? 'Horizontal margin' : 'Yatay dış boşluk (Margin)'}
                            >
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="text-[var(--text-muted)] shrink-0">
                                <line x1="2.5" y1="3" x2="2.5" y2="13" />
                                <rect x="5" y="4.5" width="6" height="7" rx="0.8" />
                                <line x1="13.5" y1="3" x2="13.5" y2="13" />
                              </svg>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                placeholder="--"
                                value={singleSelected.layoutMargin?.left ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const v = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
                                  updateFlexChild({
                                    layoutMargin: {
                                      ...(singleSelected.layoutMargin || {}),
                                      left: v,
                                      right: v,
                                    },
                                  });
                                }}
                                className="w-full bg-transparent font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setShowIndividualMargin((v) => !v)}
                              title={isEn ? 'Individual margins (Top/Right/Bottom/Left)' : 'Tekil dış boşluklar (Üst/Sağ/Alt/Sol)'}
                              className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition shrink-0 ${
                                showIndividualMargin
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                                <rect x="4.5" y="4.5" width="7" height="7" rx="0.8" />
                                <line x1="8" y1="1.5" x2="8" y2="3" />
                                <line x1="8" y1="13" x2="8" y2="14.5" />
                                <line x1="1.5" y1="8" x2="3" y2="8" />
                                <line x1="13" y1="8" x2="14.5" y2="8" />
                              </svg>
                            </button>
                          </div>

                          {showIndividualMargin && (
                            <div className="grid grid-cols-4 gap-1">
                              {(
                                [
                                  { key: 'top' as const, label: 'T', val: singleSelected.layoutMargin?.top ?? 0 },
                                  { key: 'right' as const, label: 'R', val: singleSelected.layoutMargin?.right ?? 0 },
                                  { key: 'bottom' as const, label: 'B', val: singleSelected.layoutMargin?.bottom ?? 0 },
                                  { key: 'left' as const, label: 'L', val: singleSelected.layoutMargin?.left ?? 0 },
                                ] as const
                              ).map((m) => (
                                <label
                                  key={m.key}
                                  className="flex items-center gap-1 px-1.5 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[10px]"
                                >
                                  <span className="text-[var(--text-muted)] font-mono-code">{m.label}</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={120}
                                    value={m.val}
                                    onChange={(e) =>
                                      updateFlexChild({
                                        layoutMargin: {
                                          ...(singleSelected.layoutMargin || {}),
                                          [m.key]: Math.max(0, Number(e.target.value) || 0),
                                        },
                                      })
                                    }
                                    className="w-full bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
                                  />
                                </label>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              ) : (
                /* Penpot Prototype Tab */
                <div className="space-y-2">
                  {singleSelected.type === 'group' && (
                    <label className="flex items-center justify-between px-2 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] cursor-pointer">
                      <span className="text-[var(--text-primary)] font-medium">
                        {isEn ? 'Flow Starting Point' : 'Akış Başlangıç Noktası'}
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(singleSelected.isFlowStart)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          onUpdateNodes((prev) =>
                            prev.map((n) =>
                              n.id === singleSelected.id
                                ? { ...n, isFlowStart: checked }
                                : n
                            )
                          );
                        }}
                        className="accent-sky-400"
                      />
                    </label>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {isEn ? 'Interactions' : 'Etkileşimler'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const firstTarget = frames.find((f) => f.id !== singleSelected.id)?.id;
                        const nextInteraction: CanvasPrototypeInteraction = {
                          id: `int-${Date.now().toString(36)}`,
                          trigger: 'click',
                          action: firstTarget ? 'navigate' : 'back',
                          targetNodeId: firstTarget,
                          animation: 'dissolve',
                        };
                        onUpdateNodes((prev) =>
                          prev.map((n) =>
                            n.id === singleSelected.id
                              ? {
                                  ...n,
                                  interactions: [...(n.interactions || []), nextInteraction],
                                }
                              : n
                          )
                        );
                      }}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-sky-400 text-[10.5px] text-sky-400 cursor-pointer"
                    >
                      <Plus size={10.5} />
                      <span>{isEn ? 'Add' : 'Ekle'}</span>
                    </button>
                  </div>

                  {(singleSelected.interactions || []).length === 0 ? (
                    <div className="py-2 text-[11px] text-[var(--text-muted)] italic">
                      {isEn
                        ? 'No interactions yet. Add one to link screens.'
                        : 'Henüz etkileşim yok. Ekranları bağlamak için ekleyin.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {(singleSelected.interactions || []).map((inter) => {
                        const updateInter = (
                          patch: Partial<CanvasPrototypeInteraction>
                        ) => {
                          onUpdateNodes((prev) =>
                            prev.map((n) =>
                              n.id === singleSelected.id
                                ? {
                                    ...n,
                                    interactions: (n.interactions || []).map((x) =>
                                      x.id === inter.id ? { ...x, ...patch } : x
                                    ),
                                  }
                                : n
                            )
                          );
                        };
                        return (
                          <div
                            key={inter.id}
                            className="p-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <select
                                value={inter.trigger}
                                onChange={(e) =>
                                  updateInter({
                                    trigger: e.target.value as CanvasPrototypeTrigger,
                                  })
                                }
                                className="flex-1 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-primary)] outline-none"
                              >
                                <option value="click">
                                  {isEn ? 'On Click' : 'Tıklayınca'}
                                </option>
                                <option value="hover">
                                  {isEn ? 'On Hover' : 'Üzerine Gelince'}
                                </option>
                                <option value="press">
                                  {isEn ? 'On Press' : 'Basılı Tutunca'}
                                </option>
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateNodes((prev) =>
                                    prev.map((n) =>
                                      n.id === singleSelected.id
                                        ? {
                                            ...n,
                                            interactions: (n.interactions || []).filter(
                                              (x) => x.id !== inter.id
                                            ),
                                          }
                                        : n
                                    )
                                  )
                                }
                                className="p-0.5 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
                              >
                                <Trash2 size={10.5} />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-1">
                              <select
                                value={inter.action}
                                onChange={(e) =>
                                  updateInter({
                                    action: e.target.value as CanvasPrototypeAction,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-primary)] outline-none"
                              >
                                <option value="navigate">
                                  {isEn ? 'Navigate' : 'Git'}
                                </option>
                                <option value="overlay">
                                  {isEn ? 'Overlay' : 'Üst Katman'}
                                </option>
                                <option value="back">
                                  {isEn ? 'Back' : 'Geri'}
                                </option>
                                <option value="url">URL</option>
                              </select>

                              <select
                                value={inter.animation || 'dissolve'}
                                onChange={(e) =>
                                  updateInter({
                                    animation: e.target.value as CanvasPrototypeAnimation,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-primary)] outline-none"
                              >
                                <option value="instant">
                                  {isEn ? 'Instant' : 'Anında'}
                                </option>
                                <option value="dissolve">
                                  {isEn ? 'Dissolve' : 'Erime'}
                                </option>
                                <option value="slide-left">Slide ←</option>
                                <option value="slide-right">Slide →</option>
                                <option value="slide-up">Slide ↑</option>
                              </select>
                            </div>

                            {(inter.action === 'navigate' || inter.action === 'overlay') && (
                              <select
                                value={inter.targetNodeId || ''}
                                onChange={(e) =>
                                  updateInter({ targetNodeId: e.target.value || undefined })
                                }
                                className="w-full px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-primary)] outline-none"
                              >
                                <option value="">
                                  {isEn ? 'Select target frame…' : 'Hedef çerçeve seç…'}
                                </option>
                                {frames.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label || (isEn ? 'Frame' : 'Çerçeve')}
                                  </option>
                                ))}
                              </select>
                            )}

                            {inter.action === 'url' && (
                              <input
                                type="url"
                                value={inter.url || ''}
                                onChange={(e) => updateInter({ url: e.target.value })}
                                placeholder="https://..."
                                className="w-full px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-primary)] outline-none"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('kalem:canvas-open-prototype', {
                          detail: { canvasId: canvas.id },
                        })
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-sky-500/15 border border-sky-400/40 text-sky-400 hover:bg-sky-500/25 text-[11px] font-medium cursor-pointer transition"
                  >
                    <Play size={11} className="fill-current" />
                    <span>{isEn ? 'Preview Prototype' : 'Prototipi Önizle'}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            /* Multi-selection: Quick Group & Stack */
            <div className="space-y-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {isEn
                  ? `${selectedNodes.length} Selected — Group & Stack`
                  : `${selectedNodes.length} Öğe Seçili — Grupla & Diz`}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNodes((prev) => {
                      const res = groupAndAutoLayout(
                        prev,
                        selectedIds,
                        (p) => `${p}-${Date.now().toString(36)}`,
                        { direction: 'horizontal', gap: 16, padding: 20, align: 'center', fitFrame: true },
                        isEn ? 'Frame' : 'Çerçeve'
                      );
                      if (res) {
                        setTimeout(() => selectOnCanvas([res.groupNode.id], false), 0);
                        return res.nodes;
                      }
                      return prev;
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Columns3 size={12} />
                  <span>{isEn ? 'Row Group' : 'Yan Yana Grupla'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNodes((prev) => {
                      const res = groupAndAutoLayout(
                        prev,
                        selectedIds,
                        (p) => `${p}-${Date.now().toString(36)}`,
                        { direction: 'vertical', gap: 16, padding: 20, align: 'start', fitFrame: true },
                        isEn ? 'Frame' : 'Çerçeve'
                      );
                      if (res) {
                        setTimeout(() => selectOnCanvas([res.groupNode.id], false), 0);
                        return res.nodes;
                      }
                      return prev;
                    });
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Rows3 size={12} />
                  <span>{isEn ? 'Col Group' : 'Üst Üste Grupla'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateNodes((prev) => {
                    const res = wrapSelectionInGroup(
                      prev,
                      selectedIds,
                      (p) => `${p}-${Date.now().toString(36)}`,
                      isEn ? 'Frame' : 'Çerçeve'
                    );
                    if (res) {
                      setTimeout(() => selectOnCanvas([res.groupNode.id], false), 0);
                      return res.nodes;
                    }
                    return prev;
                  });
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1 px-2 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
              >
                <Group size={12} />
                <span>{isEn ? 'Wrap in Frame' : 'Sadece Çerçeveye Al'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. BASE (DATABASE) INSPECTOR (Stats + Saved Views + Property Visibility)
 * ========================================================================== */

const BaseInspectorBody: React.FC<{
  base: BaseConfig;
  allNotes: NoteSummary[];
  canEdit: boolean;
  isEn: boolean;
  onOpenNote: (noteId: string) => void;
  onUpdateBaseConfig?: (config: BaseConfig) => void;
  onUpdateNoteFrontmatter?: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateBaseRecord?: (
    base: BaseConfig,
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
}> = ({
  base,
  allNotes,
  canEdit,
  isEn,
  onOpenNote,
  onUpdateBaseConfig,
  onUpdateNoteFrontmatter,
  onCreateBaseRecord,
}) => {
  const [showUnscheduled, setShowUnscheduled] = useState(false);
  const [showGcalPopover, setShowGcalPopover] = useState(false);
  const gcalBtnRef = useRef<HTMLButtonElement | null>(null);
  const [gcalPopoverRect, setGcalPopoverRect] = useState<{
    top: number;
    right: number;
  } | null>(null);

  useEffect(() => {
    if (!showGcalPopover) return;
    const updatePos = () => {
      const el = gcalBtnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const right = Math.max(12, window.innerWidth - rect.right);
      const maxTop = Math.max(12, window.innerHeight - 440);
      const top = Math.min(rect.bottom + 6, maxTop);
      setGcalPopoverRect({ top, right });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [showGcalPopover]);
  const [gcalMeta, setGcalMeta] = useState<GoogleCalendarSyncMeta>(
    () => base.googleCalendarSync || {}
  );
  const matchingNotes = useMemo(
    () => allNotes.filter((n) => noteMatchesBase(n, base)),
    [allNotes, base]
  );

  const activeView = useMemo(
    () =>
      base.views.find((v) => v.id === base.activeViewId) || base.views[0] || null,
    [base.views, base.activeViewId]
  );

  const sourceFolder = getBaseSourceFolder(base);

  const patchActiveView = (patch: Partial<BaseConfig['views'][number]>) => {
    if (!canEdit || !activeView || !onUpdateBaseConfig) return;
    const nextViews = base.views.map((v) =>
      v.id === activeView.id ? { ...v, ...patch } : v
    );
    onUpdateBaseConfig({ ...base, views: nextViews });
  };

  const togglePropertyHidden = (propKey: string) => {
    if (!activeView) return;
    const isHidden = activeView.hiddenProperties.includes(propKey);
    const nextHidden = isHidden
      ? activeView.hiddenProperties.filter((k) => k !== propKey)
      : [...activeView.hiddenProperties, propKey];
    patchActiveView({ hiddenProperties: nextHidden });
  };

  const groupableProps = useMemo(
    () =>
      base.properties.filter((p) =>
        ['status', 'select', 'priority', 'person', 'relation', 'multi_select'].includes(
          p.type
        )
      ),
    [base.properties]
  );

  const dateProps = useMemo(
    () =>
      base.properties.filter((p) =>
        ['date', 'created', 'updated', 'created_time'].includes(p.type)
      ),
    [base.properties]
  );

  const activeCalendarDateProp = useMemo(
    () =>
      dateProps.find((p) => p.key === activeView?.dateProperty) ||
      dateProps[0] ||
      null,
    [dateProps, activeView?.dateProperty]
  );

  const activeCalendarDateKey =
    activeCalendarDateProp?.key || activeView?.dateProperty || 'dueDate';

  const unscheduledCalendarNotes = useMemo(() => {
    if (activeView?.type !== 'calendar') return [];
    return matchingNotes.filter((rec) => {
      const rawVal =
        activeCalendarDateProp?.type === 'created_time'
          ? String(rec.frontmatter.created || new Date(rec.createdAt).toISOString())
          : String(rec.frontmatter[activeCalendarDateKey] || '');
      const trimmed = rawVal.trim();
      if (/^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
      return !/^\d{4}-\d{2}-\d{2}$/.test(trimmed.slice(0, 10));
    });
  }, [activeView?.type, matchingNotes, activeCalendarDateProp?.type, activeCalendarDateKey]);

  const boardColumns = useMemo(() => {
    if (!activeView || activeView.type !== 'board') return [];
    const prop =
      groupableProps.find((p) => p.key === activeView.groupBy) ||
      groupableProps.find((p) => p.key === base.groupBy) ||
      groupableProps[0] ||
      null;
    if (!prop) return [];
    const seen = new Map<string, string>();
    for (const opt of prop.options || []) {
      seen.set(opt.value, opt.value);
    }
    for (const rec of matchingNotes) {
      const raw = rec.frontmatter[prop.key];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const val = String(item ?? '').trim();
          if (val && !seen.has(val)) seen.set(val, val);
        }
      } else if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
        const val = String(raw).trim();
        if (!seen.has(val)) seen.set(val, val);
      }
    }
    const list = Array.from(seen.keys()).map((v) => ({ value: v, label: v }));
    list.push({
      value: '__unassigned__',
      label: isEn ? 'Unassigned' : 'Atanmamış',
    });
    return list;
  }, [activeView, groupableProps, base.groupBy, matchingNotes, isEn]);

  const toggleBoardColumnHidden = (colVal: string) => {
    if (!activeView) return;
    const curr = activeView.hiddenGroups || [];
    const next = curr.includes(colVal)
      ? curr.filter((g) => g !== colVal)
      : [...curr, colVal];
    patchActiveView({ hiddenGroups: next });
  };

  return (
    <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
      <div className="p-3 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          <StatCard label={isEn ? 'Records' : 'Kayıt'} value={String(matchingNotes.length)} />
          <StatCard label={isEn ? 'Views' : 'Görünüm'} value={String(base.views.length)} />
          <StatCard label={isEn ? 'Fields' : 'Alan'} value={String(base.properties.length)} />
        </div>
        <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2 pt-0.5">
          <span>{isEn ? 'Source' : 'Kaynak'}</span>
          <span className="font-mono-code text-[10.5px] text-[var(--text-secondary)] truncate">
            {sourceFolder || (isEn ? 'Entire Vault' : 'Tüm Vault')}
          </span>
        </div>
      </div>

      {/* Saved Views Switcher */}
      <div className="p-3">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
          <Layers size={11.5} className="text-[var(--accent)]" />
          <span>{isEn ? 'Saved Views' : 'Kayıtlı Görünümler'}</span>
        </h3>
        <div className="space-y-1">
          {base.views.map((v) => {
            const active = activeView?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  if (!onUpdateBaseConfig || active) return;
                  onUpdateBaseConfig({ ...base, activeViewId: v.id });
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs transition cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="truncate">{v.name}</span>
                <span className="text-[10px] font-mono-code uppercase opacity-75 shrink-0">
                  {v.type}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active View Detailed Edit Options */}
      {activeView && canEdit && (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <SlidersHorizontal size={11.5} className="text-[var(--accent)]" />
              <span>{isEn ? 'View Options' : 'Görünüm Ayarları'}</span>
            </h3>
            <span className="text-[10px] font-mono-code uppercase text-[var(--text-muted)] truncate max-w-[110px]">
              {activeView.name}
            </span>
          </div>

          <div className="space-y-1.5 text-xs">
            <label className="flex items-center justify-between gap-2 px-1 py-0.5 cursor-pointer select-none">
              <span className="text-[var(--text-secondary)]">
                {isEn ? 'Show page icon' : 'Sayfa ikonunu göster'}
              </span>
              <input
                type="checkbox"
                checked={activeView.showPageIcon !== false}
                onChange={(e) => patchActiveView({ showPageIcon: e.target.checked })}
                className="accent-[var(--accent)] cursor-pointer"
              />
            </label>

            {(activeView.type === 'table' ||
              activeView.type === 'list' ||
              activeView.type === 'gallery') && (
              <label className="flex items-center justify-between gap-2 px-1 py-0.5 cursor-pointer select-none">
                <span className="text-[var(--text-secondary)]">
                  {isEn ? 'Wrap title' : 'Başlığı satıra sığdır'}
                </span>
                <input
                  type="checkbox"
                  checked={
                    activeView.type === 'gallery'
                      ? activeView.wrapTitle !== false
                      : Boolean(activeView.wrapTitle)
                  }
                  onChange={(e) => patchActiveView({ wrapTitle: e.target.checked })}
                  className="accent-[var(--accent)] cursor-pointer"
                />
              </label>
            )}

            {(activeView.type === 'table' || activeView.type === 'list') &&
              groupableProps.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                  <span className="text-[var(--text-secondary)] shrink-0">
                    {isEn ? 'Group by' : 'Grupla'}
                  </span>
                  <select
                    value={activeView.tableGroupBy || ''}
                    onChange={(e) =>
                      patchActiveView({
                        tableGroupBy: e.target.value || undefined,
                      })
                    }
                    className="max-w-[120px] px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    <option value="">{isEn ? 'None' : 'Yok'}</option>
                    {groupableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {activeView.type === 'table' && (
              <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                <span className="text-[var(--text-secondary)] shrink-0">
                  {isEn ? 'Freeze col' : 'Sütun sabitle'}
                </span>
                <select
                  value={activeView.frozenColumnKey || ''}
                  onChange={(e) =>
                    patchActiveView({
                      frozenColumnKey: e.target.value || null,
                    })
                  }
                  className="max-w-[120px] px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] text-[var(--text-primary)] outline-none cursor-pointer"
                >
                  <option value="">{isEn ? 'None' : 'Yok'}</option>
                  <option value="__title__">{isEn ? 'Name' : 'Ad'}</option>
                  {base.properties.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(activeView.type === 'board' || activeView.type === 'gallery') && (
              <label className="flex items-center justify-between gap-2 px-1 py-0.5 cursor-pointer select-none">
                <span className="text-[var(--text-secondary)]">
                  {isEn ? 'Card cover preview' : 'Kart kapak önizlemesi'}
                </span>
                <input
                  type="checkbox"
                  checked={
                    activeView.type === 'gallery'
                      ? activeView.cardPreview !== 'none'
                      : activeView.cardPreview === 'cover'
                  }
                  onChange={(e) =>
                    patchActiveView({
                      cardPreview: e.target.checked ? 'cover' : 'none',
                    })
                  }
                  className="accent-[var(--accent)] cursor-pointer"
                />
              </label>
            )}

            {activeView.type === 'board' && (
              <>
                {groupableProps.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                    <span className="text-[var(--text-secondary)] shrink-0">
                      {isEn ? 'Group by' : 'Grupla'}
                    </span>
                    <select
                      value={activeView.groupBy || base.groupBy || groupableProps[0]?.key || ''}
                      onChange={(e) =>
                        patchActiveView({
                          groupBy: e.target.value || undefined,
                        })
                      }
                      className="max-w-[120px] px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] text-[var(--text-primary)] outline-none cursor-pointer"
                    >
                      {groupableProps.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <label className="flex items-center justify-between gap-2 px-1 py-0.5 cursor-pointer select-none">
                  <span className="text-[var(--text-secondary)]">
                    {isEn ? 'Hide empty groups' : 'Boş grupları gizle'}
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeView.hideEmptyGroups)}
                    onChange={(e) =>
                      patchActiveView({ hideEmptyGroups: e.target.checked })
                    }
                    className="accent-[var(--accent)] cursor-pointer"
                  />
                </label>
              </>
            )}

            {activeView.type === 'calendar' && (
              <>
                {dateProps.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                    <span className="text-[var(--text-secondary)] shrink-0">
                      {isEn ? 'Date field' : 'Tarih alanı'}
                    </span>
                    <select
                      value={activeView.dateProperty || dateProps[0]?.key || ''}
                      onChange={(e) =>
                        patchActiveView({
                          dateProperty: e.target.value || undefined,
                        })
                      }
                      className="max-w-[120px] px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px] text-[var(--text-primary)] outline-none cursor-pointer"
                    >
                      {dateProps.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                  <span className="text-[var(--text-secondary)]">
                    {isEn ? 'Calendar mode' : 'Takvim modu'}
                  </span>
                  <div className="inline-flex items-center rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5 text-[10.5px]">
                    {(['month', 'week', 'day'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => patchActiveView({ calendarMode: m })}
                        className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer outline-none ${
                          (activeView.calendarMode || 'month') === m
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {m === 'month'
                          ? isEn
                            ? 'M'
                            : 'Ay'
                          : m === 'week'
                            ? isEn
                              ? 'W'
                              : 'Hf'
                            : isEn
                              ? 'D'
                              : 'Gn'}
                      </button>
                    ))}
                  </div>
                </div>

                {unscheduledCalendarNotes.length > 0 && (
                  <div className="pt-1.5 border-t border-[var(--vsc-border)]/70 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowUnscheduled((v) => !v)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded border text-[11px] transition cursor-pointer outline-none ${
                        showUnscheduled
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <CalendarOff size={11.5} />
                        <span>
                          {isEn
                            ? `No date (${unscheduledCalendarNotes.length})`
                            : `Tarihsiz (${unscheduledCalendarNotes.length})`}
                        </span>
                      </span>
                      <span className="text-[10px] opacity-75">
                        {showUnscheduled ? '−' : '+'}
                      </span>
                    </button>

                    {showUnscheduled && (
                      <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                        {unscheduledCalendarNotes.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            draggable={canEdit}
                            onDragStart={(e) => {
                              if (!canEdit) return;
                              e.dataTransfer.setData('text/kalem-cal-item', item.id);
                              e.dataTransfer.setData('text/plain', item.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onClick={() => onOpenNote(item.id)}
                            className={`w-full flex items-center gap-1.5 px-2 py-1 rounded border border-[var(--vsc-border)]/70 bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] text-[11px] text-[var(--text-primary)] text-left transition outline-none ${
                              canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                            }`}
                            title={
                              canEdit
                                ? isEn
                                  ? 'Drag onto a calendar day to schedule'
                                  : 'Planlamak için takvimde bir güne sürükle'
                                : undefined
                            }
                          >
                            <AppIcon
                              icon={item.icon}
                              fallback="file-text"
                              size={11}
                              className="text-[var(--text-muted)] shrink-0"
                            />
                            <span className="truncate flex-1">
                              {stripInlineLinksToPlainText(item.title)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {onUpdateNoteFrontmatter && onCreateBaseRecord && (
                  <div className="relative pt-1.5 border-t border-[var(--vsc-border)]/70">
                    <button
                      ref={gcalBtnRef}
                      type="button"
                      onClick={() => setShowGcalPopover((v) => !v)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded border text-[11px] transition cursor-pointer outline-none ${
                        gcalMeta.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 font-medium'
                          : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <RefreshCw size={11.5} className="shrink-0" />
                        <span className="truncate">
                          {gcalMeta.enabled
                            ? gcalMeta.calendarName || 'Google Calendar'
                            : 'Google Calendar'}
                        </span>
                      </span>
                    </button>
                    {showGcalPopover &&
                      gcalPopoverRect &&
                      createPortal(
                        <div
                          className="fixed z-[220]"
                          style={{
                            top: gcalPopoverRect.top,
                            right: gcalPopoverRect.right,
                          }}
                        >
                          <GoogleCalendarSyncPopover
                            base={base}
                            records={matchingNotes}
                            dateProps={dateProps}
                            activeDateKey={activeCalendarDateKey}
                            readOnly={!canEdit}
                            onCreateRecord={(fm, title) =>
                              onCreateBaseRecord(base, fm, title)
                            }
                            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
                            onSyncMetaChanged={(meta) => setGcalMeta(meta)}
                            onClose={() => setShowGcalPopover(false)}
                          />
                        </div>,
                        document.body
                      )}
                  </div>
                )}
              </>
            )}
          </div>

          {activeView.type === 'board' && boardColumns.length > 0 && (
            <div className="pt-2 border-t border-[var(--vsc-border)]/70 space-y-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Board Columns' : 'Pano Sütunları'}
                </span>
                {(activeView.hiddenGroups?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => patchActiveView({ hiddenGroups: [] })}
                    className="text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer outline-none"
                  >
                    {isEn ? 'Show all' : 'Tümünü göster'}
                  </button>
                )}
              </div>
              <div className="space-y-0.5 max-h-48 overflow-y-auto">
                {boardColumns.map((col) => {
                  const isHidden = activeView.hiddenGroups?.includes(col.value) ?? false;
                  return (
                    <button
                      key={col.value}
                      type="button"
                      onClick={() => toggleBoardColumnHidden(col.value)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--vsc-hover)] text-xs cursor-pointer outline-none"
                    >
                      <span
                        className={`truncate ${
                          isHidden
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {col.label}
                      </span>
                      {isHidden ? (
                        <EyeOff size={12} className="text-[var(--text-muted)] shrink-0" />
                      ) : (
                        <Eye size={12} className="text-[var(--accent)] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {((activeView.tableRowOrder && activeView.tableRowOrder.length > 0) ||
            (activeView.boardCardOrder &&
              Object.keys(activeView.boardCardOrder).length > 0)) && (
            <button
              type="button"
              onClick={() =>
                patchActiveView({
                  tableRowOrder: undefined,
                  boardCardOrder: undefined,
                })
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none transition"
            >
              <RotateCcw size={11} />
              <span>{isEn ? 'Reset manual order' : 'Manuel sırayı sıfırla'}</span>
            </button>
          )}
        </div>
      )}

      {/* Properties Schema */}
      <div className="p-3">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
          <Database size={11.5} />
          <span>{isEn ? 'Properties' : 'Özellik Şeması'}</span>
        </h3>
        <div className="space-y-1">
          {base.properties.map((prop) => {
            const hidden = activeView?.hiddenProperties.includes(prop.key) ?? false;
            return (
              <div
                key={prop.key}
                className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--vsc-hover)]/60 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div
                    className={`truncate ${
                      hidden ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {prop.label}
                  </div>
                  <div className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                    {prop.type}
                    {prop.type === 'formula' && prop.formulaExpr
                      ? ` · ${prop.formulaExpr}`
                      : ''}
                  </div>
                </div>
                {canEdit && activeView && (
                  <button
                    type="button"
                    onClick={() => togglePropertyHidden(prop.key)}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer shrink-0"
                    title={
                      hidden
                        ? isEn
                          ? 'Show in active view'
                          : 'Aktif görünümde göster'
                        : isEn
                          ? 'Hide in active view'
                          : 'Aktif görünümde gizle'
                    }
                  >
                    {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. GRAPH ANALYTICS INSPECTOR (Hubs, Orphans, Tags)
 * ========================================================================== */

const GraphInspectorBody: React.FC<{
  allNotes: NoteSummary[];
  allBacklinks: Record<string, BacklinkEntry[]>;
  allTags: TagCount[];
  isEn: boolean;
  onOpenNote: (noteId: string) => void;
  onSelectTag?: (tag: string) => void;
}> = ({ allNotes, allBacklinks, allTags, isEn, onOpenNote, onSelectTag }) => {
  const analytics = useMemo(() => {
    let totalEdges = 0;
    const scored = allNotes.map((n) => {
      const inCount = (allBacklinks[n.id] || []).length;
      const outCount = n.outgoingLinks.length;
      totalEdges += outCount;
      return { note: n, degree: inCount + outCount, inCount, outCount };
    });
    const hubs = [...scored]
      .filter((s) => s.degree > 0)
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 8);
    const orphans = scored.filter((s) => s.degree === 0).map((s) => s.note);
    return { totalEdges, hubs, orphans };
  }, [allNotes, allBacklinks]);

  return (
    <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
      <div className="p-3 grid grid-cols-3 gap-1.5">
        <StatCard label={isEn ? 'Notes' : 'Not'} value={String(allNotes.length)} />
        <StatCard label={isEn ? 'Links' : 'Bağ'} value={String(analytics.totalEdges)} />
        <StatCard label={isEn ? 'Orphans' : 'Yetim'} value={String(analytics.orphans.length)} />
      </div>

      {/* Top Hubs */}
      <div className="p-3">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
          <Network size={11.5} className="text-[var(--accent)]" />
          <span>{isEn ? 'Top Hubs' : 'Merkez Notlar'}</span>
        </h3>
        {analytics.hubs.length === 0 ? (
          <div className="text-[11.5px] text-[var(--text-muted)] italic">
            {isEn ? 'No connected notes yet.' : 'Henüz bağlantılı not yok.'}
          </div>
        ) : (
          <div className="space-y-0.5">
            {analytics.hubs.map(({ note, degree }) => (
              <button
                key={note.id}
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--vsc-hover)] text-xs text-left transition cursor-pointer"
              >
                <span className="flex items-center gap-1.5 truncate text-[var(--text-primary)]">
                  <AppIcon
                    icon={note.icon}
                    fallback="file-text"
                    size={12}
                    className="text-[var(--text-muted)] shrink-0"
                  />
                  <span className="truncate">{note.title}</span>
                </span>
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] shrink-0">
                  {degree}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Orphan Notes */}
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            {isEn ? 'Orphan Notes' : 'Yetim Notlar'}
          </h3>
          <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
            {analytics.orphans.length}
          </span>
        </div>
        {analytics.orphans.length === 0 ? (
          <div className="text-[11.5px] text-[var(--text-muted)] italic">
            {isEn ? 'Every note is connected!' : 'Tüm notlar birbirine bağlı!'}
          </div>
        ) : (
          <div className="space-y-0.5">
            {analytics.orphans.slice(0, 12).map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="w-full flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-left transition cursor-pointer"
              >
                <AppIcon
                  icon={note.icon}
                  fallback="file-text"
                  size={12}
                  className="text-[var(--text-muted)] shrink-0"
                />
                <span className="truncate">{note.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Top Tags */}
      {allTags.length > 0 && (
        <div className="p-3">
          <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
            <Hash size={11.5} />
            <span>{isEn ? 'Top Tags' : 'Popüler Etiketler'}</span>
          </h3>
          <div className="flex flex-wrap gap-1">
            {allTags.slice(0, 14).map((t) => (
              <button
                key={t.tag}
                type="button"
                onClick={() => onSelectTag?.(t.tag)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] transition cursor-pointer"
              >
                <span>#{t.tag}</span>
                <span className="text-[9.5px] font-mono-code opacity-65">{t.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 5. WORKSPACE OVERVIEW INSPECTOR (Home / Settings / Empty)
 * ========================================================================== */

const OverviewInspectorBody: React.FC<{
  allNotes: NoteSummary[];
  baseCount: number;
  canvasCount: number;
  allTasks: VaultTaskEntry[];
  isEn: boolean;
  locale: 'tr' | 'en';
  onOpenNote: (noteId: string) => void;
  onOpenBottomTab?: (tab: 'tasks' | 'scratchpad' | 'health' | 'activity') => void;
}> = ({
  allNotes,
  baseCount,
  canvasCount,
  allTasks,
  isEn,
  locale,
  onOpenNote,
  onOpenBottomTab,
}) => {
  const openTasksCount = useMemo(
    () => allTasks.filter((t) => !t.checked).length,
    [allTasks]
  );

  const recentNotes = useMemo(
    () => [...allNotes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8),
    [allNotes]
  );

  return (
    <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
      <div className="p-3 grid grid-cols-2 gap-1.5">
        <StatCard label={isEn ? 'Notes' : 'Not'} value={String(allNotes.length)} />
        <StatCard label="Bases" value={String(baseCount)} />
        <StatCard label="Canvas" value={String(canvasCount)} />
        <StatCard label={isEn ? 'Open Tasks' : 'Açık Görev'} value={String(openTasksCount)} />
      </div>

      {onOpenBottomTab && (
        <div className="p-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenBottomTab('tasks')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/70 hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <CheckSquare size={11.5} className="text-[var(--accent)]" />
            <span>{isEn ? 'Tasks' : 'Görevler'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenBottomTab('scratchpad')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/70 hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <StickyNote size={11.5} className="text-[var(--ochre)]" />
            <span>{isEn ? 'Scratchpad' : 'Karalama'}</span>
          </button>
        </div>
      )}

      <div className="p-3">
        <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
          {isEn ? 'Recently Edited' : 'Son Düzenlenenler'}
        </h3>
        <div className="space-y-1">
          {recentNotes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onOpenNote(n.id)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] text-left transition cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0 text-xs text-[var(--text-primary)]">
                <AppIcon
                  icon={n.icon}
                  fallback="file-text"
                  size={12}
                  className="text-[var(--text-muted)] shrink-0"
                />
                <span className="truncate">{n.title}</span>
              </span>
              <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                {formatEditedAgo(n.updatedAt, Date.now(), locale)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const DimensionNumberInput: React.FC<{
  value: number;
  min?: number;
  onCommit: (next: number) => void;
}> = ({ value, min, onCommit }) => {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const parsed = Number(draft.trim());
    if (!Number.isFinite(parsed) || draft.trim() === '') {
      setDraft(String(value));
      return;
    }
    const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
    const rounded = Math.round(clamped);
    setDraft(String(rounded));
    if (rounded !== value) {
      onCommit(rounded);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={focused ? draft : String(value)}
      onFocus={(e) => {
        setFocused(true);
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(String(value));
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className="w-full bg-transparent text-right font-mono-code text-[var(--text-primary)] outline-none"
    />
  );
};

const StatCard: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="px-2.5 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60">
    <div className="text-[10px] text-[var(--text-muted)] truncate">{label}</div>
    <div className="text-[13px] font-semibold font-mono-code text-[var(--text-primary)] mt-0.5">
      {value}
    </div>
  </div>
);
