import React, { useEffect, useState } from 'react';
import type {
  LocalUserProfile,
  ResolvedLocale,
  SaveUserProfilePayload,
  VaultKind,
} from '@shared/types';
import type { EffectiveVaultIdentity } from '@shared/permissions';
import { slugifyHandle } from '@shared/frontmatter';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import {
  getMemberColorStyle,
  getPermissionMeta,
  MEMBER_COLOR_OPTIONS,
} from '@/lib/memberUtils';
import {
  Check,
  Copy,
  Fingerprint,
  MousePointer2,
  Shield,
  UserCircle2,
} from 'lucide-react';

interface ProfileSettingsSectionProps {
  locale: ResolvedLocale;
  userProfile: LocalUserProfile | null;
  vaultName: string;
  vaultKind: VaultKind;
  vaultIdentity: EffectiveVaultIdentity;
  resolveAssetUrl?: (rel: string) => string;
  onSaveUserProfile: (payload: SaveUserProfilePayload) => Promise<void> | void;
}

export const ProfileSettingsSection: React.FC<ProfileSettingsSectionProps> = ({
  locale,
  userProfile,
  vaultName,
  vaultKind,
  vaultIdentity,
  resolveAssetUrl,
  onSaveUserProfile,
}) => {
  const isEn = locale === 'en';
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [color, setColor] = useState(userProfile?.color || 'terracotta');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    setDisplayName(userProfile.displayName);
    setUsername(userProfile.username);
    setEmail(userProfile.email || '');
    setColor(userProfile.color || 'terracotta');
  }, [userProfile]);

  const handleCopyUserId = async () => {
    if (!userProfile?.userId) return;
    try {
      await navigator.clipboard.writeText(userProfile.userId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      await onSaveUserProfile({
        displayName: displayName.trim(),
        username: slugifyHandle(username.trim() || displayName.trim()),
        email: email.trim(),
        color,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const permMeta = getPermissionMeta(vaultIdentity.effectivePermission);
  const activeColorStyle = getMemberColorStyle(color);
  const isCustomHex = /^#[0-9a-f]{6}$/i.test(color);

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--vsc-border)] pb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <UserCircle2 size={15} className="text-[var(--accent)]" />
          <span>{isEn ? 'Global User Profile' : 'Global Kullanıcı Profilim'}</span>
        </h2>
        {userProfile?.userId && (
          <button
            type="button"
            onClick={() => void handleCopyUserId()}
            title={isEn ? 'Copy immutable User ID' : 'Sabit User ID kopyala'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] font-mono-code text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Fingerprint size={11.5} className="text-[var(--accent)]" />
            <span>{userProfile.userId}</span>
            {copiedId ? (
              <Check size={11} className="text-[var(--sage)]" />
            ) : (
              <Copy size={11} className="opacity-70" />
            )}
          </button>
        )}
      </div>

      {/* Live Vault Identity Card */}
      <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <MemberAvatar
            member={{
              name: displayName || userProfile?.displayName || '?',
              color,
              avatar: userProfile?.avatar,
              status: 'active',
            }}
            resolveAssetUrl={resolveAssetUrl}
            size="lg"
            ring
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {displayName || userProfile?.displayName || 'Kalemlique User'}
              </span>
              <span className="text-xs font-mono-code text-[var(--accent)]">
                @{username || userProfile?.username || 'user'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              {isEn
                ? 'This identity is shared across all your Vaults and stays permanently bound to your immutable User ID.'
                : 'Bu kimlik tüm Vault\'larında geçerlidir ve sabit User ID\'ne bağlı kalır; kullanıcı adını değiştirsen bile geçmiş yazarlık izlerin kopmaz.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-[var(--text-muted)]">
            {vaultName}:
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold"
            style={
              vaultKind === 'team'
                ? { backgroundColor: permMeta.badgeBg, color: permMeta.badgeFg }
                : {
                    backgroundColor: 'var(--vsc-subtle)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            <Shield size={11} />
            <span>
              {vaultKind !== 'team'
                ? isEn
                  ? 'Personal (Full)'
                  : 'Kişisel (Tam Yetki)'
                : vaultIdentity.mode === 'guest'
                  ? isEn
                    ? 'Guest (Read-Only)'
                    : 'Misafir (Salt Okunur)'
                  : vaultIdentity.mode === 'pending'
                    ? isEn
                      ? 'Pending Approval'
                      : 'Onay Bekliyor'
                    : isEn
                      ? permMeta.labelEn
                      : permMeta.labelTr}
            </span>
          </span>
        </div>
      </div>

      {/* Edit Global Profile Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 p-4 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Display Name *' : 'Ad Soyad *'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={isEn ? 'e.g. Alex Rivera' : 'örn. Uluç Kaymak'}
              className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Username (@handle)' : 'Kullanıcı Adı (@username)'}
            </label>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] select-none">
                @
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(slugifyHandle(e.target.value))}
                placeholder="uluc"
                className="w-full pl-6 pr-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Email (used to auto-match invitations)' : 'E-posta (davetlerle otomatik eşleşir)'}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@team.com"
              className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Cursor Color' : 'İmleç Rengi'}
            </label>
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] min-h-[30px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                {MEMBER_COLOR_OPTIONS.map((c) => {
                  const active = color === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={isEn ? c.labelEn : c.labelTr}
                      onClick={() => setColor(c.id)}
                      className={`w-4 h-4 rounded-full flex items-center justify-center transition cursor-pointer ${
                        active
                          ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.dot }}
                    >
                      {active && <Check size={9} className="text-white" strokeWidth={3} />}
                    </button>
                  );
                })}
                <label
                  title={isEn ? 'Custom cursor color' : 'Özel imleç rengi seç'}
                  className={`relative w-4 h-4 rounded-full overflow-hidden border border-[var(--vsc-border-strong)] cursor-pointer flex items-center justify-center ${
                    isCustomHex
                      ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{
                    background: isCustomHex
                      ? color
                      : 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                  }}
                >
                  <input
                    type="color"
                    value={isCustomHex ? color : activeColorStyle.dot}
                    onChange={(e) => setColor(e.target.value.toLowerCase())}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Live Multiplayer Cursor Preview */}
              <span className="inline-flex items-center gap-1 shrink-0 select-none">
                <MousePointer2
                  size={12}
                  style={{ color: activeColorStyle.dot, fill: activeColorStyle.dot }}
                  className="-rotate-12"
                />
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-medium text-white leading-none"
                  style={{ backgroundColor: activeColorStyle.dot }}
                >
                  @{username || userProfile?.username || 'user'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end pt-2 border-t border-[var(--vsc-border)]">
          <button
            type="submit"
            disabled={saving || !displayName.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            <Check size={13} />
            <span>
              {savedNotice
                ? isEn
                  ? 'Profile Saved'
                  : 'Profil Kaydedildi'
                : isEn
                  ? 'Save Profile'
                  : 'Profili Kaydet'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
