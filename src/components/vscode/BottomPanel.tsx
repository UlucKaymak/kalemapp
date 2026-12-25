import React, { useMemo, useRef, useState } from 'react';
import type {
  NoteSummary,
  TeamspaceSyncStatus,
  VaultKind,
  VaultTaskEntry,
} from '@shared/types';
import { formatTeamspaceRev } from '@shared/teamspace';
import { useI18n } from '@/lib/i18n';
import { formatEditedAgo } from '@/lib/timeFormat';
import { AppIcon } from '@/components/common/AppIcon';
import {
  Activity,
  AlertTriangle,
  Calculator,
  Check,
  CheckSquare,
  Cloud,
  CloudOff,
  FilePlus,
  FileWarning,
  HeartPulse,
  ImageOff,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';

export type VaultProblemKind =
  | 'broken-link'
  | 'orphan-note'
  | 'missing-asset'
  | 'formula-error'
  | 'sync-conflict';

export interface VaultProblem {
  id: string;
  kind: VaultProblemKind;
  severity: 'warning' | 'error' | 'info';
  sourceId: string;
  sourceTitle: string;
  sourceKind?: 'note' | 'base' | 'sync';
  target?: string;
  message: string;
}

export interface OutputLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn';
  message: string;
}

export type BottomPanelTab = 'tasks' | 'scratchpad' | 'health' | 'activity';

