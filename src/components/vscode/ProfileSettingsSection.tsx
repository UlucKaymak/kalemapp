import React, { useEffect, useState } from 'react';
import type {
  AuthOtpRequestResult,
  AuthProfileUpdatePayload,
  AuthProfileUpdateResult,
  AuthState,
  AuthUsernameCheckResult,
  AuthVerifyResult,
  CloudVaultInvite,
  LocalUserProfile,
  MemberProfile,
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
import { isValidEmail } from '@shared/membersBase';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import {
  getMemberColorStyle,
  getPermissionMeta,
  MEMBER_COLOR_OPTIONS,
} from '@/lib/memberUtils';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MousePointer2,
  RefreshCw,
  Server,
  UserCircle2,
  WifiOff,
} from 'lucide-react';

interface ProfileSettingsSectionProps {
  locale: ResolvedLocale;
  userProfile: LocalUserProfile | null;
  authState?: AuthState | null;
  vaultName: string;
  vaultKind: VaultKind;
  vaultIdentity: EffectiveVaultIdentity;
  resolveAssetUrl?: (rel: string) => string;
  onSaveUserProfile: (payload: SaveUserProfilePayload) => Promise<void> | void;
  onSetAuthApiUrl?: (
    url: string
  ) => Promise<{ ok: boolean; apiUrl: string; error?: string }>;
  onRequestAuthOtp?: (
    email: string,
    locale?: ResolvedLocale
  ) => Promise<AuthOtpRequestResult>;
  onVerifyAuthOtp?: (email: string, code: string) => Promise<AuthVerifyResult>;
  onUpdateAuthProfile?: (
    payload: AuthProfileUpdatePayload
  ) => Promise<AuthProfileUpdateResult>;
  onCheckAuthUsername?: (username: string) => Promise<AuthUsernameCheckResult>;
  onLogoutAuth?: () => Promise<boolean>;
  onAcceptCloudInvite?: (
    token: string
  ) => Promise<{
    ok: boolean;
    invite?: CloudVaultInvite;
    member?: MemberProfile | null;
    error?: string;
  }>;
  onRefreshAuthState?: () => Promise<void>;
}

