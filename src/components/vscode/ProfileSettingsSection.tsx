import React, { useEffect, useRef, useState } from 'react';
import type {
  DeviceIdentityInfo,
  LocalUserProfile,
  ResolvedLocale,
  SaveUserProfilePayload,
  VaultKind,
} from '@shared/types';
import type { EffectiveVaultIdentity } from '@shared/permissions';
import {
  isValidUsername,
  sanitizeUsernameInput,
  slugifyHandle,
} from '@shared/frontmatter';
import {
  deriveUserDiscriminator,
  formatDiscordUserTag,
} from '@shared/teamspace';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import {
  getMemberColorStyle,
  MEMBER_COLOR_OPTIONS,
} from '@/lib/memberUtils';
import { useI18n } from '@/lib/i18n';
import { extractClipboardFiles } from '@/lib/clipboardImage';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Loader2,
  MousePointer2,
  Server,
  ShieldCheck,
  Trash2,
  UserCircle2,
} from 'lucide-react';

interface ProfileSettingsSectionProps {
  locale: ResolvedLocale;
  userProfile: LocalUserProfile | null;
  deviceIdentity?: DeviceIdentityInfo | null;
  vaultName: string;
  vaultKind: VaultKind;
  vaultIdentity: EffectiveVaultIdentity;
  userDataPath?: string | null;
  onOpenUserDataFolder?: () => void | Promise<boolean | undefined>;
  resolveAssetUrl?: (rel: string) => string;
  onSaveUserProfile: (payload: SaveUserProfilePayload) => Promise<void> | void;
  onPickUserAvatar?: () => Promise<string | null>;
  onExportRecoveryKey?: () => Promise<string | null>;
  onImportRecoveryKey?: (
    recoveryKey: string
  ) => Promise<{
    ok: boolean;
    profile?: LocalUserProfile;
    identity?: DeviceIdentityInfo;
    error?: string;
  }>;
  onSetDefaultHomeserver?: (
    url: string
  ) => Promise<{ ok: boolean; url: string; error?: string }>;
}

