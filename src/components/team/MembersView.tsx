import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AuthState,
  BaseConfig,
  InviteMemberPayload,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  MentionEntry,
  NoteFrontmatter,
  NoteSummary,
  ServerlessTeamspaceSummary,
  TeamConfig,
  TeamspaceInviteCodeResult,
  TeamspaceInviteInfo,
  TeamspaceSyncStatus,
  UpdateMemberPayload,
} from '@shared/types';
import {
  canManageTargetMember,
  type EffectiveVaultIdentity,
} from '@shared/permissions';
import {
  buildInviteEmailContent,
  createDefaultMembersBaseConfig,
  frontmatterPatchToMemberUpdate,
  isValidEmail,
  memberToVirtualNote,
} from '@shared/membersBase';
import {
  isValidUsername,
  normalizeNoteMatchKey,
  resolveMemberNote,
  sanitizeUsernameInput,
  slugifyHandle,
} from '@shared/frontmatter';
import { getVaultClient } from '@/lib/vaultClient';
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
  Cloud,
  Copy,
  Eye,
  Fingerprint,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  MousePointer2,
  Pencil,
  RefreshCw,
  Send,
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
  authState?: AuthState | null;
  vaultIdentity: EffectiveVaultIdentity;
  rolePreview: MemberPermissionRole | null;
  onChangeRolePreview: (role: MemberPermissionRole | null) => void;
  members: MemberProfile[];
  mentions: Record<string, MentionEntry[]>;
  notes: NoteSummary[];
  currentUserHandle: string;
  highlightedMemberId?: string | null;
  onSelectCurrentUser: (handle: string) => void;
  onInviteMember: (payload: InviteMemberPayload) => Promise<MemberProfile | null>;
  onUpdateMember: (payload: UpdateMemberPayload) => Promise<MemberProfile | null>;
  onDeleteMember: (memberId: string) => Promise<boolean>;
  onSaveMembersBase: (config: BaseConfig) => Promise<void>;
  onRequestJoinTeam?: () => Promise<MemberProfile | null>;
  onPublishTeamspace?: () => Promise<{
    ok: boolean;
    space?: ServerlessTeamspaceSummary;
    teamConfig?: TeamConfig;
    error?: string;
  }>;
  onCreateTeamspaceInvite?: (options?: {
    permission?: MemberPermissionRole;
    maxUses?: number;
  }) => Promise<TeamspaceInviteCodeResult>;
  onListTeamspaceInvites?: () => Promise<{
    ok: boolean;
    invites: TeamspaceInviteInfo[];
    error?: string;
  }>;
  onRevokeTeamspaceInvite?: (
    code: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onAddTeamspaceMemberById?: (
    userId: string,
    permission?: MemberPermissionRole
  ) => Promise<{ ok: boolean; error?: string }>;
  onSyncTeamspaceNow?: () => Promise<TeamspaceSyncStatus>;
  onOpenExternalUrl?: (url: string) => Promise<boolean> | void;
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
  vaultName,
  teamConfig,
  membersBase,
  allBases,
  userProfile,
  authState,
  vaultIdentity,
  rolePreview,
  onChangeRolePreview,
  members,
  notes,
  currentUserHandle,
  highlightedMemberId,
  onSelectCurrentUser,
  onInviteMember,
  onUpdateMember,
  onDeleteMember,
  onSaveMembersBase,
  onRequestJoinTeam,
  onPublishTeamspace,
  onCreateTeamspaceInvite,
  onListTeamspaceInvites,
  onRevokeTeamspaceInvite,
  onAddTeamspaceMemberById,
  onSyncTeamspaceNow,
  onOpenExternalUrl,
  onOpenProfileSettings,
  onOpenTeamSettings,
  onOpenNote,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const {
    pickAssetFile,
    resolveAssetUrl,
    onPeekNote,
    onOpenNote: workspaceOpenNote,
    onOpenMemberPage,
  } = useWorkspace();

  const [modalMode, setModalMode] = useState<'invite' | 'invite-sent' | 'edit' | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePermission, setInvitePermission] = useState<MemberPermissionRole>('editor');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteTab, setInviteTab] = useState<'code' | 'userid'>('code');
  const [inviteMaxUses, setInviteMaxUses] = useState<number>(1);
  const [inviteTargetUserId, setInviteTargetUserId] = useState('');
  const [generatedSpaceInvite, setGeneratedSpaceInvite] =
    useState<TeamspaceInviteCodeResult | null>(null);
  const [activeInvites, setActiveInvites] = useState<TeamspaceInviteInfo[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [revokingInviteCode, setRevokingInviteCode] = useState<string | null>(null);
  const [copiedActiveInviteCode, setCopiedActiveInviteCode] = useState<string | null>(null);
  const [publishingSpace, setPublishingSpace] = useState(false);
  const [syncingSpace, setSyncingSpace] = useState(false);
  const [copiedSpaceId, setCopiedSpaceId] = useState(false);
  const [lastInvited, setLastInvited] = useState<{
    member: MemberProfile;
    subject: string;
    body: string;
    mailtoUrl: string;
  } | null>(null);
  const [copiedInvitePart, setCopiedInvitePart] = useState<
    'code' | 'body' | 'space' | 'link' | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);

  const teamDisplayName = teamConfig?.teamName?.trim() || vaultName;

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
    () => members.map((m) => memberToVirtualNote(m, resolveMemberNote(notes, m))),
    [members, notes]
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
    modalMode === 'invite' || modalMode === 'invite-sent'
      ? canManage
      : Boolean(
          editingMember &&
            canManage &&
            canManageTargetMember(vaultIdentity.effectivePermission, editingMember)
        );

  // Open member page automatically if navigated directly to a specific member
  useEffect(() => {
    if (!highlightedMemberId) return;
    const found = members.find((m) => m.id === highlightedMemberId);
    if (found) {
      void handleOpenMemberPage(found);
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

  const openInviteModal = (initialOverrides?: Partial<NoteFrontmatter>) => {
    if (!canManage) return;
    setActionError(null);
    setConfirmDelete(false);
    setEditingMemberId(null);
    setLastInvited(null);
    setCopiedInvitePart(null);
    const overridePerm = String(initialOverrides?.permission || '') as MemberPermissionRole;
    setInviteEmail('');
    setInviteName('');
    setInviteMessage('');
    setInviteTab('code');
    setInviteMaxUses(1);
    setInviteTargetUserId('');
    setGeneratedSpaceInvite(null);
    setInvitePermission(
      overridePerm &&
        ['owner', 'admin', 'editor', 'viewer'].includes(overridePerm) &&
        (overridePerm !== 'owner' || canManageOwners)
        ? overridePerm
        : 'editor'
    );
    setModalMode('invite');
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
    setLastInvited(null);
    setCopiedInvitePart(null);
    setForm(EMPTY_FORM);
  };

  // Open (or auto-create & link) the Member's dedicated Markdown Page (Side Peek on click, Full Tab on ⌘+Click)
  const handleOpenMemberPage = async (
    member: MemberProfile,
    e?: React.MouseEvent
  ) => {
    setActionError(null);
    if (onOpenMemberPage) {
      await onOpenMemberPage(member.id, {
        peek: !(e?.metaKey || e?.ctrlKey),
        fallbackLabel: member.name,
      });
      return;
    }
    const openTarget = (noteId: string) => {
      if (e?.metaKey || e?.ctrlKey) {
        if (onOpenNote) onOpenNote(noteId);
        else workspaceOpenNote(noteId);
      } else {
        onPeekNote(noteId);
      }
    };

    // 1. Existing linked noteId still present in vault
    if (member.noteId && notes.some((n) => n.id === member.noteId)) {
      openTarget(member.noteId);
      return;
    }

    // 2. Existing page in Members/ folder matching this member's name or handle
    const targetNameKey = normalizeNoteMatchKey(member.name);
    const targetHandleKey = normalizeNoteMatchKey(member.handle);
    const existingInMembers = notes.find(
      (n) =>
        n.folder.toLowerCase() === 'members' &&
        (normalizeNoteMatchKey(n.title) === targetNameKey ||
          normalizeNoteMatchKey(n.name) === targetNameKey ||
          normalizeNoteMatchKey(n.name) === targetHandleKey)
    );
    if (existingInMembers) {
      if (canManage && member.noteId !== existingInMembers.id) {
        void onUpdateMember({ id: member.id, noteId: existingInMembers.id });
      }
      openTarget(existingInMembers.id);
      return;
    }

    // 3. Create a fresh Markdown profile page under Members/ and bind it to member.noteId
    try {
      const client = getVaultClient();
      const created = await client.createNote({
        folder: 'Members',
        title: member.name || member.handle || 'New Page',
        frontmatter: {
          handle: member.handle,
          permission: member.permission,
          status: member.status,
          ...(member.email ? { email: member.email } : {}),
          ...(member.color ? { color: member.color } : {}),
          ...(member.avatar || member.icon
            ? { icon: member.avatar || member.icon }
            : {}),
        },
        content: '',
      });
      if (created?.id) {
        if (canManage) {
          void onUpdateMember({ id: member.id, noteId: created.id });
        }
        openTarget(created.id);
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not open member page.'
            : 'Üye sayfası açılamadı.'
      );
    }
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

  // BaseView "+ Yeni" (e.g. from Kanban column or Table) -> opens Invite Member Modal prefilled with column group!
  const handleBaseCreateRecord = async (
    _folder: string,
    _title: string,
    frontmatter: NoteFrontmatter
  ) => {
    openInviteModal(frontmatter);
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

  const handleSubmitInvite = async (e: React.FormEvent, openMailClient: boolean) => {
    e.preventDefault();
    if (!canManage) return;
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setActionError(
        isEn ? 'Please enter a valid email address.' : 'Lütfen geçerli bir e-posta adresi gir.'
      );
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const invited = await onInviteMember({
        email: cleanEmail,
        permission: invitePermission,
        name: inviteName.trim() || undefined,
        message: inviteMessage.trim() || undefined,
      });
      if (invited) {
        const mail = buildInviteEmailContent({
          email: cleanEmail,
          permission: invited.permission,
          inviteToken: invited.inviteToken,
          teamName: teamDisplayName,
          inviterName: userProfile?.displayName || vaultIdentity.member?.name,
          message: inviteMessage.trim() || undefined,
          locale,
        });
        setLastInvited({ member: invited, ...mail });
        setModalMode('invite-sent');
        // Only auto-open local mail client if server-side email was NOT sent
        const deliveredByServer =
          invited.emailDelivery === 'cloudflare-email' ||
          invited.emailDelivery === 'resend' ||
          invited.emailDelivery === 'dev-preview';
        if (openMailClient && !deliveredByServer && onOpenExternalUrl) {
          void onOpenExternalUrl(mail.mailtoUrl);
        }
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not create invite.'
            : 'Davet oluşturulamadı.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (
    text: string,
    part: 'code' | 'body' | 'space' | 'link'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvitePart(part);
      window.setTimeout(() => setCopiedInvitePart(null), 1600);
    } catch {
      // ignore
    }
  };

  const handlePublishSpace = async () => {
    if (!onPublishTeamspace) return;
    setPublishingSpace(true);
    setActionError(null);
    try {
      const res = await onPublishTeamspace();
      if (!res.ok) {
        setActionError(
          res.error ||
            (isEn ? 'Could not create Teamspace ID.' : 'Teamspace ID oluşturulamadı.')
        );
      }
    } finally {
      setPublishingSpace(false);
    }
  };

  const handleSyncNow = async () => {
    if (!onSyncTeamspaceNow) return;
    setSyncingSpace(true);
    setActionError(null);
    try {
      const status = await onSyncTeamspaceNow();
      if (status.error) {
        setActionError(status.error);
      }
    } finally {
      setSyncingSpace(false);
    }
  };

  const handleGenerateSpaceInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !onCreateTeamspaceInvite) return;
    setSubmitting(true);
    setActionError(null);
    try {
      if (!teamConfig?.spaceId && onPublishTeamspace) {
        const pub = await onPublishTeamspace();
        if (!pub.ok) {
          setActionError(
            pub.error ||
              (isEn ? 'Could not initialize Teamspace.' : 'Teamspace başlatılamadı.')
          );
          return;
        }
      }
      const res = await onCreateTeamspaceInvite({
        permission: invitePermission,
        maxUses: inviteMaxUses,
      });
      if (!res.ok) {
        setActionError(
          res.error ||
            (isEn ? 'Could not create invite code.' : 'Davet kodu oluşturulamadı.')
        );
        return;
      }
      setGeneratedSpaceInvite(res);
      if (onListTeamspaceInvites) {
        void onListTeamspaceInvites().then((listRes) => {
          if (listRes.ok) setActiveInvites(listRes.invites);
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (modalMode !== 'invite' || inviteTab !== 'code' || !teamConfig?.spaceId || !onListTeamspaceInvites) {
      return;
    }
    let cancelled = false;
    setLoadingInvites(true);
    void onListTeamspaceInvites()
      .then((res) => {
        if (!cancelled && res.ok) setActiveInvites(res.invites);
      })
      .finally(() => {
        if (!cancelled) setLoadingInvites(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modalMode, inviteTab, teamConfig?.spaceId, onListTeamspaceInvites]);

  const handleRevokeActiveInvite = async (code: string) => {
    if (!onRevokeTeamspaceInvite) return;
    setRevokingInviteCode(code);
    try {
      const res = await onRevokeTeamspaceInvite(code);
      if (res.ok) {
        setActiveInvites((prev) => prev.filter((inv) => inv.code !== code));
      } else if (res.error) {
        setActionError(res.error);
      }
    } finally {
      setRevokingInviteCode(null);
    }
  };

  const handleAddByUserId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !onAddTeamspaceMemberById) return;
    const cleanId = inviteTargetUserId.trim();
    if (!cleanId) return;
    setSubmitting(true);
    setActionError(null);
    try {
      if (!teamConfig?.spaceId && onPublishTeamspace) {
        const pub = await onPublishTeamspace();
        if (!pub.ok) {
          setActionError(pub.error || 'Could not initialize Teamspace.');
          return;
        }
      }
      const res = await onAddTeamspaceMemberById(cleanId, invitePermission);
      if (!res.ok) {
        setActionError(
          res.error || (isEn ? 'Could not add User ID.' : 'Kullanıcı ID eklenemedi.')
        );
        return;
      }
      closeModal();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditModalTarget || modalMode !== 'edit' || !editingMemberId) return;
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
        <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-muted)] flex-wrap">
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
          {teamConfig?.spaceId ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(teamConfig.spaceId!);
                    setCopiedSpaceId(true);
                    window.setTimeout(() => setCopiedSpaceId(false), 1600);
                  } catch {
                    // ignore
                  }
                }}
                title={isEn ? 'Copy Teamspace ID' : 'Teamspace ID kopyala'}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] font-mono-code text-[11px] text-[var(--accent)] cursor-pointer transition max-w-[320px]"
              >
                <Cloud size={11} className="shrink-0" />
                <span className="truncate">{teamConfig.spaceId}</span>
                {copiedSpaceId ? (
                  <Check size={10.5} className="text-[var(--sage)] shrink-0" />
                ) : (
                  <Copy size={10.5} className="opacity-70 shrink-0" />
                )}
              </button>
              {onSyncTeamspaceNow && (
                <button
                  type="button"
                  disabled={syncingSpace}
                  onClick={() => void handleSyncNow()}
                  title={isEn ? 'Sync Teamspace now' : 'Şimdi senkronize et'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <RefreshCw size={10.5} className={syncingSpace ? 'animate-spin' : ''} />
                  <span>
                    {typeof teamConfig.lastSyncedRev === 'number'
                      ? `rev #${teamConfig.lastSyncedRev}`
                      : isEn
                        ? 'Sync'
                        : 'Senkron'}
                  </span>
                </button>
              )}
            </div>
          ) : canManage && onPublishTeamspace ? (
            <button
              type="button"
              disabled={publishingSpace}
              onClick={() => void handlePublishSpace()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--accent)]/45 bg-[var(--accent-soft)]/60 hover:bg-[var(--accent-soft)] text-[11.5px] font-medium text-[var(--accent)] cursor-pointer transition"
            >
              {publishingSpace ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Cloud size={11} />
              )}
              <span>
                {isEn ? 'Create Serverless Teamspace ID' : 'Teamspace ID Oluştur (Serverless)'}
              </span>
            </button>
          ) : (
            <span className="font-mono-code text-[10.5px] opacity-80">
              .kalem/members.base
            </span>
          )}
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
              onClick={() => openInviteModal()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium cursor-pointer transition"
            >
              <Link2 size={12} />
              <span>{isEn ? 'Invite by ID' : 'ID ile Davet Et'}</span>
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
          onQuickAddOverride={() => openInviteModal()}
          onOpenNote={(memberId, e) => {
            const found = members.find((m) => m.id === memberId);
            if (found) void handleOpenMemberPage(found, e);
          }}
          onUpdateNoteFrontmatter={handleBaseUpdateMember}
          onCreateRecord={handleBaseCreateRecord}
          onUpdateBaseConfig={handleBaseUpdateConfig}
        />
      </div>

      {/* ID-based Teamspace Invite Modal (Zero Email!) */}
      {modalMode === 'invite' &&
        createPortal(
          <div
            className="fixed inset-0 z-[210] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <div
              style={{ boxShadow: 'var(--shadow-lg)' }}
              className="w-full max-w-[480px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2">
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Link2 size={15} className="text-[var(--accent)]" />
                  <span>
                    {isEn ? 'Invite to Teamspace' : 'Teamspace Daveti Oluştur'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="px-5 pt-3 flex items-center gap-1.5 border-b border-[var(--vsc-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setInviteTab('code');
                    setActionError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border-b-2 transition cursor-pointer ${
                    inviteTab === 'code'
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isEn ? 'Invite Code & Link' : 'Davet Kodu & Link'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInviteTab('userid');
                    setActionError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border-b-2 transition cursor-pointer ${
                    inviteTab === 'userid'
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isEn ? 'Add by User ID' : 'User ID ile Ekle'}
                </button>
              </div>

              {inviteTab === 'code' ? (
                generatedSpaceInvite?.ok && generatedSpaceInvite.code ? (
                  <div className="p-5 space-y-3.5">
                    <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/65 p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Teamspace ID
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              generatedSpaceInvite.spaceId || teamConfig?.spaceId || '',
                              'space'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] cursor-pointer max-w-[290px]"
                        >
                          <span className="truncate">
                            {generatedSpaceInvite.spaceId || teamConfig?.spaceId}
                          </span>
                          {copiedInvitePart === 'space' ? (
                            <Check size={11} className="text-[var(--sage)] shrink-0" />
                          ) : (
                            <Copy size={11} className="shrink-0 opacity-70" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {isEn ? 'Invite Code' : 'Davet Kodu'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(generatedSpaceInvite.code!, 'code')
                          }
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--accent)] cursor-pointer"
                        >
                          <span>{generatedSpaceInvite.code}</span>
                          {copiedInvitePart === 'code' ? (
                            <Check size={11} className="text-[var(--sage)]" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          generatedSpaceInvite.joinLink ||
                            `${generatedSpaceInvite.spaceId} ${generatedSpaceInvite.code}`,
                          'link'
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                    >
                      {copiedInvitePart === 'link' ? (
                        <Check size={13} />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>
                        {copiedInvitePart === 'link'
                          ? isEn
                            ? 'Join Link Copied!'
                            : 'Davet Linki Kopyalandı!'
                          : isEn
                            ? 'Copy One-Click Join Link'
                            : 'Tek Tıkla Katılım Linkini Kopyala'}
                      </span>
                    </button>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setGeneratedSpaceInvite(null)}
                        className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {isEn ? '+ Generate another code' : '+ Yeni kod oluştur'}
                      </button>
                      <button
                        type="button"
                        onClick={closeModal}
                        className="px-3.5 py-1.5 rounded-md bg-[var(--vsc-hover)] hover:bg-[var(--vsc-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
                      >
                        {isEn ? 'Done' : 'Tamam'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleGenerateSpaceInvite}>
                    <div className="p-5 space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                            {isEn ? 'Permission Role' : 'Yetki Rolü'}
                          </label>
                          <select
                            value={invitePermission}
                            onChange={(e) =>
                              setInvitePermission(e.target.value as MemberPermissionRole)
                            }
                            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                          >
                            {MEMBER_PERMISSION_ROLES.filter(
                              (r) => r.id !== 'owner' || canManageOwners
                            ).map((r) => (
                              <option key={r.id} value={r.id}>
                                {isEn ? r.labelEn : r.labelTr}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                            {isEn ? 'Usage Limit' : 'Kullanım Limiti'}
                          </label>
                          <select
                            value={inviteMaxUses}
                            onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                          >
                            <option value={1}>
                              {isEn ? 'Single use (1 person)' : 'Tek kullanımlık (1 kişi)'}
                            </option>
                            <option value={5}>
                              {isEn ? 'Up to 5 people' : 'En fazla 5 kişi'}
                            </option>
                            <option value={0}>
                              {isEn ? 'Unlimited' : 'Sınırsız'}
                            </option>
                          </select>
                        </div>
                      </div>

                      <p className="text-[11px] text-[var(--text-muted)]">
                        {isEn
                          ? getPermissionMeta(invitePermission).descEn
                          : getPermissionMeta(invitePermission).descTr}
                      </p>

                      {actionError && (
                        <div className="text-xs text-[var(--crimson)]">{actionError}</div>
                      )}

                      {teamConfig?.spaceId && (loadingInvites || activeInvites.length > 0) && (
                        <div className="pt-3 border-t border-[var(--vsc-border)] space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                            <span>
                              {isEn
                                ? `Active Invites (${activeInvites.length})`
                                : `Aktif Davetler (${activeInvites.length})`}
                            </span>
                            {loadingInvites && <Loader2 size={11} className="animate-spin" />}
                          </div>
                          {activeInvites.length > 0 && (
                            <div className="max-h-[150px] overflow-y-auto space-y-1.5">
                              {activeInvites.map((inv) => {
                                const perm = getPermissionMeta(inv.permission);
                                return (
                                  <div
                                    key={inv.code}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 text-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono-code text-[11px] text-[var(--text-primary)] truncate">
                                        {inv.code}
                                      </span>
                                      <span
                                        className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                                        style={{
                                          backgroundColor: perm.badgeBg,
                                          color: perm.badgeFg,
                                        }}
                                      >
                                        {isEn ? perm.labelEn : perm.labelTr}
                                      </span>
                                      <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">
                                        {inv.maxUses > 0
                                          ? `${inv.uses}/${inv.maxUses}`
                                          : `${inv.uses}/∞`}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        title={isEn ? 'Copy invite link' : 'Davet linkini kopyala'}
                                        onClick={async () => {
                                          try {
                                            await navigator.clipboard.writeText(inv.joinLink);
                                            setCopiedActiveInviteCode(inv.code);
                                            window.setTimeout(
                                              () => setCopiedActiveInviteCode(null),
                                              1500
                                            );
                                          } catch {
                                            // ignore
                                          }
                                        }}
                                        className="p-1 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                                      >
                                        {copiedActiveInviteCode === inv.code ? (
                                          <Check size={11.5} className="text-[var(--sage)]" />
                                        ) : (
                                          <Copy size={11.5} />
                                        )}
                                      </button>
                                      {onRevokeTeamspaceInvite && (
                                        <button
                                          type="button"
                                          disabled={revokingInviteCode === inv.code}
                                          title={isEn ? 'Revoke invite' : 'Daveti iptal et'}
                                          onClick={() => void handleRevokeActiveInvite(inv.code)}
                                          className="p-1 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer transition disabled:opacity-50"
                                        >
                                          <Trash2 size={11.5} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={closeModal}
                        className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                      >
                        {isEn ? 'Cancel' : 'İptal'}
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                      >
                        {submitting ? (
                          <Loader2 size={12.5} className="animate-spin" />
                        ) : (
                          <KeyRound size={12.5} />
                        )}
                        <span>
                          {isEn ? 'Generate Invite Code' : 'Davet Kodu Oluştur'}
                        </span>
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <form onSubmit={handleAddByUserId}>
                  <div className="p-5 space-y-3.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                        {isEn ? 'Teammate User ID *' : 'Ekip Arkadaşı User ID *'}
                      </label>
                      <input
                        autoFocus
                        type="text"
                        required
                        value={inviteTargetUserId}
                        onChange={(e) => setInviteTargetUserId(e.target.value)}
                        placeholder="usr_..."
                        spellCheck={false}
                        className="w-full px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                        {isEn ? 'Permission Role' : 'Yetki Rolü'}
                      </label>
                      <select
                        value={invitePermission}
                        onChange={(e) =>
                          setInvitePermission(e.target.value as MemberPermissionRole)
                        }
                        className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                      >
                        {MEMBER_PERMISSION_ROLES.filter(
                          (r) => r.id !== 'owner' || canManageOwners
                        ).map((r) => (
                          <option key={r.id} value={r.id}>
                            {isEn ? r.labelEn : r.labelTr}
                          </option>
                        ))}
                      </select>
                    </div>

                    {actionError && (
                      <div className="text-xs text-[var(--crimson)]">{actionError}</div>
                    )}
                  </div>

                  <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                    >
                      {isEn ? 'Cancel' : 'İptal'}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !inviteTargetUserId.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                    >
                      {submitting ? (
                        <Loader2 size={12.5} className="animate-spin" />
                      ) : (
                        <UserPlus size={12.5} />
                      )}
                      <span>{isEn ? 'Add Member' : 'Üyeyi Ekle'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Invite Sent / Share Confirmation Modal */}
      {modalMode === 'invite-sent' &&
        lastInvited &&
        createPortal(
          <div
            className="fixed inset-0 z-[210] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <div
              style={{ boxShadow: 'var(--shadow-lg)' }}
              className="w-full max-w-[460px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2">
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Check size={15} className="text-[var(--sage)]" />
                  <span>
                    {lastInvited.member.emailDelivery === 'cloudflare-email' ||
                    lastInvited.member.emailDelivery === 'resend'
                      ? isEn
                        ? 'Invitation Email Sent'
                        : 'Davet E-postası Gönderildi'
                      : lastInvited.member.emailDelivery === 'dev-preview'
                        ? isEn
                          ? 'Invitation Created (Local Dev)'
                          : 'Davet Oluşturuldu (Yerel Dev)'
                        : isEn
                          ? 'Invitation Created'
                          : 'Davet Oluşturuldu'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-5 space-y-3.5">
                <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/65 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      {lastInvited.member.email}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                      style={{
                        backgroundColor: getPermissionMeta(
                          lastInvited.member.permission
                        ).badgeBg,
                        color: getPermissionMeta(lastInvited.member.permission)
                          .badgeFg,
                      }}
                    >
                      {isEn
                        ? getPermissionMeta(lastInvited.member.permission).labelEn
                        : getPermissionMeta(lastInvited.member.permission).labelTr}
                    </span>
                  </div>
                  {lastInvited.member.inviteToken && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {isEn ? 'Invite Code:' : 'Davet Kodu:'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(lastInvited.member.inviteToken!, 'code')
                        }
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--accent)] cursor-pointer"
                      >
                        <span>{lastInvited.member.inviteToken}</span>
                        {copiedInvitePart === 'code' ? (
                          <Check size={11} className="text-[var(--sage)]" />
                        ) : (
                          <Copy size={11} />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenExternalUrl?.(lastInvited.mailtoUrl)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                  >
                    <Mail size={13} />
                    <span>{isEn ? 'Open Email App' : 'E-posta Uygulamasında Aç'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `${lastInvited.subject}\n\n${lastInvited.body}`,
                        'body'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] cursor-pointer transition"
                  >
                    {copiedInvitePart === 'body' ? (
                      <Check size={13} className="text-[var(--sage)]" />
                    ) : (
                      <Copy size={13} />
                    )}
                    <span>
                      {copiedInvitePart === 'body'
                        ? isEn
                          ? 'Copied!'
                          : 'Kopyalandı!'
                        : isEn
                          ? 'Copy Message'
                          : 'Mesajı Kopyala'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openInviteModal()}
                  className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {isEn ? '+ Invite another member' : '+ Başka üye davet et'}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-3.5 py-1.5 rounded-md bg-[var(--vsc-hover)] hover:bg-[var(--vsc-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
                >
                  {isEn ? 'Done' : 'Tamam'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Member Edit Modal */}
      {modalMode === 'edit' &&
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
              className="w-full max-w-[520px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2">
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Pencil size={14} className="text-[var(--accent)]" />
                  <span>
                    {canEditModalTarget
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
                {/* Pending Invite Resend Strip */}
                {editingMember?.status === 'invited' && editingMember.email && (
                  <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail size={12.5} className="text-[var(--accent)] shrink-0" />
                      <span className="truncate">
                        {isEn ? 'Pending email invite' : 'Bekleyen e-posta daveti'}
                        {editingMember.inviteToken ? ` · ${editingMember.inviteToken}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {editingMember.inviteToken && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(editingMember.inviteToken!, 'code')
                          }
                          className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] cursor-pointer"
                        >
                          {copiedInvitePart === 'code'
                            ? isEn
                              ? 'Copied'
                              : 'Kopyalandı'
                            : isEn
                              ? 'Copy Code'
                              : 'Kodu Kopyala'}
                        </button>
                      )}
                      {onOpenExternalUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const mail = buildInviteEmailContent({
                              email: editingMember.email!,
                              permission: editingMember.permission,
                              inviteToken: editingMember.inviteToken,
                              teamName: teamDisplayName,
                              inviterName:
                                userProfile?.displayName || vaultIdentity.member?.name,
                              locale,
                            });
                            void onOpenExternalUrl(mail.mailtoUrl);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
                        >
                          <Send size={10.5} />
                          <span>{isEn ? 'Resend Email' : 'Maili Tekrar Aç'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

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
                      className="px-2 py-0.5 rounded-[4px] text-[10.5px] font-medium leading-none max-w-[140px] truncate"
                      style={{
                        backgroundColor: activeColorStyle.dot,
                        color: activeColorStyle.textOnDot || '#ffffff',
                      }}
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
                    <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] min-h-[30px]">
                      <button
                        type="button"
                        disabled={!canEditModalTarget}
                        title={
                          isEn
                            ? 'Follow app Accent Color'
                            : 'Uygulama Vurgu Rengini (Accent) kullan'
                        }
                        onClick={() =>
                          setForm((prev) => ({ ...prev, color: 'accent' }))
                        }
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border text-[10px] font-medium transition cursor-pointer disabled:cursor-default ${
                          form.color === 'accent'
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--vsc-border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--accent)' }}
                        />
                        <span>Accent</span>
                      </button>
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
                            value={
                              isCustomHex
                                ? form.color
                                : /^#[0-9a-f]{6}$/i.test(activeColorStyle.dot)
                                  ? activeColorStyle.dot
                                  : '#c4623f'
                            }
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
                      <span>{isEn ? 'Save' : 'Kaydet'}</span>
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
