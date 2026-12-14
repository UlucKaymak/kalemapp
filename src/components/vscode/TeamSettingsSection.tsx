import React, { useMemo, useState } from 'react';
import type {
  MemberProfile,
  ResolvedLocale,
  TeamConfig,
  VaultKind,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import { VaultKindConfirmModal } from '@/components/common/VaultKindConfirmModal';
import { getPermissionMeta } from '@/lib/memberUtils';
import {
  ArrowUpRight,
  Check,
  HardDrive,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';

interface TeamSettingsSectionProps {
  locale: ResolvedLocale;
  vaultName: string;
  vaultKind: VaultKind;
  teamConfig: TeamConfig;
  members: MemberProfile[];
  currentUserHandle: string;
  onSelectCurrentUser: (handle: string) => void;
  onSaveTeamConfig: (patch: Partial<TeamConfig>) => Promise<void> | void;
  onOpenMembers?: (highlightMemberId?: string) => void;
}

export const TeamSettingsSection: React.FC<TeamSettingsSectionProps> = ({
  locale,
  vaultName,
  vaultKind,
  teamConfig,
  members,
  currentUserHandle,
  onSelectCurrentUser,
  onSaveTeamConfig,
  onOpenMembers,
}) => {
  const isEn = locale === 'en';
  const { resolveAssetUrl } = useWorkspace();
  const [teamNameDraft, setTeamNameDraft] = useState(teamConfig.teamName || '');
  const [configSavedNotice, setConfigSavedNotice] = useState(false);
  const [pendingKind, setPendingKind] = useState<VaultKind | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status !== 'archived'),
    [members]
  );

  const activeMember = useMemo(
    () =>
      activeMembers.find(
        (m) => m.handle.toLowerCase() === currentUserHandle.toLowerCase()
      ) || null,
    [activeMembers, currentUserHandle]
  );

  const handleToggleVaultKind = (nextKind: VaultKind) => {
    if (nextKind === vaultKind) return;
    setPendingKind(nextKind);
  };

  const handleConfirmVaultKind = async () => {
    if (!pendingKind) return;
    const target = pendingKind;
    setPendingKind(null);
    await onSaveTeamConfig({ enabled: target === 'team' });
  };

  const handleSaveTeamName = async () => {
    await onSaveTeamConfig({ teamName: teamNameDraft.trim() });
    setConfigSavedNotice(true);
    window.setTimeout(() => setConfigSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-7">
      {/* 1. Workspace Mode: Personal vs Team Vault */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Users size={14} className="text-[var(--accent)]" />
            <span>{isEn ? 'Workspace Mode & Team Config' : 'Çalışma Alanı Modu ve Ekip Ayarları'}</span>
          </h2>
          <span
            className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium ${
              vaultKind === 'team'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
            }`}
          >
            {vaultKind === 'team'
              ? isEn
                ? 'Team Vault'
                : 'Ekip Vault'
              : isEn
                ? 'Personal Vault'
                : 'Kişisel Vault'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleToggleVaultKind('personal')}
            className={`text-left rounded-lg border p-3.5 transition cursor-pointer ${
              vaultKind === 'personal'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--vsc-border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <HardDrive size={14} className="text-[var(--accent)]" />
                {isEn ? 'Personal Vault' : 'Kişisel Vault'}
              </span>
              {vaultKind === 'personal' && (
                <span className="w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-relaxed">
              {isEn
                ? 'Solo local-first workspace. Team Members UI stays completely hidden.'
                : 'Bireysel yerel çalışma alanı. Üye yönetim alanları tamamen gizli kalır.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleToggleVaultKind('team')}
            className={`text-left rounded-lg border p-3.5 transition cursor-pointer ${
              vaultKind === 'team'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--vsc-border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Users size={14} className="text-[var(--accent)]" />
                {isEn ? 'Team Vault' : 'Ekip Vault'}
              </span>
              {vaultKind === 'team' && (
                <span className="w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-relaxed">
              {isEn
                ? 'Enables per-vault .kalem/members.json, permission roles, TitleBar avatars, Explorer Members section, and full Members tab.'
                : 'Vault\'a özel .kalem/members.json, yetki rolleri, üst bar avatarları, Gezgin Üyeler bölümü ve tam Üyeler sekmesini açar.'}
            </p>
          </button>
        </div>

        {/* Team Metadata Card */}
        {vaultKind === 'team' && (
          <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                  {isEn ? 'Team Name' : 'Ekip Adı'}
                </label>
                <input
                  type="text"
                  value={teamNameDraft}
                  placeholder={vaultName}
                  onChange={(e) => setTeamNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveTeamName();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveTeamName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition shrink-0"
              >
                {configSavedNotice ? (
                  <>
                    <Check size={12} className="text-[var(--sage)]" />
                    <span>{isEn ? 'Saved' : 'Kaydedildi'}</span>
                  </>
                ) : (
                  <span>{isEn ? 'Save' : 'Kaydet'}</span>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--vsc-border)]">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  {isEn
                    ? 'Auto-stamp Created by & Last edited by'
                    : 'Oluşturan ve Son Düzenleyen bilgisini otomatik yaz'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isEn
                    ? 'Records created_by and last_edited_by in YAML frontmatter using your local device identity.'
                    : 'Aktif cihaz kimliğini not oluşturma/kaydetmede YAML frontmatter (created_by / last_edited_by) içine işler.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={teamConfig.autoAuthorMetadata}
                onClick={() =>
                  onSaveTeamConfig({
                    autoAuthorMetadata: !teamConfig.autoAuthorMetadata,
                  })
                }
                className={`relative w-9 h-5 rounded-full transition cursor-pointer shrink-0 ${
                  teamConfig.autoAuthorMetadata
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${
                    teamConfig.autoAuthorMetadata
                      ? 'translate-x-4 bg-[var(--accent-fg)]'
                      : 'translate-x-0 bg-[var(--text-primary)]'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Local Identity & Members Shortcut (Only when Team Vault is active) */}
      {vaultKind === 'team' && (
        <>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <UserCheck size={14} className="text-[var(--accent)]" />
                <span>
                  {isEn
                    ? 'My Local Identity (This Device)'
                    : 'Bu Cihazdaki Kimliğim (Ben Kimim?)'}
                </span>
              </h2>
            </div>

            <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {activeMember ? (
                  <>
                    <MemberAvatar
                      member={activeMember}
                      resolveAssetUrl={resolveAssetUrl}
                      size="md"
                      ring
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {activeMember.name}
                        </span>
                        <span className="text-[11px] font-mono-code text-[var(--accent)]">
                          @{activeMember.handle}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {isEn
                          ? 'Stored only on this device for this Vault.'
                          : 'Yalnızca bu cihazda, bu Vault için saklanır.'}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[var(--text-muted)]">
                    {activeMembers.length === 0
                      ? isEn
                        ? 'Add your first member from the Members page.'
                        : 'İlk üyeyi Üyeler sayfasından ekle.'
                      : isEn
                        ? 'Select your profile on the right.'
                        : 'Sağdaki listeden bu cihazdaki profilini seç.'}
                  </div>
                )}
              </div>

              {activeMembers.length > 0 && (
                <select
                  value={currentUserHandle}
                  onChange={(e) => onSelectCurrentUser(e.target.value)}
                  className="px-2.5 py-1.5 rounded-md bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer min-w-[200px]"
                >
                  <option value="">
                    {isEn ? '— Not selected (Anonymous) —' : '— Seçilmedi (Anonim) —'}
                  </option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.handle}>
                      {m.name} (@{m.handle})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Members Summary & Launch Card */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {isEn
                  ? `Vault Members (${activeMembers.length})`
                  : `Vault Üyeleri (${activeMembers.length})`}
              </h2>
              {onOpenMembers && (
                <button
                  type="button"
                  onClick={() => onOpenMembers()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                >
                  <span>{isEn ? 'Open Members Page' : 'Üyeler Sayfasını Aç'}</span>
                  <ArrowUpRight size={13} />
                </button>
              )}
            </div>

            {activeMembers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeMembers.slice(0, 6).map((m) => {
                  const perm = getPermissionMeta(m.permission);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpenMembers?.(m.id)}
                      className="text-left rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 hover:border-[var(--vsc-border-strong)] px-3 py-2 flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <MemberAvatar
                        member={m}
                        resolveAssetUrl={resolveAssetUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {m.name}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                          @{m.handle}
                          {m.role ? ` · ${m.role}` : ''}
                        </div>
                      </div>
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                        style={{
                          backgroundColor: perm.badgeBg,
                          color: perm.badgeFg,
                        }}
                      >
                        {isEn ? perm.labelEn : perm.labelTr}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Architecture Note */}
      <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 p-3.5 flex items-start gap-2.5">
        <Sparkles size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
        <div className="space-y-1 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
          <div className="font-semibold text-[var(--text-primary)]">
            {isEn
              ? 'Clean Per-Vault Member Storage'
              : 'Vault Bazlı Temiz Üye Depolama'}
          </div>
          <p>
            {isEn
              ? 'Each Team Vault stores its roster in .kalem/members.json with stable IDs, permission roles, and archive history — keeping your Markdown tree clean and ready for Git Sync and Yjs.'
              : 'Her Ekip Vault\'u üyelerini sabit ID\'ler, yetki rolleri ve arşiv geçmişiyle kendi .kalem/members.json dosyasında tutar — Markdown klasörlerin temiz kalır ve Git Sync / Yjs ile doğrudan uyumludur.'}
          </p>
        </div>
      </div>

      <VaultKindConfirmModal
        open={pendingKind !== null}
        locale={locale}
        vaultName={vaultName}
        targetKind={pendingKind || 'personal'}
        onCancel={() => setPendingKind(null)}
        onConfirm={() => void handleConfirmVaultKind()}
      />
    </div>
  );
};
