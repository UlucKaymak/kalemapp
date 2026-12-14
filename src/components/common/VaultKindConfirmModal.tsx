import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ResolvedLocale, VaultKind } from '@shared/types';
import {
  ArrowRight,
  EyeOff,
  FileCheck2,
  HardDrive,
  ShieldCheck,
  Unlock,
  UserCheck,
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

interface ChangeRow {
  icon: React.ReactNode;
  title: string;
  description: React.ReactNode;
}

const InlineCode: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="font-mono-code text-[11px] px-1 py-[1px] rounded bg-[var(--vsc-subtle)] text-[var(--text-primary)]">
    {children}
  </code>
);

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

  const rows: ChangeRow[] = toTeam
    ? isEn
      ? [
          {
            icon: <Users size={13} />,
            title: 'Team workspace',
            description: 'Enables Members, @Team Inbox, avatars, and role permissions.',
          },
          {
            icon: <UserCheck size={13} />,
            title: 'Initial Owner',
            description: 'Registers your profile as Owner if no active members exist.',
          },
          {
            icon: <FileCheck2 size={13} />,
            title: 'Notes stay untouched',
            description: (
              <>
                Stores team metadata inside <InlineCode>.kalem/</InlineCode> only.
              </>
            ),
          },
        ]
      : [
          {
            icon: <Users size={13} />,
            title: 'Ekip çalışma alanı (Teamspace)',
            description: 'Üyeler, @Ekip Gelen Kutusu, canlı imleçler ve rol bazlı yetkiler (RBAC) etkinleştirilir.',
          },
          {
            icon: <UserCheck size={13} />,
            title: 'İlk sahip ataması',
            description: 'Aktif üye bulunmuyorsa profiliniz otomatik olarak Sahip (Owner) atanır.',
          },
          {
            icon: <FileCheck2 size={13} />,
            title: 'Dosyalarınıza dokunulmaz',
            description: (
              <>
                Ekip üst verileri yalnızca <InlineCode>.kalem/</InlineCode> klasöründe tutulur; belgeleriniz yerel diskinizde kalır.
              </>
            ),
          },
        ]
    : isEn
      ? [
          {
            icon: <EyeOff size={13} />,
            title: 'Team UI hidden',
            description: 'Hides Members, @Team Inbox, avatars, and Team settings.',
          },
          {
            icon: <Unlock size={13} />,
            title: 'Full local editing',
            description: 'Disables role-based read-only locks across this Vault.',
          },
          {
            icon: <ShieldCheck size={13} />,
            title: 'Member data preserved',
            description: (
              <>
                <InlineCode>.kalem/members.json</InlineCode> stays safely on disk.
              </>
            ),
          },
        ]
      : [
          {
            icon: <EyeOff size={13} />,
            title: 'Ekip arayüzü gizlenir',
            description: 'Üyeler, @Ekip Gelen Kutusu, avatarlar ve Ekip ayarları gizlenir.',
          },
          {
            icon: <Unlock size={13} />,
            title: 'Tam yerel düzenleme',
            description: 'Rol bazlı salt-okunur kilitler devre dışı bırakılır.',
          },
          {
            icon: <ShieldCheck size={13} />,
            title: 'Üye verileri korunur',
            description: (
              <>
                <InlineCode>.kalem/members.json</InlineCode> diskte güvenle saklanır.
              </>
            ),
          },
        ];

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/60 backdrop-blur-[3px] p-4 select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-kind-modal-title"
        style={{ boxShadow: 'var(--shadow-lg)' }}
        className="w-full max-w-[400px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] p-5"
      >
        {/* Top bar: Mode transition tag + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[11px]">
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              {toTeam ? <HardDrive size={11} /> : <Users size={11} />}
              <span>
                {toTeam
                  ? isEn
                    ? 'Personal'
                    : 'Kişisel'
                  : isEn
                    ? 'Team'
                    : 'Ekip'}
              </span>
            </span>
            <ArrowRight size={11} className="text-[var(--text-muted)]" />
            <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
              {toTeam ? (
                <Users size={11} className="text-[var(--accent)]" />
              ) : (
                <HardDrive size={11} className="text-[var(--text-primary)]" />
              )}
              <span>
                {toTeam
                  ? isEn
                    ? 'Team'
                    : 'Ekip'
                  : isEn
                    ? 'Personal'
                    : 'Kişisel'}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label={isEn ? 'Close' : 'Kapat'}
            className="p-1 -mr-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Title & Vault context */}
        <div className="mt-4">
          <h3
            id="vault-kind-modal-title"
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug"
          >
            {toTeam
              ? isEn
                ? 'Switch to Team Vault'
                : 'Ekip Vault\'una Geç'
              : isEn
                ? 'Switch to Personal Vault'
                : 'Kişisel Vault\'a Geç'}
          </h3>
          <p className="mt-1 text-[12.5px] text-[var(--text-muted)] leading-relaxed">
            {toTeam ? (
              isEn ? (
                <>
                  <span className="text-[var(--text-secondary)] font-medium">{vaultName}</span> will
                  be set up for team collaboration.
                </>
              ) : (
                <>
                  <span className="text-[var(--text-secondary)] font-medium">{vaultName}</span> yerel
                  öncelikli ekip iş birliği (Teamspace) için yapılandırılacaktır.
                </>
              )
            ) : isEn ? (
              <>
                <span className="text-[var(--text-secondary)] font-medium">{vaultName}</span> will
                return to private local mode.
              </>
            ) : (
              <>
                <span className="text-[var(--text-secondary)] font-medium">{vaultName}</span> yerel
                kişisel moda dönecek.
              </>
            )}
          </p>
        </div>

        {/* Clean scannable change rows */}
        <ul className="mt-4 pt-4 border-t border-[var(--vsc-border)] space-y-3">
          {rows.map((row, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="mt-0.5 w-6 h-6 rounded-md bg-[var(--vsc-subtle)]/80 text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                {row.icon}
              </span>
              <div className="min-w-0 leading-snug">
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  {row.title}
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                  {row.description}
                </div>
              </div>
            </li>
          ))}
        </ul>

        {/* Actions */}
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
          >
            {isEn ? 'Cancel' : 'Vazgeç'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer"
          >
            {toTeam
              ? isEn
                ? 'Switch to Team'
                : 'Ekip Moduna Geç'
              : isEn
                ? 'Switch to Personal'
                : 'Kişisel Moda Geç'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
