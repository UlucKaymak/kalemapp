import React, { useRef } from 'react';
import { useI18n } from '@/lib/i18n';
import {
  AlertTriangle,
  FilePlus,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';

export interface VaultProblem {
  id: string;
  kind: 'broken-link' | 'formula-error';
  severity: 'warning' | 'error';
  sourceId: string;
  sourceTitle: string;
  target?: string;
  message: string;
}

export interface OutputLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn';
  message: string;
}

export type BottomPanelTab = 'problems' | 'output';

interface BottomPanelProps {
  height: number;
  activeTab: BottomPanelTab;
  problems: VaultProblem[];
  logs: OutputLogEntry[];
  onChangeTab: (tab: BottomPanelTab) => void;
  onResize: (nextHeight: number) => void;
  onClose: () => void;
  onOpenNote: (noteId: string) => void;
  onCreateMissingNote: (title: string) => void;
  onClearLogs: () => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  height,
  activeTab,
  problems,
  logs,
  onChangeTab,
  onResize,
  onClose,
  onOpenNote,
  onCreateMissingNote,
  onClearLogs,
}) => {
  const { t } = useI18n();
  const resizingRef = useRef(false);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const startY = e.clientY;
    const startH = height;

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(Math.max(startH - (ev.clientY - startY), 120), 420);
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

      {/* VS Code Panel Header Tabs */}
      <div className="h-[32px] shrink-0 flex items-center justify-between px-3 border-b border-[var(--vsc-border)]">
        <div className="flex items-center gap-4 h-full">
          <button
            type="button"
            onClick={() => onChangeTab('problems')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer ${
              activeTab === 'problems'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <span>{t('bottom.problems')}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-code ${
                problems.length > 0
                  ? 'bg-[var(--ochre-soft)] text-[var(--ochre)]'
                  : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {problems.length}
            </span>
            {activeTab === 'problems' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('output')}
            className={`relative h-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition cursor-pointer ${
              activeTab === 'output'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            <Terminal size={11} />
            <span>{t('bottom.output')}</span>
            {activeTab === 'output' && (
              <span className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--accent)]" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {activeTab === 'output' && logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              title={t('bottom.clearLogs')}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            >
              <Trash2 size={13} />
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

      {/* Panel Content */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5 font-sans text-[12px]">
        {activeTab === 'problems' ? (
          problems.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-xs">
              {t('bottom.noProblems')}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {problems.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onOpenNote(p.sourceId)}
                  className="group flex items-center justify-between gap-3 px-2.5 py-1 rounded hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle
                      size={13}
                      className={
                        p.severity === 'error'
                          ? 'text-[var(--crimson)] shrink-0'
                          : 'text-[var(--ochre)] shrink-0'
                      }
                    />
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
                </div>
              ))}
            </div>
          )
        ) : logs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[var(--text-muted)] text-xs">
            {t('bottom.noLogs')}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5 font-mono-code text-[11.5px] select-text">
            {logs.map((entry) => (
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
    </section>
  );
};
