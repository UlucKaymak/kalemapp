import React, { useMemo, useState } from 'react';
import type { BaseConfig, NoteSummary, ResolvedLocale } from '@shared/types';
import type { NoteTemplate } from '@/lib/noteTemplates';
import { AppIcon } from '@/components/common/AppIcon';
import {
  findMatchingNotesInBases,
  getActionSummaryLabel,
  getButtonColorHex,
  PREV_FOLDER_TOKEN,
  resolveFolderNameTemplate,
  type ActionButtonConfig,
} from '@/lib/actionButtons';
import {
  AlertTriangle,
  AtSign,
  Bell,
  Database,
  FilePlus,
  FileSearch,
  FileText,
  FolderPlus,
  FolderSearch,
  GitBranch,
  LayoutGrid,
  Link2,
  Link2Off,
  ListPlus,
  MessageSquarePlus,
  OctagonX,
  PencilLine,
  Play,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';

interface ButtonRunModalProps {
  button: ActionButtonConfig;
  bases: BaseConfig[];
  notes: NoteSummary[];
  templates: NoteTemplate[];
  locale: ResolvedLocale;
  onConfirm: (overrides: {
    folderOverrides: Record<string, string>;
    inputOverrides: Record<string, string>;
  }) => void;
  onCancel: () => void;
}

export const ButtonRunModal: React.FC<ButtonRunModalProps> = ({
  button,
  bases,
  notes,
  templates,
  locale,
  onConfirm,
  onCancel,
}) => {
  const isEn = locale === 'en';
  const colorHex = getButtonColorHex(button.color);

  const [folderOverrides, setFolderOverrides] = useState<
    Record<string, string>
  >(() => {
    const initial: Record<string, string> = {};
    const now = new Date();
    for (const act of button.actions) {
      if (act.type === 'create-folder-with-templates') {
        initial[act.id] = resolveFolderNameTemplate(act.folderName, now);
      }
    }
    return initial;
  });

  const [inputOverrides, setInputOverrides] = useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {};
      const now = new Date();
      for (const act of button.actions) {
        if (act.type === 'ask-input') {
          initial[act.id] = resolveFolderNameTemplate(act.defaultValue || '', now);
        }
      }
      return initial;
    }
  );

  const previews = useMemo(() => {
    return button.actions.map((act) => {
      if (act.type === 'delete-base-records') {
        const matched = findMatchingNotesInBases(
          bases,
          notes,
          act.baseIds,
          act.propertyKey,
          act.operator,
          act.value
        );
        return { action: act, matched };
      }
      if (act.type === 'update-base-property') {
        const matched = findMatchingNotesInBases(
          bases,
          notes,
          act.baseIds,
          act.propertyKey,
          act.operator,
          act.value
        );
        return { action: act, matched };
      }
      return { action: act, matched: [] as NoteSummary[] };
    });
  }, [button.actions, bases, notes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({ folderOverrides, inputOverrides });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between bg-[var(--vsc-editor-bg)]/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${colorHex}22`, color: colorHex }}
            >
              <AppIcon icon={button.icon} size={15} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {button.name}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isEn ? 'Confirm button execution' : 'Buton çalıştırma onayı'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
          {previews.map(({ action, matched }, idx) => {
            if (action.type === 'delete-base-records') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 space-y-2"
                >
                  <div className="flex items-center gap-2 font-semibold text-rose-400">
                    <Trash2 size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? `Delete ${matched.length} matching file(s)`
                        : `${matched.length} eşleşen dosya silinecek`}
                    </span>
                  </div>
                  {matched.length > 0 ? (
                    <ul className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-[var(--text-secondary)] pl-1">
                      {matched.map((n) => (
                        <li key={n.id} className="truncate flex items-center gap-1.5">
                          <span className="text-rose-400">•</span>
                          <span className="truncate">{n.title}</span>
                          {n.folder && (
                            <span className="text-[10px] text-[var(--text-faint)] truncate">
                              ({n.folder})
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                      <AlertTriangle size={12} className="text-amber-400" />
                      {isEn
                        ? 'No files currently match this rule.'
                        : 'Şu an bu kurala uyan dosya yok.'}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'update-base-property') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-semibold text-amber-400">
                    <PencilLine size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? `Update ${matched.length} file(s): ${action.targetPropertyKey} = "${action.targetValue}"`
                        : `${matched.length} dosyada ${action.targetPropertyKey} = "${action.targetValue}" yapılacak`}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'create-folder-with-templates') {
              const folderVal =
                folderOverrides[action.id] ??
                resolveFolderNameTemplate(action.folderName);
              const fullPath = action.parentFolder
                ? `${action.parentFolder}/${folderVal}`
                : folderVal;
              const selectedTpls = templates.filter((t) =>
                action.templateIds.includes(t.id)
              );

              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2"
                >
                  <div className="flex items-center gap-2 font-semibold text-emerald-400">
                    <FolderPlus size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? 'Create Folder + Templates'
                        : 'Yeni Klasör + Template Aç'}
                    </span>
                  </div>

                  {action.askFolderNameOnRun ? (
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        {isEn ? 'Folder Name' : 'Klasör Adı'}
                      </label>
                      <input
                        type="text"
                        value={folderVal}
                        onChange={(e) =>
                          setFolderOverrides((prev) => ({
                            ...prev,
                            [action.id]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                        autoFocus
                      />
                    </div>
                  ) : null}

                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isEn ? 'Path:' : 'Yol:'}{' '}
                    <code className="px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] font-mono-code">
                      {fullPath}
                    </code>
                  </div>

                  <div className="text-[11px] text-[var(--text-muted)]">
                    {selectedTpls.length > 0 ? (
                      <span>
                        {isEn ? 'Templates:' : "Template'ler:"}{' '}
                        {selectedTpls.map((t) => `${t.icon} ${t.name}`).join(', ')}
                      </span>
                    ) : (
                      <span>
                        {isEn
                          ? 'Empty folder (no templates selected)'
                          : 'Boş klasör (template seçilmedi)'}
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            if (action.type === 'create-note') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-blue-400">
                    <FileText size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn ? 'Create blank note' : 'Boş not oluştur'}:{' '}
                      {resolveFolderNameTemplate(action.title || 'Yeni Not')}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'create-note-from-template') {
              const tpl = templates.find((t) => t.id === action.templateId);
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-blue-400">
                    <FilePlus size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {tpl
                        ? `${tpl.icon} ${tpl.name}`
                        : isEn
                          ? 'Create note from template'
                          : "Template'ten not oluştur"}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'open-base') {
              const targetBase = bases.find((b) => b.id === action.baseId);
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-orange-400">
                    <Database size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {targetBase
                        ? `${isEn ? 'Open Base' : 'Base Aç'}: ${targetBase.name}`
                        : isEn
                          ? 'Open Base'
                          : 'Base Aç'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'open-note') {
              const targetNote = notes.find((n) => n.id === action.noteId);
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-indigo-400">
                    <FileText size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {targetNote
                        ? `${isEn ? 'Open Note' : 'Not Aç'}: ${targetNote.title}`
                        : isEn
                          ? 'Open Note'
                          : 'Not Aç'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'comment') {
              return null;
            }

            if (action.type === 'ask-input') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-semibold text-sky-400">
                    <MessageSquarePlus size={14} />
                    <span>
                      #{idx + 1} {action.prompt || (isEn ? 'Input' : 'Değer')}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={inputOverrides[action.id] ?? ''}
                    onChange={(e) =>
                      setInputOverrides((prev) => ({
                        ...prev,
                        [action.id]: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    autoFocus
                  />
                </div>
              );
            }

            if (action.type === 'mention-members') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-pink-500/30 bg-pink-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-pink-400">
                    <AtSign size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.includeAll
                        ? isEn
                          ? 'Mention @all members'
                          : 'Tüm üyeleri mentionla (@all)'
                        : isEn
                          ? `Mention ${action.memberHandles.length} member(s)`
                          : `${action.memberHandles.length} üyeyi mentionla`}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'append-to-note') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-teal-500/30 bg-teal-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-teal-400">
                    <ListPlus size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn ? 'Append to note' : 'Nota içerik ekle'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'if-condition') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-slate-500/35 bg-slate-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <GitBranch size={14} className="text-slate-400" />
                    <span>
                      #{idx + 1}{' '}
                      {action.logicMode === 'or'
                        ? isEn
                          ? `If (${action.conditions.length} OR conditions)`
                          : `Eğer (${action.conditions.length} VEYA koşulu)`
                        : isEn
                          ? `If (${action.conditions.length} AND conditions)`
                          : `Eğer (${action.conditions.length} VE koşulu)`}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? `Then: ${action.thenActions.length} step(s), Else: ${action.elseActions.length} step(s)`
                      : `Doğruysa: ${action.thenActions.length} adım, Değilse: ${action.elseActions.length} adım`}
                  </div>
                </div>
              );
            }

            if (action.type === 'stop-flow') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-slate-500/35 bg-slate-500/10 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-slate-300">
                    <OctagonX size={14} />
                    <span>
                      #{idx + 1} {isEn ? 'Stop shortcut' : 'Akışı durdur'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'collect-links') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-sky-500/35 bg-sky-500/10 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-sky-400">
                    <Link2 size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? `Collect ${action.linkFilter} links into note`
                        : `${action.linkFilter} bağlantıları nota topla`}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'clean-links') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-rose-400">
                    <Link2Off size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.mode === 'remove'
                        ? isEn
                          ? `Delete ${action.linkFilter} links`
                          : `${action.linkFilter} bağlantıları sil`
                        : isEn
                          ? `Unlink ${action.linkFilter} links`
                          : `${action.linkFilter} bağlantıları kaldır`}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'link-unlinked-mentions') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-teal-500/35 bg-teal-500/10 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-teal-400">
                    <Unlink size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? 'Convert unlinked mentions to [[Wikilinks]]'
                        : 'Unlinked bahisleri [[Wikilink]]e çevir'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'find-notes-containing') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-cyan-400">
                    <FileSearch size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.query.trim()
                        ? isEn
                          ? `Find notes containing "${action.query.trim()}"`
                          : `"${action.query.trim()}" içeren notları bul`
                        : isEn
                          ? 'Find notes containing keyword'
                          : 'Anahtar kelime içeren notları bul'}
                    </span>
                  </div>
                  {action.eachActions?.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? `Run ${action.eachActions.length} action(s) on each matched note`
                        : `Bulunan her not için ${action.eachActions.length} aksiyon çalıştır`}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'find-folders-containing') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-emerald-400">
                    <FolderSearch size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.query.trim()
                        ? isEn
                          ? `Find folders containing "${action.query.trim()}"`
                          : `"${action.query.trim()}" içeren klasörleri bul`
                        : isEn
                          ? 'Find folders containing keyword'
                          : 'Anahtar kelime içeren klasörleri bul'}
                    </span>
                  </div>
                  {action.eachActions?.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? `Run ${action.eachActions.length} action(s) on each matched folder`
                        : `Bulunan her klasör için ${action.eachActions.length} aksiyon çalıştır`}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'find-empty-folders') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-emerald-400">
                    <FolderSearch size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.parentFolder?.trim()
                        ? isEn
                          ? `Find empty folders in "${action.parentFolder.trim()}"`
                          : `"${action.parentFolder.trim()}" içindeki boş klasörleri bul`
                        : isEn
                          ? 'Find empty folders in vault'
                          : 'Vault içindeki boş klasörleri bul'}
                    </span>
                  </div>
                  {action.eachActions?.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? `Run ${action.eachActions.length} action(s) on each empty folder`
                        : `Bulunan her boş klasör için ${action.eachActions.length} aksiyon çalıştır`}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'delete-folder') {
              const folderLabel =
                action.folder === PREV_FOLDER_TOKEN
                  ? isEn
                    ? 'Previous matched folder'
                    : 'Önceki adımdaki klasör'
                  : action.folder.trim() || (isEn ? '(unspecified)' : '(belirtilmedi)');
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-rose-400">
                    <Trash2 size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn
                        ? `Move folder "${folderLabel}" to trash`
                        : `"${folderLabel}" klasörünü çöp kutusuna taşı`}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {(action.onlyIfEmpty ?? true)
                      ? isEn
                        ? 'Only deletes if the folder is empty'
                        : 'Yalnızca klasör boşsa silinir'
                      : isEn
                        ? 'Deletes folder even if non-empty'
                        : 'Klasör dolu olsa bile silinir'}
                    {action.recursive
                      ? isEn
                        ? ' · Also cleans up empty parent folders'
                        : ' · Boş kalan üst klasörleri de temizler'
                      : ''}
                  </div>
                </div>
              );
            }

            if (action.type === 'find-canvases-containing') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-violet-500/35 bg-violet-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-violet-400">
                    <LayoutGrid size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.query.trim()
                        ? isEn
                          ? `Find canvases containing "${action.query.trim()}"`
                          : `"${action.query.trim()}" içeren canvas'ları bul`
                        : isEn
                          ? 'Find canvases containing keyword'
                          : "Anahtar kelime içeren canvas'ları bul"}
                    </span>
                  </div>
                  {action.eachActions?.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? `Run ${action.eachActions.length} action(s) on each matched canvas`
                        : `Bulunan her canvas için ${action.eachActions.length} aksiyon çalıştır`}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'find-bases-containing') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 font-semibold text-amber-400">
                    <Database size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {action.query.trim()
                        ? isEn
                          ? `Find bases containing "${action.query.trim()}"`
                          : `"${action.query.trim()}" içeren base'leri bul`
                        : isEn
                          ? 'Find bases containing keyword'
                          : "Anahtar kelime içeren base'leri bul"}
                    </span>
                  </div>
                  {action.eachActions?.length > 0 && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? `Run ${action.eachActions.length} action(s) on each matched base`
                        : `Bulunan her base için ${action.eachActions.length} aksiyon çalıştır`}
                    </div>
                  )}
                </div>
              );
            }

            if (action.type === 'open-canvas') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-violet-500/35 bg-violet-500/10 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-violet-400">
                    <LayoutGrid size={14} />
                    <span>
                      #{idx + 1} {isEn ? 'Open Canvas' : 'Canvas aç'}
                    </span>
                  </div>
                </div>
              );
            }

            if (action.type === 'show-toast') {
              return (
                <div
                  key={action.id}
                  className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-purple-400">
                    <Bell size={14} />
                    <span>
                      #{idx + 1}{' '}
                      {isEn ? 'Notification' : 'Bildirim'}: {action.message}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={action.id}
                className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] p-3"
              >
                <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <span>
                    #{idx + 1} {getActionSummaryLabel(action, locale)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
          >
            {isEn ? 'Cancel' : 'İptal'}
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Play size={12} className="fill-current" />
            {isEn ? 'Run Now' : 'Çalıştır'}
          </button>
        </div>
      </form>
    </div>
  );
};
