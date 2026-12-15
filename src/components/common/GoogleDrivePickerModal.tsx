import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  Download,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Search,
  Share2,
  Users,
  X,
} from 'lucide-react';
import type {
  GoogleDriveFileItem,
  GoogleSharedDriveInfo,
} from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import { useI18n } from '@/lib/i18n';

export interface ImportedDriveAsset {
  kind: 'asset';
  relativePath: string;
  fileName: string;
  url: string;
  mimeType: string;
}

export interface ImportedDriveNote {
  kind: 'note';
  noteId: string;
  title: string;
}

export interface ImportedDriveLink {
  kind: 'link';
  url: string;
  name: string;
  isFolder: boolean;
  fileId: string;
}

export type GoogleDriveImportOutput =
  | ImportedDriveAsset
  | ImportedDriveNote
  | ImportedDriveLink;

interface GoogleDrivePickerModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: GoogleDriveImportOutput) => void;
}

interface FolderCrumb {
  id?: string;
  name: string;
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const GoogleDrivePickerModal: React.FC<GoogleDrivePickerModalProps> = ({
  open,
  onClose,
  onImported,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const gdriveApi = getVaultClient().googleDrive;

  const [drives, setDrives] = useState<GoogleSharedDriveInfo[]>([]);
  const [connected, setConnected] = useState<boolean>(true);
  const [connecting, setConnecting] = useState<boolean>(false);
  const [selectedDriveId, setSelectedDriveId] = useState<string | undefined>(
    undefined
  );
  const [isSharedWithMe, setIsSharedWithMe] = useState<boolean>(false);
  const [breadcrumbs, setBreadcrumbs] = useState<FolderCrumb[]>([
    { name: 'My Drive' },
  ]);
  const [files, setFiles] = useState<GoogleDriveFileItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (
      driveId?: string,
      folderId?: string,
      query?: string,
      sharedWithMe = false
    ) => {
      if (!gdriveApi) return;
      setLoading(true);
      setError(null);
      try {
        const items = await gdriveApi.listFiles({
          driveId,
          folderId,
          sharedWithMe,
          query: query?.trim() || undefined,
        });
        setFiles(items);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [gdriveApi]
  );

  const initDriveBrowser = useCallback(async () => {
    if (!gdriveApi) return;
    setLoading(true);
    setError(null);
    try {
      const st = await gdriveApi.getStatus();
      setConnected(st.connected);
      if (!st.connected) {
        setLoading(false);
        return;
      }
      const sharedDrives = await gdriveApi.listSharedDrives();
      setDrives(sharedDrives);
      const firstShared = sharedDrives[0];
      if (firstShared) {
        setSelectedDriveId(firstShared.id);
        setIsSharedWithMe(false);
        setBreadcrumbs([{ id: firstShared.id, name: firstShared.name }]);
        await loadFiles(firstShared.id, firstShared.id, undefined, false);
      } else {
        setSelectedDriveId(undefined);
        setIsSharedWithMe(true);
        setBreadcrumbs([
          { name: isEn ? 'Shared with me' : 'Benimle Paylaşılanlar' },
        ]);
        await loadFiles(undefined, undefined, undefined, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [gdriveApi, isEn, loadFiles]);

  useEffect(() => {
    if (!open || !gdriveApi) return;
    void initDriveBrowser();
  }, [open, gdriveApi, initDriveBrowser]);

  if (!open) return null;

  const handleConnectInline = async () => {
    if (!gdriveApi) return;
    setConnecting(true);
    setError(null);
    try {
      const next = await gdriveApi.connect();
      setConnected(next.connected);
      if (next.connected) {
        await initDriveBrowser();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleSelectDrive = (
    drive?: GoogleSharedDriveInfo,
    sharedWithMe = false
  ) => {
    setSearchQuery('');
    if (drive) {
      setSelectedDriveId(drive.id);
      setIsSharedWithMe(false);
      setBreadcrumbs([{ id: drive.id, name: drive.name }]);
      void loadFiles(drive.id, drive.id, undefined, false);
    } else if (sharedWithMe) {
      setSelectedDriveId(undefined);
      setIsSharedWithMe(true);
      setBreadcrumbs([
        { name: isEn ? 'Shared with me' : 'Benimle Paylaşılanlar' },
      ]);
      void loadFiles(undefined, undefined, undefined, true);
    } else {
      setSelectedDriveId(undefined);
      setIsSharedWithMe(false);
      setBreadcrumbs([{ name: isEn ? 'My Drive' : 'Drive’ım' }]);
      void loadFiles(undefined, undefined, undefined, false);
    }
  };

  const handleOpenFolder = (folder: GoogleDriveFileItem) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
    void loadFiles(selectedDriveId, folder.id, undefined, false);
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    const target = breadcrumbs[index];
    setBreadcrumbs(breadcrumbs.slice(0, index + 1));
    const atRootSharedWithMe = index === 0 && isSharedWithMe;
    void loadFiles(selectedDriveId, target.id, undefined, atRootSharedWithMe);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const currentFolder = breadcrumbs[breadcrumbs.length - 1]?.id;
    void loadFiles(selectedDriveId, currentFolder, searchQuery, isSharedWithMe);
  };

  const handleImportFile = async (file: GoogleDriveFileItem) => {
    if (!gdriveApi || file.isFolder) return;
    setImportingId(file.id);
    setError(null);
    try {
      const downloaded = await gdriveApi.downloadFile({
        fileId: file.id,
        fileName: file.name,
        mimeType: file.mimeType,
      });

      const client = getVaultClient();
      if (downloaded.kind === 'markdown' && downloaded.content !== undefined) {
        const title = downloaded.fileName.replace(/\.md$/i, '');
        const created = await client.createNote({
          folder: '',
          title,
          content: downloaded.content,
          frontmatter: { title },
        });
        onImported({
          kind: 'note',
          noteId: created.id,
          title: created.title || title,
        });
        onClose();
        return;
      }

      if (downloaded.base64Data) {
        const saved = await client.saveAsset({
          fileName: downloaded.fileName,
          base64Data: downloaded.base64Data,
        });
        onImported({
          kind: 'asset',
          relativePath: saved.relativePath,
          fileName: saved.fileName,
          url: saved.url,
          mimeType: downloaded.mimeType,
        });
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-3xl h-[540px] rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]">
          <div className="flex items-center gap-2">
            <HardDrive size={16} className="text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {isEn
                ? 'Import from Google Drive (Shared Drives)'
                : "Google Drive'dan Dosya Al (Ortak Drive)"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        {!connected ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="p-3 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
              <HardDrive size={24} />
            </div>
            <div className="space-y-1 max-w-sm">
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                {isEn
                  ? 'Connect Google Drive'
                  : 'Google Drive Hesabınızı Bağlayın'}
              </h4>
              <p className="text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Sign in with Google to browse your Shared Drives, Shared with me folders, and My Drive.'
                  : "Ortak Drive'larınıza, Benimle Paylaşılanlar klasörlerinize ve Drive'ınıza erişmek için Google ile bağlanın."}
              </p>
            </div>
            {error && (
              <div className="rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400 max-w-md">
                {error}
              </div>
            )}
            <button
              type="button"
              disabled={connecting}
              onClick={handleConnectInline}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-medium transition cursor-pointer disabled:opacity-45"
            >
              {connecting ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Link2 size={13} />
              )}
              <span>
                {isEn ? 'Connect Google Drive' : 'Google Drive Bağla'}
              </span>
            </button>
          </div>
        ) : (
        <div className="flex-1 flex min-h-0">
          {/* Left sidebar: Shared Drives + My Drive */}
          <div className="w-52 shrink-0 border-r border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-2.5 space-y-3 overflow-y-auto">
            <div>
              <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Shared Drives' : "Ortak Drive'lar"}
              </div>
              {drives.length === 0 ? (
                <p className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                  {isEn ? 'No shared drives found' : 'Ortak Drive bulunamadı'}
                </p>
              ) : (
                <div className="space-y-0.5 mt-1">
                  {drives.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleSelectDrive(d)}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left truncate cursor-pointer transition ${
                        selectedDriveId === d.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Users size={13} className="shrink-0" />
                      <span className="truncate">{d.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--vsc-border)] pt-2 space-y-0.5">
              <button
                type="button"
                onClick={() => handleSelectDrive(undefined, true)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition ${
                  !selectedDriveId && isSharedWithMe
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Share2 size={13} className="shrink-0" />
                <span className="truncate">
                  {isEn ? 'Shared with me' : 'Benimle Paylaşılanlar'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectDrive(undefined, false)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left cursor-pointer transition ${
                  !selectedDriveId && !isSharedWithMe
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FolderOpen size={13} className="shrink-0" />
                <span>{isEn ? 'My Drive' : 'Drive’ım'}</span>
              </button>
            </div>
          </div>

          {/* Right pane: Search + Breadcrumbs + File list */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="p-3 border-b border-[var(--vsc-border)] space-y-2">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn ? 'Search files in Drive...' : 'Drive dosyalarında ara...'
                    }
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] text-xs text-[var(--text-primary)] cursor-pointer"
                >
                  {isEn ? 'Search' : 'Ara'}
                </button>
              </form>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] overflow-x-auto min-w-0">
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={`${crumb.id || 'root'}-${idx}`}>
                      {idx > 0 && <ChevronRight size={12} className="shrink-0" />}
                      <button
                        type="button"
                        onClick={() => handleBreadcrumbClick(idx)}
                        className={`hover:text-[var(--text-primary)] truncate max-w-[160px] cursor-pointer ${
                          idx === breadcrumbs.length - 1
                            ? 'text-[var(--text-primary)] font-medium'
                            : ''
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
                {breadcrumbs[breadcrumbs.length - 1]?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      const current = breadcrumbs[breadcrumbs.length - 1];
                      if (!current?.id) return;
                      onImported({
                        kind: 'link',
                        url: `https://drive.google.com/drive/folders/${current.id}`,
                        name: current.name,
                        isFolder: true,
                        fileId: current.id,
                      });
                      onClose();
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                    title={isEn ? 'Insert link to this folder' : 'Bu klasörün bağlantısını ekle'}
                  >
                    <Link2 size={11} className="text-[var(--accent)]" />
                    <span>{isEn ? 'Link Folder' : 'Klasör Linki Ekle'}</span>
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="mx-3 mt-2 rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {loading ? (
                <div className="flex items-center justify-center gap-2 h-full text-xs text-[var(--text-muted)]">
                  <Loader2 size={15} className="animate-spin" />
                  <span>{isEn ? 'Loading Drive files...' : 'Dosyalar yükleniyor...'}</span>
                </div>
              ) : files.length === 0 ? (
                <div className="flex items-center justify-center h-full text-xs text-[var(--text-muted)]">
                  {isEn ? 'This folder is empty.' : 'Bu klasör boş.'}
                </div>
              ) : (
                files.map((file) => {
                  const isBusy = importingId === file.id;
                  return (
                    <div
                      key={file.id}
                      onDoubleClick={() =>
                        file.isFolder
                          ? handleOpenFolder(file)
                          : void handleImportFile(file)
                      }
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-md hover:bg-[var(--vsc-hover)] transition group"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          file.isFolder
                            ? handleOpenFolder(file)
                            : void handleImportFile(file)
                        }
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {file.isFolder ? (
                          <Folder size={15} className="text-[var(--accent)] shrink-0" />
                        ) : (
                          <FileText
                            size={15}
                            className="text-[var(--text-secondary)] shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs text-[var(--text-primary)] truncate font-medium">
                            {file.name}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-2">
                            {file.size ? <span>{formatBytes(file.size)}</span> : null}
                            {file.modifiedTime ? (
                              <span>
                                {new Date(file.modifiedTime).toLocaleDateString(
                                  isEn ? 'en-US' : 'tr-TR'
                                )}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const fallbackUrl = file.isFolder
                              ? `https://drive.google.com/drive/folders/${file.id}`
                              : `https://drive.google.com/file/d/${file.id}/view`;
                            onImported({
                              kind: 'link',
                              url: file.webViewLink || fallbackUrl,
                              name: file.name,
                              isFolder: file.isFolder,
                              fileId: file.id,
                            });
                            onClose();
                          }}
                          title={
                            file.isFolder
                              ? isEn
                                ? 'Insert Google Drive folder link'
                                : 'Google Drive klasör linki ekle'
                              : isEn
                                ? 'Insert Google Drive link'
                                : 'Google Drive linki ekle'
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer transition"
                        >
                          <Link2 size={11} className="text-[var(--accent)]" />
                          <span>{isEn ? 'Link' : 'Link Ekle'}</span>
                        </button>
                        {!file.isFolder && (
                          <button
                            type="button"
                            disabled={Boolean(importingId)}
                            onClick={() => void handleImportFile(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium opacity-90 hover:opacity-100 cursor-pointer disabled:opacity-45"
                          >
                            {isBusy ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Download size={11} />
                            )}
                            <span>{isEn ? 'Import' : 'Al'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
