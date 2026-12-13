import React from 'react';
import type { BacklinkEntry, NoteDocument, NoteSummary } from '@shared/types';
import { AppIcon } from '@/components/common/AppIcon';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  ListTree,
  Network,
} from 'lucide-react';

interface InspectorPanelProps {
  note: NoteDocument;
  allNotes: NoteSummary[];
  backlinks: BacklinkEntry[];
  onOpenNote: (noteId: string) => void;
  onNavigateWikilink: (target: string) => void;
  onOpenLocalGraph: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  note,
  allNotes,
  backlinks,
  onOpenNote,
  onNavigateWikilink,
  onOpenLocalGraph,
}) => {
  const resolveTarget = (target: string) => {
    const lower = target.toLowerCase();
    return allNotes.find(
      (n) =>
        n.name.toLowerCase() === lower ||
        n.title.toLowerCase() === lower ||
        n.id.replace(/\.md$/i, '').toLowerCase() === lower
    );
  };

  return (
    <aside className="w-[260px] shrink-0 h-full border-l border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] overflow-y-auto select-none hidden xl:flex flex-col">
      {/* VS Code Auxiliary Bar Header */}
      <div className="h-9 px-4 flex items-center justify-between border-b border-[var(--vsc-border)] text-[11px] font-semibold tracking-[0.06em] text-[var(--text-secondary)] shrink-0">
        <span>BAĞLANTI DENETÇİSİ</span>
        <button
          type="button"
          onClick={onOpenLocalGraph}
          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--accent)] cursor-pointer"
          title="Yerel Graph Görünümünü Aç"
        >
          <Network size={13} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
        {/* Backlinks Section */}
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <ArrowDownLeft size={12} className="text-[var(--accent)]" />
              Geri Bağlantılar
            </h3>
            <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
              {backlinks.length}
            </span>
          </div>

          {backlinks.length === 0 ? (
            <div className="text-[11.5px] text-[var(--text-muted)] italic">
              Bu sayfaya henüz geri bağlantı yok.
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
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <ArrowUpRight size={12} className="text-[var(--sage)]" />
              Giden Bağlantılar
            </h3>
            <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
              {note.outgoingLinks.length}
            </span>
          </div>

          {note.outgoingLinks.length === 0 ? (
            <div className="text-[11.5px] text-[var(--text-muted)] italic">
              <code className="font-mono-code">[[Sayfa]]</code> yazarak bağlantı ekle.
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
                      {resolved?.icon ? (
                        <span>{resolved.icon}</span>
                      ) : (
                        <FileText size={12} className="text-[var(--text-muted)]" />
                      )}
                      <span className="truncate">{resolved ? resolved.title : target}</span>
                    </span>
                    {!resolved && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--ochre-soft)] text-[var(--ochre)] shrink-0">
                        Oluştur
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Outline / Headings */}
        <div className="p-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2">
            <ListTree size={12} />
            İçindekiler
          </h3>

          {note.headings.length === 0 ? (
            <div className="text-[11.5px] text-[var(--text-muted)] italic">
              Başlık eklendikçe burada görünür.
            </div>
          ) : (
            <ul className="space-y-1">
              {note.headings.map((h, idx) => (
                <li
                  key={`${h.text}-${idx}`}
                  className="text-xs text-[var(--text-secondary)] truncate py-0.5"
                  style={{ paddingLeft: `${(h.level - 1) * 10}px` }}
                >
                  <span className="text-[var(--accent)] opacity-70 mr-1.5">#</span>
                  {h.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
};
