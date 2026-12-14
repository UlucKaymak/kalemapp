import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ResolvedLocale, VaultKind } from '@shared/types';
import {
  AlertTriangle,
  Check,
  HardDrive,
  Shield,
  Users,
  X,
} from 'lucide-react';

interface VaultKindConfirmModalProps {
  open: boolean;
  locale: ResolvedLocale;
  vaultName: string;
  targetKind: VaultKind;
  onConfirm: () => void;
  onCancel: () => void;
}

export const VaultKindConfirmModal: React.FC<VaultKindConfirmModalProps> = ({
  open,
  locale,
  vaultName,
  targetKind,
  onConfirm,
  onCancel,
}) => {
  const isEn = locale === 'en';
  const toTeam = targetKind === 'team';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const changes = toTeam
    ? isEn
      ? [
          'Creates .kalem/team.json and .kalem/members.json inside this Vault (your Markdown notes stay untouched).',
          'Registers your Global Profile as the initial Owner if the Vault has no active members yet.',
          'Enables Team Settings, the Members tab, Explorer Members section, Title Bar avatar stack, @Team Inbox, and role-based permissions.',
        ]
      : [
          'Bu Vault içinde .kalem/team.json ve .kalem/members.json dosyaları oluşturulur (Markdown notlarına dokunulmaz).',
          'Vault\'ta henüz aktif üye yoksa Global Profilin otomatik ilk Sahip (Owner) olarak eklenir.',
          'Ekip & Kimlik ayarları, Üyeler sekmesi, Gezgin Üyeler bölümü, üst bar avatarları, @Ekip Gelen Kutusu ve rol bazlı yetki kilitleri açılır.',
        ]
    : isEn
      ? [
          'Hides Team Settings, Members tab, Explorer Members section, Title Bar avatars, and @Team Inbox for this Vault.',
          'Disables role-based read-only locks so you have full local editing control.',
          'Your .kalem/members.json file is safely kept on disk in case you switch back to Team mode later.',
        ]
      : [
          'Bu Vault için Ekip & Kimlik ayarları, Üyeler sekmesi, Gezgin Üyeler bölümü, üst bar avatarları ve @Ekip Gelen Kutusu gizlenir.',
          'Rol bazlı salt-okunur kilitler devre dışı bırakılır ve tam yerel düzenleme açılır.',
          'Disk üzerindeki .kalem/members.json dosyan silinmez; ileride tekrar Ekip moduna dönersen üyelerin korunur.',
        ];

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        style={{ boxShadow: 'var(--shadow-lg)' }}
        className="w-full max-w-[460px] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                toTeam
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--vsc-subtle)] text-[var(--text-primary)]'
              }`}
            >
              {toTeam ? <Users size={18} /> : <HardDrive size={18} />}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {toTeam
                  ? isEn
                    ? 'Switch to Team Vault?'
                    : 'Ekip Vault\'una Geçilsin mi?'
                  : isEn
                    ? 'Switch to Personal Vault?'
                    : 'Kişisel Vault\'a Geçilsin mi?'}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                {vaultName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body: What settings & features will change */}
        <div className="px-5 pb-4 space-y-3">
          <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {toTeam ? (
                <Shield size={12} className="text-[var(--accent)]" />
              ) : (
                <AlertTriangle size={12} className="text-[var(--ochre)]" />
              )}
              <span>
                {isEn
                  ? 'Settings & features that will change:'
                  : 'Değişecek ayarlar ve özellikler:'}
              </span>
            </div>
            <ul className="space-y-1.5 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
              {changes.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-[11.5px] text-[var(--text-muted)]">
            {isEn
              ? 'Are you sure you want to change this Vault mode?'
              : 'Bu Vault\'un çalışma modunu değiştirmek istediğine emin misin?'}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
          >
            {isEn ? 'Cancel' : 'Vazgeç'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            <Check size={13} />
            <span>
              {toTeam
                ? isEn
                  ? 'Yes, Switch to Team Vault'
                  : 'Evet, Ekip Vault\'una Geç'
                : isEn
                  ? 'Yes, Switch to Personal Vault'
                  : 'Evet, Kişisel Vault\'a Geç'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
