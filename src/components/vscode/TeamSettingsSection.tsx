import React, { useMemo, useState } from 'react';
import type {
  CreateMemberPayload,
  MemberProfile,
  MentionEntry,
  NoteSummary,
  ResolvedLocale,
  TeamConfig,
  UpdateMemberPayload,
  VaultKind,
} from '@shared/types';
import { slugifyHandle } from '@shared/frontmatter';
import {
  getMemberColorStyle,
  getMemberInitials,
  MEMBER_COLOR_OPTIONS,
} from '@/lib/memberUtils';
import {
  AtSign,
  Check,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Mail,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface TeamSettingsSectionProps {
  locale: ResolvedLocale;
  vaultName: string;
  vaultKind: VaultKind;
  teamConfig: TeamConfig;
  members: MemberProfile[];
  mentions: Record<string, MentionEntry[]>;
  notes: NoteSummary[];
  currentUserHandle: string;
  onSelectCurrentUser: (handle: string) => void;
  onSaveTeamConfig: (patch: Partial<TeamConfig>) => Promise<void> | void;
  onCreateMember: (payload: CreateMemberPayload) => Promise<MemberProfile | null>;
  onUpdateMember: (payload: UpdateMemberPayload) => Promise<MemberProfile | null>;
  onDeleteMember: (memberId: string) => Promise<boolean>;
  onOpenNote: (noteId: string) => void;
}

interface MemberFormState {
  name: string;
  handle: string;
  handleTouched: boolean;
  role: string;
  email: string;
  color: string;
}

const EMPTY_FORM: MemberFormState = {
  name: '',
  handle: '',
  handleTouched: false,
  role: '',
  email: '',
  color: 'terracotta',
};

export const TeamSettingsSection: React.FC<TeamSettingsSectionProps> = ({
  locale,
  vaultName,
  vaultKind,
  teamConfig,
  members,
  mentions,
  notes,
  currentUserHandle,
  onSelectCurrentUser,
  onSaveTeamConfig,
  onCreateMember,
  onUpdateMember,
  onDeleteMember,
  onOpenNote,
}) => {
  const isEn = locale === 'en';
  const [teamNameDraft, setTeamNameDraft] = useState(teamConfig.teamName || '');
  const [membersFolderDraft, setMembersFolderDraft] = useState(
    teamConfig.membersFolder || (isEn ? 'Members' : 'Üyeler')
  );
  const [configSavedNotice, setConfigSavedNotice] = useState(false);

  const [addingMember, setAddingMember] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeMember = useMemo(
    () =>
      members.find(
        (m) => m.handle.toLowerCase() === currentUserHandle.toLowerCase()
      ) || null,
    [members, currentUserHandle]
  );

  // Precompute assigned open tasks per member
  const assignedCountByHandle = useMemo(() => {
    const counts = new Map<string, number>();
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
      counts.set(h, count);
    }
    return counts;
  }, [members, notes]);

  const handleToggleVaultKind = async (nextKind: VaultKind) => {
    await onSaveTeamConfig({ enabled: nextKind === 'team' });
  };

  const handleSaveWorkspaceMeta = async () => {
    await onSaveTeamConfig({
      teamName: teamNameDraft.trim(),
      membersFolder:
        membersFolderDraft.trim() || (isEn ? 'Members' : 'Üyeler'),
    });
    setConfigSavedNotice(true);
    window.setTimeout(() => setConfigSavedNotice(false), 1800);
  };

  const openAddForm = () => {
    setEditingMemberId(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setForm({
      ...EMPTY_FORM,
      color:
        MEMBER_COLOR_OPTIONS[members.length % MEMBER_COLOR_OPTIONS.length].id,
    });
    setAddingMember(true);
  };

  const openEditForm = (m: MemberProfile) => {
    setAddingMember(false);
    setConfirmDeleteId(null);
    setFormError(null);
    setEditingMemberId(m.id);
    setForm({
      name: m.name,
      handle: m.handle,
      handleTouched: true,
      role: m.role || '',
      email: m.email || '',
      color: m.color || 'terracotta',
    });
  };

  const closeForm = () => {
    setAddingMember(false);
    setEditingMemberId(null);
    setFormError(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      setFormError(
        isEn ? 'Please enter a member name.' : 'Lütfen bir üye adı gir.'
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      if (editingMemberId) {
        const updated = await onUpdateMember({
          id: editingMemberId,
          name: cleanName,
          handle: form.handle.trim() || slugifyHandle(cleanName),
          role: form.role.trim(),
          email: form.email.trim(),
          color: form.color,
        });
        if (updated && currentUserHandle === members.find((x) => x.id === editingMemberId)?.handle) {
          onSelectCurrentUser(updated.handle);
        }
      } else {
        const created = await onCreateMember({
          name: cleanName,
          handle: form.handle.trim() || slugifyHandle(cleanName),
          role: form.role.trim() || undefined,
          email: form.email.trim() || undefined,
          color: form.color,
        });
        if (created && !currentUserHandle) {
          onSelectCurrentUser(created.handle);
        }
      }
      closeForm();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not save member.'
            : 'Üye kaydedilemedi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (member: MemberProfile) => {
    setSubmitting(true);
    try {
      const ok = await onDeleteMember(member.id);
      if (ok && currentUserHandle.toLowerCase() === member.handle.toLowerCase()) {
        const remaining = members.filter((m) => m.id !== member.id);
        onSelectCurrentUser(remaining[0]?.handle || '');
      }
      setConfirmDeleteId(null);
    } finally {
      setSubmitting(false);
    }
  };

  const renderMemberForm = (mode: 'create' | 'edit') => (
    <form
      onSubmit={handleSubmitForm}
      className="rounded-lg border border-[var(--accent)]/45 bg-[var(--vsc-sidebar-bg)]/80 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
          {mode === 'create' ? (
            <UserPlus size={13} className="text-[var(--accent)]" />
          ) : (
            <Pencil size={13} className="text-[var(--accent)]" />
          )}
          <span>
            {mode === 'create'
              ? isEn
                ? 'New Team Member'
                : 'Yeni Ekip Üyesi'
              : isEn
                ? 'Edit Member'
                : 'Üyeyi Düzenle'}
          </span>
        </div>
        <button
          type="button"
          onClick={closeForm}
          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Full Name *' : 'Ad Soyad *'}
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
                handle: prev.handleTouched ? prev.handle : slugifyHandle(val),
              }));
            }}
            className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Handle (@mention)' : 'Kullanıcı Adı (@mention)'}
          </label>
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] select-none">
              @
            </span>
            <input
              type="text"
              value={form.handle}
              placeholder={isEn ? 'alex' : 'uluc'}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  handle: slugifyHandle(e.target.value),
                  handleTouched: true,
                }))
              }
              className="w-full pl-6 pr-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
            {isEn ? 'Role / Title' : 'Rol / Unvan'}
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
      </div>

      {/* Avatar Color Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            {isEn ? 'Badge Color:' : 'Avatar Rengi:'}
          </span>
          <div className="flex items-center gap-1.5">
            {MEMBER_COLOR_OPTIONS.map((c) => {
              const active = form.color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  title={isEn ? c.labelEn : c.labelTr}
                  onClick={() => setForm((prev) => ({ ...prev, color: c.id }))}
                  className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                    active ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-sidebar-bg)]' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.dot }}
                >
                  {active && <Check size={10} className="text-white" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={closeForm}
            className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
          >
            {isEn ? 'Cancel' : 'İptal'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            <Check size={12} />
            <span>
              {mode === 'create'
                ? isEn
                  ? 'Add Member'
                  : 'Üyeyi Ekle'
                : isEn
                  ? 'Save Changes'
                  : 'Değişiklikleri Kaydet'}
            </span>
          </button>
        </div>
      </div>

      {formError && (
        <p className="text-[11px] text-[var(--crimson)]">{formError}</p>
      )}
    </form>
  );

  return (
    <div className="space-y-7">
      {/* 1. Workspace Mode: Personal vs Team Vault */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Users size={14} className="text-[var(--accent)]" />
            <span>{isEn ? 'Team Workspace & Mode' : 'Ekip Çalışma Alanı ve Modu'}</span>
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
                ? 'Optimized for solo local-first note taking. Stays clean and distraction-free.'
                : 'Bireysel, yerel öncelikli not alma için sade ve dikkat dağıtmayan çalışma alanı.'}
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
                ? 'Stores team config in .kalem/team.json so members, @mentions, and author tracking travel with the Vault.'
                : 'Ekip yapılandırmasını .kalem/team.json içinde saklar; üyeler, @mention ve yazarlık takibi Vault ile taşınır.'}
            </p>
          </button>
        </div>

        {/* Vault Team Metadata Config */}
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Team Name' : 'Ekip Adı'}
              </label>
              <input
                type="text"
                value={teamNameDraft}
                placeholder={vaultName}
                onChange={(e) => setTeamNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveWorkspaceMeta();
                }}
                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Members Folder (Markdown profiles)' : 'Üyeler Klasörü (Markdown profilleri)'}
              </label>
              <input
                type="text"
                value={membersFolderDraft}
                placeholder={isEn ? 'Members' : 'Üyeler'}
                onChange={(e) => setMembersFolderDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveWorkspaceMeta();
                }}
                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--vsc-border)]">
            <div className="flex items-center justify-between gap-3 flex-1 min-w-[240px]">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  {isEn
                    ? 'Auto-stamp Created by & Last edited by'
                    : 'Oluşturan ve Son Düzenleyen bilgisini otomatik yaz'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isEn
                    ? 'Automatically records created_by and last_edited_by in YAML frontmatter using your local identity.'
                    : 'Not oluştururken ve kaydederken aktif kimliğini YAML frontmatter (created_by / last_edited_by) içine işler.'}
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

            <button
              type="button"
              onClick={handleSaveWorkspaceMeta}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition shrink-0"
            >
              {configSavedNotice ? (
                <>
                  <Check size={12} className="text-[var(--sage)]" />
                  <span>{isEn ? 'Saved' : 'Kaydedildi'}</span>
                </>
              ) : (
                <span>{isEn ? 'Save Team Info' : 'Ekip Bilgilerini Kaydet'}</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Local Device Identity ("Who am I?") */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <UserCheck size={14} className="text-[var(--accent)]" />
            <span>{isEn ? 'My Local Identity (This Device)' : 'Bu Cihazdaki Kimliğim (Ben Kimim?)'}</span>
          </h2>
        </div>

        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 p-3.5">
          {members.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  {isEn
                    ? 'No team members in this Vault yet'
                    : 'Bu Vault içinde henüz kayıtlı üye yok'}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isEn
                    ? 'Add yourself as the first member to enable @mentions, Inbox, and automatic author tracking.'
                    : '@mention, Gelen Kutusu ve otomatik yazarlık takibini başlatmak için önce kendini üye olarak ekle.'}
                </p>
              </div>
              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
              >
                <UserPlus size={13} />
                <span>{isEn ? 'Add Myself' : 'Kendimi Üye Olarak Ekle'}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {activeMember ? (
                  <>
                    <span
                      className="w-9 h-9 rounded-full text-xs font-bold flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: getMemberColorStyle(activeMember.color).bg,
                        color: getMemberColorStyle(activeMember.color).fg,
                      }}
                    >
                      {getMemberInitials(activeMember.name)}
                    </span>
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
                        {activeMember.role ||
                          (isEn
                            ? 'Stored only on this device; does not affect teammates.'
                            : 'Yalnızca bu cihazda saklanır; diğer ekip üyelerini etkilemez.')}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[var(--text-muted)]">
                    {isEn
                      ? 'Select your profile from the list on the right.'
                      : 'Sağdaki listeden bu cihazda kullanacağın profili seç.'}
                  </div>
                )}
              </div>

              <select
                value={currentUserHandle}
                onChange={(e) => onSelectCurrentUser(e.target.value)}
                className="px-2.5 py-1.5 rounded-md bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer min-w-[200px]"
              >
                <option value="">
                  {isEn ? '— Not selected (Anonymous) —' : '— Seçilmedi (Anonim) —'}
                </option>
                {members.map((m) => (
                  <option key={m.id} value={m.handle}>
                    {m.name} (@{m.handle})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 3. Team Member Directory */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <span>
              {isEn
                ? `Team Members (${members.length})`
                : `Ekip Üyeleri (${members.length})`}
            </span>
          </h2>
          {!addingMember && (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
            >
              <Plus size={12} />
              <span>{isEn ? 'Add Member' : 'Üye Ekle'}</span>
            </button>
          )}
        </div>

        {addingMember && renderMemberForm('create')}

        {members.length === 0 && !addingMember ? (
          <div className="rounded-lg border border-dashed border-[var(--vsc-border-strong)] px-4 py-6 text-center space-y-2">
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? `Each member is saved as a standard Markdown profile note inside "${teamConfig.membersFolder || 'Members'}/".`
                : `Her üye "${teamConfig.membersFolder || 'Üyeler'}/" klasöründe standart bir Markdown profil notu olarak saklanır.`}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {members.map((m) => {
              const isEditingThis = editingMemberId === m.id;
              if (isEditingThis) {
                return <div key={m.id}>{renderMemberForm('edit')}</div>;
              }
              const isMe =
                currentUserHandle.toLowerCase() === m.handle.toLowerCase();
              const colorStyle = getMemberColorStyle(m.color);
              const mentionCount = (mentions[m.handle] || []).length;
              const taskCount = assignedCountByHandle.get(m.handle.toLowerCase()) || 0;
              const isConfirmingDelete = confirmDeleteId === m.id;

              return (
                <div
                  key={m.id}
                  className={`rounded-lg border px-3.5 py-2.5 transition ${
                    isMe
                      ? 'border-[var(--accent)]/55 bg-[var(--accent-soft)]/35'
                      : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className="w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: colorStyle.bg,
                          color: colorStyle.fg,
                        }}
                      >
                        {getMemberInitials(m.name)}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {m.name}
                          </span>
                          <span className="text-[11px] font-mono-code text-[var(--text-muted)]">
                            @{m.handle}
                          </span>
                          {isMe && (
                            <span className="px-1.5 py-0.2 rounded-full text-[9.5px] bg-[var(--accent)] text-[var(--accent-fg)] font-medium">
                              {isEn ? 'You' : 'Ben'}
                            </span>
                          )}
                          {m.role && (
                            <span className="px-1.5 py-0.2 rounded bg-[var(--vsc-subtle)] text-[10px] text-[var(--text-secondary)]">
                              {m.role}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 mt-1 text-[10.5px] text-[var(--text-muted)] flex-wrap">
                          {m.email && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <Mail size={10} />
                              {m.email}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <AtSign size={10} />
                            {mentionCount} {isEn ? 'mentions' : 'mention'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={10} />
                            {taskCount} {isEn ? 'open tasks' : 'açık görev'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isMe && (
                        <button
                          type="button"
                          onClick={() => onSelectCurrentUser(m.handle)}
                          className="px-2 py-1 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                        >
                          {isEn ? 'Set as Me' : 'Benim'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenNote(m.id)}
                        title={isEn ? 'Open profile note' : 'Profil notunu aç'}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                      >
                        <ExternalLink size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(m)}
                        title={isEn ? 'Edit member' : 'Üyeyi düzenle'}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                      >
                        <Pencil size={12} />
                      </button>
                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1 ml-1">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleConfirmDelete(m)}
                            className="px-2 py-1 rounded bg-[var(--crimson)] text-white text-[10.5px] font-medium cursor-pointer"
                          >
                            {isEn ? 'Confirm' : 'Sil'}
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
                          title={isEn ? 'Delete member' : 'Üyeyi sil'}
                          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Local-First Collaboration Roadmap Notice */}
      <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 p-3.5 flex items-start gap-2.5">
        <Sparkles size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
        <div className="space-y-1 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
          <div className="font-semibold text-[var(--text-primary)]">
            {isEn
              ? 'Local-First Team Architecture'
              : 'Local-First Ekip Mimarisi'}
          </div>
          <p>
            {isEn
              ? 'Team metadata lives in .kalem/team.json and member profiles live as plain Markdown files — ready for Git Sync, Comments, and upcoming Yjs real-time collaboration.'
              : 'Ekip ayarları .kalem/team.json dosyasında, üye profilleri ise standart Markdown notları olarak saklanır — Git Sync, Sidecar Yorumlar ve Yjs canlı düzenleme katmanlarıyla tam uyumludur.'}
          </p>
        </div>
      </div>
    </div>
  );
};
