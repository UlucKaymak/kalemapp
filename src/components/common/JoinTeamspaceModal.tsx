import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { JoinTeamspaceResult, ResolvedLocale } from '@shared/types';
import { parseTeamspaceAddress } from '@shared/teamspace';
import {
  AlertCircle,
  Check,
  Clock,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  X,
} from 'lucide-react';

interface JoinTeamspaceModalProps {
  open: boolean;
  locale: ResolvedLocale;
  initialSpaceInput?: string;
  initialInviteCode?: string;
  onClose: () => void;
  onJoinTeamspaceById: (
    input: string,
    inviteCode?: string
  ) => Promise<JoinTeamspaceResult>;
}

export const JoinTeamspaceModal: React.FC<JoinTeamspaceModalProps> = ({
  open,
  locale,
  initialSpaceInput,
  initialInviteCode,
  onClose,
  onJoinTeamspaceById,
}) => {
  const isEn = locale === 'en';
  const [spaceInput, setSpaceInput] = useState(initialSpaceInput || '');
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingSpaceName, setPendingSpaceName] = useState<string | null>(null);

  const parsed = useMemo(() => parseTeamspaceAddress(spaceInput), [spaceInput]);

  useEffect(() => {
    if (!open) return;
    setSpaceInput(initialSpaceInput || '');
    setInviteCode(initialInviteCode || '');
    setError(null);
    setPendingSpaceName(null);
  }, [open, initialSpaceInput, initialInviteCode]);

  useEffect(() => {
    if (parsed?.inviteCode && !inviteCode.trim()) {
      setInviteCode(parsed.inviteCode);
    }
  }, [parsed?.inviteCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !joining) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, joining, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) {
      setError(
        isEn
          ? 'Enter a valid Teamspace ID (e.g. !spc_...:server) or join link.'
          : 'Geçerli bir Teamspace ID (!spc_...:sunucu) veya davet bağlantısı girin.'
      );
      return;
    }
    setJoining(true);
    setError(null);
    setPendingSpaceName(null);
    try {
      const res = await onJoinTeamspaceById(
        parsed.spaceId,
        inviteCode.trim() || parsed.inviteCode
      );
      if (!res.ok) {
        setError(
          res.error ||
            (isEn ? 'Could not connect to Teamspace.' : 'Teamspace bağlantısı kurulamadı.')
        );
        return;
      }
      if (res.status === 'pending') {
        setPendingSpaceName(res.space?.name || parsed.spaceId);
        return;
      }
      onClose();
    } finally {
      setJoining(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !joining) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{ boxShadow: 'var(--shadow-lg)' }}
        className="w-full max-w-[470px] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-primary)] overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Link2 size={15} className="text-[var(--accent)]" />
            <span>
              {isEn ? 'Join Teamspace by ID' : 'Teamspace ID ile Katıl'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={joining}
            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Teamspace ID or Join Link *' : 'Teamspace ID veya Davet Linki *'}
            </label>
            <input
              autoFocus
              type="text"
              value={spaceInput}
              onChange={(e) => {
                setSpaceInput(e.target.value);
                setError(null);
              }}
              placeholder="!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev"
              spellCheck={false}
              className="w-full px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
            />
            {parsed && (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--sage)] pt-0.5">
                <Globe size={11} />
                <span className="truncate font-mono-code">{parsed.host}</span>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Invite Code (optional)' : 'Davet Kodu (isteğe bağlı)'}
            </label>
            <div className="relative">
              <KeyRound
                size={12.5}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value);
                  setError(null);
                }}
                placeholder="inv_..."
                spellCheck={false}
                className="w-full pl-8 pr-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          {pendingSpaceName && (
            <div className="rounded-lg border border-[var(--ochre)]/45 bg-[var(--ochre)]/10 px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--text-primary)]">
              <Clock size={14} className="text-[var(--ochre)] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  {isEn ? 'Join request sent' : 'Katılım isteği gönderildi'}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {isEn
                    ? `Once an owner or admin approves your request for "${pendingSpaceName}", it will automatically appear in your Saved Vaults.`
                    : `"${pendingSpaceName}" yöneticisi isteğinizi onayladığında çalışma alanı otomatik olarak Vault & Teamspace listenize eklenecektir.`}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 px-3 py-2 text-[11px] text-[var(--text-muted)] leading-relaxed">
            {isEn
              ? 'Local-first sync: All workspace documents are stored directly on your local disk and authenticated with your Ed25519 device identity.'
              : 'Yerel öncelikli senkronizasyon: Tüm belgeler doğrudan kendi diskinizde saklanır ve Ed25519 cihaz kimliğinizle doğrulanır.'}
          </div>

          {error && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--crimson)]">
              <AlertCircle size={13} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={joining}
            className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
          >
            {isEn ? 'Close' : 'Kapat'}
          </button>
          <button
            type="submit"
            disabled={joining || !parsed}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
          >
            {joining ? (
              <Loader2 size={12.5} className="animate-spin" />
            ) : (
              <Check size={12.5} />
            )}
            <span>
              {joining
                ? isEn
                  ? 'Connecting...'
                  : 'Bağlanıyor...'
                : isEn
                  ? 'Connect & Join'
                  : 'Bağlan ve Katıl'}
            </span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
