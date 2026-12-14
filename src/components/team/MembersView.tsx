import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  CreateMemberPayload,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  MentionEntry,
  NoteFrontmatter,
  NoteSummary,
  TeamConfig,
  UpdateMemberPayload,
} from '@shared/types';
import {
  canManageTargetMember,
  type EffectiveVaultIdentity,
} from '@shared/permissions';
import {
  createDefaultMembersBaseConfig,
  frontmatterPatchToMemberUpdate,
  memberToVirtualNote,
} from '@shared/membersBase';
import {
  isValidUsername,
  sanitizeUsernameInput,
  slugifyHandle,
} from '@shared/frontmatter';
import { useI18n } from '@/lib/i18n';
import { useWorkspace } from '@/context/WorkspaceContext';
import { BaseView } from '@/components/database/BaseView';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import {
  getMemberColorStyle,
  getPermissionMeta,
  MEMBER_COLOR_OPTIONS,
  MEMBER_PERMISSION_ROLES,
} from '@/lib/memberUtils';
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  Copy,
  Eye,
  Fingerprint,
  ImagePlus,
  MousePointer2,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserCircle2,
  UserPlus,
  X,
} from 'lucide-react';

interface MembersViewProps {
  vaultName: string;
  teamConfig?: TeamConfig;
  membersBase?: BaseConfig;
  allBases: BaseConfig[];
  userProfile: LocalUserProfile | null;
  vaultIdentity: EffectiveVaultIdentity;
  rolePreview: MemberPermissionRole | null;
  onChangeRolePreview: (role: MemberPermissionRole | null) => void;
  members: MemberProfile[];
  mentions: Record<string, MentionEntry[]>;
  notes: NoteSummary[];
  currentUserHandle: string;
  highlightedMemberId?: string | null;
  onSelectCurrentUser: (handle: string) => void;
  onCreateMember: (payload: CreateMemberPayload) => Promise<MemberProfile | null>;
  onUpdateMember: (payload: UpdateMemberPayload) => Promise<MemberProfile | null>;
  onDeleteMember: (memberId: string) => Promise<boolean>;
  onSaveMembersBase: (config: BaseConfig) => Promise<void>;
  onRequestJoinTeam?: () => Promise<MemberProfile | null>;
  onOpenProfileSettings?: () => void;
  onOpenTeamSettings?: () => void;
  onOpenNote?: (noteId: string) => void;
}

interface MemberFormState {
  name: string;
  handle: string;
  handleTouched: boolean;
  permission: MemberPermissionRole;
  status: MemberStatus;
  email: string;
  color: string;
  avatar: string;
}

const EMPTY_FORM: MemberFormState = {
  name: '',
  handle: '',
  handleTouched: false,
  permission: 'editor',
  status: 'active',
  email: '',
  color: 'terracotta',
  avatar: '',
};

