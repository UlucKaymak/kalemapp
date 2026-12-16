import React, { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import {
  Code2,
  FileSpreadsheet,
  FileText,
  FileType,
  Loader2,
  Upload,
  X,
} from 'lucide-react';

export type ImportFileKind = 'csv' | 'pdf' | 'markdown' | 'html' | 'docx';

interface ImportModalProps {
  onClose: () => void;
  onImport: (kind: ImportFileKind) => Promise<{
    canceled?: boolean;
    createdNoteIds: string[];
    createdBaseIds: string[];
    errors: string[];
  }>;
}

export const ImportModal: React.FC<ImportModalProps> = ({ onClose, onImport }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [busyKind, setBusyKind] = useState<ImportFileKind | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const items: Array<{
    kind: ImportFileKind;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      kind: 'csv',
      title: 'CSV',
      desc: isEn
        ? 'Import structured data from spreadsheets as a Base'
        : 'Tablo ve elektronik tablolardan Base olarak içe aktar',
      icon: <FileSpreadsheet size={18} className="text-[var(--text-primary)]" />,
    },
    {
      kind: 'pdf',
      title: 'PDF',
      desc: isEn
        ? 'Extract content from PDF documents'
        : 'PDF belgelerinden metin içeriğini çıkar',
      icon: <FileType size={18} className="text-[var(--text-primary)]" />,
    },
    {
      kind: 'markdown',
      title: isEn ? 'Text & Markdown' : 'Metin ve Markdown',
      desc: isEn
        ? 'Import plain text and formatted notes (.md, .txt)'
        : 'Düz metin ve biçimlendirilmiş notları içe aktar (.md, .txt)',
      icon: <FileText size={18} className="text-[var(--text-primary)]" />,
    },
    {
      kind: 'html',
      title: 'HTML',
      desc: isEn
        ? 'Import web pages and structured content'
        : 'Web sayfalarını ve yapılandırılmış içeriği içe aktar',
      icon: <Code2 size={18} className="text-[var(--text-primary)]" />,
    },
    {
      kind: 'docx',
      title: 'Word',
      desc: isEn
        ? 'Bring your Word documents (.docx) into Kalemlique'
        : 'Word belgelerini (.docx) Kalemlique içine aktar',
      icon: <Upload size={18} className="text-[var(--accent)]" />,
    },
  ];

  const handlePick = async (kind: ImportFileKind) => {
    if (busyKind) return;
    setBusyKind(kind);
    setStatusMsg(null);
    try {
      const res = await onImport(kind);
      if (res.canceled) {
        setBusyKind(null);
        return;
      }
      if (res.errors.length > 0) {
        setStatusMsg({ type: 'err', text: res.errors.join(' · ') });
      } else {
        const parts: string[] = [];
        if (res.createdBaseIds.length > 0) {
          parts.push(
            isEn
              ? `${res.createdBaseIds.length} Base`
              : `${res.createdBaseIds.length} Base`
          );
        }
        if (res.createdNoteIds.length > 0) {
          parts.push(
            isEn
              ? `${res.createdNoteIds.length} note(s)`
              : `${res.createdNoteIds.length} not`
          );
        }
        setStatusMsg({
          type: 'ok',
          text: isEn
            ? `Imported ${parts.join(' and ')}`
            : `${parts.join(' ve ')} içe aktarıldı`,
        });
        window.setTimeout(() => onClose(), 750);
      }
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <div
        style={{ boxShadow: 'var(--shadow-xl)' }}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden"
      >
        <div className="px-5 pt-4 pb-3 border-b border-[var(--vsc-border)] flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {isEn ? 'File-based imports' : 'Dosya tabanlı içe aktarma'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isEn
                ? 'Import DOCX, CSV, PDF, text, markdown, or HTML files to convert them to pages or Bases.'
                : 'DOCX, CSV, PDF, metin, markdown veya HTML dosyalarını sayfa ya da Base olarak içe aktar.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {items.map((item) => {
            const isBusy = busyKind === item.kind;
            return (
              <button
                key={item.kind}
                type="button"
                disabled={Boolean(busyKind)}
                onClick={() => void handlePick(item.kind)}
                className="w-full text-left px-3.5 py-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/65 hover:border-[var(--accent)] hover:bg-[var(--kalem-hover)] transition flex items-center gap-3 cursor-pointer outline-none disabled:opacity-60"
              >
                <div className="w-8 h-8 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center shrink-0">
                  {isBusy ? (
                    <Loader2 size={16} className="animate-spin text-[var(--accent)]" />
                  ) : (
                    item.icon
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}

          {statusMsg && (
            <div
              className={`mt-2 px-3 py-2 rounded-md text-xs ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                  : 'bg-[var(--crimson-soft)] text-[var(--crimson)] border border-[var(--crimson)]/30'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