export const ProfileSettingsSection: React.FC<ProfileSettingsSectionProps> = ({
  locale,
  userProfile,
  authState,
  resolveAssetUrl,
  onSaveUserProfile,
  onSetAuthApiUrl,
  onRequestAuthOtp,
  onVerifyAuthOtp,
  onUpdateAuthProfile,
  onCheckAuthUsername,
  onLogoutAuth,
  onAcceptCloudInvite,
  onRefreshAuthState,
}) => {
  const isEn = locale === 'en';
  const isSignedIn = Boolean(authState?.authenticated && authState.user);
  const authUser = authState?.user ?? null;

  // Profile form state
  const [displayName, setDisplayName] = useState(
    authUser?.displayName || userProfile?.displayName || ''
  );
  const [username, setUsername] = useState(
    authUser?.username || userProfile?.username || ''
  );
  const [email, setEmail] = useState(authUser?.email || userProfile?.email || '');
  const [color, setColor] = useState(
    authUser?.color || userProfile?.color || 'terracotta'
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Live username availability check (only when signed in + online)
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken'
  >('idle');

  // Email OTP Sign-In state
  const [otpStep, setOtpStep] = useState<'email' | 'code'>('email');
  const [loginEmail, setLoginEmail] = useState(userProfile?.email || '');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Server URL config
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(
    authState?.apiUrl || 'https://kalemlique-auth-api.uluckaymak.workers.dev'
  );
  const [savingServerUrl, setSavingServerUrl] = useState(false);
  const [serverUrlStatus, setServerUrlStatus] = useState<string | null>(null);

  // Pending invites action state
  const [acceptingToken, setAcceptingToken] = useState<string | null>(null);
  const [copiedInviteToken, setCopiedInviteToken] = useState<string | null>(null);
  const [inviteStatusMessage, setInviteStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (authUser) {
      setDisplayName(authUser.displayName);
      setUsername(authUser.username);
      setEmail(authUser.email);
      setColor(authUser.color || 'terracotta');
      setUsernameStatus('idle');
      return;
    }
    if (!userProfile) return;
    setDisplayName(userProfile.displayName);
    setUsername(userProfile.username);
    setEmail(userProfile.email || '');
    setColor(userProfile.color || 'terracotta');
  }, [authUser, userProfile]);

  useEffect(() => {
    if (authState?.apiUrl) {
      setServerUrlDraft(authState.apiUrl);
    }
  }, [authState?.apiUrl]);

  // Debounced global @username check when signed in and editing username
  useEffect(() => {
    if (!isSignedIn || authState?.offline || !onCheckAuthUsername) {
      setUsernameStatus('idle');
      return;
    }
    const clean = sanitizeUsernameInput(username);
    if (!clean || clean.length < 2 || clean === authUser?.username) {
      setUsernameStatus('idle');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await onCheckAuthUsername(clean);
        if (cancelled) return;
        if (res.ok) {
          setUsernameStatus(res.available ? 'available' : 'taken');
        } else {
          setUsernameStatus('idle');
        }
      } catch {
        if (!cancelled) setUsernameStatus('idle');
      }
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, isSignedIn, authState?.offline, authUser?.username, onCheckAuthUsername]);

  const handleCopyUserId = async () => {
    const id = authUser?.userId || userProfile?.userId;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRequestAuthOtp) return;
    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setAuthError(
        isEn ? 'Please enter a valid email address.' : 'Lütfen geçerli bir e-posta adresi gir.'
      );
      return;
    }
    setOtpLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    setDevOtpHint(null);
    try {
      const res = await onRequestAuthOtp(cleanEmail, locale);
      if (!res.ok) {
        setAuthError(
          res.error ||
            (isEn ? 'Could not send verification code.' : 'Doğrulama kodu gönderilemedi.')
        );
        return;
      }
      setOtpStep('code');
      setOtpCode('');
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
      }
      setAuthNotice(
        res.delivery === 'dev-preview'
          ? isEn
            ? 'Local dev mode active — use the 6-digit code shown below.'
            : 'Yerel geliştirici modu aktif — aşağıdaki 6 haneli kodu kullanabilirsin.'
          : isEn
            ? `6-digit verification code sent to ${cleanEmail}.`
            : `6 haneli doğrulama kodu ${cleanEmail} adresine gönderildi.`
      );
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onVerifyAuthOtp) return;
    const cleanCode = otpCode.replace(/\D+/g, '');
    if (cleanCode.length !== 6) {
      setAuthError(
        isEn ? 'Enter the 6-digit code.' : '6 haneli doğrulama kodunu gir.'
      );
      return;
    }
    setOtpLoading(true);
    setAuthError(null);
    try {
      const res = await onVerifyAuthOtp(loginEmail.trim().toLowerCase(), cleanCode);
      if (!res.ok) {
        setAuthError(
          res.error || (isEn ? 'Invalid verification code.' : 'Doğrulama kodu hatalı.')
        );
        return;
      }
      setOtpStep('email');
      setOtpCode('');
      setDevOtpHint(null);
      setAuthNotice(null);
    } finally {
      setOtpLoading(false);
    }
  };

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetAuthApiUrl) return;
    setSavingServerUrl(true);
    setServerUrlStatus(null);
    try {
      const res = await onSetAuthApiUrl(serverUrlDraft);
      if (!res.ok) {
        setServerUrlStatus(res.error || 'Invalid URL');
        return;
      }
      setServerUrlDraft(res.apiUrl);
      setServerUrlStatus(isEn ? 'Saved' : 'Kaydedildi');
      await onRefreshAuthState?.();
      window.setTimeout(() => setServerUrlStatus(null), 1800);
    } finally {
      setSavingServerUrl(false);
    }
  };

  const handleLogout = async () => {
    if (!onLogoutAuth) return;
    setAuthError(null);
    setAuthNotice(null);
    await onLogoutAuth();
  };

  const handleAcceptInvite = async (invite: CloudVaultInvite) => {
    if (!onAcceptCloudInvite) return;
    setAcceptingToken(invite.token);
    setInviteStatusMessage(null);
    try {
      const res = await onAcceptCloudInvite(invite.token);
      if (!res.ok) {
        setInviteStatusMessage(
          res.error || (isEn ? 'Could not accept invite.' : 'Davet kabul edilemedi.')
        );
      } else {
        setInviteStatusMessage(
          isEn
            ? `Joined "${invite.vaultName}".`
            : `"${invite.vaultName}" daveti kabul edildi.`
        );
      }
    } finally {
      setAcceptingToken(null);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDisplayName = displayName.trim();
    const cleanUsername = sanitizeUsernameInput(username);
    if (!cleanDisplayName || !isValidUsername(cleanUsername)) return;
    if (usernameStatus === 'taken') return;

    setSaving(true);
    setProfileError(null);
    try {
      if (isSignedIn && !authState?.offline && onUpdateAuthProfile) {
        const res = await onUpdateAuthProfile({
          displayName: cleanDisplayName,
          username: cleanUsername,
          color,
        });
        if (!res.ok) {
          setProfileError(
            res.error ||
              (isEn ? 'Could not save profile.' : 'Profil güncellenemedi.')
          );
          return;
        }
      } else {
        await onSaveUserProfile({
          displayName: cleanDisplayName,
          username: cleanUsername || slugifyHandle(cleanDisplayName),
          email: email.trim(),
          color,
        });
      }
      setUsername(cleanUsername);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const effectiveUserId = authUser?.userId || userProfile?.userId;
  const activeColorStyle = getMemberColorStyle(color);
  const isCustomHex = /^#[0-9a-f]{6}$/i.test(color);
  const pendingInvites = authState?.pendingInvites || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="border-b border-[var(--vsc-border)] pb-2 flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <UserCircle2 size={15} className="text-[var(--accent)]" />
          <span>{isEn ? 'Global User Profile' : 'Global Kullanıcı Profilim'}</span>
        </h2>
        <div className="flex items-center gap-2">
          {effectiveUserId && (
            <button
              type="button"
              onClick={() => void handleCopyUserId()}
              title={isEn ? 'Copy immutable User ID' : 'Sabit User ID kopyala'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] font-mono-code text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <Fingerprint size={11.5} className="text-[var(--accent)]" />
              <span>{effectiveUserId}</span>
              {copiedId ? (
                <Check size={11} className="text-[var(--sage)]" />
              ) : (
                <Copy size={11} className="opacity-70" />
              )}
            </button>
          )}
          {isSignedIn && onLogoutAuth && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] text-[11px] text-[var(--text-secondary)] transition cursor-pointer"
            >
              <LogOut size={11.5} />
              <span>{isEn ? 'Sign Out' : 'Çıkış Yap'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Email OTP Sign-In Card (when signed out) */}
      {!isSignedIn && onRequestAuthOtp && onVerifyAuthOtp && (
        <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail size={14} className="text-[var(--accent)]" />
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Sign in with Email' : 'E-posta ile Giriş Yap'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              <Server size={11} />
              <span>{isEn ? 'Auth Server' : 'Auth Sunucusu'}</span>
            </button>
          </div>

          {otpStep === 'email' ? (
            <form onSubmit={handleRequestOtp} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => {
                  setLoginEmail(e.target.value);
                  setAuthError(null);
                }}
                placeholder="ornek@takim.com"
                className="flex-1 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
              />
              <button
                type="submit"
                disabled={otpLoading || !isValidEmail(loginEmail)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition shrink-0"
              >
                {otpLoading ? (
                  <Loader2 size={12.5} className="animate-spin" />
                ) : (
                  <KeyRound size={12.5} />
                )}
                <span>
                  {isEn ? 'Send Verification Code' : 'Doğrulama Kodu Gönder'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="truncate font-medium text-[var(--text-secondary)]">
                  {loginEmail.trim().toLowerCase()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('email');
                    setOtpCode('');
                    setDevOtpHint(null);
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                >
                  {isEn ? 'Change email' : 'E-postayı değiştir'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  autoFocus
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D+/g, '').slice(0, 6));
                    setAuthError(null);
                  }}
                  placeholder="000000"
                  className="w-full sm:w-40 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-sm tracking-[0.25em] text-center text-[var(--text-primary)] outline-none"
                />
                <button
                  type="submit"
                  disabled={otpLoading || otpCode.length !== 6}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                >
                  {otpLoading ? (
                    <Loader2 size={12.5} className="animate-spin" />
                  ) : (
                    <Check size={12.5} />
                  )}
                  <span>{isEn ? 'Verify & Sign In' : 'Doğrula ve Giriş Yap'}</span>
                </button>
                <button
                  type="button"
                  disabled={otpLoading}
                  onClick={(e) => void handleRequestOtp(e)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] cursor-pointer transition"
                >
                  <RefreshCw size={11} />
                  <span>{isEn ? 'Resend' : 'Tekrar Gönder'}</span>
                </button>
              </div>

              {devOtpHint && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border border-[var(--sage)]/40 bg-[var(--sage)]/10 text-[11px]">
                  <span className="text-[var(--text-secondary)]">
                    {isEn ? 'Local dev OTP:' : 'Yerel dev kodu:'}{' '}
                    <strong className="font-mono-code text-[var(--text-primary)] tracking-wider">
                      {devOtpHint}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(devOtpHint)}
                    className="text-[var(--accent)] font-medium hover:underline cursor-pointer"
                  >
                    {isEn ? 'Fill' : 'Doldur'}
                  </button>
                </div>
              )}
            </form>
          )}

          {authNotice && !authError && (
            <div className="text-[11px] text-[var(--sage)]">{authNotice}</div>
          )}
          {authError && (
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--crimson)]">
              <AlertCircle size={12} className="shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {showServerConfig && onSetAuthApiUrl && (
            <form
              onSubmit={handleSaveServerUrl}
              className="pt-2.5 border-t border-[var(--vsc-border)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <input
                type="url"
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="https://auth.kalemlique.workers.dev"
                className="flex-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
              />
              <button
                type="submit"
                disabled={savingServerUrl}
                className="px-3 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer transition shrink-0"
              >
                {serverUrlStatus || (isEn ? 'Save URL' : 'Adresi Kaydet')}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Clean Profile Preview Card */}
      <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <MemberAvatar
            member={{
              name: displayName || userProfile?.displayName || '?',
              color,
              avatar: authUser?.avatar || userProfile?.avatar,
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
              {isSignedIn && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--sage)]/15 text-[var(--sage)] text-[10px] font-medium">
                  {authState?.offline ? (
                    <>
                      <WifiOff size={10} />
                      <span>{isEn ? 'Offline' : 'Çevrimdışı'}</span>
                    </>
                  ) : (
                    <>
                      <BadgeCheck size={10.5} />
                      <span>{isEn ? 'Verified' : 'Doğrulandı'}</span>
                    </>
                  )}
                </span>
              )}
            </div>
            {email.trim() && (
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                {email.trim()}
              </div>
            )}
          </div>
        </div>

        {isSignedIn && onSetAuthApiUrl && (
          <button
            type="button"
            onClick={() => setShowServerConfig((v) => !v)}
            title={authState?.apiUrl}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
          >
            <Server size={11} />
            <span className="font-mono-code max-w-[160px] truncate">
              {authState?.apiUrl?.replace(/^https?:\/\//, '')}
            </span>
          </button>
        )}
      </div>

      {isSignedIn && showServerConfig && onSetAuthApiUrl && (
        <form
          onSubmit={handleSaveServerUrl}
          className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="url"
            value={serverUrlDraft}
            onChange={(e) => setServerUrlDraft(e.target.value)}
            placeholder="https://auth.kalemlique.workers.dev"
            className="flex-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
          />
          <button
            type="submit"
            disabled={savingServerUrl}
            className="px-3 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer transition shrink-0"
          >
            {serverUrlStatus || (isEn ? 'Save URL' : 'Adresi Kaydet')}
          </button>
        </form>
      )}

      {/* Pending Cloud Invites (when signed in & invites exist) */}
      {isSignedIn && pendingInvites.length > 0 && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/25 p-4 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Mail size={13.5} className="text-[var(--accent)]" />
            <span>
              {isEn
                ? `Pending Team Invitations (${pendingInvites.length})`
                : `Bekleyen Ekip Davetleri (${pendingInvites.length})`}
            </span>
          </div>
          <div className="space-y-2">
            {pendingInvites.map((inv) => {
              const meta = getPermissionMeta(inv.permission);
              return (
                <div
                  key={inv.id}
                  className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {inv.vaultName}
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                        style={{ backgroundColor: meta.badgeBg, color: meta.badgeFg }}
                      >
                        {isEn ? meta.labelEn : meta.labelTr}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isEn
                        ? `Invited by ${inv.invitedByName}`
                        : `Davet eden: ${inv.invitedByName}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inv.token);
                          setCopiedInviteToken(inv.token);
                          window.setTimeout(() => setCopiedInviteToken(null), 1500);
                        } catch {
                          // ignore
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] font-mono-code text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <span>{inv.token}</span>
                      {copiedInviteToken === inv.token ? (
                        <Check size={10} className="text-[var(--sage)]" />
                      ) : (
                        <Copy size={10} />
                      )}
                    </button>
                    {onAcceptCloudInvite && (
                      <button
                        type="button"
                        disabled={acceptingToken === inv.token}
                        onClick={() => void handleAcceptInvite(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition"
                      >
                        {acceptingToken === inv.token ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Check size={11} />
                        )}
                        <span>{isEn ? 'Accept' : 'Kabul Et'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {inviteStatusMessage && (
            <div className="text-[11px] text-[var(--text-secondary)]">
              {inviteStatusMessage}
            </div>
          )}
        </div>
      )}

      {/* Edit Global Profile Form */}
      <form
        onSubmit={handleSubmitProfile}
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
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                {isEn
                  ? 'Username (English letters, no spaces)'
                  : 'Kullanıcı Adı (İngilizce karakter, boşluksuz)'}
              </label>
              {usernameStatus === 'checking' && (
                <span className="text-[10px] text-[var(--text-muted)]">…</span>
              )}
              {usernameStatus === 'available' && (
                <span className="text-[10px] text-[var(--sage)] font-medium">
                  ✓ {isEn ? 'Available' : 'Uygun'}
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="text-[10px] text-[var(--crimson)] font-medium">
                  ✗ {isEn ? 'Taken' : 'Kullanılıyor'}
                </span>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] select-none">
                @
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(sanitizeUsernameInput(e.target.value));
                  setProfileError(null);
                }}
                placeholder="uluckaymak"
                autoComplete="off"
                spellCheck={false}
                className={`w-full pl-6 pr-2.5 py-1.5 rounded-md border bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none ${
                  usernameStatus === 'taken'
                    ? 'border-[var(--crimson)]'
                    : 'border-[var(--vsc-border-strong)] focus:border-[var(--accent)]'
                }`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isSignedIn
                ? isEn
                  ? 'Verified Email'
                  : 'Doğrulanmış E-posta'
                : isEn
                  ? 'Email (used to auto-match invitations)'
                  : 'E-posta (davetlerle otomatik eşleşir)'}
            </label>
            <input
              type="email"
              value={email}
              readOnly={isSignedIn}
              onChange={(e) => {
                if (!isSignedIn) setEmail(e.target.value);
              }}
              placeholder="name@team.com"
              className={`w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] text-xs outline-none ${
                isSignedIn
                  ? 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] cursor-not-allowed'
                  : 'bg-[var(--vsc-editor-bg)] focus:border-[var(--accent)] text-[var(--text-primary)]'
              }`}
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

              {/* Live Multiplayer Cursor Preview (Display Name) */}
              <span className="inline-flex items-center gap-1 shrink-0 select-none">
                <MousePointer2
                  size={12}
                  style={{ color: activeColorStyle.dot, fill: activeColorStyle.dot }}
                  className="-rotate-12"
                />
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-medium text-white leading-none max-w-[120px] truncate"
                  style={{ backgroundColor: activeColorStyle.dot }}
                >
                  {displayName.trim() || userProfile?.displayName || 'User'}
                </span>
              </span>
            </div>
          </div>
        </div>

        {profileError && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--crimson)]">
            <AlertCircle size={12} className="shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        <div className="flex items-center justify-end pt-2 border-t border-[var(--vsc-border)]">
          <button
            type="submit"
            disabled={
              saving ||
              !displayName.trim() ||
              !isValidUsername(username) ||
              usernameStatus === 'taken'
            }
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
