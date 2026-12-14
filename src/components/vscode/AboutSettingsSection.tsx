import React from 'react';
import type {
  AppBuildInfo,
  DeviceIdentityInfo,
  ResolvedLocale,
  VaultKind,
} from '@shared/types';
import { KalemLogo } from '@/components/common/KalemLogo';
import {
  ExternalLink,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface AboutSettingsSectionProps {
  locale: ResolvedLocale;
  buildInfo: AppBuildInfo | null;
  vaultName: string;
  vaultKind: VaultKind;
  secretStorageAvailable: boolean;
  deviceIdentity?: DeviceIdentityInfo | null;
  onOpenUpdates: () => void;
  onOpenExternalUrl?: (url: string) => void | Promise<unknown>;
}

export const AboutSettingsSection: React.FC<AboutSettingsSectionProps> = ({
  locale,
  buildInfo,
  vaultName,
  vaultKind,
  secretStorageAvailable,
  deviceIdentity,
  onOpenUpdates,
  onOpenExternalUrl,
}) => {
  const isEn = locale === 'en';
  const version = buildInfo?.version || '0.6.6';
  const shortHash =
    buildInfo?.shortHash && buildInfo.shortHash !== 'unknown'
      ? buildInfo.shortHash
      : null;
  const repoUrl = buildInfo?.repoUrl || 'https://github.com/UlucKaymak/kalemapp';
  const homeserver =
    deviceIdentity?.defaultHomeserver ||
    'https://kalemlique-auth-api.uluckaymak.workers.dev';

  const pillars = isEn
    ? [
        {
          icon: HardDrive,
          title: 'Data Sovereignty & Zero Lock-In',
          desc: 'All notes (.md), databases (.base), and boards (.canvas) are stored directly on your local disk using open formats and atomic file writes — fully usable offline.',
        },
        {
          icon: Users,
          title: 'Local-First Real-Time Collaboration',
          desc: 'Teamspaces synchronize changes over Yjs CRDT with live Canvas cursors, conflict-safe disk persistence, and role-based access control (Owner, Admin, Editor, Viewer).',
        },
        {
          icon: ShieldCheck,
          title: 'Zero-Email Ed25519 Identity',
          desc: 'Passwordless cryptographic device authentication backed by OS encrypted secret storage (macOS Keychain / Windows DPAPI) and portable Recovery Keys.',
        },
        {
          icon: Server,
          title: 'Self-Hostable Federated Homeserver',
          desc: 'Federated !spc_<id>:<host> addressing lets organizations deploy and operate their own Teamspace homeserver infrastructure with full control.',
        },
      ]
    : [
        {
          icon: HardDrive,
          title: 'Veri Egemenliği & Sıfır Satıcı Kilidi',
          desc: 'Tüm notlar (.md), veritabanları (.base) ve panolar (.canvas) açık standartlarla ve atomik yazım güvencesiyle doğrudan kendi diskinizde saklanır; çevrimdışı tam erişim sunar.',
        },
        {
          icon: Users,
          title: 'Yerel Öncelikli Gerçek Zamanlı İş Birliği',
          desc: 'Teamspace çalışma alanları Yjs CRDT canlı düzenleme, Canvas çoklu kullanıcı imleçleri, çakışma korumalı disk senkronizasyonu ve RBAC yetki rolleriyle çalışır.',
        },
        {
          icon: ShieldCheck,
          title: 'E-postasız Ed25519 Kriptografik Kimlik',
          desc: 'Parola veya bulut hesabı gerektirmeyen cihaz tabanlı kimlik doğrulama; anahtarlar işletim sistemi anahtar deposunda (Keychain / DPAPI) şifrelenir ve Kurtarma Anahtarıyla taşınabilir.',
        },
        {
          icon: Server,
          title: 'Kendi Sunucunuzda Barındırılabilir Altyapı',
          desc: 'Federasyon uyumlu !spc_<id>:<host> adreslemesi sayesinde kurumlar kendi Teamspace Homeserver altyapılarını tam kontrolle devreye alabilir.',
        },
      ];

  return (
    <div className="space-y-6">
      {/* Brand Hero Card */}
      <div className="rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-sidebar-bg)]/70 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3.5 min-w-0">
            <KalemLogo size={44} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  Kalemlique
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] font-mono-code font-medium text-[var(--accent)]">
                  v{version}
                </span>
                {shortHash && (
                  <span className="px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] font-mono-code text-[var(--text-muted)]">
                    {shortHash}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-[var(--text-secondary)] mt-0.5">
                {isEn
                  ? 'Local-First Collaborative Workspace'
                  : 'Local-First Collaborative Workspace · Yerel Öncelikli Ekip Çalışma Alanı'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onOpenUpdates}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
            >
              <RefreshCw size={12} />
              <span>{isEn ? 'Check for Updates' : 'Güncellemeleri Denetle'}</span>
            </button>
            {onOpenExternalUrl && (
              <button
                type="button"
                onClick={() => void onOpenExternalUrl(repoUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
              >
                <span>GitHub</span>
                <ExternalLink size={11.5} />
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed border-t border-[var(--vsc-border)] pt-3.5">
          {isEn
            ? 'Kalemlique is designed for teams that require real-time collaboration without surrendering data ownership. Your knowledge base lives on your own disks in open Markdown, Base, and Canvas formats — synchronized cleanly across teammates through local-first CRDT Teamspaces.'
            : 'Kalemlique, veri egemenliğinden ödün vermeden gerçek zamanlı iş birliği yapmak isteyen ekipler için tasarlanmıştır. Bilgi tabanınız açık Markdown, Base ve Canvas formatlarında kendi disklerinizde yaşar; yerel öncelikli CRDT Teamspace mimarisiyle ekibiniz arasında güvenle senkronize edilir.'}
        </p>
      </div>

      {/* Architecture & Security Pillars */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {isEn ? 'Architecture & Enterprise Guarantees' : 'Mimari & Kurumsal Güvenceler'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-3.5 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <span className="w-6 h-6 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Icon size={13} />
                  </span>
                  <span>{pillar.title}</span>
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                  {pillar.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Runtime & Compliance Overview */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {isEn ? 'Workspace Environment & Compliance' : 'Çalışma Alanı Ortamı & Uyumluluk'}
        </div>
        <div className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 divide-y divide-[var(--vsc-border)] text-xs">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">
              {isEn ? 'Active Workspace' : 'Aktif Çalışma Alanı'}
            </span>
            <span className="text-[var(--text-primary)] font-medium truncate">
              {vaultName}{' '}
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                ·{' '}
                {vaultKind === 'team'
                  ? isEn
                    ? 'Teamspace (Local-First Sync)'
                    : 'Teamspace (Yerel Öncelikli Senkron)'
                  : isEn
                    ? 'Personal Vault (100% Local)'
                    : 'Kişisel Vault (%100 Yerel)'}
              </span>
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">
              {isEn ? 'OS Encrypted Keychain' : 'İşletim Sistemi Anahtar Deposu'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${
                secretStorageAvailable
                  ? 'text-[var(--sage)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Lock size={11.5} />
              <span>
                {secretStorageAvailable
                  ? isEn
                    ? 'Active (safeStorage)'
                    : 'Aktif (safeStorage)'
                  : isEn
                    ? 'Browser Preview Mode'
                    : 'Tarayıcı Önizleme Modu'}
              </span>
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)] shrink-0">
              {isEn ? 'Default Homeserver' : 'Varsayılan Homeserver'}
            </span>
            <span className="font-mono-code text-[11px] text-[var(--text-secondary)] truncate">
              {homeserver}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)] shrink-0">
              {isEn ? 'Runtime Isolation' : 'Çalışma Zamanı İzolasyonu'}
            </span>
            <span className="text-[11.5px] text-[var(--text-secondary)] text-right">
              {isEn
                ? 'Sandbox · contextIsolation · CSP-Safe AST Engine'
                : 'Sandbox · contextIsolation · CSP-Güvenli AST Motoru'}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)] shrink-0">
              {isEn ? 'Open-Source Dependencies' : 'Açık Kaynak Bağımlılıklar'}
            </span>
            <span className="text-[11.5px] text-[var(--text-secondary)] text-right">
              {isEn
                ? 'Permissive Only (MIT, ISC, Apache-2.0, BSD-3-Clause)'
                : 'Yalnızca İzin Verici Lisanslar (MIT, ISC, Apache-2.0, BSD-3-Clause)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
