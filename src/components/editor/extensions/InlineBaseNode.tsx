import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  applyBaseFiltersAndSorts,
  buildNewRecordFromFilters,
  getBaseSourceFolder,
  noteMatchesBase,
  pruneDeletedRecordIdsFromView,
} from '@shared/baseEngine';
import type {
  BaseConfig,
  BaseFilterRule,
  BaseOption,
  BaseViewConfig,
  NoteFrontmatter,
} from '@shared/types';
import { PropertyTypeIcon } from '@/components/database/BasePropertyCell';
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
import { BaseBoardView } from '@/components/database/BaseBoardView';
import { BaseGalleryView } from '@/components/database/BaseGalleryView';
import { BaseCalendarView } from '@/components/database/BaseCalendarView';
import { BaseDropdownSelect } from '@/components/database/BaseDropdownSelect';
import {
  isMembersBaseSource,
  MEMBERS_BASE_ID,
  memberToVirtualNote,
} from '@shared/membersBase';
import { AppIcon } from '@/components/common/AppIcon';
import { resolveMemberNote } from '@shared/frontmatter';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  LayoutGrid,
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
    () => localStorage.getItem('terracota_inline_base_tools_collapsed') !== 'false'
  );
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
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
    const openInSidePeek = Boolean(e && e.altKey);
    if (isMembersBase) {
      if (onOpenMemberPage) {
        void onOpenMemberPage(noteId, { peek: openInSidePeek });
      } else {
        onOpenMembers?.(noteId);
      }
      return;
    }
    if (openInSidePeek) {
      onPeekNote(noteId);
    } else {
      onOpenNote(noteId);
    }
  };

  const openRecordSidePeek = (noteId: string) => {
    if (isMembersBase) {
      if (onOpenMemberPage) {
        void onOpenMemberPage(noteId, { peek: true });
      } else {
        onOpenMembers?.(noteId);
      }
      return;
    }
    onPeekNote(noteId);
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
  const { localViews, hasStaleOrderIds } = useMemo(() => {
    if (!base) return { localViews: [] as BaseViewConfig[], hasStaleOrderIds: false };
    let views: BaseViewConfig[] | null = null;
    let fromJson = false;
    if (viewsJson.trim()) {
      try {
        const parsed = JSON.parse(viewsJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          views = parsed as BaseViewConfig[];
          fromJson = true;
        }
      } catch {
        // fall back cleanly if JSON is malformed
      }
    }
    if (!views) {
      // Legacy block without explicit `views:` line -> start with ONLY the requested view (cloned)
      // so changes in the source Base's other views never leak here.
      const matched =
        base.views.find((v) => v.id === viewId || v.type === viewId) || base.views[0];
      if (matched) {
        views = [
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
      } else {
        views = [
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
      }
    }

    if (isMembersBase || notes.length === 0) {
      return { localViews: views, hasStaleOrderIds: false };
    }
    const validIds = new Set(notes.map((n) => n.id));
    let anyChanged = false;
    const cleaned = views.map((v) => {
      const res = pruneDeletedRecordIdsFromView(v, validIds);
      if (res.changed) anyChanged = true;
      return res.view;
    });
    return { localViews: cleaned, hasStaleOrderIds: fromJson && anyChanged };
  }, [base, viewsJson, viewId, isEn, isMembersBase, notes]);

  useEffect(() => {
    if (!hasStaleOrderIds || workspaceReadOnly || localViews.length === 0) return;
    updateAttributes({ views: JSON.stringify(localViews) });
  }, [hasStaleOrderIds, workspaceReadOnly, localViews, updateAttributes]);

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

  const [filterBarHidden, setFilterBarHidden] = useState(true);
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
        className="bg-transparent"
      >
        {/* Frameless Notion-Style Inline Base Header */}
        <div
          data-inline-base-header="true"
          className="group/base-hdr flex items-center justify-between gap-2 min-h-[34px] border-b border-[var(--vsc-border)] flex-wrap"
        >
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={() => (isMembersBase ? onOpenMembers?.() : onOpenBase(base.id))}
              className="group/title flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] px-1 py-0.5 rounded-[4px] transition cursor-pointer shrink-0"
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
                size={14}
                className="text-[var(--text-secondary)]"
              />
              <span className="truncate">{base.name}</span>
              <ExternalLink
                size={11}
                className="opacity-0 group-hover/title:opacity-60 transition-opacity"
              />
            </button>

            {inlineBaseConfig && (
              <BaseViewsBar
                base={inlineBaseConfig}
                activeViewId={activeView?.id || localViews[0]?.id || ''}
                variant="inline"
                readOnly={workspaceReadOnly}
                onSelectView={(nextId) => updateAttributes({ viewId: nextId })}
                onUpdateBase={handleInlineBaseUpdate}
              />
            )}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <div
              aria-hidden={toolsCollapsed}
              className={`flex items-center gap-1 overflow-hidden transition-all duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                toolsCollapsed
                  ? 'max-w-0 opacity-0 translate-x-2 pointer-events-none'
                  : 'max-w-[680px] opacity-100 translate-x-0'
              }`}
            >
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
                  <BaseDropdownSelect
                    value={activeView.tableGroupBy || ''}
                    placeholder={isEn ? 'Group' : 'Grupla'}
                    icon={<LayoutGrid size={11.5} />}
                    active={Boolean(activeView.tableGroupBy)}
                    align="right"
                    title={isEn ? 'Group rows' : 'Satırları grupla'}
                    options={[
                      { value: '', label: isEn ? 'No grouping' : 'Gruplama yok' },
                      ...groupableProps.map((p) => ({
                        value: p.key,
                        label: p.label,
                        icon: <PropertyTypeIcon type={p.type} size={11} />,
                      })),
                    ]}
                    onChange={(val) =>
                      patchActiveView({ tableGroupBy: val || undefined })
                    }
                    triggerClassName="max-w-[124px]"
                  />
                )}

                {activeView?.type === 'board' && groupableProps.length > 0 && (
                  <BaseDropdownSelect
                    value={activeView.groupBy || groupableProps[0]?.key || ''}
                    prefix={isEn ? 'Group' : 'Grup'}
                    icon={<LayoutGrid size={11.5} />}
                    align="right"
                    title={isEn ? 'Group by property' : 'Gruplama özelliği'}
                    options={groupableProps.map((p) => ({
                      value: p.key,
                      label: p.label,
                      icon: <PropertyTypeIcon type={p.type} size={11} />,
                    }))}
                    onChange={(val) => patchActiveView({ groupBy: val })}
                    triggerClassName="max-w-[138px]"
                  />
                )}

                {(activeView?.type === 'table' ||
                  activeView?.type === 'list' ||
                  activeView?.type === 'board') &&
                  inlineBaseConfig && (
                  <BaseSubItemsTrigger
                    base={inlineBaseConfig}
                    allBases={bases}
                    view={activeView}
                    readOnly={workspaceReadOnly}
                    onUpdateBase={handleInlineBaseUpdate}
                    onChangeView={patchActiveView}
                  />
                )}

                {activeView && inlineBaseConfig && (
                  <BasePropertiesTrigger
                    base={inlineBaseConfig}
                    allBases={bases}
                    view={activeView}
                    readOnly={workspaceReadOnly}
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
                    className="pl-6 pr-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--kalem-hover)] focus:bg-[var(--vsc-editor-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-[11.5px] text-[var(--text-primary)] outline-none w-24 focus:w-36 transition-all"
                  />
                </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setToolsCollapsed((prev) => {
                  const next = !prev;
                  localStorage.setItem('terracota_inline_base_tools_collapsed', String(next));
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
              className="relative p-1 rounded-md hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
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

            {!workspaceReadOnly && (
              <button
                type="button"
                onClick={() => handleQuickAdd()}
                className="inline-flex items-center gap-1 h-[24px] px-2.5 rounded-[4px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium transition cursor-pointer outline-none"
              >
                <Plus size={11.5} /> {isEn ? 'New' : 'Yeni'}
              </button>
            )}
          </div>
        </div>

        {/* Kalem-Style Inline Filter & Sort Pill Bar (smooth height tween) */}
        {activeView &&
          inlineBaseConfig &&
          (activeView.filters.length > 0 ||
            Boolean(activeView.advancedFilters?.rules.length) ||
            activeView.sorts.length > 0) && (
            <div className="kalem-tween-y" data-open={!filterBarHidden}>
              <div className="px-2.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
                <FilterSortPillBar
                  base={inlineBaseConfig}
                  view={activeView}
                  visible={!filterBarHidden}
                  openRequest={filterBarRequest}
                  onChangeView={patchActiveView}
                  onHideBar={() => setFilterBarHidden(false)}
                  onCollapseBar={() => setFilterBarHidden(true)}
                />
              </div>
            </div>
          )}

        {/* Inline View Body (100% shared view components — full parity with BaseView!) */}
        <div className={activeView?.type === 'table' || !activeView ? 'p-0' : 'p-3'}>
          {activeView?.type === 'gallery' && inlineBaseConfig ? (
            <BaseGalleryView
              base={inlineBaseConfig}
              allBases={bases}
              allNotes={notes}
              records={records}
              visibleProps={visibleProps}
              inline
              readOnly={workspaceReadOnly}
              canRenameRecord={canRenameRecord}
              editingRecordId={editingRecordId}
              onEditingRecordChange={setEditingRecordId}
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onOpenRecordSidePeek={openRecordSidePeek}
              onRenameRecord={canRenameRecord ? onRenameNote : undefined}
              onUpdateNoteFrontmatter={handleUpdateRecord}
              onCreateRecord={(overrides, customTitle) =>
                handleQuickAdd(overrides, customTitle)
              }
              onAddOption={handleAddOptionToProperty}
              onUpdateBase={handleInlineBaseUpdate}
            />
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
              readOnly={workspaceReadOnly}
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onOpenRecordSidePeek={openRecordSidePeek}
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
          ) : activeView?.type === 'board' && inlineBaseConfig ? (
            <BaseBoardView
              base={inlineBaseConfig}
              allBases={bases}
              allNotes={notes}
              baseNotes={baseNotes}
              view={activeView}
              records={records}
              visibleProps={visibleProps}
              inline
              readOnly={workspaceReadOnly}
              canRenameRecord={canRenameRecord}
              editingRecordId={editingRecordId}
              onEditingRecordChange={setEditingRecordId}
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onOpenRecordSidePeek={openRecordSidePeek}
              onRenameRecord={canRenameRecord ? onRenameNote : undefined}
              onUpdateNoteFrontmatter={handleUpdateRecord}
              onCreateRecord={(overrides, customTitle) =>
                handleQuickAdd(overrides, customTitle)
              }
              onAddOption={handleAddOptionToProperty}
              onUpdateBase={handleInlineBaseUpdate}
              onChangeView={patchActiveView}
            />
          ) : activeView?.type === 'calendar' && inlineBaseConfig ? (
            <BaseCalendarView
              base={inlineBaseConfig}
              view={activeView}
              records={records}
              calYear={calYear}
              calMonth={calMonth}
              onChangeMonth={(y, m) => {
                setCalYear(y);
                setCalMonth(m);
              }}
              inline
              readOnly={workspaceReadOnly}
              canRenameRecord={canRenameRecord}
              editingRecordId={editingRecordId}
              onEditingRecordChange={setEditingRecordId}
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onOpenRecordSidePeek={openRecordSidePeek}
              onRenameRecord={canRenameRecord ? onRenameNote : undefined}
              onUpdateNoteFrontmatter={handleUpdateRecord}
              onCreateRecord={(overrides, customTitle) =>
                handleQuickAdd(overrides, customTitle)
              }
              onChangeView={patchActiveView}
            />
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
              readOnly={workspaceReadOnly}
              onFilterActivated={(ruleId) => {
                setFilterBarHidden(false);
                setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
              }}
              inline
              onOpenRecord={openRecord}
              onOpenRecordFull={openRecordFullPage}
              onOpenRecordSidePeek={openRecordSidePeek}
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