export const MembersView: React.FC<MembersViewProps> = ({
  teamConfig,
  membersBase,
  allBases,
  vaultIdentity,
  rolePreview,
  onChangeRolePreview,
  members,
  currentUserHandle,
  highlightedMemberId,
  onSelectCurrentUser,
  onCreateMember,
  onUpdateMember,
  onDeleteMember,
  onSaveMembersBase,
  onRequestJoinTeam,
  onOpenProfileSettings,
  onOpenTeamSettings,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { pickAssetFile, resolveAssetUrl } = useWorkspace();

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);

  const canManage = vaultIdentity.canManageMembers;
  const canManageOwners = vaultIdentity.canManageOwners;
  const canApprove = vaultIdentity.canApproveJoinRequests;

  const resolvedBase = useMemo<BaseConfig>(
    () =>
      membersBase ||
      createDefaultMembersBaseConfig(locale, teamConfig?.teamName),
    [membersBase, locale, teamConfig?.teamName]
  );

  const virtualNotes = useMemo(
    () => members.map((m) => memberToVirtualNote(m)),
    [members]
  );

  const pendingRequests = useMemo(
    () => members.filter((m) => m.status === 'pending'),
    [members]
  );

  const editingMember = useMemo(
    () => (editingMemberId ? members.find((m) => m.id === editingMemberId) || null : null),
    [editingMemberId, members]
  );

  const canEditModalTarget =
    modalMode === 'create'
      ? canManage
      : Boolean(
          editingMember &&
            canManage &&
            canManageTargetMember(vaultIdentity.effectivePermission, editingMember)
        );

  // Open member drawer automatically if navigated directly to a specific member
  useEffect(() => {
    if (!highlightedMemberId) return;
    const found = members.find((m) => m.id === highlightedMemberId);
    if (found) {
      openMemberModal(found);
    }
  }, [highlightedMemberId]);

  // Close modal on Escape
  useEffect(() => {
    if (!modalMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalMode]);

  const openCreateModal = (initialOverrides?: Partial<NoteFrontmatter>) => {
    if (!canManage) return;
    setActionError(null);
    setConfirmDelete(false);
    setEditingMemberId(null);
    const hasOwner = members.some(
      (m) => m.permission === 'owner' && m.status !== 'archived'
    );
    const overridePerm = String(initialOverrides?.permission || '') as MemberPermissionRole;
    const overrideStatus = String(initialOverrides?.status || '') as MemberStatus;
    const overrideColor = String(initialOverrides?.color || '');
    setForm({
      ...EMPTY_FORM,
      permission:
        overridePerm &&
        ['owner', 'admin', 'editor', 'viewer'].includes(overridePerm) &&
        (overridePerm !== 'owner' || canManageOwners)
          ? overridePerm
          : hasOwner
            ? 'editor'
            : 'owner',
      status:
        overrideStatus &&
        ['active', 'invited', 'pending', 'archived'].includes(overrideStatus)
          ? overrideStatus
          : 'active',
      color:
        overrideColor ||
        MEMBER_COLOR_OPTIONS[members.length % MEMBER_COLOR_OPTIONS.length].id,
    });
    setModalMode('create');
  };

  const openMemberModal = (m: MemberProfile) => {
    setActionError(null);
    setConfirmDelete(false);
    setCopiedUserId(false);
    setEditingMemberId(m.id);
    setForm({
      name: m.name,
      handle: m.handle,
      handleTouched: true,
      permission: m.permission,
      status: m.status,
      email: m.email || '',
      color: m.color || 'terracotta',
      avatar: m.avatar || '',
    });
    setModalMode('edit');
  };

  const closeModal = () => {
    setModalMode(null);
    setEditingMemberId(null);
    setConfirmDelete(false);
    setForm(EMPTY_FORM);
  };

  // BaseView cell / Kanban drag-and-drop -> .kalem/members.json
  const handleBaseUpdateMember = async (
    memberId: string,
    patch: Partial<NoteFrontmatter>
  ) => {
    setActionError(null);
    if (!canManage) return;
    const target = members.find((m) => m.id === memberId);
    if (!target) return;
    if (!canManageTargetMember(vaultIdentity.effectivePermission, target)) {
      setActionError(
        isEn
          ? 'Only an Owner can modify an Owner.'
          : 'Bir Sahip (Owner) yalnızca başka bir Sahip tarafından düzenlenebilir.'
      );
      return;
    }
    const updatePayload = frontmatterPatchToMemberUpdate(target, patch);
    if (updatePayload.permission === 'owner' && !canManageOwners) {
      setActionError(
        isEn
          ? 'Only an Owner can assign the Owner role.'
          : 'Sahip (Owner) rolü yalnızca bir Sahip tarafından atanabilir.'
      );
      return;
    }
    try {
      const updated = await onUpdateMember(updatePayload);
      if (
        updated &&
        currentUserHandle.toLowerCase() === target.handle.toLowerCase() &&
        updated.handle !== target.handle
      ) {
        onSelectCurrentUser(updated.handle);
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not update member.'
            : 'Üye güncellenemedi.'
      );
    }
  };

  // BaseView "+ Yeni" (e.g. from Kanban column or Table) -> opens Add Member Modal prefilled with column group!
  const handleBaseCreateRecord = async (
    _folder: string,
    _title: string,
    frontmatter: NoteFrontmatter
  ) => {
    openCreateModal(frontmatter);
  };

  const handleBaseUpdateConfig = async (nextConfig: BaseConfig) => {
    if (!canManage) return;
    await onSaveMembersBase(nextConfig);
  };

  const handlePickAvatar = async () => {
    if (!canEditModalTarget) return;
    const picked = await pickAssetFile({ kind: 'image' });
    if (picked?.relativePath) {
      setForm((prev) => ({ ...prev, avatar: picked.relativePath }));
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditModalTarget) return;
    const cleanName = form.name.trim();
    const cleanHandle = sanitizeUsernameInput(form.handle);
    if (!cleanName) {
      setActionError(isEn ? 'Display name is required.' : 'Ad Soyad zorunludur.');
      return;
    }
    if (!isValidUsername(cleanHandle)) {
      setActionError(
        isEn
          ? 'Username must use English letters/numbers with no spaces.'
          : 'Kullanıcı adı boşluksuz İngilizce karakterlerden oluşmalıdır.'
      );
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      if (modalMode === 'edit' && editingMemberId) {
        const prevMember = members.find((x) => x.id === editingMemberId);
        const updated = await onUpdateMember({
          id: editingMemberId,
          name: cleanName,
          handle: cleanHandle || slugifyHandle(cleanName),
          permission: form.permission,
          status: form.status,
          email: form.email.trim(),
          color: form.color,
          avatar: form.avatar.trim(),
        });
        if (
          updated &&
          prevMember &&
          currentUserHandle.toLowerCase() === prevMember.handle.toLowerCase()
        ) {
          onSelectCurrentUser(updated.handle);
        }
      } else {
        const created = await onCreateMember({
          name: cleanName,
          handle: cleanHandle || slugifyHandle(cleanName),
          permission: form.permission,
          status: form.status,
          email: form.email.trim() || undefined,
          color: form.color,
          avatar: form.avatar.trim() || undefined,
        });
        if (created && !currentUserHandle && created.status !== 'archived') {
          onSelectCurrentUser(created.handle);
        }
      }
      closeModal();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Operation failed.'
            : 'İşlem tamamlanamadı.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleArchiveModal = async () => {
    if (!editingMember || !canEditModalTarget) return;
    setActionError(null);
    const nextStatus: MemberStatus =
      editingMember.status === 'archived' ? 'active' : 'archived';
    try {
      await onUpdateMember({ id: editingMember.id, status: nextStatus });
      closeModal();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not update member status.'
            : 'Üye durumu güncellenemedi.'
      );
    }
  };

  const handleDeleteModal = async () => {
    if (!editingMember || !canEditModalTarget) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await onDeleteMember(editingMember.id);
      closeModal();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not delete member.'
            : 'Üye silinemedi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeColorStyle = getMemberColorStyle(form.color);
  const isCustomHex = /^#[0-9a-f]{6}$/i.test(form.color);

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* Compact Team Utility Strip */}
      <div className="shrink-0 px-6 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
          <span
            className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
            style={{
              backgroundColor: getPermissionMeta(vaultIdentity.effectivePermission)
                .badgeBg,
              color: getPermissionMeta(vaultIdentity.effectivePermission).badgeFg,
            }}
          >
            {isEn
              ? getPermissionMeta(vaultIdentity.effectivePermission).labelEn
              : getPermissionMeta(vaultIdentity.effectivePermission).labelTr}
          </span>
          <span className="font-mono-code text-[10.5px] opacity-80">
            .kalem/members.base
          </span>
          {!canManage && (
            <span className="text-[11px] opacity-80">
              · {isEn ? 'Read-only directory' : 'Salt okunur üye listesi'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {vaultIdentity.mode === 'guest' && onRequestJoinTeam && (
            <button
              type="button"
              onClick={() => void onRequestJoinTeam()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium cursor-pointer transition"
            >
              <UserPlus size={12} />
              <span>{isEn ? 'Request to Join' : 'Katılım İsteği Gönder'}</span>
            </button>
          )}

          {vaultIdentity.canPreviewRoles && (
            <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px]">
              <Eye size={11.5} className="text-[var(--accent)] shrink-0" />
              <span className="text-[var(--text-muted)]">
                {isEn ? 'Preview:' : 'Rol Önizle:'}
              </span>
              <select
                value={rolePreview || ''}
                onChange={(e) =>
                  onChangeRolePreview(
                    e.target.value
                      ? (e.target.value as MemberPermissionRole)
                      : null
                  )
                }
                className="bg-transparent text-[var(--text-primary)] font-medium outline-none cursor-pointer"
              >
                <option value="">
                  {isEn ? 'My Role' : 'Gerçek Rolüm'}
                </option>
                {MEMBER_PERMISSION_ROLES.map((r) => (
                  <option
                    key={r.id}
                    value={r.id}
                    style={{
                      backgroundColor: 'var(--vsc-elevated)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isEn ? r.labelEn : r.labelTr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {onOpenProfileSettings && (
            <button
              type="button"
              onClick={onOpenProfileSettings}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <UserCircle2 size={12} />
              <span>{isEn ? 'My Profile' : 'Profilim'}</span>
            </button>
          )}

          {vaultIdentity.canEditTeamSettings && onOpenTeamSettings && (
            <button
              type="button"
              onClick={onOpenTeamSettings}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <Settings size={12} />
              <span>{isEn ? 'Team Settings' : 'Ekip Ayarları'}</span>
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium cursor-pointer transition"
            >
              <Plus size={12} />
              <span>{isEn ? 'Add Member' : 'Üye Ekle'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Pending Join Requests Banner (Owners & Admins) */}
      {canApprove && pendingRequests.length > 0 && (
        <div className="shrink-0 px-6 py-2.5 border-b border-[var(--vsc-border)] bg-[var(--accent-soft)]/35 space-y-2">
          <div className="text-[11.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <Clock size={12.5} className="text-[var(--accent)]" />
            <span>
              {isEn
                ? `Pending Join Requests (${pendingRequests.length})`
                : `Onay Bekleyen Katılım İstekleri (${pendingRequests.length})`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] px-3 py-1.5 flex items-center gap-2.5"
              >
                <MemberAvatar
                  member={req}
                  resolveAssetUrl={resolveAssetUrl}
                  size="xs"
                />
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {req.name}
                </span>
                <span className="text-[11px] font-mono-code text-[var(--text-muted)]">
                  @{req.handle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateMember({
                      id: req.id,
                      status: 'active',
                      permission: 'editor',
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[10.5px] font-medium cursor-pointer"
                >
                  {isEn ? 'Approve Editor' : 'Düzenleyici Onayla'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateMember({
                      id: req.id,
                      status: 'active',
                      permission: 'viewer',
                    })
                  }
                  className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[10.5px] text-[var(--text-primary)] cursor-pointer"
                >
                  {isEn ? 'Viewer' : 'İzleyici'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteMember(req.id)}
                  className="px-1.5 py-0.5 rounded text-[10.5px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
                >
                  {isEn ? 'Decline' : 'Reddet'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action / RBAC Error Banner */}
      {actionError && (
        <div className="shrink-0 px-6 py-2 border-b border-[var(--crimson)]/40 bg-[var(--crimson-soft)] text-xs text-[var(--crimson)] flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="p-0.5 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Native Vault-Specific Members Base (Table, Kanban by Role/Status, Gallery, List, Custom Columns!) */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <BaseView
          base={resolvedBase}
          allBases={[resolvedBase, ...allBases]}
          allNotes={virtualNotes}
          readOnlyOverride={!canManage}
          onQuickAddOverride={() => openCreateModal()}
          onOpenNote={(memberId) => {
            const found = members.find((m) => m.id === memberId);
            if (found) openMemberModal(found);
          }}
          onUpdateNoteFrontmatter={handleBaseUpdateMember}
          onCreateRecord={handleBaseCreateRecord}
          onUpdateBaseConfig={handleBaseUpdateConfig}
        />
      </div>

      {/* Member Create / Edit Modal */}
      {modalMode &&
        createPortal(
          <div
            className="fixed inset-0 z-[210] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <form
              onSubmit={handleSubmitModal}
              style={{ boxShadow: 'var(--shadow-lg)' }}
              className="w-full max-w-[520px] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2">
                <div className="text-sm font-semibold flex items-center gap-2">
                  {modalMode === 'create' ? (
                    <UserPlus size={15} className="text-[var(--accent)]" />
                  ) : (
                    <Pencil size={14} className="text-[var(--accent)]" />
                  )}
                  <span>
                    {modalMode === 'create'
                      ? isEn
                        ? 'Add Member'
                        : 'Üye Ekle'
                      : canEditModalTarget
                        ? isEn
                          ? 'Edit Member'
                          : 'Üyeyi Düzenle'
                        : isEn
                          ? 'Member Details'
                          : 'Üye Bilgileri'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {editingMember?.userId && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(editingMember.userId!);
                          setCopiedUserId(true);
                          window.setTimeout(() => setCopiedUserId(false), 1500);
                        } catch {
                          // ignore
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] font-mono-code text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Fingerprint size={10.5} />
                      <span>{editingMember.userId}</span>
                      {copiedUserId ? (
                        <Check size={10} className="text-[var(--sage)]" />
                      ) : (
                        <Copy size={10} />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeModal}
                    className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Avatar + Cursor Color + Live Display Name Cursor Preview */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--vsc-border)]">
                  <div className="flex items-center gap-3">
                    <MemberAvatar
                      member={{
                        name: form.name || '?',
                        color: form.color,
                        avatar: form.avatar || undefined,
                        status: form.status,
                      }}
                      resolveAssetUrl={resolveAssetUrl}
                      size="lg"
                    />
                    {canEditModalTarget && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handlePickAvatar}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-xs cursor-pointer transition"
                        >
                          <ImagePlus size={12} />
                          <span>{isEn ? 'Avatar' : 'Avatar'}</span>
                        </button>
                        {form.avatar && (
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, avatar: '' }))}
                            className="px-2 py-1 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
                          >
                            {isEn ? 'Remove' : 'Kaldır'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Live Display Name Cursor Preview */}
                  <span className="inline-flex items-center gap-1 select-none">
                    <MousePointer2
                      size={12}
                      style={{
                        color: activeColorStyle.dot,
                        fill: activeColorStyle.dot,
                      }}
                      className="-rotate-12"
                    />
                    <span
                      className="px-2 py-0.5 rounded-full text-[10.5px] font-medium text-white leading-none max-w-[140px] truncate"
                      style={{ backgroundColor: activeColorStyle.dot }}
                    >
                      {form.name.trim() || 'User'}
                    </span>
                  </span>
                </div>

                {/* Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Display Name *' : 'Ad Soyad *'}
                    </label>
                    <input
                      autoFocus
                      type="text"
                      disabled={!canEditModalTarget}
                      value={form.name}
                      placeholder={isEn ? 'e.g. Alex Rivera' : 'örn. Uluç Kaymak'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          name: val,
                          handle: prev.handleTouched
                            ? prev.handle
                            : sanitizeUsernameInput(val),
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none disabled:opacity-65"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn
                        ? 'Username (English letters, no spaces)'
                        : 'Kullanıcı Adı (İngilizce, boşluksuz)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] select-none">
                        @
                      </span>
                      <input
                        type="text"
                        disabled={!canEditModalTarget}
                        value={form.handle}
                        placeholder="uluckaymak"
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            handle: sanitizeUsernameInput(e.target.value),
                            handleTouched: true,
                          }))
                        }
                        className="w-full pl-6 pr-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none disabled:opacity-65"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Permission' : 'Yetki'}
                    </label>
                    <select
                      disabled={!canEditModalTarget}
                      value={form.permission}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          permission: e.target.value as MemberPermissionRole,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer disabled:opacity-65"
                    >
                      {MEMBER_PERMISSION_ROLES.filter(
                        (r) =>
                          r.id !== 'owner' ||
                          canManageOwners ||
                          form.permission === 'owner'
                      ).map((r) => (
                        <option key={r.id} value={r.id}>
                          {isEn ? r.labelEn : r.labelTr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Status' : 'Durum'}
                    </label>
                    <select
                      disabled={!canEditModalTarget}
                      value={form.status}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          status: e.target.value as MemberStatus,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer disabled:opacity-65"
                    >
                      <option value="active">{isEn ? 'Active' : 'Aktif'}</option>
                      <option value="invited">{isEn ? 'Invited' : 'Davetli'}</option>
                      {modalMode === 'edit' && (
                        <>
                          <option value="pending">
                            {isEn ? 'Pending' : 'Onay Bekliyor'}
                          </option>
                          <option value="archived">
                            {isEn ? 'Archived' : 'Arşivli'}
                          </option>
                        </>
                      )}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Email' : 'E-posta'}
                    </label>
                    <input
                      type="email"
                      disabled={!canEditModalTarget}
                      value={form.email}
                      placeholder="name@team.com"
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, email: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none disabled:opacity-65"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Cursor Color' : 'İmleç Rengi'}
                    </label>
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] min-h-[30px]">
                      {MEMBER_COLOR_OPTIONS.map((c) => {
                        const active = form.color === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={!canEditModalTarget}
                            title={isEn ? c.labelEn : c.labelTr}
                            onClick={() => setForm((prev) => ({ ...prev, color: c.id }))}
                            className={`w-4 h-4 rounded-full flex items-center justify-center transition cursor-pointer disabled:cursor-default ${
                              active
                                ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.dot }}
                          >
                            {active && (
                              <Check size={9} className="text-white" strokeWidth={3} />
                            )}
                          </button>
                        );
                      })}
                      {canEditModalTarget && (
                        <label
                          className={`relative w-4 h-4 rounded-full overflow-hidden border border-[var(--vsc-border-strong)] cursor-pointer ${
                            isCustomHex
                              ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]'
                              : ''
                          }`}
                          style={{
                            background: isCustomHex
                              ? form.color
                              : 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                          }}
                        >
                          <input
                            type="color"
                            value={isCustomHex ? form.color : activeColorStyle.dot}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                color: e.target.value.toLowerCase(),
                              }))
                            }
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {modalMode === 'edit' && editingMember && canEditModalTarget && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchiveModal()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                      >
                        {editingMember.status === 'archived' ? (
                          <>
                            <ArchiveRestore size={12} />
                            <span>{isEn ? 'Restore' : 'Geri Yükle'}</span>
                          </>
                        ) : (
                          <>
                            <Archive size={12} />
                            <span>{isEn ? 'Archive' : 'Arşivle'}</span>
                          </>
                        )}
                      </button>
                      {confirmDelete ? (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleDeleteModal()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[var(--crimson)] text-white text-xs font-medium cursor-pointer"
                        >
                          <Trash2 size={12} />
                          <span>{isEn ? 'Confirm Delete' : 'Silmeyi Onayla'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                        >
                          <Trash2 size={12} />
                          <span>{isEn ? 'Delete' : 'Sil'}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                  >
                    {canEditModalTarget
                      ? isEn
                        ? 'Cancel'
                        : 'İptal'
                      : isEn
                        ? 'Close'
                        : 'Kapat'}
                  </button>
                  {canEditModalTarget && (
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        !form.name.trim() ||
                        !isValidUsername(form.handle)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                    >
                      <Check size={13} />
                      <span>
                        {modalMode === 'create'
                          ? isEn
                            ? 'Add Member'
                            : 'Üyeyi Ekle'
                          : isEn
                            ? 'Save'
                            : 'Kaydet'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
