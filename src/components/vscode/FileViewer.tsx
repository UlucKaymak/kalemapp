import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  File as FileIcon,
  FileCode,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Music,
} from 'lucide-react';
import {
  classifyVaultFile,
  formatFileSize,
  getFileExtension,
  type VaultFileKind,
} from '@shared/fileKinds';
import { RawSourceEditor } from '@/components/common/RawSourceEditor';
import { PdfReader } from '@/components/pdf/PdfReader';
import { useI18n } from '@/lib/i18n';

interface FileViewerProps {
  filePath: string;
  fileName: string;
  fileKind?: VaultFileKind;
  fileSize?: number;
  platform?: string;
  readOnly?: boolean;
  resolveAssetUrl: (relativePath: string) => string;
  readTextFile?: (
    relativePath: string
  ) => Promise<{ content: string; size: number; updatedAt: number } | null>;
  writeTextFile?: (relativePath: string, content: string) => Promise<boolean>;
  onRevealInFileManager: (relativePath: string) => Promise<boolean>;
  onOpenExternal?: (relativePath: string) => Promise<boolean>;
}

export const FileViewer: React.FC<FileViewerProps> = ({
  filePath,
  fileName,
  fileKind: propKind,
  fileSize: propSize,
  platform = 'darwin',
  readOnly = false,
  resolveAssetUrl,
  readTextFile,
  writeTextFile,
  onRevealInFileManager,
  onOpenExternal,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const kind = propKind || classifyVaultFile(fileName || filePath);
  const ext = getFileExtension(fileName || filePath).toUpperCase();

  const openInFmLabel =
    platform === 'darwin'
      ? isEn
        ? 'Open in Finder'
        : "Finder'da Aç"
      : platform === 'win32'
        ? isEn
          ? 'Open in Explorer'
          : "Explorer'da Aç"
        : isEn
          ? 'Open in File Manager'
          : 'Dosya Yöneticisinde Aç';

  const revealInFmLabel =
    platform === 'darwin'
      ? isEn
        ? 'Reveal in Finder'
        : "Finder'da Göster"
      : platform === 'win32'
        ? isEn
          ? 'Reveal in Explorer'
          : "Explorer'da Göster"
        : isEn
          ? 'Show in File Manager'
          : 'Dosya Yöneticisinde Göster';

  const [textContent, setTextContent] = useState<string>('');
  const [loadingText, setLoadingText] = useState<boolean>(kind === 'text');
  const [loadError, setLoadError] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<(() => Promise<void>) | null>(null);
  const filePathRef = useRef(filePath);
  filePathRef.current = filePath;

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) {
      await pending();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (kind !== 'text') {
      setLoadingText(false);
      setLoadError(null);
      return;
    }
    setLoadingText(true);
    setLoadError(null);
    if (!readTextFile) {
      setLoadingText(false);
      setLoadError(isEn ? 'Text file reading unavailable' : 'Metin dosyası okunamıyor');
      return;
    }
    void readTextFile(filePath).then((res) => {
      if (cancelled) return;
      setLoadingText(false);
      if (!res) {
        setLoadError(isEn ? 'Failed to read file' : 'Dosya okunamadı');
        return;
      }
      setTextContent(res.content);
    });
    return () => {
      cancelled = true;
      void flushPendingSave();
    };
  }, [filePath, kind, readTextFile, isEn, flushPendingSave]);

  const handleTextChange = useCallback(
    (next: string) => {
      if (readOnly || !writeTextFile) return;
      setTextContent(next);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      const targetPath = filePathRef.current;
      const run = async () => {
        pendingSaveRef.current = null;
        await writeTextFile(targetPath, next);
      };
      pendingSaveRef.current = run;
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void run();
      }, 400);
    },
    [readOnly, writeTextFile]
  );

  const assetUrl = resolveAssetUrl(filePath);
  const sizeLabel = formatFileSize(propSize);

  const headerBar = (
    <div className="h-9 px-4 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-2 min-w-0 text-xs text-[var(--text-secondary)]">
        {kind === 'pdf' ? (
          <FileText size={14} className="text-[var(--accent)] shrink-0" />
        ) : kind === 'image' ? (
          <ImageIcon size={14} className="text-[var(--accent)] shrink-0" />
        ) : kind === 'video' ? (
          <Film size={14} className="text-[var(--accent)] shrink-0" />
        ) : kind === 'audio' ? (
          <Music size={14} className="text-[var(--accent)] shrink-0" />
        ) : kind === 'text' ? (
          <FileCode size={14} className="text-[var(--accent)] shrink-0" />
        ) : (
          <FileIcon size={14} className="text-[var(--text-muted)] shrink-0" />
        )}
        <span className="font-medium text-[var(--text-primary)] truncate">
          {fileName}
        </span>
        {ext && (
          <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
            {ext}
          </span>
        )}
        {sizeLabel && (
          <span className="text-[11px] text-[var(--text-muted)] font-mono-code shrink-0">
            {sizeLabel}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {onOpenExternal && (
          <button
            type="button"
            onClick={() => void onOpenExternal(filePath)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
          >
            <ExternalLink size={12} />
            <span>{isEn ? 'Open Externally' : 'Harici Aç'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void onRevealInFileManager(filePath)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
        >
          <FolderOpen size={12} />
          <span>{revealInFmLabel}</span>
        </button>
      </div>
    </div>
  );

  if (kind === 'text') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
        {headerBar}
        {loadingText ? (
          <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
            {isEn ? 'Loading file…' : 'Dosya yükleniyor…'}
          </div>
        ) : loadError ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-xs text-red-400">{loadError}</p>
            <button
              type="button"
              onClick={() => void onRevealInFileManager(filePath)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer"
            >
              <FolderOpen size={13} />
              <span>{openInFmLabel}</span>
            </button>
          </div>
        ) : (
          <RawSourceEditor
            label={ext ? `${ext} ${isEn ? 'Source' : 'Dosyası'}` : isEn ? 'Text File' : 'Metin Dosyası'}
            pathLabel={filePath}
            value={textContent}
            readOnly={readOnly || !writeTextFile}
            onChange={handleTextChange}
          />
        )}
      </div>
    );
  }

  if (kind === 'pdf') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
        {headerBar}
        <PdfReader
          url={assetUrl}
          title={fileName}
          onOpenExternal={onOpenExternal ? () => void onOpenExternal(filePath) : undefined}
        />
      </div>
    );
  }

  if (kind === 'image') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
        {headerBar}
        <div className="flex-1 overflow-auto flex items-center justify-center p-8">
          <img
            src={assetUrl}
            alt={fileName}
            className="max-w-full max-h-full object-contain rounded-lg border border-[var(--vsc-border)] shadow-sm"
          />
        </div>
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
        {headerBar}
        <div className="flex-1 overflow-auto flex items-center justify-center p-8">
          <video
            src={assetUrl}
            controls
            className="max-w-full max-h-full rounded-lg border border-[var(--vsc-border)] shadow-sm"
          />
        </div>
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
        {headerBar}
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
          <div className="w-16 h-16 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Music size={28} />
          </div>
          <div className="text-sm font-medium text-[var(--text-primary)]">{fileName}</div>
          <audio src={assetUrl} controls className="w-full max-w-md" />
        </div>
      </div>
    );
  }

  // External / binary file fallback
  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
      {headerBar}
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="w-14 h-14 rounded-lg bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-[var(--text-muted)] mb-4">
          <FileIcon size={26} />
        </div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
          {fileName}
        </h3>
        <p className="text-xs text-[var(--text-muted)] max-w-sm mb-5">
          {isEn
            ? 'This file type cannot be previewed inside Kalemlique. Open it in your system file manager or default application.'
            : 'Bu dosya türü Kalemlique içinde önizlenemiyor. Sistem dosya yöneticisinde veya varsayılan uygulamada açabilirsiniz.'}
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onRevealInFileManager(filePath)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer"
          >
            <FolderOpen size={14} />
            <span>{openInFmLabel}</span>
          </button>
          {onOpenExternal && (
            <button
              type="button"
              onClick={() => void onOpenExternal(filePath)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-xs font-medium transition cursor-pointer"
            >
              <ExternalLink size={13} />
              <span>{isEn ? 'Open with Default App' : 'Varsayılan Uygulamayla Aç'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
