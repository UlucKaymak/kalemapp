import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useMemo, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  applyBaseFiltersAndSorts,
  buildNewRecordFromFilters,
  getBaseSourceFolder,
  noteMatchesBase,
} from '@shared/baseEngine';
import type {
  BaseConfig,
  BaseFilterRule,
  BaseOption,
  BaseViewConfig,
  NoteFrontmatter,
} from '@shared/types';
import { BasePropertyCell, getOptionColors } from '@/components/database/BasePropertyCell';
import {
  FilterSortPillBar,
  FilterSortTriggers,
  type FilterSortBarRequest,
} from '@/components/database/BaseFilterSortBar';
import { BaseViewsBar } from '@/components/database/BaseViewsBar';
import { BasePropertiesTrigger } from '@/components/database/BasePropertiesMenu';
import { BaseSubItemsTrigger } from '@/components/database/BaseSubItemsMenu';
import { BaseTableView } from '@/components/database/BaseTableView';
import { BaseListView } from '@/components/database/BaseListView';
import { BaseInlineTitleEditor } from '@/components/database/BaseInlineTitleEditor';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from '@/components/database/BaseRecordContextMenu';
import {
  isMembersBaseSource,
  MEMBERS_BASE_ID,
  memberToVirtualNote,
} from '@shared/membersBase';
import { AppIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { resolveHdCoverUrl } from '@/components/editor/metMuseumCovers';
import {
  resolveMemberNote,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineBase: {
      insertInlineBase: (attrs?: {
        source?: string;
        viewId?: string;
        filter?: string;
        viewsJson?: string;
      }) => ReturnType;
    };
  }
}

function parseQuickFilter(filterStr: string): BaseFilterRule[] {
  if (!filterStr.trim()) return [];
  const rules: BaseFilterRule[] = [];
  for (const part of filterStr.split(';')) {
    const [prop, val] = part.split('=').map((s) => s.trim());
    if (prop && val) {
      const multi = val
        .split('|')
        .map((v) => v.trim())
        .filter(Boolean);
      rules.push({
        id: `inline-${prop}`,
        property: prop,
        operator: 'contains',
        value: multi[0] || val,
        ...(multi.length > 1 ? { values: multi } : {}),
      });
    }
  }
  return rules;
}

