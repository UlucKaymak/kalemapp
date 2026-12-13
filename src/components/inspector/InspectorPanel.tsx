import React from 'react';
import type { BacklinkEntry, NoteDocument, NoteSummary } from '@shared/types';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ListTree,
  Network,
  FileText,
  Sparkles,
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
    <aside className="w-[276px] shrink-0 h-full border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/65 overflow-y-auto px-4 py-4 space-y-6 hidden xl:block">
      {/* Local Graph Shortcut Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Network size={12} className="text-[var(--accent)]" />
            Bağlantı Özeti
          </span>
          <span className="text-[11px] font-mono-code text-[var(--accent)]">
            {backlinks.length + note.outgoingLinks.length} bağ
          </span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] mb-2.5 leading-relaxed">
          Bu notun etrafındaki bilgi ağını etkileşimli haritada incele.
        </p>
        <button
          type="button"
          onClick={onOpenLocalGraph}
          className="w-full py-1.5 px-3 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-white border border-[var(--accent-border)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5"
        >
          <Sparkles size={12} />
          Yerel Graph Görünümünü Aç
        </button>
      </div>

      {/* Backlinks Section */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ArrowDownLeft size={13} className="text-[var(--accent)]" />
            Geri Bağlantılar (Backlinks)
          </h3>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            {backlinks.length}
          </span>
        </div>

        {backlinks.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] italic px-1">
            Bu nota henüz başka bir sayfadan bağlantı verilmemiş.
          </div>
        ) : (
          <div className="space-y-2">
            {backlinks.map((entry) => (
              <button
                key={entry.sourceId}
                type="button"
                onClick={() => onOpenNote(entry.sourceId)}
                className="w-full text-left p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] transition cursor-pointer group"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] mb-1">
                  <span>{entry.sourceIcon || '📄'}</span>
                  <span className="truncate">{entry.sourceTitle}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                  {entry.context}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Outgoing Links */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ArrowUpRight size={13} className="text-[var(--sage)]" />
            Giden Bağlantılar
          </h3>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            {note.outgoingLinks.length}
          </span>
        </div>

        {note.outgoingLinks.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] italic px-1">
            Editörde <code className="font-mono-code">[[Not Adı]]</code> yazarak bağlantı ekle.
          </div>
        ) : (
          <div className="space-y-1">
            {note.outgoingLinks.map((target) => {
              const resolved = resolveTarget(target);
              return (
                <button
                  key={target}
                  type="button"
                  onClick={() => onNavigateWikilink(target)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-xs text-left transition cursor-pointer"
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
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5 mb-2">
          <ListTree size={13} />
          İçindekiler
        </h3>

        {note.headings.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] italic px-1">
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
                <span className="text-[var(--accent)] opacity-60 mr-1.5">•</span>
                {h.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};
