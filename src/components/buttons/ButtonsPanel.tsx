import React from 'react';
import type { ResolvedLocale } from '@shared/types';
import { AppIcon } from '@/components/common/AppIcon';
import {
  getActionSummaryLabel,
  getButtonColorHex,
  type ActionButtonConfig,
  type ButtonAction,
} from '@/lib/actionButtons';
import {
  Copy,
  FolderPlus,
  Pencil,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';

interface ButtonsPanelProps {
  buttons: ActionButtonConfig[];
  locale: ResolvedLocale;
  canEditContent: boolean;
  runningButtonId?: string | null;
  onRunButton: (button: ActionButtonConfig) => void;
  onCreateButton: (presetActionType?: ButtonAction['type']) => void;
  onEditButton: (button: ActionButtonConfig) => void;
  onDuplicateButton: (button: ActionButtonConfig) => void;
  onDeleteButton: (buttonId: string) => void;
}

export const ButtonsPanel: React.FC<ButtonsPanelProps> = ({
  buttons,
  locale,
  canEditContent,
  runningButtonId,
  onRunButton,
  onCreateButton,
  onEditButton,
  onDuplicateButton,
  onDeleteButton,
}) => {
  const isEn = locale === 'en';

  return (
    <div className="flex-1 flex flex-col min-h-0 px-3 pb-3">
      {canEditContent && (
        <button
          type="button"
          onClick={() => onCreateButton()}
          className="w-full mb-3 py-1.5 px-3 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
        >
          <Plus size={13} />
          {isEn ? 'New Button' : 'Yeni Buton'}
        </button>
      )}

      <div className="flex-1 overflow-y-auto space-y-2">
        {buttons.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/40 p-3 text-xs space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <Zap size={14} className="text-[var(--accent)] shrink-0" />
              <span>
                {isEn
                  ? 'Create reusable Action Buttons'
                  : 'Tekrar kullanılabilir Butonlar oluştur'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {isEn
                ? 'Combine multiple actions into one click: delete matching files in Bases, create folders with Markdown templates, or update properties.'
                : "Birden fazla özelliği tek tıkta birleştir: seçili Base'lerdeki dosyaları sil, yeni klasör ve içine Markdown template'leri aç veya özellikleri güncelle."}
            </p>
            {canEditContent && (
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onCreateButton('delete-base-records')}
                  className="w-full text-left px-2.5 py-2 rounded border border-[var(--vsc-border)] hover:border-[var(--accent-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-2"
                >
                  <Trash2 size={13} className="text-rose-400 shrink-0" />
                  <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                    {isEn
                      ? 'Preset: Delete matching Base files'
                      : "Şablon: Base'den özellik ile dosya sil"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onCreateButton('create-folder-with-templates')}
                  className="w-full text-left px-2.5 py-2 rounded border border-[var(--vsc-border)] hover:border-[var(--accent-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-2"
                >
                  <FolderPlus size={13} className="text-emerald-400 shrink-0" />
                  <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                    {isEn
                      ? 'Preset: New folder + Markdown templates'
                      : "Şablon: Yeni klasör + Markdown template'ler"}
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          buttons.map((btn) => {
            const colorHex = getButtonColorHex(btn.color);
            const isRunning = runningButtonId === btn.id;
            return (
              <div
                key={btn.id}
                className="group relative rounded-lg border border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/60 hover:bg-[var(--vsc-hover)]/70 transition overflow-hidden"
              >
                <div
                  className="absolute left-0 top-0 bottom-0 w-1"
                  style={{ backgroundColor: colorHex }}
                />

                <div className="pl-3 pr-2 py-2.5">
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => onRunButton(btn)}
                      disabled={isRunning || !canEditContent}
                      title={
                        canEditContent
                          ? isEn
                            ? 'Run button'
                            : 'Butonu çalıştır'
                          : isEn
                            ? 'Read-only mode'
                            : 'Salt okunur mod'
                      }
                      className="flex-1 min-w-0 text-left flex items-start gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <span
                        className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-sm mt-0.5"
                        style={{
                          backgroundColor: `${colorHex}22`,
                          color: colorHex,
                        }}
                      >
                        <AppIcon icon={btn.icon} size={15} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-semibold text-[var(--text-primary)] truncate">
                          {btn.name}
                        </span>
                        {btn.description && (
                          <span className="block text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {btn.description}
                          </span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRunButton(btn)}
                      disabled={isRunning || !canEditContent}
                      title={isEn ? 'Run' : 'Çalıştır'}
                      className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: `${colorHex}20`,
                        color: colorHex,
                      }}
                    >
                      <Play size={13} className="fill-current" />
                    </button>
                  </div>

                  {/* Action summary chips */}
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {btn.actions.length === 0 ? (
                      <span className="text-[10px] text-[var(--text-faint)] italic">
                        {isEn ? 'No actions yet' : 'Henüz aksiyon yok'}
                      </span>
                    ) : (
                      btn.actions.map((act) => (
                        <span
                          key={act.id}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)] truncate max-w-full"
                        >
                          {getActionSummaryLabel(act, locale)}
                        </span>
                      ))
                    )}
                  </div>

                  {/* Hover management controls */}
                  {canEditContent && (
                    <div className="mt-2 pt-1.5 border-t border-[var(--vsc-border)]/60 flex items-center justify-end gap-1 opacity-75 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        onClick={() => onEditButton(btn)}
                        title={isEn ? 'Edit' : 'Düzenle'}
                        className="px-1.5 py-0.5 rounded text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-active)] flex items-center gap-1 cursor-pointer transition"
                      >
                        <Pencil size={11} />
                        <span>{isEn ? 'Edit' : 'Düzenle'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateButton(btn)}
                        title={isEn ? 'Duplicate' : 'Çoğalt'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-active)] cursor-pointer transition"
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteButton(btn.id)}
                        title={isEn ? 'Delete' : 'Sil'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