/** Browser-fallback square avatar resizer (used when running outside Electron). */
async function resizeImageFileToDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - size) / 2);
        const sy = Math.floor((img.height - size) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = 192;
        canvas.height = 192;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 192, 192);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(null);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export const ProfileSettingsSection: React.FC<ProfileSettingsSectionProps> = ({
  locale,
  userProfile,
  deviceIdentity,
  userDataPath,
  onOpenUserDataFolder,
  resolveAssetUrl,
  onSaveUserProfile,
  onPickUserAvatar,
  onExportRecoveryKey,
  onImportRecoveryKey,
  onSetDefaultHomeserver,
}) => {
  const { t } = useI18n();
  const isEn = locale === 'en';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [color, setColor] = useState(userProfile?.color || 'terracotta');
  const [avatar, setAvatar] = useState(userProfile?.avatar || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // BIP-39 Seed Phrase state
  const [revealedPhrase, setRevealedPhrase] = useState<string | null>(null);
  const [loadingPhrase, setLoadingPhrase] = useState(false);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [showImportKey, setShowImportKey] = useState(false);
  const [importKeyDraft, setImportKeyDraft] = useState('');
  const [importingKey, setImportingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Homeserver URL state
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverDraft, setServerDraft] = useState(
    deviceIdentity?.defaultHomeserver ||
      'https://kalemlique-auth-api.uluckaymak.workers.dev'
  );
  const [serverStatus, setServerStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!userProfile) return;
    setDisplayName(userProfile.displayName);
    setUsername(userProfile.username);
    setColor(userProfile.color || 'terracotta');
    setAvatar(userProfile.avatar || '');
  }, [userProfile]);

  useEffect(() => {
    if (deviceIdentity?.defaultHomeserver) {
      setServerDraft(deviceIdentity.defaultHomeserver);
    }
  }, [deviceIdentity?.defaultHomeserver]);

  const isNewUser =
    !userProfile ||
    (!userProfile.displayName?.trim() && !userProfile.username?.trim());

  const effectiveUserId = deviceIdentity?.userId || userProfile?.userId;
  const discriminator =
    deviceIdentity?.discriminator ||
    (effectiveUserId ? deriveUserDiscriminator(effectiveUserId) : '0000');
  const activeUsername = username || userProfile?.username || '';
  const discordTag = activeUsername
    ? formatDiscordUserTag(activeUsername, effectiveUserId)
    : '';
  const recoveryWordCount = deviceIdentity?.recoveryWordCount || 12;

  const handleCopyUserTag = async () => {
    if (!discordTag) return;
    try {
      await navigator.clipboard.writeText(discordTag);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // ignore
    }
  };

  const handlePickAvatar = async () => {
    if (onPickUserAvatar) {
      const dataUrl = await onPickUserAvatar();
      if (dataUrl) {
        setAvatar(dataUrl);
        if (!isNewUser) {
          await onSaveUserProfile({
            displayName: displayName.trim() || userProfile?.displayName || '',
            username: sanitizeUsernameInput(username) || userProfile?.username || '',
            color,
            avatar: dataUrl,
          });
          setSavedNotice(true);
          window.setTimeout(() => setSavedNotice(false), 1500);
        }
        return;
      }
    }
    // Browser fallback if native picker returned null/unavailable
    if (!onPickUserAvatar && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleApplyAvatarFile = async (file: File) => {
    const dataUrl = await resizeImageFileToDataUrl(file);
    if (!dataUrl) return;
    setAvatar(dataUrl);
    if (!isNewUser) {
      await onSaveUserProfile({
        displayName: displayName.trim() || userProfile?.displayName || '',
        username: sanitizeUsernameInput(username) || userProfile?.username || '',
        color,
        avatar: dataUrl,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1500);
    }
  };

  const handleBrowserFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await handleApplyAvatarFile(file);
  };

  const handleRemoveAvatar = async () => {
    setAvatar('');
    if (!isNewUser) {
      await onSaveUserProfile({
        displayName: displayName.trim() || userProfile?.displayName || '',
        username: sanitizeUsernameInput(username) || userProfile?.username || '',
        color,
        avatar: '',
      });
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDisplayName = displayName.trim();
    const cleanUsername = sanitizeUsernameInput(username);
    if (!cleanDisplayName || !isValidUsername(cleanUsername)) return;
    setSaving(true);
    try {
      await onSaveUserProfile({
        displayName: cleanDisplayName,
        username: cleanUsername || slugifyHandle(cleanDisplayName),
        color,
        avatar,
      });
      setUsername(cleanUsername);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRevealPhrase = async () => {
    if (revealedPhrase) {
      setRevealedPhrase(null);
      return;
    }
    if (!onExportRecoveryKey) return;
    setLoadingPhrase(true);
    setKeyMessage(null);
    try {
      const phrase = await onExportRecoveryKey();
      if (phrase) {
        setRevealedPhrase(phrase);
      }
    } finally {
      setLoadingPhrase(false);
    }
  };

  const handleCopyRecoveryKey = async () => {
    if (!onExportRecoveryKey) return;
    const key = revealedPhrase || (await onExportRecoveryKey());
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setCopiedRecoveryKey(true);
      setKeyMessage({
        type: 'ok',
        text: isEn
          ? 'Seed phrase copied. Keep it private — enter these words on another device to restore your identity.'
          : 'Kurtarma kelimeleri kopyalandı. Gizli tutun — başka bir cihazda kimliğinizi geri yüklemek için bu kelimeleri girin.',
      });
      window.setTimeout(() => setCopiedRecoveryKey(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleImportRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportRecoveryKey || !importKeyDraft.trim()) return;
    setImportingKey(true);
    setKeyMessage(null);
    try {
      const res = await onImportRecoveryKey(importKeyDraft.trim());
      if (!res.ok) {
        setKeyMessage({
          type: 'error',
          text:
            res.error ||
            (isEn ? 'Could not import seed phrase.' : 'Kurtarma kelimeleri yüklenemedi.'),
        });
        return;
      }
      setImportKeyDraft('');
      setRevealedPhrase(null);
      setShowImportKey(false);
      setKeyMessage({
        type: 'ok',
        text: isEn
          ? 'Identity restored on this device.'
          : 'Kimlik bu cihaza başarıyla yüklendi.',
      });
    } finally {
      setImportingKey(false);
    }
  };

  const handleSaveHomeserver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetDefaultHomeserver) return;
    const res = await onSetDefaultHomeserver(serverDraft);
    if (!res.ok) {
      setServerStatus(res.error || 'Invalid URL');
      return;
    }
    setServerDraft(res.url);
    setServerStatus(isEn ? 'Saved' : 'Kaydedildi');
    window.setTimeout(() => setServerStatus(null), 1800);
  };

  const activeColorStyle = getMemberColorStyle(color);
  const isCustomHex = /^#[0-9a-f]{6}$/i.test(color);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="border-b border-[var(--vsc-border)] pb-2 flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <UserCircle2 size={15} className="text-[var(--accent)]" />
          <span>{isEn ? 'Global User Profile' : 'Global Kullanıcı Profilim'}</span>
        </h2>
      </div>

      {/* Profile Preview + Avatar Upload Card */}
      <div
        onPaste={(e) => {
          const images = extractClipboardFiles(e.clipboardData, { imagesOnly: true });
          if (images.length === 0) return;
          e.preventDefault();
          void handleApplyAvatarFile(images[0]);
        }}
        className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 flex items-center justify-between gap-3 flex-wrap"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => void handlePickAvatar()}
            title={isEn ? 'Change profile photo' : 'Profil fotoğrafını değiştir'}
            className="relative group rounded-full cursor-pointer shrink-0 focus:outline-none"
          >
            <MemberAvatar
              member={{
                name: displayName || userProfile?.displayName || '?',
                color,
                avatar: avatar || undefined,
                status: 'active',
              }}
              resolveAssetUrl={resolveAssetUrl}
              size="lg"
              ring
            />
            <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
              <Camera size={14} className="text-white" />
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => void handleBrowserFileChange(e)}
            className="hidden"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-sm font-semibold truncate ${
                  displayName.trim() || userProfile?.displayName
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {displayName.trim() ||
                  userProfile?.displayName ||
                  (isEn ? 'New User' : 'Yeni Kullanıcı')}
              </span>
              {activeUsername ? (
                <button
                  type="button"
                  onClick={() => void handleCopyUserTag()}
                  title={isEn ? 'Copy user tag' : 'Kullanıcı etiketini kopyala'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] font-mono-code text-xs text-[var(--text-primary)] cursor-pointer transition"
                >
                  <span>{activeUsername}</span>
                  <span className="text-[var(--text-muted)]">#{discriminator}</span>
                  {copiedId ? (
                    <Check size={11} className="text-[var(--sage)] ml-0.5" />
                  ) : (
                    <Copy size={10.5} className="text-[var(--text-muted)] ml-0.5" />
                  )}
                </button>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-muted)]">
                  #{discriminator}
                </span>
              )}
            </div>
            {avatar && (
              <div className="mt-1.5">
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border)] hover:bg-[var(--crimson-soft)] text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer transition"
                >
                  <Trash2 size={10.5} />
                  <span>{isEn ? 'Remove Photo' : 'Fotoğrafı Kaldır'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Global Profile Form */}
      <form
        onSubmit={handleSubmitProfile}
        className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 space-y-4"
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
              {isEn ? 'Username' : 'Kullanıcı Adı'}
            </label>
            <div className="relative">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(sanitizeUsernameInput(e.target.value))}
                placeholder="uluckaymak"
                autoComplete="off"
                spellCheck={false}
                className="w-full pl-2.5 pr-14 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono-code text-xs text-[var(--text-muted)] select-none">
                #{discriminator}
              </span>
            </div>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Cursor Color' : 'İmleç Rengi'}
            </label>
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] min-h-[32px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  title={
                    isEn
                      ? 'Follow app Accent Color'
                      : 'Uygulama Vurgu Rengini (Accent) kullan'
                  }
                  onClick={() => setColor('accent')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                    color === 'accent'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--vsc-border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                  <span>{isEn ? 'Accent' : 'Accent'}</span>
                </button>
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
                    value={
                      isCustomHex
                        ? color
                        : /^#[0-9a-f]{6}$/i.test(activeColorStyle.dot)
                          ? activeColorStyle.dot
                          : '#c4623f'
                    }
                    onChange={(e) => setColor(e.target.value.toLowerCase())}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Live Multiplayer Cursor Preview (Display Name) */}
              <span className="inline-flex items-center gap-1 shrink-0 select-none">
                <MousePointer2
                  size={12}
                  style={{ color: activeColorStyle.dot, fill: activeColorStyle.dot }}
                  className="-rotate-12"
                />
                <span
                  className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium leading-none max-w-[140px] truncate"
                  style={{
                    backgroundColor: activeColorStyle.dot,
                    color: activeColorStyle.textOnDot || '#ffffff',
                  }}
                >
                  {displayName.trim() || userProfile?.displayName || 'User'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end pt-2 border-t border-[var(--vsc-border)]">
          <button
            type="submit"
            disabled={saving || !displayName.trim() || !isValidUsername(username)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            <Check size={13} />
            <span>
              {isNewUser
                ? isEn
                  ? 'Create User'
                  : 'Kullanıcı Oluştur'
                : savedNotice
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

      {/* Seed Phrase & Identity Recovery Card */}
      <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <ShieldCheck size={14} className="text-[var(--sage)]" />
            <span>
              {isEn
                ? `Recovery Seed Phrase (${recoveryWordCount} Words)`
                : `Kurtarma Kelimeleri (${recoveryWordCount} Kelime)`}
            </span>
          </div>
          {onSetDefaultHomeserver && (
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <Server size={11} />
              <span>{isEn ? 'Homeserver' : 'Homeserver'}</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          {isEn
            ? 'No email or password needed. Your identity is derived from a private seed phrase stored in your OS keychain — use it to restore this account on another device.'
            : 'E-posta veya parola gerekmez. Kimliğiniz işletim sistemi anahtar deposundaki gizli kurtarma kelimelerinden türetilir — başka bir cihazda hesabınızı geri yüklemek için bu kelimeleri kullanın.'}
        </p>

        <div className="flex items-center gap-2 flex-wrap">
          {onExportRecoveryKey && (
            <button
              type="button"
              disabled={loadingPhrase}
              onClick={() => void handleToggleRevealPhrase()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-primary)] cursor-pointer transition"
            >
              {loadingPhrase ? (
                <Loader2 size={12} className="animate-spin" />
              ) : revealedPhrase ? (
                <EyeOff size={12} />
              ) : (
                <Eye size={12} />
              )}
              <span>
                {revealedPhrase
                  ? isEn
                    ? 'Hide Words'
                    : 'Kelimeleri Gizle'
                  : isEn
                    ? 'Show Seed Phrase'
                    : 'Kelimeleri Göster'}
              </span>
            </button>
          )}
          {onExportRecoveryKey && (
            <button
              type="button"
              onClick={() => void handleCopyRecoveryKey()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              {copiedRecoveryKey ? (
                <Check size={12} className="text-[var(--sage)]" />
              ) : (
                <Copy size={12} />
              )}
              <span>
                {copiedRecoveryKey
                  ? isEn
                    ? 'Copied'
                    : 'Kopyalandı'
                  : isEn
                    ? 'Copy Phrase'
                    : 'Kopyala'}
              </span>
            </button>
          )}
          {onImportRecoveryKey && (
            <button
              type="button"
              onClick={() => {
                setShowImportKey((v) => !v);
                setKeyMessage(null);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <KeyRound size={12} />
              <span>
                {isEn ? 'Restore Another Device' : 'Başka Cihazdan Yükle'}
              </span>
            </button>
          )}
        </div>

        {revealedPhrase && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 p-2.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]">
            {revealedPhrase.split(/\s+/).map((word, idx) => (
              <div
                key={`${idx}-${word}`}
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] font-mono-code text-[11.5px]"
              >
                <span className="text-[10px] text-[var(--text-muted)] w-4 text-right select-none">
                  {idx + 1}.
                </span>
                <span className="text-[var(--text-primary)] select-all">{word}</span>
              </div>
            ))}
          </div>
        )}

        {showImportKey && onImportRecoveryKey && (
          <form onSubmit={handleImportRecoveryKey} className="space-y-2 pt-1">
            <textarea
              rows={2}
              value={importKeyDraft}
              onChange={(e) => setImportKeyDraft(e.target.value)}
              placeholder={
                isEn
                  ? 'Enter your 12-word recovery phrase separated by spaces...'
                  : '12 kelimelik kurtarma ifadenizi boşlukla ayırarak girin...'
              }
              spellCheck={false}
              className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none resize-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importingKey || !importKeyDraft.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition shrink-0"
              >
                {importingKey ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Check size={12} />
                )}
                <span>{isEn ? 'Restore Identity' : 'Kimliği Yükle'}</span>
              </button>
            </div>
          </form>
        )}

        {keyMessage && (
          <div
            className={`flex items-center gap-1.5 text-[11px] ${
              keyMessage.type === 'error'
                ? 'text-[var(--crimson)]'
                : 'text-[var(--sage)]'
            }`}
          >
            {keyMessage.type === 'error' ? (
              <AlertCircle size={12} className="shrink-0" />
            ) : (
              <Check size={12} className="shrink-0" />
            )}
            <span>{keyMessage.text}</span>
          </div>
        )}

        {showServerConfig && onSetDefaultHomeserver && (
          <form
            onSubmit={handleSaveHomeserver}
            className="pt-2.5 border-t border-[var(--vsc-border)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="url"
              value={serverDraft}
              onChange={(e) => setServerDraft(e.target.value)}
              placeholder="https://kalemlique-auth-api.uluckaymak.workers.dev"
              className="flex-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer transition shrink-0"
            >
              {serverStatus || (isEn ? 'Save Server' : 'Sunucuyu Kaydet')}
            </button>
          </form>
        )}
      </div>

      {/* User Settings Folder */}
      <div className="pt-1 space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
          {t('settings.userData.title')}
        </h2>
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[var(--text-secondary)]">
              {t('settings.userData.desc')}
            </div>
            <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate mt-1">
              {userDataPath || t('settings.userData.browserUnavailable')}
            </div>
          </div>
          <button
            type="button"
            disabled={!userDataPath || !onOpenUserDataFolder}
            onClick={() => onOpenUserDataFolder?.()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] disabled:opacity-50 disabled:cursor-not-allowed shrink-0 cursor-pointer transition"
          >
            <FolderOpen size={12} />
            <span>{t('settings.userData.openButton')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
