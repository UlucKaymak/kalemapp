import React, { useMemo, useState } from 'react';
import type {
  CreateMemberPayload,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  MentionEntry,
  NoteSummary,
  TeamConfig,
  UpdateMemberPayload,
} from '@shared/types';
import {
  canManageTargetMember,
  type EffectiveVaultIdentity,
} from '@shared/permissions';
import { sanitizeUsernameInput, slugifyHandle } from '@shared/frontmatter';
import { useI18n } from '@/lib/i18n';
import { useWorkspace } from '@/context/WorkspaceContext';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import {
  getMemberStatusLabel,
  getPermissionMeta,
  MEMBER_COLOR_OPTIONS,
  MEMBER_PERMISSION_ROLES,
} from '@/lib/memberUtils';
import {
  Archive,
  ArchiveRestore,
  AtSign,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Fingerprint,
  ImagePlus,
  Mail,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  UserCircle2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface MembersViewProps {
  vaultName: string;
  teamConfig?: TeamConfig;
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
  role: string;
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
  role: '',
  email: '',
  color: 'terracotta',
  avatar: '',
};

export const MembersView: React.FC<MembersViewProps> = ({
  vaultName,
  teamConfig,
  userProfile,
  vaultIdentity,
  rolePreview,
  onChangeRolePreview,
  members,
  mentions,
  notes,
  currentUserHandle,
  highlightedMemberId,
  onSelectCurrentUser,
  onCreateMember,
  onUpdateMember,
  onDeleteMember,
  onRequestJoinTeam,
  onOpenProfileSettings,
  onOpenTeamSettings,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { pickAssetFile, resolveAssetUrl } = useWorkspace();

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<MemberPermissionRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'active_and_invited' | 'all' | 'archived'>(
    'active_and_invited'
  );

  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingRequests = useMemo(
    () => members.filter((m) => m.status === 'pending'),
    [members]
  );
  const activeCount = useMemo(
    () => members.filter((m) => m.status === 'active').length,
    [members]
  );
  const invitedCount = useMemo(
    () => members.filter((m) => m.status === 'invited').length,
    [members]
  );
  const archivedCount = useMemo(
    () => members.filter((m) => m.status === 'archived').length,
    [members]
  );

  const canManage = vaultIdentity.canManageMembers;
  const canManageOwners = vaultIdentity.canManageOwners;
  const canApprove = vaultIdentity.canApproveJoinRequests;

  const activeMember = vaultIdentity.member;

  const assignedCountByHandle = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of members) {
      const h = m.handle.toLowerCase();
      const nLower = m.name.toLowerCase();
      let count = 0;
      for (const note of notes) {
        if (note.frontmatter.done === true) continue;
        const assignee = String(note.frontmatter.assignee || '')
          .trim()
          .replace(/^@/, '')
          .toLowerCase();
        if (assignee && (assignee === h || assignee === nLower)) {
          count += 1;
        }
      }
      map.set(h, count);
    }
    return map;
  }, [members, notes]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const roleOrder: Record<MemberPermissionRole, number> = {
      owner: 0,
      admin: 1,
      editor: 2,
      viewer: 3,
    };
    return members
      .filter((m) => {
        if (m.status === 'pending') return false;
        if (statusFilter === 'active_and_invited' && m.status === 'archived') {
          return false;
        }
        if (statusFilter === 'archived' && m.status !== 'archived') {
          return false;
        }
        if (roleFilter !== 'all' && m.permission !== roleFilter) {
          return false;
        }
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.handle.toLowerCase().includes(q) ||
          (m.role || '').toLowerCase().includes(q) ||
          (m.email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'archived' && b.status !== 'archived') return 1;
        if (a.status !== 'archived' && b.status === 'archived') return -1;
        const rDiff = roleOrder[a.permission] - roleOrder[b.permission];
        if (rDiff !== 0) return rDiff;
        return a.name.localeCompare(b.name, locale);
      });
  }, [members, query, roleFilter, statusFilter, locale]);

  const openAddForm = () => {
    setEditingId(null);
    setConfirmDeleteId(null);
    setActionError(null);
    const hasOwner = members.some(
      (m) => m.permission === 'owner' && m.status !== 'archived'
    );
    setForm({
      ...EMPTY_FORM,
      permission: hasOwner ? 'editor' : 'owner',
      color: MEMBER_COLOR_OPTIONS[members.length % MEMBER_COLOR_OPTIONS.length].id,
    });
    setAdding(true);
  };

  const openEditForm = (m: MemberProfile) => {
    setAdding(false);
    setConfirmDeleteId(null);
    setActionError(null);
    setEditingId(m.id);
    setForm({
      name: m.name,
      handle: m.handle,
      handleTouched: true,
      permission: m.permission,
      status: m.status,
      role: m.role || '',
      email: m.email || '',
      color: m.color || 'terracotta',
      avatar: m.avatar || '',
    });
  };

  const closeForm = () => {
    setAdding(false);
    setEditingId(null);
    setActionError(null);
    setForm(EMPTY_FORM);
  };

  const handlePickAvatar = async () => {
    const picked = await pickAssetFile({ kind: 'image' });
    if (picked?.relativePath) {
      setForm((prev) => ({ ...prev, avatar: picked.relativePath }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      setActionError(isEn ? 'Please enter a member name.' : 'Lütfen bir üye adı gir.');
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      if (editingId) {
        const prevMember = members.find((x) => x.id === editingId);
        const updated = await onUpdateMember({
          id: editingId,
          name: cleanName,
          handle: form.handle.trim() || slugifyHandle(cleanName),
          permission: form.permission,
          status: form.status,
          role: form.role.trim(),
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
          handle: form.handle.trim() || slugifyHandle(cleanName),
          permission: form.permission,
          status: form.status,
          role: form.role.trim() || undefined,
          email: form.email.trim() || undefined,
          color: form.color,
          avatar: form.avatar.trim() || undefined,
        });
        if (created && !currentUserHandle && created.status !== 'archived') {
          onSelectCurrentUser(created.handle);
        }
      }
      closeForm();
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

  const handleInlineRoleChange = async (
    m: MemberProfile,
    nextPermission: MemberPermissionRole
  ) => {
    if (m.permission === nextPermission) return;
    setActionError(null);
    try {
      await onUpdateMember({ id: m.id, permission: nextPermission });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not change role.'
            : 'Yetki değiştirilemedi.'
      );
    }
  };

  const handleToggleArchive = async (m: MemberProfile) => {
    setActionError(null);
    const nextStatus: MemberStatus = m.status === 'archived' ? 'active' : 'archived';
    try {
      await onUpdateMember({ id: m.id, status: nextStatus });
      if (
        nextStatus === 'archived' &&
        currentUserHandle.toLowerCase() === m.handle.toLowerCase()
      ) {
        const fallback = members.find(
          (x) => x.id !== m.id && x.status !== 'archived'
        );
        onSelectCurrentUser(fallback?.handle || '');
      }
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

  const handleConfirmDelete = async (m: MemberProfile) => {
    setActionError(null);
    setSubmitting(true);
    try {
      const ok = await onDeleteMember(m.id);
      if (ok && currentUserHandle.toLowerCase() === m.handle.toLowerCase()) {
        const fallback = members.find(
          (x) => x.id !== m.id && x.status !== 'archived'
        );
        onSelectCurrentUser(fallback?.handle || '');
      }
      setConfirmDeleteId(null);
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

  const renderMemberForm = (mode: 'create' | 'edit') => (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--accent)]/45 bg-[var(--vsc-sidebar-bg)]/85 p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
          {mode === 'create' ? (
            <UserPlus size={14} className="text-[var(--accent)]" />
          ) : (
            <Pencil size={14} className="text-[var(--accent)]" />
          )}
          <span>
            {mode === 'create'
              ? isEn
                ? 'Add Team Member'
                : 'Yeni Ekip Üyesi Ekle'
              : isEn
                ? 'Edit Member Profile'
                : 'Üye Profilini Düzenle'}
          </span>
        </div>
        <button
          type="button"
          onClick={closeForm}
          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {/* Avatar & Color Row */}
      <div className="flex flex-wrap items-center gap-4 pb-3 border-b border-[var(--vsc-border)]">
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePickAvatar}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] cursor-pointer transition"
          >
            <ImagePlus size={12} />
            <span>{isEn ? 'Upload Avatar' : 'Avatar Seç'}</span>
          </button>
          {form.avatar && (
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, avatar: '' }))}
              className="px-2 py-1 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
            >
              {isEn ? 'Remove' : 'Kaldır'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:ml-auto">
          <span className="text-[11px] text-[var(--text-muted)] mr-1">
            {isEn ? 'Color:' : 'Renk:'}
          </span>
          {MEMBER_COLOR_OPTIONS.map((c) => {
            const active = form.color === c.id;
            return (
              <button
                key={c.id}
                type="button"
                title={isEn ? c.labelEn : c.labelTr}
                onClick={() => setForm((prev) => ({ ...prev, color: c.id }))}
                className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                  active
                    ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-sidebar-bg)]'
                    : 'opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.dot }}
              >
                {active && <Check size={10} className="text-white" strokeWidth={3} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Form Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Display Name *' : 'Ad Soyad *'}
          </label>
          <input
            autoFocus
            type="text"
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
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn
              ? 'Username (English letters, no spaces)'
              : 'Kullanıcı Adı (İngilizce karakter, boşluksuz)'}
          </label>
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] select-none">
              @
            </span>
            <input
              type="text"
              value={form.handle}
              placeholder={isEn ? 'alexrivera' : 'uluckaymak'}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  handle: sanitizeUsernameInput(e.target.value),
                  handleTouched: true,
                }))
              }
              className="w-full pl-6 pr-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Permission Role' : 'Yetki Rolü'}
          </label>
          <select
            value={form.permission}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                permission: e.target.value as MemberPermissionRole,
              }))
            }
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer"
          >
            {MEMBER_PERMISSION_ROLES.filter(
              (r) => r.id !== 'owner' || canManageOwners || form.permission === 'owner'
            ).map((r) => (
              <option key={r.id} value={r.id}>
                {isEn ? r.labelEn : r.labelTr}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Title / Department' : 'Ünvan / Departman'}
          </label>
          <input
            type="text"
            value={form.role}
            placeholder={isEn ? 'e.g. Product Designer' : 'örn. Ürün Tasarımcısı'}
            onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Email (optional)' : 'E-posta (isteğe bağlı)'}
          </label>
          <input
            type="email"
            value={form.email}
            placeholder="name@team.com"
            onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Status' : 'Durum'}
          </label>
          <select
            value={form.status}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                status: e.target.value as MemberStatus,
              }))
            }
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer"
          >
            <option value="active">{isEn ? 'Active' : 'Aktif'}</option>
            <option value="invited">{isEn ? 'Invited' : 'Davetli'}</option>
            {mode === 'edit' && (
              <option value="archived">{isEn ? 'Archived' : 'Arşivli'}</option>
            )}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-[11px] text-[var(--text-muted)]">
          {isEn
            ? getPermissionMeta(form.permission).descEn
            : getPermissionMeta(form.permission).descTr}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={closeForm}
            className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
          >
            {isEn ? 'Cancel' : 'İptal'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            <Check size={13} />
            <span>
              {mode === 'create'
                ? isEn
                  ? 'Add Member'
                  : 'Üyeyi Ekle'
                : isEn
                  ? 'Save Changes'
                  : 'Kaydet'}
            </span>
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* Top Header */}
      <div className="shrink-0 px-6 lg:px-10 pt-6 pb-4 border-b border-[var(--vsc-border)]">
        <div className="max-w-[1160px] w-full mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Users size={16} />
              </span>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold text-[var(--text-primary)] truncate">
                  {teamConfig?.teamName || vaultName}{' '}
                  <span className="text-[var(--text-muted)] font-normal">
                    / {isEn ? 'Members' : 'Üyeler'}
                  </span>
                </h1>
                <div className="flex items-center gap-3 text-[11.5px] text-[var(--text-muted)] mt-0.5">
                  <span>
                    {activeCount} {isEn ? 'active' : 'aktif'}
                  </span>
                  {invitedCount > 0 && (
                    <span>
                      · {invitedCount} {isEn ? 'invited' : 'davetli'}
                    </span>
                  )}
                  {archivedCount > 0 && (
                    <span>
                      · {archivedCount} {isEn ? 'archived' : 'arşivli'}
                    </span>
                  )}
                  <span className="hidden sm:inline font-mono-code opacity-75">
                    · .kalem/members.json
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {vaultIdentity.canPreviewRoles && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[11px]">
                <Eye size={12} className="text-[var(--accent)] shrink-0" />
                <span className="text-[var(--text-muted)]">
                  {isEn ? 'Preview as:' : 'Rol Önizle:'}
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
                    {isEn ? 'My Real Role' : 'Gerçek Rolüm'}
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
            {vaultIdentity.canEditTeamSettings && onOpenTeamSettings && (
              <button
                type="button"
                onClick={onOpenTeamSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
              >
                <Settings size={13} />
                <span>{isEn ? 'Team Settings' : 'Ekip Ayarları'}</span>
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
              >
                <Plus size={13} />
                <span>{isEn ? 'Add Member' : 'Üye Ekle'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-6 lg:px-10 py-6">
        <div className="max-w-[1160px] w-full mx-auto space-y-5">
          {/* Global Identity & Resolved Vault Role Strip */}
          <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <MemberAvatar
                member={
                  activeMember ||
                  (userProfile
                    ? {
                        name: userProfile.displayName,
                        color: userProfile.color,
                        avatar: userProfile.avatar,
                        status: 'active',
                      }
                    : null)
                }
                resolveAssetUrl={resolveAssetUrl}
                size="md"
                ring
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {activeMember?.name || userProfile?.displayName || 'Kalemlique User'}
                  </span>
                  <span className="text-[11px] font-mono-code text-[var(--accent)]">
                    @{activeMember?.handle || userProfile?.username || 'user'}
                  </span>
                  {userProfile?.userId && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-code text-[var(--text-muted)]">
                      <Fingerprint size={10} />
                      {userProfile.userId}
                    </span>
                  )}
                  <span
                    className="px-1.5 py-0.2 rounded text-[10px] font-semibold"
                    style={{
                      backgroundColor: getPermissionMeta(
                        vaultIdentity.effectivePermission
                      ).badgeBg,
                      color: getPermissionMeta(vaultIdentity.effectivePermission)
                        .badgeFg,
                    }}
                  >
                    {vaultIdentity.mode === 'guest'
                      ? isEn
                        ? 'Guest (Read-Only)'
                        : 'Misafir (Salt Okunur)'
                      : vaultIdentity.mode === 'pending'
                        ? isEn
                          ? 'Pending Approval'
                          : 'Onay Bekliyor'
                        : isEn
                          ? getPermissionMeta(vaultIdentity.effectivePermission)
                              .labelEn
                          : getPermissionMeta(vaultIdentity.effectivePermission)
                              .labelTr}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {vaultIdentity.mode === 'guest'
                    ? isEn
                      ? 'Your User ID is not in this Vault roster yet. Request to join or ask an Owner/Admin to add you.'
                      : 'User ID\'in bu Vault üye listesinde henüz yok. Katılım isteği gönderebilir veya bir Sahip/Yöneticiden eklemesini isteyebilirsin.'
                    : vaultIdentity.mode === 'pending'
                      ? isEn
                        ? 'Join request sent. You have Read-Only access until an Owner or Admin approves it.'
                        : 'Katılım isteğin iletildi. Bir Sahip veya Yönetici onaylayana kadar salt-okunur erişimin var.'
                      : isEn
                        ? 'Matched automatically via your Global Profile User ID.'
                        : 'Global Profil User ID\'in ile bu Vault\'ta otomatik eşleştirildi.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {vaultIdentity.mode === 'guest' && onRequestJoinTeam && (
                <button
                  type="button"
                  onClick={() => void onRequestJoinTeam()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                >
                  <UserPlus size={12.5} />
                  <span>{isEn ? 'Request to Join' : 'Katılım İsteği Gönder'}</span>
                </button>
              )}
              {onOpenProfileSettings && (
                <button
                  type="button"
                  onClick={onOpenProfileSettings}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <UserCircle2 size={13} />
                  <span>{isEn ? 'My Profile' : 'Profilim'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Pending Join Requests (Owners & Admins) */}
          {canApprove && pendingRequests.length > 0 && (
            <div className="rounded-xl border border-[var(--accent)]/45 bg-[var(--accent-soft)]/30 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Clock size={13} className="text-[var(--accent)]" />
                  <span>
                    {isEn
                      ? `Pending Join Requests (${pendingRequests.length})`
                      : `Onay Bekleyen Katılım İstekleri (${pendingRequests.length})`}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/85 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MemberAvatar
                        member={req}
                        resolveAssetUrl={resolveAssetUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {req.name}
                          </span>
                          <span className="text-[11px] font-mono-code text-[var(--text-muted)]">
                            @{req.handle}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                          {req.email || req.userId || ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateMember({
                            id: req.id,
                            status: 'active',
                            permission: 'editor',
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition"
                      >
                        {isEn ? 'Approve as Editor' : 'Düzenleyici Onayla'}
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
                        className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                      >
                        {isEn ? 'As Viewer' : 'İzleyici'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteMember(req.id)}
                        className="px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                      >
                        {isEn ? 'Decline' : 'Reddet'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {actionError && (
            <div className="rounded-lg border border-[var(--crimson)]/50 bg-[var(--crimson-soft)] px-3.5 py-2 text-xs text-[var(--crimson)] flex items-center justify-between gap-2">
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

          {adding && renderMemberForm('create')}

          {/* Search & Filters Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isEn
                    ? 'Search members by name, @handle, title or email...'
                    : 'Üye ara (isim, @handle, ünvan, e-posta)...'
                }
                className="w-full pl-8 pr-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as MemberPermissionRole | 'all')
              }
              className="px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="all">
                {isEn ? 'All Roles' : 'Tüm Yetkiler'}
              </option>
              {MEMBER_PERMISSION_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {isEn ? r.labelEn : r.labelTr}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] p-0.5 text-[11.5px]">
              {(
                [
                  {
                    id: 'active_and_invited',
                    label: isEn ? 'Active' : 'Aktif',
                  },
                  { id: 'all', label: isEn ? 'All' : 'Tümü' },
                  {
                    id: 'archived',
                    label: isEn
                      ? `Archived (${archivedCount})`
                      : `Arşiv (${archivedCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded transition cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Roster List */}
          {filteredMembers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--vsc-border-strong)] px-6 py-10 text-center space-y-2">
              <Users size={24} className="mx-auto text-[var(--text-muted)] opacity-50" />
              <div className="text-xs font-medium text-[var(--text-primary)]">
                {members.length === 0
                  ? isEn
                    ? 'No team members yet'
                    : 'Henüz ekip üyesi eklenmemiş'
                  : isEn
                    ? 'No members match your filters'
                    : 'Filtrelerle eşleşen üye bulunamadı'}
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)] max-w-md mx-auto">
                {isEn
                  ? 'Members are stored cleanly in .kalem/members.json for this Vault without cluttering your Markdown folders.'
                  : 'Üyeler, Markdown klasörlerini kirletmeden bu Vault\'a özel .kalem/members.json dosyasında saklanır.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredMembers.map((m) => {
                if (editingId === m.id) {
                  return <div key={m.id}>{renderMemberForm('edit')}</div>;
                }
                const isMe =
                  currentUserHandle.toLowerCase() === m.handle.toLowerCase();
                const isHighlighted = highlightedMemberId === m.id;
                const permMeta = getPermissionMeta(m.permission);
                const mentionCount = (mentions[m.handle] || []).length;
                const taskCount = assignedCountByHandle.get(m.handle.toLowerCase()) || 0;
                const isConfirmingDelete = confirmDeleteId === m.id;

                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border px-4 py-3 transition ${
                      isHighlighted
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                        : isMe
                          ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/25'
                          : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--vsc-border-strong)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {/* Left: Avatar + Name + Handle + Meta */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <MemberAvatar
                          member={m}
                          resolveAssetUrl={resolveAssetUrl}
                          size="md"
                          ring={isMe}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[13px] font-semibold truncate ${
                                m.status === 'archived'
                                  ? 'text-[var(--text-muted)] line-through'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {m.name}
                            </span>
                            <span className="text-[11.5px] font-mono-code text-[var(--text-muted)]">
                              @{m.handle}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9.5px] bg-[var(--accent)] text-[var(--accent-fg)] font-semibold">
                                {isEn ? 'You' : 'Ben'}
                              </span>
                            )}
                            {m.status !== 'active' && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9.5px] bg-[var(--vsc-subtle)] text-[var(--text-muted)] font-medium">
                                {getMemberStatusLabel(m.status, locale)}
                              </span>
                            )}
                            {m.role && (
                              <span className="px-1.5 py-0.2 rounded bg-[var(--vsc-subtle)] text-[10.5px] text-[var(--text-secondary)]">
                                {m.role}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 mt-1 text-[11px] text-[var(--text-muted)] flex-wrap">
                            {m.email && (
                              <span className="inline-flex items-center gap-1 truncate">
                                <Mail size={10.5} />
                                {m.email}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <AtSign size={10.5} />
                              {mentionCount} {isEn ? 'mentions' : 'mention'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 size={10.5} />
                              {taskCount} {isEn ? 'open tasks' : 'açık görev'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Inline Permission Role + RBAC-Guarded Actions */}
                      {(() => {
                        const canEditThis =
                          canManage &&
                          canManageTargetMember(vaultIdentity.effectivePermission, m);
                        return (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {canEditThis && m.status !== 'archived' ? (
                              <select
                                aria-label={isEn ? 'Permission role' : 'Yetki rolü'}
                                value={m.permission}
                                onChange={(e) =>
                                  void handleInlineRoleChange(
                                    m,
                                    e.target.value as MemberPermissionRole
                                  )
                                }
                                style={{
                                  backgroundColor: permMeta.badgeBg,
                                  color: permMeta.badgeFg,
                                }}
                                className="px-2 py-1 rounded-md text-[11px] font-semibold outline-none cursor-pointer border border-transparent hover:border-[var(--vsc-border-strong)] transition"
                              >
                                {MEMBER_PERMISSION_ROLES.filter(
                                  (r) =>
                                    r.id !== 'owner' ||
                                    canManageOwners ||
                                    m.permission === 'owner'
                                ).map((r) => (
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
                            ) : (
                              <span
                                style={{
                                  backgroundColor: permMeta.badgeBg,
                                  color: permMeta.badgeFg,
                                }}
                                className="px-2 py-1 rounded-md text-[11px] font-semibold"
                              >
                                {isEn ? permMeta.labelEn : permMeta.labelTr}
                              </span>
                            )}

                            {canEditThis && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(m)}
                                  title={isEn ? 'Edit member' : 'Üyeyi düzenle'}
                                  className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                                >
                                  <Pencil size={13} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handleToggleArchive(m)}
                                  title={
                                    m.status === 'archived'
                                      ? isEn
                                        ? 'Restore member'
                                        : 'Üyeyi geri yükle'
                                      : isEn
                                        ? 'Archive member (keeps author history)'
                                        : 'Üyeyi arşivle (yazarlık geçmişi korunur)'
                                  }
                                  className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                                >
                                  {m.status === 'archived' ? (
                                    <ArchiveRestore size={13} />
                                  ) : (
                                    <Archive size={13} />
                                  )}
                                </button>

                                {isConfirmingDelete ? (
                                  <div className="flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => void handleConfirmDelete(m)}
                                      className="px-2 py-1 rounded bg-[var(--crimson)] text-white text-[10.5px] font-medium cursor-pointer"
                                    >
                                      {isEn ? 'Delete' : 'Sil'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1.5 py-1 rounded border border-[var(--vsc-border-strong)] text-[10.5px] text-[var(--text-secondary)] cursor-pointer"
                                    >
                                      {isEn ? 'No' : 'İptal'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(m.id)}
                                    title={isEn ? 'Delete permanently' : 'Kalıcı olarak sil'}
                                    className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Role Reference Footer */}
          <div className="pt-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
              <Shield size={12} />
              <span>{isEn ? 'Permission Roles' : 'Yetki Rolleri'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {MEMBER_PERMISSION_ROLES.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 p-3 space-y-1"
                >
                  <span
                    className="inline-block px-2 py-0.5 rounded text-[10.5px] font-semibold"
                    style={{ backgroundColor: r.badgeBg, color: r.badgeFg }}
                  >
                    {isEn ? r.labelEn : r.labelTr}
                  </span>
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                    {isEn ? r.descEn : r.descTr}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
