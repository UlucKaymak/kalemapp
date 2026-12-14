import React, { useMemo, useState } from 'react';
import type {
  MemberPermissionRole,
  MemberProfile,
  ResolvedLocale,
  ServerlessTeamspaceSummary,
  TeamConfig,
  TeamspaceSyncStatus,
  VaultKind,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import { getPermissionMeta, MEMBER_PERMISSION_ROLES } from '@/lib/memberUtils';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Cloud,
  Copy,
  Eye,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Sparkles,
  Trash2,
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
  rolePreview?: MemberPermissionRole | null;
  onChangeRolePreview?: (role: MemberPermissionRole | null) => void;
  onSelectCurrentUser: (handle: string) => void;
  onSaveTeamConfig: (patch: Partial<TeamConfig>) => Promise<void> | void;
  onPublishTeamspace?: () => Promise<{
    ok: boolean;
    space?: ServerlessTeamspaceSummary;
    teamConfig?: TeamConfig;
    error?: string;
  }>;
  onSyncTeamspaceNow?: () => Promise<TeamspaceSyncStatus>;
  onLeaveTeamspace?: () => Promise<{ ok: boolean; error?: string }>;
  onDeleteTeamspace?: (options?: {
    deleteLocalFolder?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenMembers?: (highlightMemberId?: string) => void;
  onOpenInviteMembers?: () => void;
}

export const TeamSettingsSection: React.FC<TeamSettingsSectionProps> = ({
  locale,
  vaultName,
  vaultKind,
  teamConfig,
  members,
  currentUserHandle,
  rolePreview = null,
  onChangeRolePreview,
  onSelectCurrentUser,
  onSaveTeamConfig,
  onPublishTeamspace,
  onSyncTeamspaceNow,
  onLeaveTeamspace,
  onDeleteTeamspace,
  onOpenMembers,
  onOpenInviteMembers,
}) => {
  const isEn = locale === 'en';
  const { resolveAssetUrl, vaultIdentity } = useWorkspace();
  const [teamNameDraft, setTeamNameDraft] = useState(teamConfig.teamName || '');
  const [configSavedNotice, setConfigSavedNotice] = useState(false);
  const [copiedSpaceId, setCopiedSpaceId] = useState(false);
  const [syncingSpace, setSyncingSpace] = useState(false);
  const [publishingSpace, setPublishingSpace] = useState(false);
  const [spaceActionError, setSpaceActionError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteLocalToo, setDeleteLocalToo] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const isOwner =
    vaultIdentity?.actualPermission === 'owner' ||
    activeMember?.permission === 'owner';
  const canManageMembers = Boolean(vaultIdentity?.canManageMembers);
  const effectivePermMeta = vaultIdentity
    ? getPermissionMeta(vaultIdentity.effectivePermission)
    : null;

  const handleSaveTeamName = async () => {
    await onSaveTeamConfig({ teamName: teamNameDraft.trim() });
    setConfigSavedNotice(true);
    window.setTimeout(() => setConfigSavedNotice(false), 1800);
  };

  const handleCopySpaceId = async () => {
    if (!teamConfig.spaceId) return;
    try {
      await navigator.clipboard.writeText(teamConfig.spaceId);
      setCopiedSpaceId(true);
      window.setTimeout(() => setCopiedSpaceId(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleSyncNow = async () => {
    if (!onSyncTeamspaceNow) return;
    setSyncingSpace(true);
    setSpaceActionError(null);
    try {
      const status = await onSyncTeamspaceNow();
      if (status.error) {
        setSpaceActionError(status.error);
      }
    } finally {
      setSyncingSpace(false);
    }
  };

  const handlePublishSpace = async () => {
    if (!onPublishTeamspace) return;
    setPublishingSpace(true);
    setSpaceActionError(null);
    try {
      const res = await onPublishTeamspace();
      if (!res.ok) {
        setSpaceActionError(
          res.error ||
            (isEn ? 'Could not create Teamspace ID.' : 'Teamspace ID oluşturulamadı.')
        );
      }
    } finally {
      setPublishingSpace(false);
    }
  };

  if (vaultKind !== 'team') return null;

  return (
    <div className="space-y-6">
      {/* 1. Team Config */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Users size={14} className="text-[var(--accent)]" />
            <span>{isEn ? 'Team & Identity' : 'Ekip & Kimlik'}</span>
          </h2>
          {effectivePermMeta && (
            <span
              className="px-2 py-0.5 rounded text-[10.5px] font-semibold"
              style={{
                backgroundColor: effectivePermMeta.badgeBg,
                color: effectivePermMeta.badgeFg,
              }}
            >
              {isEn ? effectivePermMeta.labelEn : effectivePermMeta.labelTr}
            </span>
          )}
        </div>

        {/* Team Metadata Card */}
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

            {/* Serverless Teamspace ID & Sync */}
            {(teamConfig.spaceId || (canManageMembers && onPublishTeamspace)) && (
              <div className="pt-2.5 border-t border-[var(--vsc-border)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      {isEn ? 'Serverless Teamspace & Sync' : 'Teamspace ID & Senkronizasyon'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {teamConfig.spaceId
                        ? isEn
                          ? 'Share this ID or invite code so teammates can join and sync this Teamspace.'
                          : 'Ekip arkadaşlarının bu Teamspace’e katılıp senkronize olması için bu ID’yi paylaşabilirsin.'
                        : isEn
                          ? 'Publish this Team Vault to get a shareable Teamspace ID and cloud sync.'
                          : 'Paylaşılabilir Teamspace ID ve senkronizasyon için bu Ekip Vault’unu yayınla.'}
                    </div>
                  </div>

                  {teamConfig.spaceId ? (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopySpaceId()}
                        title={isEn ? 'Copy Teamspace ID' : 'Teamspace ID kopyala'}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] font-mono-code text-[11px] text-[var(--accent)] cursor-pointer transition max-w-[300px]"
                      >
                        <Cloud size={11.5} className="shrink-0" />
                        <span className="truncate">{teamConfig.spaceId}</span>
                        {copiedSpaceId ? (
                          <Check size={11} className="text-[var(--sage)] shrink-0" />
                        ) : (
                          <Copy size={11} className="opacity-70 shrink-0" />
                        )}
                      </button>
                      {onSyncTeamspaceNow && (
                        <button
                          type="button"
                          disabled={syncingSpace}
                          onClick={() => void handleSyncNow()}
                          title={isEn ? 'Sync Teamspace now' : 'Şimdi senkronize et'}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition disabled:opacity-60"
                        >
                          <RefreshCw size={11} className={syncingSpace ? 'animate-spin' : ''} />
                          <span>
                            {typeof teamConfig.lastSyncedRev === 'number'
                              ? `rev #${teamConfig.lastSyncedRev}`
                              : isEn
                                ? 'Sync Now'
                                : 'Şimdi Senkronize Et'}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={publishingSpace}
                      onClick={() => void handlePublishSpace()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--accent)]/45 bg-[var(--accent-soft)]/60 hover:bg-[var(--accent-soft)] text-xs font-medium text-[var(--accent)] cursor-pointer transition shrink-0 disabled:opacity-60"
                    >
                      {publishingSpace ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Cloud size={12} />
                      )}
                      <span>
                        {isEn
                          ? 'Create Serverless Teamspace ID'
                          : 'Teamspace ID Oluştur (Serverless)'}
                      </span>
                    </button>
                  )}
                </div>
                {spaceActionError && (
                  <div className="text-[11px] text-[var(--crimson)]">
                    {spaceActionError}
                  </div>
                )}
              </div>
            )}

            {/* Role Preview (Owners & Admins) */}
            {vaultIdentity?.canPreviewRoles && onChangeRolePreview && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--vsc-border)]">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                    <Eye size={12.5} className="text-[var(--accent)]" />
                    <span>{isEn ? 'Role Preview' : 'Rol Önizleme'}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Temporarily preview this Teamspace with another permission role to test access.'
                      : 'Yetki sınırlarını test etmek için bu Teamspace’i geçici olarak başka bir rolle önizle.'}
                  </div>
                </div>
                <select
                  value={rolePreview || ''}
                  onChange={(e) =>
                    onChangeRolePreview(
                      e.target.value
                        ? (e.target.value as MemberPermissionRole)
                        : null
                    )
                  }
                  className="px-2.5 py-1.5 rounded-md bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
                >
                  <option value="">
                    {isEn ? 'My Role (Actual)' : 'Gerçek Rolüm'}
                  </option>
                  {MEMBER_PERMISSION_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {isEn ? r.labelEn : r.labelTr}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
                className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  teamConfig.autoAuthorMetadata
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--vsc-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    teamConfig.autoAuthorMetadata ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {teamConfig.spaceId && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--vsc-border)]">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    {isEn ? 'Teamspace Join Policy' : 'Teamspace Katılım Politikası'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Controls who can join using your Teamspace ID.'
                      : 'Teamspace ID ile kimlerin katılabileceğini belirler.'}
                  </div>
                </div>
                <select
                  value={teamConfig.joinPolicy || 'request_approval'}
                  onChange={(e) =>
                    void onSaveTeamConfig({
                      joinPolicy: e.target.value as
                        | 'invite_only'
                        | 'request_approval'
                        | 'open',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-md bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
                >
                  <option value="invite_only">
                    {isEn ? 'Invite Code Only' : 'Yalnızca Davet Kodu'}
                  </option>
                  <option value="request_approval">
                    {isEn ? 'Request Approval' : 'Yönetici Onaylı Katılım'}
                  </option>
                  <option value="open">
                    {isEn ? 'Open (Anyone with ID)' : 'Açık (ID bilen katılır)'}
                  </option>
                </select>
              </div>
            )}

            {teamConfig.spaceId && onLeaveTeamspace && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--vsc-border)]">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    {isEn ? 'Leave Connected Teamspace' : 'Bağlı Teamspace’den Ayrıl'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate font-mono-code">
                    {teamConfig.spaceId}
                  </div>
                  {leaveError && (
                    <div className="text-[11px] text-[var(--crimson)] mt-0.5">
                      {leaveError}
                    </div>
                  )}
                </div>
                {confirmLeave ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={() => {
                        setConfirmLeave(false);
                        setLeaveError(null);
                      }}
                      className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                    >
                      {isEn ? 'Cancel' : 'İptal'}
                    </button>
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={async () => {
                        setLeaving(true);
                        setLeaveError(null);
                        try {
                          const res = await onLeaveTeamspace();
                          if (!res.ok) {
                            setLeaveError(
                              res.error ||
                                (isEn
                                  ? 'Could not leave Teamspace.'
                                  : 'Teamspace’den ayrılınamadı.')
                            );
                          } else {
                            setConfirmLeave(false);
                          }
                        } finally {
                          setLeaving(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--crimson)] text-white text-xs font-medium cursor-pointer transition disabled:opacity-55"
                    >
                      <LogOut size={11.5} />
                      <span>{isEn ? 'Confirm Leave' : 'Ayrılmayı Onayla'}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--crimson)]/45 hover:bg-[var(--crimson-soft)] text-xs font-medium text-[var(--crimson)] cursor-pointer transition shrink-0"
                  >
                    <LogOut size={12} />
                    <span>{isEn ? 'Leave Teamspace' : 'Teamspace’den Ayrıl'}</span>
                  </button>
                )}
              </div>
            )}

            {teamConfig.spaceId && onDeleteTeamspace && isOwner && (
              <div className="pt-3 border-t border-[var(--vsc-border)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--crimson)] flex items-center gap-1.5">
                      <AlertTriangle size={12.5} />
                      <span>
                        {isEn
                          ? 'Permanently Delete Teamspace from Server'
                          : 'Teamspace’i Sunucudan Kalıcı Sil'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isEn
                        ? 'Wipes all synced notes, invites, and members from the homeserver for everyone. Teammates retain their local offline copies on disk.'
                        : 'Tüm senkronize notları, davetleri ve üyeleri Homeserver üzerinden herkes için siler. Ekip üyelerinin yerel kopyaları kendi disklerinde korunur.'}
                    </div>
                    {deleteError && (
                      <div className="text-[11px] text-[var(--crimson)] mt-1">
                        {deleteError}
                      </div>
                    )}
                  </div>

                  {!confirmDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(true);
                        setDeleteLocalToo(false);
                        setDeleteError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--crimson)]/60 bg-[var(--crimson-soft)]/50 hover:bg-[var(--crimson)] hover:text-white text-xs font-medium text-[var(--crimson)] cursor-pointer transition shrink-0"
                    >
                      <Trash2 size={12} />
                      <span>{isEn ? 'Delete Teamspace' : 'Teamspace’i Sil'}</span>
                    </button>
                  )}
                </div>

                {confirmDelete && (
                  <div className="rounded-lg border border-[var(--crimson)]/50 bg-[var(--crimson-soft)]/30 p-3 space-y-2.5">
                    <label className="flex items-start gap-2 text-[11.5px] text-[var(--text-primary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={deleteLocalToo}
                        onChange={(e) => setDeleteLocalToo(e.target.checked)}
                        className="mt-0.5 accent-[var(--crimson)] cursor-pointer"
                      />
                      <span>
                        {isEn
                          ? 'Also move this device’s local vault folder to Trash (recoverable from OS Trash)'
                          : 'Bu cihazdaki yerel Vault klasörünü de Çöp Kutusuna taşı (sistem Çöp Kutusundan geri alınabilir)'}
                      </span>
                    </label>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => {
                          setConfirmDelete(false);
                          setDeleteLocalToo(false);
                          setDeleteError(null);
                        }}
                        className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                      >
                        {isEn ? 'Cancel' : 'İptal'}
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={async () => {
                          setDeleting(true);
                          setDeleteError(null);
                          try {
                            const res = await onDeleteTeamspace({
                              deleteLocalFolder: deleteLocalToo,
                            });
                            if (!res.ok) {
                              setDeleteError(
                                res.error ||
                                  (isEn
                                    ? 'Could not delete Teamspace.'
                                    : 'Teamspace silinemedi.')
                              );
                            } else {
                              setConfirmDelete(false);
                              setDeleteLocalToo(false);
                            }
                          } finally {
                            setDeleting(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--crimson)] hover:opacity-90 text-white text-xs font-medium cursor-pointer transition disabled:opacity-55"
                      >
                        <Trash2 size={12} />
                        <span>
                          {deleting
                            ? isEn
                              ? 'Deleting…'
                              : 'Siliniyor…'
                            : deleteLocalToo
                              ? isEn
                                ? 'Delete from Server & Trash Local'
                                : 'Sunucudan Sil ve Yereli Çöpe At'
                              : isEn
                                ? 'Confirm Permanent Delete'
                                : 'Sunucudan Kalıcı Sil'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
      </div>

      {/* 2. Local Identity & Members Shortcut */}
      <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <UserCheck size={14} className="text-[var(--accent)]" />
                <span>
                  {isEn
                    ? 'Device Identity & Active Member'
                    : 'Cihaz Kimliği & Aktif Üye'}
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
                        : 'İlk üyeyi Üyeler sayfasından ekleyin.'
                      : isEn
                        ? 'Select your profile on the right.'
                        : 'Sağdaki listeden bu cihazdaki profilinizi seçin.'}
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
              <div className="flex items-center gap-2">
                {canManageMembers && onOpenInviteMembers && (
                  <button
                    type="button"
                    onClick={onOpenInviteMembers}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
                  >
                    <Link2 size={12} className="text-[var(--accent)]" />
                    <span>{isEn ? 'Invite by ID' : 'ID ile Davet Et'}</span>
                  </button>
                )}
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
              ? 'Each Teamspace stores its member directory in .kalem/members.json with stable IDs, RBAC roles, and archive history — keeping your Markdown tree clean and compatible with local Git workflows and Yjs CRDT sync.'
              : 'Her Teamspace üye dizinini sabit kimlikler, RBAC yetki rolleri ve arşiv geçmişiyle kendi .kalem/members.json dosyasında tutar — Markdown klasörleriniz temiz kalır ve yerel Git iş akışları ile Yjs CRDT senkronizasyonuyla tam uyumludur.'}
          </p>
        </div>
      </div>
    </div>
  );
};