const InlineBaseView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const {
    bases,
    membersBase,
    members,
    notes,
    onOpenNote,
    onPeekNote,
    onRenameNote,
    onOpenBase,
    onOpenMembers,
    onOpenMemberPage,
    onUpdateNoteFrontmatter,
    onUpdateMemberFrontmatter,
    onSaveMembersBase,
    onCreateRecord,
    onUpdateBaseConfig,
    onCreateBase,
    resolveAssetUrl,
    readOnly: workspaceReadOnly = false,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const source = String(node.attrs.source || '');
  const viewId = String(node.attrs.viewId || '');
  const filterStr = String(node.attrs.filter || '');
  const viewsJson = String(node.attrs.viewsJson || '');

  const [newBaseName, setNewBaseName] = useState('');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [toolsCollapsed, setToolsCollapsed] = useState<boolean>(
    () => localStorage.getItem('terracota_base_tools_collapsed') === 'true'
  );
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const isMembersBase = useMemo(
    () => Boolean(membersBase && isMembersBaseSource(source, membersBase)),
    [membersBase, source]
  );
  const canRenameRecord =
    !workspaceReadOnly && !isMembersBase && Boolean(onRenameNote);

  const openRecord = (noteId: string, e?: React.MouseEvent) => {
    const openInFullTab = Boolean(e && (e.metaKey || e.ctrlKey));
    if (isMembersBase) {
      if (onOpenMemberPage) {
        void onOpenMemberPage(noteId, { peek: !openInFullTab });
      } else {
        onOpenMembers?.(noteId);
      }
      return;
    }
    if (openInFullTab) {
      onOpenNote(noteId);
    } else {
      onPeekNote(noteId);
    }
  };

  const openRecordFullPage = (noteId: string) => {
    if (isMembersBase) {
      if (onOpenMemberPage) {
        void onOpenMemberPage(noteId, { peek: false });
      } else {
        onOpenMembers?.(noteId);
      }
      return;
    }
    onOpenNote(noteId);
  };

  const handleUpdateRecord = async (
    recordId: string,
    patch: Partial<NoteFrontmatter>
  ) => {
    if (isMembersBase) {
      await onUpdateMemberFrontmatter?.(recordId, patch);
      return;
    }
    await onUpdateNoteFrontmatter(recordId, patch);
  };

  const base = useMemo(() => {
    if (isMembersBase && membersBase) return membersBase;
    const q = source.trim().toLowerCase();
    if (!q) return null;
    const qNoExt = q.replace(/\.base$/i, '');
    return (
      bases.find((b) => {
        const idLower = b.id.toLowerCase();
        const idNoExt = idLower.replace(/\.base$/i, '');
        const folderLower = getBaseSourceFolder(b).toLowerCase();
        return (
          idLower === q ||
          idNoExt === qNoExt ||
          b.name.toLowerCase() === q ||
          (folderLower && folderLower === qNoExt)
        );
      }) || null
    );
  }, [bases, isMembersBase, membersBase, source]);

  // Per-instance independent views (100% isolated from the source Base & other linked views!)
  const localViews = useMemo<BaseViewConfig[]>(() => {
    if (!base) return [];
    if (viewsJson.trim()) {
      try {
        const parsed = JSON.parse(viewsJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as BaseViewConfig[];
        }
      } catch {
        // fall back cleanly if JSON is malformed
      }
    }
    // Legacy block without explicit `views:` line -> start with ONLY the requested view (cloned)
    // so changes in the source Base's other views never leak here.
    const matched =
      base.views.find((v) => v.id === viewId || v.type === viewId) || base.views[0];
    if (matched) {
      return [
        {
          ...matched,
          filters: matched.filters.map((f) => ({
            ...f,
            ...(f.values ? { values: [...f.values] } : {}),
          })),
          ...(matched.advancedFilters
            ? {
                advancedFilters: {
                  combinator: matched.advancedFilters.combinator,
                  rules: matched.advancedFilters.rules.map((f) => ({
                    ...f,
                    ...(f.values ? { values: [...f.values] } : {}),
                  })),
                },
              }
            : {}),
          sorts: matched.sorts.map((s) => ({ ...s })),
          hiddenProperties: [...matched.hiddenProperties],
          ...(matched.columnOrder ? { columnOrder: [...matched.columnOrder] } : {}),
          calculations: { ...(matched.calculations || {}) },
        },
      ];
    }
    return [
      {
        id: viewId || 'linked-table',
        name: isEn ? 'Table' : 'Tablo',
        type: 'table',
        filters: [],
        sorts: [],
        hiddenProperties: [],
        calculations: {},
      },
    ];
  }, [base, viewsJson, viewId, isEn]);

  const activeView = useMemo(() => {
    if (localViews.length === 0) return null;
    return (
      localViews.find((v) => v.id === viewId || v.type === viewId) ||
      localViews[0] ||
      null
    );
  }, [localViews, viewId]);

  // Virtual BaseConfig combining shared schema (base.properties) with THIS block's own localViews
  const inlineBaseConfig = useMemo<BaseConfig | null>(() => {
    if (!base) return null;
    return {
      ...base,
      views: localViews,
      activeViewId: activeView?.id || localViews[0]?.id,
    };
  }, [base, localViews, activeView]);

  const baseNotes = useMemo(() => {
    if (!base) return [];
    if (isMembersBase) {
      return members.map((m) => memberToVirtualNote(m, resolveMemberNote(notes, m)));
    }
    return notes.filter((n) => noteMatchesBase(n, base));
  }, [base, isMembersBase, members, notes]);

  const mergedFilters = useMemo(
    () => [...(activeView?.filters || []), ...parseQuickFilter(filterStr)],
    [activeView?.filters, filterStr]
  );

  const [filterBarHidden, setFilterBarHidden] = useState(false);
  const [filterBarRequest, setFilterBarRequest] = useState<FilterSortBarRequest | null>(null);

  const records = useMemo(() => {
    if (!base || !activeView) return [];
    return applyBaseFiltersAndSorts(
      baseNotes,
      base.properties,
      mergedFilters,
      activeView.sorts,
      search,
      activeView.advancedFilters
    );
  }, [base, activeView, baseNotes, mergedFilters, search]);

  // View changes (filter, sort, group, hide columns, calc) save ONLY to this Inline Base block!
  const patchActiveView = (patch: Partial<BaseViewConfig>) => {
    if (!activeView) return;
    const nextViews = localViews.map((v) =>
      v.id === activeView.id ? { ...v, ...patch } : v
    );
    updateAttributes({
      viewsJson: JSON.stringify(nextViews),
      viewId: activeView.id,
    });
  };

  // Separates shared schema edits (properties -> .base / members.base) from local view edits (views -> this block only)
  const handleInlineBaseUpdate = (nextConfig: BaseConfig) => {
    if (!base) return;
    if (nextConfig.properties !== base.properties) {
      if (isMembersBase) {
        void onSaveMembersBase?.({
          ...base,
          properties: nextConfig.properties,
        });
      } else {
        void onUpdateBaseConfig({
          ...base,
          properties: nextConfig.properties,
        });
      }
    }
    const viewsChanged = nextConfig.views !== localViews;
    const activeChanged =
      Boolean(nextConfig.activeViewId) && nextConfig.activeViewId !== activeView?.id;
    if (viewsChanged || activeChanged) {
      updateAttributes({
        viewsJson: JSON.stringify(nextConfig.views),
        ...(nextConfig.activeViewId ? { viewId: nextConfig.activeViewId } : {}),
      });
    }
  };

  const visibleProps = useMemo(() => {
    if (!base || !activeView) return [];
    return base.properties.filter(
      (p) => !activeView.hiddenProperties.includes(p.key)
    );
  }, [base, activeView]);

  const handleAddOptionToProperty = (propKey: string, option: BaseOption) => {
    if (!base) return;
    const nextProps = base.properties.map((p) => {
      if (p.key !== propKey) return p;
      const existing = p.options || [];
      if (existing.some((o) => o.value === option.value)) return p;
      return { ...p, options: [...existing, option] };
    });
    if (isMembersBase) {
      void onSaveMembersBase?.({ ...base, properties: nextProps });
    } else {
      onUpdateBaseConfig({ ...base, properties: nextProps });
    }
  };

  const handleQuickAdd = async (
    overrides: Partial<NoteFrontmatter> = {},
    customTitle?: string
  ) => {
    if (!base || workspaceReadOnly) return;
    if (isMembersBase) {
      onOpenMembers?.();
      return;
    }

    const effectiveOverrides: Partial<NoteFrontmatter> = { ...overrides };
    if (activeView?.type === 'calendar') {
      const dateProp =
        base.properties.find((p) => p.key === activeView.dateProperty) ||
        base.properties.find((p) => p.type === 'date');
      const dateKey = dateProp?.key || '';
      if (
        dateKey &&
        !(dateKey in effectiveOverrides) &&
        !mergedFilters.some((f) => f.property === dateKey)
      ) {
        const todayDate = new Date();
        const todayIso = todayDate.toISOString().slice(0, 10);
        const inViewedMonth =
          todayDate.getFullYear() === calYear && todayDate.getMonth() === calMonth;
        effectiveOverrides[dateKey] = inViewedMonth
          ? todayIso
          : `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`;
      }
    }

    const { title: cleanTitle, frontmatter } = buildNewRecordFromFilters(
      base.properties,
      mergedFilters,
      effectiveOverrides,
      customTitle,
      'New Page',
      activeView?.advancedFilters
    );

    const created = await onCreateRecord(
      getBaseSourceFolder(base),
      cleanTitle,
      frontmatter,
      { openPeek: false }
    );
    if (created && !customTitle && canRenameRecord) {
      setEditingRecordId(created.id);
    }
  };

  const groupableProps = useMemo(() => {
    if (!base) return [];
    return base.properties.filter((p) =>
      ['status', 'select', 'priority', 'person', 'relation', 'multi_select'].includes(
        p.type
      )
    );
  }, [base]);

  // Picker state when no Base is linked yet
  if (!base) {
    return (
      <NodeViewWrapper className="my-4 select-none" contentEditable={false}>
        <div className="rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Database size={13} className="text-[var(--accent)]" />
              <span>
                {isEn
                  ? 'Choose Inline / Linked Base View'
                  : 'Sayfa İçi Base (Inline / Linked View) Seç'}
              </span>
            </div>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
              title={isEn ? 'Remove block' : 'Bloğu kaldır'}
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {membersBase && (
              <button
                key={MEMBERS_BASE_ID}
                type="button"
                onClick={() => {
                  const firstView =
                    membersBase.views.find((v) => v.id === membersBase.activeViewId) ||
                    membersBase.views[0];
                  const initialViews: BaseViewConfig[] = firstView
                    ? [
                        {
                          ...firstView,
                          id: `lv-${Date.now()}`,
                          filters: firstView.filters.map((f) => ({ ...f })),
                          sorts: firstView.sorts.map((s) => ({ ...s })),
                          hiddenProperties: [...firstView.hiddenProperties],
                          calculations: { ...(firstView.calculations || {}) },
                        },
                      ]
                    : [
                        {
                          id: `lv-${Date.now()}`,
                          name: isEn ? 'Table' : 'Tablo',
                          type: 'table',
                          filters: [],
                          sorts: [],
                          hiddenProperties: [],
                          calculations: {},
                        },
                      ];
                  updateAttributes({
                    source: MEMBERS_BASE_ID,
                    viewId: initialViews[0].id,
                    viewsJson: JSON.stringify(initialViews),
                  });
                }}
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)] text-left transition cursor-pointer"
              >
                <AppIcon
                  icon={membersBase.icon || 'ms:group'}
                  fallback="users"
                  size={16}
                  className="text-[var(--accent)]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {isEn ? 'Members' : 'Üyeler'}
                    </span>
                    <span className="text-[9px] font-mono-code uppercase px-1 py-0.2 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                      {isEn ? 'Team' : 'Ekip'}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)]">
                    {isEn
                      ? `${members.length} ${members.length === 1 ? 'member' : 'members'} · ${membersBase.views.length} ${membersBase.views.length === 1 ? 'view' : 'views'}`
                      : `${members.length} üye · ${membersBase.views.length} görünüm`}
                  </div>
                </div>
              </button>
            )}
            {bases.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  const firstView = b.views.find((v) => v.id === b.activeViewId) || b.views[0];
                  const initialViews: BaseViewConfig[] = firstView
                    ? [
                        {
                          ...firstView,
                          id: `lv-${Date.now()}`,
                          filters: firstView.filters.map((f) => ({ ...f })),
                          sorts: firstView.sorts.map((s) => ({ ...s })),
                          hiddenProperties: [...firstView.hiddenProperties],
                          calculations: { ...(firstView.calculations || {}) },
                        },
                      ]
                    : [
                        {
                          id: `lv-${Date.now()}`,
                          name: isEn ? 'Table' : 'Tablo',
                          type: 'table',
                          filters: [],
                          sorts: [],
                          hiddenProperties: [],
                          calculations: {},
                        },
                      ];
                  updateAttributes({
                    source: b.id,
                    viewId: initialViews[0].id,
                    viewsJson: JSON.stringify(initialViews),
                  });
                }}
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)] text-left transition cursor-pointer"
              >
                <AppIcon
                  icon={b.icon}
                  fallback="database"
                  size={16}
                  className="text-[var(--text-secondary)]"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {b.name}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)]">
                    {isEn
                      ? `${notes.filter((n) => noteMatchesBase(n, b)).length} notes · ${b.views.length} ${b.views.length === 1 ? 'view' : 'views'}`
                      : `${notes.filter((n) => noteMatchesBase(n, b)).length} not · ${b.views.length} görünüm`}
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-[var(--vsc-border)] flex items-center gap-2">
            <input
              type="text"
              value={newBaseName}
              onChange={(e) => setNewBaseName(e.target.value)}
              placeholder={
                isEn
                  ? 'Or enter a new Inline Base name...'
                  : 'Veya yeni Inline Base adı yaz...'
              }
              className="flex-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              disabled={creating || !newBaseName.trim()}
              onClick={async () => {
                if (!newBaseName.trim()) return;
                setCreating(true);
                try {
                  const created = await onCreateBase({
                    name: newBaseName.trim(),
                    icon: 'database',
                  });
                  const firstView = created.views[0];
                  const initialViews: BaseViewConfig[] = firstView
                    ? [{ ...firstView, id: `lv-${Date.now()}` }]
                    : [
                        {
                          id: `lv-${Date.now()}`,
                          name: isEn ? 'Table' : 'Tablo',
                          type: 'table',
                          filters: [],
                          sorts: [],
                          hiddenProperties: [],
                          calculations: {},
                        },
                      ];
                  updateAttributes({
                    source: created.id,
                    viewId: initialViews[0].id,
                    viewsJson: JSON.stringify(initialViews),
                  });
                } finally {
                  setCreating(false);
                }
              }}
              className="px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              {isEn ? '+ Create & Embed' : '+ Oluştur & Göm'}
            </button>
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className="terracota-inline-base-breakout my-6 select-none"
      contentEditable={false}
    >
      <div
        data-inline-base-card="true"
        data-inline-base-source={base.id}
        data-inline-base-members={isMembersBase ? 'true' : undefined}
        className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] overflow-hidden"
      >
        {/* Compact Notion Inline Base Header */}
        <div
          data-inline-base-header="true"
          className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 flex-wrap"
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={() => (isMembersBase ? onOpenMembers?.() : onOpenBase(base.id))}
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition cursor-pointer shrink-0"
              title={
                isMembersBase
                  ? isEn
                    ? 'Open Members in full tab'
                    : 'Üyeleri tam sekmede aç'
                  : isEn
                    ? 'Open Base in full tab'
                    : "Base'i tam sekmede aç"
              }
            >
              <AppIcon
                icon={base.icon}
                fallback="database"
                size={13}
                className="text-[var(--text-secondary)]"
              />
              <span className="truncate">{base.name}</span>
              <ExternalLink size={11} className="opacity-60" />
            </button>

            {inlineBaseConfig && (
              <BaseViewsBar
                base={inlineBaseConfig}
                activeViewId={activeView?.id || localViews[0]?.id || ''}
                variant="inline"
                onSelectView={(nextId) => updateAttributes({ viewId: nextId })}
                onUpdateBase={handleInlineBaseUpdate}
              />
            )}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {!toolsCollapsed && (
              <>
                {activeView && inlineBaseConfig && (
                  <FilterSortTriggers
                    base={inlineBaseConfig}
                    view={activeView}
                    barOpen={!filterBarHidden}
                    onToggleBar={() => setFilterBarHidden((v) => !v)}
                    onOpenBarForRule={(ruleId) => {
                      setFilterBarHidden(false);
                      setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
                    }}
                    onOpenBarForAdvanced={() => {
                      setFilterBarHidden(false);
                      setFilterBarRequest({ type: 'advanced', nonce: Date.now() });
                    }}
                    onOpenBarForSort={() => {
                      setFilterBarHidden(false);
                      setFilterBarRequest({ type: 'sort', nonce: Date.now() });
                    }}
                    onChangeView={patchActiveView}
                  />
                )}

                {(activeView?.type === 'table' || activeView?.type === 'list') &&
                  groupableProps.length > 0 && (
                  <select
                    value={activeView.tableGroupBy || ''}
                    onChange={(e) =>
                      patchActiveView({ tableGroupBy: e.target.value || undefined })
                    }
                    title={isEn ? 'Group table rows' : 'Tablo satırlarını grupla'}
                    className={`rounded-md px-1.5 py-1 text-xs outline-none cursor-pointer transition max-w-[116px] ${
                      activeView.tableGroupBy
                        ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                        : 'bg-transparent hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <option value="">{isEn ? 'Group' : 'Grupla'}</option>
                    {groupableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                )}

                {activeView?.type === 'board' && groupableProps.length > 0 && (
                  <select
                    value={activeView.groupBy || groupableProps[0]?.key || ''}
                    onChange={(e) => patchActiveView({ groupBy: e.target.value })}
                    title={isEn ? 'Group by property' : 'Gruplama özelliği'}
                    className="bg-transparent hover:bg-[var(--notion-hover)] rounded-md px-1.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer max-w-[116px]"
                  >
                    {groupableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                )}

                {(activeView?.type === 'table' || activeView?.type === 'list') &&
                  inlineBaseConfig && (
                  <BaseSubItemsTrigger
                    base={inlineBaseConfig}
                    allBases={bases}
                    view={activeView}
                    onUpdateBase={handleInlineBaseUpdate}
                    onChangeView={patchActiveView}
                  />
                )}

                {activeView && inlineBaseConfig && (
                  <BasePropertiesTrigger
                    base={inlineBaseConfig}
                    allBases={bases}
                    view={activeView}
                    onUpdateBase={handleInlineBaseUpdate}
                    onChangeView={patchActiveView}
                  />
                )}

                <div className="relative">
                  <Search
                    size={11}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isEn ? 'Search...' : 'Ara...'}
                    className="pl-6 pr-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--notion-hover)] focus:bg-[var(--vsc-editor-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-[11.5px] text-[var(--text-primary)] outline-none w-24 focus:w-36 transition-all"
                  />
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                setToolsCollapsed((prev) => {
                  const next = !prev;
                  localStorage.setItem('terracota_base_tools_collapsed', String(next));
                  return next;
                })
              }
              title={
                toolsCollapsed
                  ? isEn
                    ? 'Show tools'
                    : 'Araçları aç'
                  : isEn
                    ? 'Hide tools'
                    : 'Araçları gizle'
              }
              className="relative p-1 rounded-md hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            >
              {toolsCollapsed ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
              {toolsCollapsed &&
                activeView &&
                (activeView.filters.length > 0 ||
                  Boolean(activeView.advancedFilters?.rules.length) ||
                  activeView.sorts.length > 0 ||
                  Boolean(activeView.tableGroupBy) ||
                  Boolean(search.trim())) && (
                  <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                )}
            </button>

            <button
              type="button"
              onClick={() => handleQuickAdd()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
            >
              <Plus size={11} /> {isEn ? 'New' : 'Yeni'}
            </button>
          </div>
        </div>

        {/* Notion-Style Inline Filter & Sort Pill Bar */}
        {activeView &&
          inlineBaseConfig &&
          !filterBarHidden &&
          (activeView.filters.length > 0 ||
            Boolean(activeView.advancedFilters?.rules.length) ||
            activeView.sorts.length > 0) && (
            <div className="px-2.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
              <FilterSortPillBar
                base={inlineBaseConfig}
                view={activeView}
                visible={!filterBarHidden}
                openRequest={filterBarRequest}
                onChangeView={patchActiveView}
                onHideBar={() => setFilterBarHidden(false)}
              />
            </div>
          )}

        {/* Inline View Body */}
        <div className={activeView?.type === 'table' || !activeView ? 'p-0' : 'p-3'}>
          {activeView?.type === 'gallery' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {records.map((rec) => {
                const coverVal = String(rec.cover || rec.frontmatter.cover || '').trim();
                const isImgCover =
                  Boolean(coverVal) &&
                  (coverVal.includes('/') ||
                    coverVal.startsWith('http') ||
                    coverVal.startsWith('data:'));
                const coverPos =
                  typeof rec.frontmatter.coverPosition === 'number'
                    ? Math.min(100, Math.max(0, rec.frontmatter.coverPosition))
                    : 50;

                const isEditingCard = canRenameRecord && editingRecordId === rec.id;

                return (
                <div
                  key={rec.id}
                  data-inline-base-record-id={rec.id}
                  data-inline-base-record-kind="card"
                  onClick={(e) => {
                    if (isEditingCard) return;
                    openRecord(rec.id, e);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setRecordMenuTarget({
                      record: rec,
                      x: e.clientX,
                      y: e.clientY,
                    });
                  }}
                  className={`rounded-lg border bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group relative ${
                    recordMenuTarget?.record.id === rec.id
                      ? 'border-[var(--accent)]'
                      : 'border-[var(--vsc-border)]'
                  }`}
                >
                  <div
                    className={`aspect-video w-full relative overflow-hidden flex items-center justify-center ${
                      coverVal && !isImgCover
                        ? `cover-${coverVal}`
                        : 'bg-[var(--vsc-sidebar-bg)]'
                    }`}
                  >
                    {isImgCover ? (
                      <img
                        src={resolveHdCoverUrl(resolveAssetUrl(coverVal))}
                        alt={stripInlineLinksToPlainText(rec.title)}
                        draggable={false}
                        style={{ objectPosition: `center ${coverPos}%` }}
                        className="w-full h-full object-cover"
                      />
                    ) : !coverVal ? (
                      <AppIcon
                        icon={rec.icon}
                        fallback="file-text"
                        size={24}
                        className="text-[var(--text-muted)]"
                      />
                    ) : null}
                  </div>
                  <div className="p-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] mb-1.5 min-w-0">
                      <AppIcon
                        icon={rec.icon}
                        fallback="file-text"
                        size={13}
                        className="text-[var(--text-muted)] shrink-0"
                      />
                      {isEditingCard ? (
                        <div className="flex-1 min-w-0">
                          <BaseInlineTitleEditor
                            initialTitle={rec.title}
                            placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                            className="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] outline-none"
                            onCommit={async (nextTitle) => {
                              setEditingRecordId(null);
                              await onRenameNote?.(rec.id, nextTitle);
                            }}
                            onCancel={() => setEditingRecordId(null)}
                          />
                        </div>
                      ) : (
                        <>
                          <span className="truncate flex-1 min-w-0">
                            <InlineLinkedText text={rec.title} iconSize={12} />
                          </span>
                          {canRenameRecord && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingRecordId(rec.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0"
                              title={isEn ? 'Rename' : 'Adını düzenle'}
                            >
                              <Pencil size={10.5} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {visibleProps.slice(0, 3).map((p) => (
                        <BasePropertyCell
                          key={p.key}
                          note={rec}
                          prop={p}
                          allNotes={notes}
                          compact
                          onUpdate={(patch) => handleUpdateRecord(rec.id, patch)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          ) : activeView?.type === 'list' && inlineBaseConfig ? (
            <BaseListView
              base={inlineBaseConfig}
              allBases={bases}
              allNotes={notes}
              baseNotes={baseNotes}
              searchQuery={search}
              view={activeView}
              records={records}
              visibleProps={visibleProps}
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onRenameRecord={canRenameRecord ? onRenameNote : undefined}
              editingRecordId={editingRecordId}
              onEditingRecordChange={setEditingRecordId}
              onUpdateNoteFrontmatter={handleUpdateRecord}
              onCreateRecord={(overrides, customTitle) =>
                handleQuickAdd(overrides, customTitle)
              }
              onAddOption={handleAddOptionToProperty}
              onUpdateBase={handleInlineBaseUpdate}
            />
          ) : activeView?.type === 'board' ? (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {(() => {
                const unassignedLabel = isEn ? 'Unassigned' : 'Atanmamış';
                const allLabel = isEn ? 'All' : 'Tümü';
                const gProp =
                  base.properties.find((p) => p.key === activeView.groupBy) ||
                  groupableProps[0] ||
                  null;
                const seen = new Map<string, { value: string; color: string }>();
                for (const opt of gProp?.options || []) seen.set(opt.value, opt);
                if (gProp) {
                  for (const rec of records) {
                    const raw = rec.frontmatter[gProp.key];
                    const vals = Array.isArray(raw)
                      ? raw.map(String)
                      : raw
                        ? [String(raw)]
                        : [unassignedLabel];
                    for (const v of vals) {
                      if (!seen.has(v)) seen.set(v, { value: v, color: 'slate' });
                    }
                  }
                }
                const cols =
                  seen.size > 0
                    ? Array.from(seen.values())
                    : [{ value: allLabel, color: 'slate' }];

                return cols.map((col) => {
                  const colItems = gProp
                    ? records.filter((r) => {
                        const raw = r.frontmatter[gProp.key];
                        if (col.value === unassignedLabel) {
                          return (
                            raw === undefined ||
                            raw === null ||
                            raw === '' ||
                            (Array.isArray(raw) && raw.length === 0)
                          );
                        }
                        if (Array.isArray(raw)) return raw.map(String).includes(col.value);
                        return String(raw || '') === col.value;
                      })
                    : records;
                  const c = getOptionColors(gProp?.options, col.value);
                  const isOver = dragOverCol === col.value;
                  return (
                    <div
                      key={col.value}
                      onDragOver={(e) => {
                        if (!gProp) return;
                        e.preventDefault();
                        setDragOverCol(col.value);
                      }}
                      onDragLeave={() => setDragOverCol(null)}
                      onDrop={async (e) => {
                        e.preventDefault();
                        setDragOverCol(null);
                        if (!gProp || !draggedNoteId) return;
                        const nextVal = col.value === unassignedLabel ? '' : col.value;
                        await handleUpdateRecord(draggedNoteId, {
                          [gProp.key]:
                            gProp.type === 'multi_select'
                              ? nextVal
                                ? [nextVal]
                                : []
                              : nextVal,
                        });
                        setDraggedNoteId(null);
                      }}
                      className={`w-56 shrink-0 rounded-lg border p-2 transition ${
                        isOver
                          ? 'border-[var(--accent)] bg-[var(--vsc-hover)]/60'
                          : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] text-[10.5px] font-medium">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: c.dot }}
                          />
                          {col.value}
                        </span>
                        <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                          {colItems.length}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {colItems.map((item) => {
                          const isEditingCard =
                            canRenameRecord && editingRecordId === item.id;
                          return (
                          <div
                            key={item.id}
                            data-inline-base-record-id={item.id}
                            data-inline-base-record-kind="card"
                            draggable={Boolean(gProp) && !isEditingCard}
                            onDragStart={() => {
                              if (isEditingCard) return;
                              setDraggedNoteId(item.id);
                            }}
                            onDragEnd={() => {
                              setDraggedNoteId(null);
                              setDragOverCol(null);
                            }}
                            onClick={(e) => {
                              if (isEditingCard) return;
                              openRecord(item.id, e);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setRecordMenuTarget({
                                record: item,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            className={`group/card p-2 rounded-md border bg-[var(--vsc-elevated)] hover:border-[var(--accent)] cursor-pointer text-xs font-medium text-[var(--text-primary)] space-y-1.5 relative ${
                              recordMenuTarget?.record.id === item.id
                                ? 'border-[var(--accent)]'
                                : 'border-[var(--vsc-border)]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <AppIcon
                                icon={item.icon}
                                fallback="file-text"
                                size={12}
                                className="text-[var(--text-muted)] shrink-0"
                              />
                              {isEditingCard ? (
                                <div className="flex-1 min-w-0">
                                  <BaseInlineTitleEditor
                                    initialTitle={item.title}
                                    placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                                    className="w-full min-w-0 px-1 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] outline-none"
                                    onCommit={async (nextTitle) => {
                                      setEditingRecordId(null);
                                      await onRenameNote?.(item.id, nextTitle);
                                    }}
                                    onCancel={() => setEditingRecordId(null)}
                                  />
                                </div>
                              ) : (
                                <>
                                  <span className="truncate flex-1 min-w-0">{item.title}</span>
                                  {canRenameRecord && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingRecordId(item.id);
                                      }}
                                      className="opacity-0 group-hover/card:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0"
                                      title={isEn ? 'Rename' : 'Adını düzenle'}
                                    >
                                      <Pencil size={10} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {visibleProps
                                .filter((p) => p.key !== gProp?.key)
                                .slice(0, 2)
                                .map((p) => (
                                  <BasePropertyCell
                                    key={p.key}
                                    note={item}
                                    prop={p}
                                    allNotes={notes}
                                    compact
                                    onUpdate={(patch) =>
                                      handleUpdateRecord(item.id, patch)
                                    }
                                    onAddOption={handleAddOptionToProperty}
                                    onOpenNote={(id) => openRecord(id)}
                                  />
                                ))}
                            </div>
                          </div>
                          );
                        })}
                        {gProp && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAdd(
                                col.value === unassignedLabel
                                  ? {}
                                  : {
                                      [gProp.key]:
                                        gProp.type === 'multi_select'
                                          ? [col.value]
                                          : col.value,
                                    }
                              )
                            }
                            className="w-full text-left px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={11} /> {isEn ? 'New' : 'Yeni'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          ) : activeView?.type === 'calendar' ? (
            (() => {
              const dateProp =
                base.properties.find((p) => p.key === activeView.dateProperty) ||
                base.properties.find((p) => p.type === 'date');
              const dateKey = dateProp?.key || '';
              const firstDay = new Date(calYear, calMonth, 1);
              const startOffset = (firstDay.getDay() + 6) % 7;
              const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
              const cells: (number | null)[] = [
                ...Array<null>(startOffset).fill(null),
                ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
              ];
              while (cells.length % 7 !== 0) cells.push(null);

              const byDate = new Map<string, typeof records>();
              for (const rec of records) {
                const raw = dateKey
                  ? String(rec.frontmatter[dateKey] || '')
                  : new Date(rec.updatedAt).toISOString().slice(0, 10);
                const iso = raw.slice(0, 10);
                if (!iso) continue;
                const list = byDate.get(iso) || [];
                list.push(rec);
                byDate.set(iso, list);
              }

              const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString(
                isEn ? 'en-US' : 'tr-TR',
                { month: 'long', year: 'numeric' }
              );
              const todayIso = new Date().toISOString().slice(0, 10);

              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold capitalize text-[var(--text-primary)]">
                      {monthLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const t = new Date();
                          setCalYear(t.getFullYear());
                          setCalMonth(t.getMonth());
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--vsc-border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {isEn ? 'Today' : 'Bugün'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (calMonth === 0) {
                            setCalMonth(11);
                            setCalYear((y) => y - 1);
                          } else setCalMonth((m) => m - 1);
                        }}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (calMonth === 11) {
                            setCalMonth(0);
                            setCalYear((y) => y + 1);
                          } else setCalMonth((m) => m + 1);
                        }}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 border-t border-l border-[var(--vsc-border)] rounded-md overflow-hidden">
                    {(isEn
                      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                      : ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']
                    ).map((wd) => (
                      <div
                        key={wd}
                        className="px-2 py-1 text-[10.5px] font-medium text-[var(--text-muted)] border-r border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50"
                      >
                        {wd}
                      </div>
                    ))}
                    {cells.map((day, idx) => {
                      const iso = day
                        ? `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                        : '';
                      const dayItems = iso ? byDate.get(iso) || [] : [];
                      const isToday = iso === todayIso;
                      return (
                        <div
                          key={idx}
                          className="min-h-[68px] p-1 border-r border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] space-y-1"
                        >
                          {day && (
                            <div
                              className={`text-[10.5px] w-5 h-5 flex items-center justify-center rounded-full ${
                                isToday
                                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {day}
                            </div>
                          )}
                          {dayItems.map((item) =>
                            canRenameRecord && editingRecordId === item.id ? (
                              <div key={item.id} className="w-full">
                                <BaseInlineTitleEditor
                                  initialTitle={item.title}
                                  placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                                  className="w-full min-w-0 px-1 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-[10.5px] text-[var(--text-primary)] outline-none"
                                  onCommit={async (nextTitle) => {
                                    setEditingRecordId(null);
                                    await onRenameNote?.(item.id, nextTitle);
                                  }}
                                  onCancel={() => setEditingRecordId(null)}
                                />
                              </div>
                            ) : (
                              <button
                                key={item.id}
                                type="button"
                                data-inline-base-record-id={item.id}
                                data-inline-base-record-kind="chip"
                                onClick={(e) => openRecord(item.id, e)}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setRecordMenuTarget({
                                    record: item,
                                    x: e.clientX,
                                    y: e.clientY,
                                  });
                                }}
                                className={`w-full text-left px-1.5 py-0.5 rounded border bg-[var(--vsc-elevated)] hover:border-[var(--accent)] text-[10.5px] text-[var(--text-primary)] flex items-center gap-1 truncate cursor-pointer relative ${
                                  recordMenuTarget?.record.id === item.id
                                    ? 'border-[var(--accent)]'
                                    : 'border-[var(--vsc-border)]'
                                }`}
                              >
                                <AppIcon
                                  icon={item.icon}
                                  fallback="file-text"
                                  size={10}
                                  className="text-[var(--text-muted)]"
                                />
                                <span className="truncate">{item.title}</span>
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          ) : activeView && inlineBaseConfig ? (
            <BaseTableView
              base={inlineBaseConfig}
              allBases={bases}
              allNotes={notes}
              baseNotes={baseNotes}
              searchQuery={search}
              view={activeView}
              records={records}
              visibleProps={visibleProps}
              onFilterActivated={(ruleId) => {
                setFilterBarHidden(false);
                setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
              }}
              inline
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onRenameRecord={canRenameRecord ? onRenameNote : undefined}
              editingRecordId={editingRecordId}
              onEditingRecordChange={setEditingRecordId}
              onUpdateNoteFrontmatter={handleUpdateRecord}
              onCreateRecord={(overrides, customTitle) =>
                handleQuickAdd(overrides, customTitle)
              }
              onAddOption={handleAddOptionToProperty}
              onUpdateBase={handleInlineBaseUpdate}
              onChangeView={patchActiveView}
            />
          ) : null}
        </div>
      </div>
      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={isMembersBase}
        readOnly={workspaceReadOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) => openRecord(id)}
        onOpenFullPage={openRecordFullPage}
        onRename={canRenameRecord ? (id) => setEditingRecordId(id) : undefined}
      />
    </NodeViewWrapper>
  );
};

export const InlineBaseNode = Node.create({
  name: 'inlineBase',
  group: 'block',
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-source') || '',
        renderHTML: (attrs) => ({ 'data-source': attrs.source }),
      },
      viewId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-view-id') || '',
        renderHTML: (attrs) => ({ 'data-view-id': attrs.viewId }),
      },
      filter: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-filter') || '',
        renderHTML: (attrs) => ({ 'data-filter': attrs.filter }),
      },
      viewsJson: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-views') || '',
        renderHTML: (attrs) => ({ 'data-views': attrs.viewsJson }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="inline-base"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'inline-base' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineBaseView);
  },

  addCommands() {
    return {
      insertInlineBase:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              source: attrs?.source || '',
              viewId: attrs?.viewId || '',
              filter: attrs?.filter || '',
              viewsJson: attrs?.viewsJson || '',
            },
          });
        },
    };
  },
});
