import React, { useEffect, useMemo, useState } from 'react';
import type {
  CanvasNode,
  CanvasTabItem,
  CanvasTabRow,
  CanvasTabRowControl,
  CanvasTabsLayout,
} from '@shared/types';
import { AppIcon } from '@/components/common/AppIcon';
import { useI18n } from '@/lib/i18n';
import {
  CheckSquare,
  Columns2,
  FileText,
  PanelTop,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

interface CanvasTabsNodeProps {
  node: CanvasNode;
  readOnly?: boolean;
  onUpdateNode: (patch: Partial<CanvasNode>) => void;
}

function genTabId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function countTabMatches(tab: CanvasTabItem, q: string): number {
  if (!q) return 0;
  let hits = 0;
  if (tab.title.toLowerCase().includes(q)) hits += 1;
  if (tab.kind === 'markdown' && tab.content) {
    const lines = tab.content.split('\n');
    for (const line of lines) {
      if (line.toLowerCase().includes(q)) hits += 1;
    }
  }
  if (tab.kind === 'rows' && Array.isArray(tab.rows)) {
    for (const row of tab.rows) {
      if (
        row.label.toLowerCase().includes(q) ||
        (row.desc && row.desc.toLowerCase().includes(q)) ||
        (row.value !== undefined && String(row.value).toLowerCase().includes(q))
      ) {
        hits += 1;
      }
    }
  }
  return hits;
}

export const CanvasTabsNode: React.FC<CanvasTabsNodeProps> = ({
  node,
  readOnly = false,
  onUpdateNode,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const tabs: CanvasTabItem[] = useMemo(() => {
    if (Array.isArray(node.tabs) && node.tabs.length > 0) {
      return node.tabs;
    }
    return [
      {
        id: 'tab_general',
        title: isEn ? 'General' : 'Genel',
        icon: 'info',
        kind: 'markdown',
        content: isEn ? 'Add notes or switch to Settings rows.' : 'Not ekleyin veya ayar satırlarına geçin.',
      },
    ];
  }, [node.tabs, isEn]);

  const [activeTabId, setActiveTabId] = useState<string>(tabs[0]?.id || 'tab_general');
  const [query, setQuery] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(node.title || '');
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [tabTitleDraft, setTabTitleDraft] = useState('');
  const [editingMarkdown, setEditingMarkdown] = useState(false);
  const [addingRow, setAddingRow] = useState(false);
  const [newRowLabel, setNewRowLabel] = useState('');
  const [newRowDesc, setNewRowDesc] = useState('');
  const [newRowControl, setNewRowControl] = useState<CanvasTabRowControl>('toggle');

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTabId) && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [tabs, activeTabId]);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const layout: CanvasTabsLayout = node.layout || 'auto';
  const useSidebar =
    layout === 'sidebar' || (layout === 'auto' && node.width >= 520);

  const q = query.trim().toLowerCase();

  const updateTabs = (nextTabs: CanvasTabItem[]) => {
    onUpdateNode({ tabs: nextTabs });
  };

  const handleToggleLayout = () => {
    if (readOnly) return;
    const order: CanvasTabsLayout[] = ['auto', 'sidebar', 'topbar'];
    const next = order[(order.indexOf(layout) + 1) % order.length];
    onUpdateNode({ layout: next });
  };

  const handleAddTab = (kind: 'markdown' | 'rows') => {
    if (readOnly) return;
    const nextTab: CanvasTabItem =
      kind === 'rows'
        ? {
            id: genTabId('tab'),
            title: isEn ? 'Settings' : 'Ayarlar',
            icon: 'sliders',
            kind: 'rows',
            rows: [
              {
                id: genTabId('row'),
                label: isEn ? 'Enabled' : 'Etkin',
                desc: isEn ? 'Toggle this option' : 'Bu seçeneği açıp kapatın',
                control: 'toggle',
                value: true,
              },
            ],
          }
        : {
            id: genTabId('tab'),
            title: isEn ? `Tab ${tabs.length + 1}` : `Sekme ${tabs.length + 1}`,
            icon: 'file-text',
            kind: 'markdown',
            content: '',
          };
    updateTabs([...tabs, nextTab]);
    setActiveTabId(nextTab.id);
    if (kind === 'markdown') setEditingMarkdown(true);
  };

  const handleDeleteTab = (tabId: string) => {
    if (readOnly || tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== tabId);
    updateTabs(next);
    if (activeTabId === tabId && next[0]) {
      setActiveTabId(next[0].id);
    }
  };

  const handleUpdateActiveTab = (patch: Partial<CanvasTabItem>) => {
    if (readOnly || !activeTab) return;
    updateTabs(
      tabs.map((t) => (t.id === activeTab.id ? { ...t, ...patch } : t))
    );
  };

  const handleUpdateRow = (rowId: string, patch: Partial<CanvasTabRow>) => {
    if (readOnly || !activeTab || !Array.isArray(activeTab.rows)) return;
    handleUpdateActiveTab({
      rows: activeTab.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
    });
  };

  const handleDeleteRow = (rowId: string) => {
    if (readOnly || !activeTab || !Array.isArray(activeTab.rows)) return;
    handleUpdateActiveTab({
      rows: activeTab.rows.filter((r) => r.id !== rowId),
    });
  };

  const handleCreateRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !activeTab || !newRowLabel.trim()) return;
    const row: CanvasTabRow = {
      id: genTabId('row'),
      label: newRowLabel.trim(),
      ...(newRowDesc.trim() ? { desc: newRowDesc.trim() } : {}),
      control: newRowControl,
      value:
        newRowControl === 'toggle'
          ? false
          : newRowControl === 'number'
            ? 0
            : newRowControl === 'select'
              ? 'Option 1'
              : '',
      ...(newRowControl === 'select'
        ? { options: ['Option 1', 'Option 2', 'Option 3'] }
        : {}),
    };
    handleUpdateActiveTab({
      rows: [...(activeTab.rows || []), row],
    });
    setNewRowLabel('');
    setNewRowDesc('');
    setAddingRow(false);
  };

  const toggleChecklistLine = (lineIdx: number) => {
    if (readOnly || !activeTab || activeTab.kind !== 'markdown') return;
    const lines = (activeTab.content || '').split('\n');
    const line = lines[lineIdx];
    if (line === undefined) return;
    if (/^\s*-\s+\[\s\]/.test(line)) {
      lines[lineIdx] = line.replace(/-\s+\[\s\]/, '- [x]');
    } else if (/^\s*-\s+\[[xX]\]/.test(line)) {
      lines[lineIdx] = line.replace(/-\s+\[[xX]\]/, '- [ ]');
    }
    handleUpdateActiveTab({ content: lines.join('\n') });
  };

  const filteredRows = useMemo(() => {
    if (!activeTab || activeTab.kind !== 'rows') return [];
    const rows = activeTab.rows || [];
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        (r.desc && r.desc.toLowerCase().includes(q)) ||
        (r.value !== undefined && String(r.value).toLowerCase().includes(q))
    );
  }, [activeTab, q]);

  const stopCanvasPointer = (e: React.PointerEvent | React.MouseEvent) => {
    e.stopPropagation();
  };

  const stopCanvasWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="w-full h-full flex flex-col overflow-hidden rounded-[2px] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] select-none">
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <SlidersHorizontal size={13} className="text-[var(--text-secondary)] shrink-0" />
          {editingTitle && !readOnly ? (
            <input
              type="text"
              autoFocus
              value={titleDraft}
              onPointerDown={stopCanvasPointer}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                setEditingTitle(false);
                onUpdateNode({ title: titleDraft.trim() || (isEn ? 'Tabbed Panel' : 'Sekmeli Panel') });
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  setEditingTitle(false);
                  onUpdateNode({ title: titleDraft.trim() || (isEn ? 'Tabbed Panel' : 'Sekmeli Panel') });
                } else if (e.key === 'Escape') {
                  setEditingTitle(false);
                }
              }}
              className="flex-1 min-w-0 px-1.5 py-0.5 rounded-[2px] border border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[12px] font-semibold outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                if (readOnly) return;
                e.stopPropagation();
                setTitleDraft(node.title || (isEn ? 'Tabbed Panel' : 'Sekmeli Panel'));
                setEditingTitle(true);
              }}
              className="text-[12px] font-semibold text-[var(--text-primary)] truncate cursor-text"
              title={isEn ? 'Double-click to rename' : 'Yeniden adlandırmak için çift tıklayın'}
            >
              {node.title || (isEn ? 'Tabbed Panel' : 'Sekmeli Panel')}
            </span>
          )}
        </div>

        {/* Search + Layout toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative w-[135px]">
            <Search
              size={11}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={query}
              onPointerDown={stopCanvasPointer}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape' && query) setQuery('');
              }}
              placeholder={isEn ? 'Search...' : 'Ara...'}
              className="w-full pl-6 pr-5 py-0.5 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                onPointerDown={stopCanvasPointer}
                onClick={() => setQuery('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={10} />
              </button>
            )}
          </div>

          {!readOnly && (
            <button
              type="button"
              onPointerDown={stopCanvasPointer}
              onClick={handleToggleLayout}
              title={
                layout === 'auto'
                  ? isEn
                    ? 'Layout: Auto'
                    : 'Düzen: Otomatik'
                  : layout === 'sidebar'
                    ? isEn
                      ? 'Layout: Sidebar'
                      : 'Düzen: Sol Menü'
                    : isEn
                      ? 'Layout: Topbar'
                      : 'Düzen: Üst Sekme'
              }
              className="p-1 rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {useSidebar ? <Columns2 size={12} /> : <PanelTop size={12} />}
            </button>
          )}
        </div>
      </div>

      {/* Body: Sidebar or Topbar + Tab Content */}
      <div
        className={`flex-1 flex min-h-0 overflow-hidden ${
          useSidebar ? 'flex-row' : 'flex-col'
        }`}
      >
        {/* Tab Navigation */}
        <nav
          onPointerDown={stopCanvasPointer}
          onWheel={stopCanvasWheel}
          className={
            useSidebar
              ? 'w-[165px] shrink-0 border-r border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 overflow-y-auto p-1.5 flex flex-col gap-0.5'
              : 'shrink-0 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 overflow-x-auto px-2 py-1 flex items-center gap-1'
          }
        >
          {tabs.map((tab) => {
            const active = activeTab?.id === tab.id;
            const matchCount = q ? countTabMatches(tab, q) : 0;
            const dimmed = Boolean(q) && matchCount === 0;
            const isRenamingThis = editingTabId === tab.id;

            return (
              <div
                key={tab.id}
                className={`group/tab relative flex items-center gap-1.5 rounded-[2px] text-[11.5px] ${
                  useSidebar ? 'px-2 py-1.5 w-full' : 'px-2 py-1 shrink-0'
                } ${
                  active
                    ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]/60 hover:text-[var(--text-primary)]'
                } ${dimmed ? 'opacity-45' : ''}`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className={
                      useSidebar
                        ? 'absolute left-0 top-1 bottom-1 w-[2px] bg-[var(--accent)]'
                        : 'absolute left-1 right-1 bottom-0 h-[2px] bg-[var(--accent)]'
                    }
                  />
                )}

                {isRenamingThis && !readOnly ? (
                  <input
                    type="text"
                    autoFocus
                    value={tabTitleDraft}
                    onChange={(e) => setTabTitleDraft(e.target.value)}
                    onBlur={() => {
                      setEditingTabId(null);
                      updateTabs(
                        tabs.map((t) =>
                          t.id === tab.id
                            ? { ...t, title: tabTitleDraft.trim() || t.title }
                            : t
                        )
                      );
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        setEditingTabId(null);
                        updateTabs(
                          tabs.map((t) =>
                            t.id === tab.id
                              ? { ...t, title: tabTitleDraft.trim() || t.title }
                              : t
                          )
                        );
                      } else if (e.key === 'Escape') {
                        setEditingTabId(null);
                      }
                    }}
                    className="w-full min-w-[60px] px-1 py-0 bg-[var(--vsc-editor-bg)] border border-[var(--accent)] rounded-[2px] text-[11.5px] outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTabId(tab.id);
                      setEditingMarkdown(false);
                    }}
                    onDoubleClick={(e) => {
                      if (readOnly) return;
                      e.stopPropagation();
                      setEditingTabId(tab.id);
                      setTabTitleDraft(tab.title);
                    }}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <AppIcon
                      icon={tab.icon}
                      fallback={tab.kind === 'rows' ? 'database' : 'file-text'}
                      size={12}
                      className="text-[var(--text-muted)] shrink-0"
                    />
                    <span className="truncate">{tab.title}</span>
                  </button>
                )}

                {q && matchCount > 0 && (
                  <span className="px-1 py-0 rounded-[2px] bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-medium shrink-0">
                    {matchCount}
                  </span>
                )}

                {!readOnly && tabs.length > 1 && !isRenamingThis && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteTab(tab.id);
                    }}
                    className="opacity-0 group-hover/tab:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-[var(--vsc-error,#f14c4c)] cursor-pointer shrink-0"
                    title={isEn ? 'Delete tab' : 'Sekmeyi sil'}
                  >
                    <Trash2 size={10} />
                  </button>
                )}
              </div>
            );
          })}

          {!readOnly && (
            <div
              className={
                useSidebar
                  ? 'mt-auto pt-1.5 border-t border-[var(--vsc-border)] flex items-center gap-1'
                  : 'flex items-center gap-1 ml-auto shrink-0'
              }
            >
              <button
                type="button"
                onClick={() => handleAddTab('markdown')}
                title={isEn ? 'Add Note Tab' : 'Not Sekmesi Ekle'}
                className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[2px] border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Plus size={11} />
                {useSidebar && <span>{isEn ? 'Note' : 'Not'}</span>}
              </button>
              <button
                type="button"
                onClick={() => handleAddTab('rows')}
                title={isEn ? 'Add Settings Tab' : 'Ayarlar Sekmesi Ekle'}
                className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-[2px] border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SlidersHorizontal size={11} />
                {useSidebar && <span>{isEn ? 'Rows' : 'Ayar'}</span>}
              </button>
            </div>
          )}
        </nav>

        {/* Active Tab Content */}
        <div
          onPointerDown={stopCanvasPointer}
          onWheel={stopCanvasWheel}
          className="flex-1 min-w-0 min-h-0 overflow-y-auto p-3 select-text"
        >
          {activeTab?.kind === 'markdown' && (
            <div className="space-y-2 h-full flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--vsc-border)] shrink-0">
                <span className="text-[12px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <FileText size={12} className="text-[var(--text-muted)]" />
                  {activeTab.title}
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setEditingMarkdown((v) => !v)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Pencil size={10} />
                    <span>
                      {editingMarkdown
                        ? isEn
                          ? 'Preview'
                          : 'Önizle'
                        : isEn
                          ? 'Edit'
                          : 'Düzenle'}
                    </span>
                  </button>
                )}
              </div>

              {editingMarkdown && !readOnly ? (
                <textarea
                  value={activeTab.content || ''}
                  onChange={(e) => handleUpdateActiveTab({ content: e.target.value })}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder={isEn ? 'Write markdown content...' : 'Markdown içeriği yazın...'}
                  className="flex-1 w-full min-h-[140px] p-2 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[12px] font-mono-code text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
                />
              ) : (
                <div className="space-y-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  {(activeTab.content || '').trim() ? (
                    (activeTab.content || '').split('\n').map((line, idx) => {
                      if (q && !line.toLowerCase().includes(q)) return null;
                      const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
                      if (headingMatch) {
                        return (
                          <div
                            key={idx}
                            className="font-semibold text-[var(--text-primary)] text-[13px] pt-1"
                          >
                            {headingMatch[2]}
                          </div>
                        );
                      }
                      const checkMatch = line.match(/^\s*-\s+\[([ xX])\]\s+(.*)$/);
                      if (checkMatch) {
                        const checked = checkMatch[1].toLowerCase() === 'x';
                        return (
                          <label
                            key={idx}
                            onClick={() => toggleChecklistLine(idx)}
                            className="flex items-start gap-2 cursor-pointer text-[var(--text-primary)]"
                          >
                            <CheckSquare
                              size={13}
                              className={`mt-0.5 shrink-0 ${
                                checked ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <span className={checked ? 'line-through text-[var(--text-muted)]' : ''}>
                              {checkMatch[2]}
                            </span>
                          </label>
                        );
                      }
                      if (!line.trim()) return <div key={idx} className="h-1" />;
                      return (
                        <p key={idx} className="whitespace-pre-wrap">
                          {line}
                        </p>
                      );
                    })
                  ) : (
                    <p className="text-[var(--text-muted)] italic">
                      {isEn ? 'Empty tab. Click Edit to write.' : 'Boş sekme. Yazmak için Düzenle’ye tıklayın.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab?.kind === 'rows' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--vsc-border)]">
                <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeTab.title}
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setAddingRow((v) => !v)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Plus size={10} />
                    <span>{isEn ? 'Add Row' : 'Satır Ekle'}</span>
                  </button>
                )}
              </div>

              {addingRow && !readOnly && (
                <form
                  onSubmit={handleCreateRow}
                  className="p-2 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newRowLabel}
                      onChange={(e) => setNewRowLabel(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder={isEn ? 'Row label...' : 'Satır başlığı...'}
                      className="flex-1 px-2 py-1 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] outline-none focus:border-[var(--accent)]"
                    />
                    <select
                      value={newRowControl}
                      onChange={(e) => setNewRowControl(e.target.value as CanvasTabRowControl)}
                      className="px-1.5 py-1 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] outline-none"
                    >
                      <option value="toggle">Toggle</option>
                      <option value="select">Select</option>
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={newRowDesc}
                    onChange={(e) => setNewRowDesc(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder={isEn ? 'Description (optional)...' : 'Açıklama (isteğe bağlı)...'}
                    className="w-full px-2 py-1 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingRow(false)}
                      className="px-2 py-0.5 rounded-[2px] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'İptal'}
                    </button>
                    <button
                      type="submit"
                      className="px-2 py-0.5 rounded-[2px] bg-[var(--accent)] text-white text-[11px] cursor-pointer"
                    >
                      {isEn ? 'Add' : 'Ekle'}
                    </button>
                  </div>
                </form>
              )}

              {filteredRows.length === 0 ? (
                <p className="text-[11.5px] text-[var(--text-muted)] py-4 text-center">
                  {q
                    ? isEn
                      ? 'No rows match your search.'
                      : 'Aramayla eşleşen satır yok.'
                    : isEn
                      ? 'No rows yet.'
                      : 'Henüz satır yok.'}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {filteredRows.map((row) => (
                    <div
                      key={row.id}
                      className="group/row flex items-center justify-between gap-3 px-2.5 py-2 rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                          {row.label}
                        </div>
                        {row.desc && (
                          <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                            {row.desc}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {row.control === 'toggle' && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(row.value)}
                            disabled={readOnly}
                            onClick={() => handleUpdateRow(row.id, { value: !row.value })}
                            className={`relative inline-flex h-[16px] w-[28px] items-center rounded-[2px] border cursor-pointer disabled:opacity-50 ${
                              row.value
                                ? 'bg-[var(--accent)] border-[var(--accent)]'
                                : 'bg-[var(--vsc-editor-bg)] border-[var(--vsc-border-strong)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-2.5 w-2.5 rounded-[1px] bg-white ${
                                row.value ? 'translate-x-[14px]' : 'translate-x-[2px]'
                              }`}
                            />
                          </button>
                        )}

                        {row.control === 'select' && (
                          <select
                            disabled={readOnly}
                            value={String(row.value ?? '')}
                            onChange={(e) => handleUpdateRow(row.id, { value: e.target.value })}
                            className="px-2 py-0.5 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          >
                            {(row.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {(row.control === 'text' || row.control === 'number') && (
                          <input
                            type={row.control === 'number' ? 'number' : 'text'}
                            disabled={readOnly}
                            value={row.value === undefined ? '' : String(row.value)}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                value:
                                  row.control === 'number'
                                    ? Number(e.target.value)
                                    : e.target.value,
                              })
                            }
                            onKeyDown={(e) => e.stopPropagation()}
                            className="w-[120px] px-2 py-0.5 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          />
                        )}

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row.id)}
                            className="opacity-0 group-hover/row:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-[var(--vsc-error,#f14c4c)] cursor-pointer"
                            title={isEn ? 'Delete row' : 'Satırı sil'}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