interface BottomPanelProps {
  height: number;
  activeTab: BottomPanelTab;
  tasks: VaultTaskEntry[];
  scratchpadText: string;
  problems: VaultProblem[];
  logs: OutputLogEntry[];
  recentNotes: NoteSummary[];
  vaultKind: VaultKind;
  teamspaceStatus?: TeamspaceSyncStatus | null;
  canEdit?: boolean;
  onChangeTab: (tab: BottomPanelTab) => void;
  onResize: (nextHeight: number) => void;
  onClose: () => void;
  onToggleTask: (task: VaultTaskEntry) => void;
  onChangeScratchpad: (text: string) => void;
  onPromoteScratchpadToNote: () => void;
  onOpenNote: (noteId: string) => void;
  onOpenBase?: (baseId: string) => void;
  onCreateMissingNote: (title: string) => void;
  onSyncTeamspaceNow?: () => void;
  onClearLogs: () => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  height,
  activeTab,
  tasks,
  scratchpadText,
  problems,
  logs,
  recentNotes,
  vaultKind,
  teamspaceStatus,
  canEdit = true,
  onChangeTab,
  onResize,
  onClose,
  onToggleTask,
  onChangeScratchpad,
  onPromoteScratchpadToNote,
  onOpenNote,
  onOpenBase,
  onCreateMissingNote,
  onSyncTeamspaceNow,
  onClearLogs,
}) => {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const resizingRef = useRef(false);

  const [taskFilter, setTaskFilter] = useState<'open' | 'done' | 'all'>('open');
  const [taskQuery, setTaskQuery] = useState('');
  const [healthFilter, setHealthFilter] = useState<'all' | VaultProblemKind>('all');

  const openTaskCount = useMemo(
    () => tasks.filter((item) => !item.checked).length,
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const q = taskQuery.trim().toLowerCase();
    return tasks.filter((item) => {
      if (taskFilter === 'open' && item.checked) return false;
      if (taskFilter === 'done' && !item.checked) return false;
      if (
        q &&
        !item.text.toLowerCase().includes(q) &&
        !item.sourceTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, taskFilter, taskQuery]);

  const healthCounts = useMemo(() => {
    const counts: Record<VaultProblemKind, number> = {
      'broken-link': 0,
      'orphan-note': 0,
      'missing-asset': 0,
      'formula-error': 0,
      'sync-conflict': 0,
    };
    for (const p of problems) {
      counts[p.kind] = (counts[p.kind] || 0) + 1;
    }
    return counts;
  }, [problems]);

  const filteredProblems = useMemo(() => {
    if (healthFilter === 'all') return problems;
    return problems.filter((p) => p.kind === healthFilter);
  }, [problems, healthFilter]);

  const scratchpadStats = useMemo(() => {
    const trimmed = scratchpadText.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
    const lines = scratchpadText ? scratchpadText.split(/\r?\n/).length : 0;
    return { words, lines };
  }, [scratchpadText]);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const startY = e.clientY;
    const startH = height;

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(Math.max(startH - (ev.clientY - startY), 130), 460);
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

  const renderProblemIcon = (p: VaultProblem) => {
    const colorClass =
      p.severity === 'error'
        ? 'text-[var(--crimson)] shrink-0'
        : p.severity === 'warning'
          ? 'text-[var(--ochre)] shrink-0'
          : 'text-[var(--text-muted)] shrink-0';
    switch (p.kind) {
      case 'broken-link':
        return <Unlink2 size={12.5} className={colorClass} />;
      case 'orphan-note':
        return <FileWarning size={12.5} className={colorClass} />;
      case 'missing-asset':
        return <ImageOff size={12.5} className={colorClass} />;
      case 'formula-error':
        return <Calculator size={12.5} className={colorClass} />;
      case 'sync-conflict':
        return <AlertTriangle size={12.5} className={colorClass} />;
    }
  };

  const healthFilterChips: {
    id: 'all' | VaultProblemKind;
    label: string;
    count: number;
  }[] = [
    { id: 'all', label: isEn ? 'All' : 'Tümü', count: problems.length },
    {
      id: 'broken-link',
      label: isEn ? 'Broken Links' : 'Kırık Bağlantı',
      count: healthCounts['broken-link'],
    },
    {
      id: 'orphan-note',
      label: isEn ? 'Orphans' : 'Yetim Not',
      count: healthCounts['orphan-note'],
    },
    {
      id: 'missing-asset',
      label: isEn ? 'Missing Assets' : 'Eksik Ek',
      count: healthCounts['missing-asset'],
    },
    {
      id: 'formula-error',
      label: isEn ? 'Formulas' : 'Formül',
      count: healthCounts['formula-error'],
    },
    {
      id: 'sync-conflict',
      label: isEn ? 'Conflicts' : 'Çakışma',
      count: healthCounts['sync-conflict'],
    },
  ];

  return (
    <section
      aria-label="Bottom Panel"
      style={{ height }}
      className="relative shrink-0 w-full flex flex-col border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] select-none z-10"
    >
      {/* Top Resize Sash */}
      <div
        onMouseDown={handleStartResize}
        className="absolute top-0 left-0 right-0 h-[4px] -translate-y-[2px] cursor-ns-resize hover:bg-[var(--accent)]/40 transition-colors z-20"
        title={t('bottom.resize')}
      />

      {/* Panel Header Tabs */}
      <div className="h-[32px] shrink-0 flex items-center justify-between gap-2 px-3 border-b border-[var(--vsc-border)]">
        <div className="flex items-center gap-4 h-full overflow-x-auto">
          {/* Tasks Tab */}
          <button
            type="button"
            onClick={() => onChangeTab('tasks')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer shrink-0 ${
              activeTab === 'tasks'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <CheckSquare size={11.5} />
            <span>{isEn ? 'Tasks' : 'Görevler'}</span>
            <span
              className={`px-1.5 py-0.2 rounded-[3px] text-[10px] font-mono-code ${
                openTaskCount > 0
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {openTaskCount}
            </span>
            {activeTab === 'tasks' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>

          {/* Scratchpad Tab */}
          <button
            type="button"
            onClick={() => onChangeTab('scratchpad')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer shrink-0 ${
              activeTab === 'scratchpad'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <StickyNote size={11.5} />
            <span>{isEn ? 'Scratchpad' : 'Karalama'}</span>
            {scratchpadText.trim().length > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            )}
            {activeTab === 'scratchpad' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>

          {/* Vault Health Tab */}
          <button
            type="button"
            onClick={() => onChangeTab('health')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer shrink-0 ${
              activeTab === 'health'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <HeartPulse size={11.5} />
            <span>{isEn ? 'Vault Health' : 'Vault Sağlığı'}</span>
            <span
              className={`px-1.5 py-0.2 rounded-[3px] text-[10px] font-mono-code ${
                problems.length > 0
                  ? 'bg-[var(--ochre-soft)] text-[var(--ochre)]'
                  : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {problems.length}
            </span>
            {activeTab === 'health' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>

          {/* Activity Tab */}
          <button
            type="button"
            onClick={() => onChangeTab('activity')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer shrink-0 ${
              activeTab === 'activity'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <Activity size={11.5} />
            <span>{isEn ? 'Activity' : 'Aktivite'}</span>
            {activeTab === 'activity' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>
        </div>

        {/* Right Header Contextual Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activeTab === 'scratchpad' && scratchpadText.trim().length > 0 && (
            <>
              {canEdit && (
                <button
                  type="button"
                  onClick={onPromoteScratchpadToNote}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] text-[11px] font-medium transition cursor-pointer"
                  title={
                    isEn
                      ? 'Convert scratchpad into a new Markdown note'
                      : 'Karalamayı yeni bir nota dönüştür'
                  }
                >
                  <FilePlus size={11.5} />
                  <span>{isEn ? 'Turn into Note' : 'Nota Dönüştür'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangeScratchpad('')}
                title={isEn ? 'Clear scratchpad' : 'Karalamayı temizle'}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
              >
                <Trash2 size={12.5} />
              </button>
            </>
          )}

          {activeTab === 'activity' && logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              title={t('bottom.clearLogs')}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            >
              <Trash2 size={12.5} />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title={t('bottom.close')}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Panel Body */}
      {activeTab === 'tasks' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Tasks Filter & Search Toolbar */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vsc-border)]/70">
            <div className="flex items-center gap-1">
              {(
                [
                  {
                    id: 'open' as const,
                    label: isEn ? 'Open' : 'Açık',
                    count: openTaskCount,
                  },
                  {
                    id: 'done' as const,
                    label: isEn ? 'Completed' : 'Tamamlanan',
                    count: tasks.length - openTaskCount,
                  },
                  {
                    id: 'all' as const,
                    label: isEn ? 'All' : 'Tümü',
                    count: tasks.length,
                  },
                ] as const
              ).map((chip) => {
                const active = taskFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setTaskFilter(chip.id)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="text-[10px] font-mono-code opacity-80">
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative w-48 max-w-[40%]">
              <Search
                size={11}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={taskQuery}
                onChange={(e) => setTaskQuery(e.target.value)}
                placeholder={isEn ? 'Filter tasks…' : 'Görev filtrele…'}
                className="w-full pl-6 pr-2 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-1 text-[12px]">
            {filteredTasks.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-xs px-4 text-center">
                {tasks.length === 0
                  ? isEn
                    ? 'No checklist tasks (- [ ]) found in this vault yet.'
                    : 'Bu Vault içinde henüz yapılacak maddesi (- [ ]) yok.'
                  : isEn
                    ? 'No tasks match the current filter.'
                    : 'Seçili filtreye uyan görev yok.'}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {filteredTasks.map((item) => (
                  <div
                    key={item.id}
                    className="group flex items-center justify-between gap-3 px-2 py-1 rounded hover:bg-[var(--vsc-hover)] transition"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onToggleTask(item)}
                        aria-label={
                          item.checked
                            ? isEn
                              ? 'Mark task incomplete'
                              : 'Görevi açık olarak işaretle'
                            : isEn
                              ? 'Mark task complete'
                              : 'Görevi tamamlandı olarak işaretle'
                        }
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition ${
                          item.checked
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                            : 'border-[var(--vsc-border-strong)] hover:border-[var(--accent)] bg-[var(--vsc-editor-bg)]'
                        } ${canEdit ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
                      >
                        {item.checked && <Check size={9.5} strokeWidth={3} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenNote(item.sourceId)}
                        className={`text-left truncate flex-1 cursor-pointer ${
                          item.checked
                            ? 'line-through text-[var(--text-muted)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {item.text}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenNote(item.sourceId)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)]/70 border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0 max-w-[180px] transition cursor-pointer"
                      title={item.sourceId}
                    >
                      <AppIcon
                        icon={item.sourceIcon}
                        fallback="file-text"
                        size={10.5}
                        className="shrink-0 opacity-75"
                      />
                      <span className="truncate">{item.sourceTitle}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'scratchpad' && (
        <div className="flex-1 flex flex-col min-h-0 px-3 py-2">
          <textarea
            value={scratchpadText}
            onChange={(e) => onChangeScratchpad(e.target.value)}
            placeholder={
              isEn
                ? 'Quick thoughts, snippets, or meeting jottings… Stored automatically per vault. Click "Turn into Note" anytime to promote.'
                : 'Anlık fikirler, bağlantılar veya toplantı notları… Bu Vault için otomatik saklanır. İstediğin zaman "Nota Dönüştür" ile kalıcı sayfaya çevirebilirsin.'
            }
            className="flex-1 w-full resize-none rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/80 focus:border-[var(--accent)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none select-text font-sans"
          />
          <div className="shrink-0 flex items-center justify-between pt-1 text-[10.5px] text-[var(--text-muted)]">
            <span>
              {isEn
                ? 'Auto-saved locally for this vault'
                : 'Bu Vault için yerel olarak otomatik kaydedilir'}
            </span>
            <span className="font-mono-code">
              {scratchpadStats.words} {isEn ? 'words' : 'kelime'} · {scratchpadStats.lines}{' '}
              {isEn ? 'lines' : 'satır'}
            </span>
          </div>
        </div>
      )}

      {activeTab === 'health' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Health Filter Chips */}
          <div className="shrink-0 flex items-center gap-1 px-3 py-1.5 border-b border-[var(--vsc-border)]/70 overflow-x-auto">
            {healthFilterChips
              .filter((c) => c.id === 'all' || c.count > 0 || healthFilter === c.id)
              .map((chip) => {
                const active = healthFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setHealthFilter(chip.id)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="text-[10px] font-mono-code opacity-80">
                      {chip.count}
                    </span>
                  </button>
                );
              })}
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-1 text-[12px]">
            {filteredProblems.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-xs">
                {isEn
                  ? 'Vault looks healthy — no broken links, missing assets, or orphan notes found.'
                  : 'Vault sağlıklı görünüyor — kırık bağlantı, eksik ek veya yetim not bulunmadı.'}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {filteredProblems.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => {
                      if (p.sourceKind === 'base' && onOpenBase) {
                        onOpenBase(p.sourceId);
                      } else if (p.sourceKind === 'sync' && onSyncTeamspaceNow) {
                        onSyncTeamspaceNow();
                      } else if (p.sourceId) {
                        onOpenNote(p.sourceId);
                      }
                    }}
                    className="group flex items-center justify-between gap-3 px-2.5 py-1 rounded hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {renderProblemIcon(p)}
                      <span className="text-[var(--text-primary)] truncate">
                        {p.message}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] truncate shrink-0">
                        {p.sourceTitle}
                      </span>
                    </div>
                    {p.kind === 'broken-link' && p.target && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCreateMissingNote(p.target!);
                        }}
                        className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--vsc-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-[11px] text-[var(--text-secondary)] transition shrink-0 cursor-pointer"
                        title={t('bottom.createMissing', { title: p.target })}
                      >
                        <FilePlus size={11} />
                        <span>{t('common.create')}</span>
                      </button>
                    )}
                    {p.kind === 'sync-conflict' && onSyncTeamspaceNow && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSyncTeamspaceNow();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--ochre-soft)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-[11px] text-[var(--ochre)] transition shrink-0 cursor-pointer"
                      >
                        <RefreshCw size={10.5} />
                        <span>{isEn ? 'Sync' : 'Senkronla'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'activity' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Teamspace Live Banner + Recent Notes Quick Strip */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vsc-border)]/70 overflow-x-auto">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                {isEn ? 'Recent:' : 'Son Düzenlenen:'}
              </span>
              {recentNotes.slice(0, 5).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onOpenNote(n.id)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/70 hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0 max-w-[160px]"
                  title={`${n.title} · ${formatEditedAgo(n.updatedAt, Date.now(), locale)}`}
                >
                  <AppIcon
                    icon={n.icon}
                    fallback="file-text"
                    size={10.5}
                    className="shrink-0 opacity-75"
                  />
                  <span className="truncate">{n.title}</span>
                </button>
              ))}
            </div>

            {vaultKind === 'team' && teamspaceStatus?.spaceId && (
              <button
                type="button"
                onClick={() => onSyncTeamspaceNow?.()}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0"
              >
                {teamspaceStatus.syncing ? (
                  <RefreshCw size={10.5} className="animate-spin text-[var(--accent)]" />
                ) : teamspaceStatus.error ? (
                  <CloudOff size={10.5} className="text-[var(--crimson)]" />
                ) : (
                  <Cloud size={10.5} className="text-[var(--sage)]" />
                )}
                <span>
                  {teamspaceStatus.wsConnected
                    ? isEn
                      ? `Live · ${formatTeamspaceRev(teamspaceStatus.rev)}`
                      : `Canlı · ${formatTeamspaceRev(teamspaceStatus.rev)}`
                    : isEn
                      ? `Sync · ${formatTeamspaceRev(teamspaceStatus.rev)}`
                      : `Senkron · ${formatTeamspaceRev(teamspaceStatus.rev)}`}
                </span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-1 text-[12px]">
            {logs.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-xs">
                {isEn
                  ? 'Workspace events, sync updates, and task actions will appear here.'
                  : 'Çalışma alanı olayları, senkron güncellemeleri ve görev işlemleri burada görünür.'}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5 font-mono-code text-[11.5px] select-text">
                {[...logs].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-2.5 px-2 py-0.5 rounded hover:bg-[var(--vsc-hover)]/50"
                  >
                    <span className="text-[var(--text-muted)] shrink-0">
                      [{entry.timestamp}]
                    </span>
                    <span
                      className={
                        entry.level === 'warn'
                          ? 'text-[var(--ochre)]'
                          : 'text-[var(--text-secondary)]'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
