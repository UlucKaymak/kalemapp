import React, { useEffect, useMemo, useState } from 'react';
import type { ThemeMode, VaultKind, VaultProfile } from '@shared/types';
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Keyboard,
  Lock,
  Monitor,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface SettingsViewProps {
  theme: ThemeMode;
  vaultName: string;
  vaultPath: string;
  vaultKind: VaultKind;
  showStatusBar: boolean;
  bottomPanelOpen: boolean;
  sidebarOpen: boolean;
  vaultProfiles: VaultProfile[];
  secretStorageAvailable: boolean;
  onToggleTheme: () => void;
  onToggleStatusBar: () => void;
  onToggleBottomPanel: () => void;
  onToggleSidebar: () => void;
  onSwitchVault: () => void;
  onOpenVaultProfile: (path: string) => void;
}

type SettingsCategory = 'workbench' | 'vaults' | 'security' | 'shortcuts';

const SHORTCUTS: { keys: string; label: string; scope: string }[] = [
  { keys: '⌘P / ⌘K', label: 'Hızlı Aç (Not, Base veya Komut)', scope: 'Genel' },
  { keys: '⌘⇧P', label: 'Komut Paleti', scope: 'Genel' },
  { keys: '⌘\\', label: 'Editörü Sağda Böl (Split View)', scope: 'Editör' },
  { keys: '⌘B', label: 'Sol Gezgin Panelini Aç/Kapat', scope: 'Workbench' },
  { keys: '⌘⇧B', label: 'Opsiyonel Status Bar Aç/Kapat', scope: 'Workbench' },
  { keys: '⌘J', label: 'Alt Paneli Aç/Kapat (Problems & Output)', scope: 'Workbench' },
  { keys: '⌘,', label: 'Ayarlar Sekmesini Aç', scope: 'Workbench' },
  { keys: '⌘N', label: 'Yeni Not Oluştur', scope: 'Editör' },
  { keys: '⌘W', label: 'Aktif Sekmeyi Kapat', scope: 'Editör' },
  { keys: '⌘G', label: 'Graph View Aç', scope: 'Görünüm' },
  { keys: '⌘⇧F', label: 'Vault İçi Arama Paneli', scope: 'Arama' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  vaultName,
  vaultPath,
  vaultKind,
  showStatusBar,
  bottomPanelOpen,
  sidebarOpen,
  vaultProfiles,
  secretStorageAvailable,
  onToggleTheme,
  onToggleStatusBar,
  onToggleBottomPanel,
  onToggleSidebar,
  onSwitchVault,
  onOpenVaultProfile,
}) => {
  const [category, setCategory] = useState<SettingsCategory>('workbench');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!q) return;
    if ('status bar tema koyu açık panel workbench'.includes(q)) {
      setCategory('workbench');
    } else if ('vault kişisel ekip klasör profil'.includes(q)) {
      setCategory('vaults');
    } else if ('güvenlik keychain csp safeStorage atomik'.includes(q)) {
      setCategory('security');
    } else if ('kısayol shortcut klavye'.includes(q)) {
      setCategory('shortcuts');
    }
  }, [q]);

  const filteredShortcuts = useMemo(() => {
    if (!q) return SHORTCUTS;
    return SHORTCUTS.filter((s) =>
      `${s.keys} ${s.label} ${s.scope}`.toLowerCase().includes(q)
    );
  }, [q]);

  const categories: {
    id: SettingsCategory;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
  }[] = [
    { id: 'workbench', label: 'Workbench & Görünüm', icon: Monitor },
    { id: 'vaults', label: 'Kişisel & Ekip Vaultlar', icon: HardDrive },
    { id: 'security', label: 'Güvenlik & Veri Motoru', icon: ShieldCheck },
    { id: 'shortcuts', label: 'Klavye Kısayolları', icon: Keyboard },
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* VS Code Settings Search Header */}
      <div className="shrink-0 px-8 pt-6 pb-4 border-b border-[var(--vsc-border)]">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-lg font-semibold text-[var(--text-primary)] mb-3">
            Ayarlar
          </h1>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ayarlarda ara (örn: status bar, vault, güvenlik, kısayol)..."
              className="w-full pl-9 pr-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </div>

      {/* VS Code Split Category Nav + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden max-w-4xl w-full mx-auto px-8 py-6 gap-8">
        <nav className="w-[200px] shrink-0 flex flex-col gap-1 select-none">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] text-left transition cursor-pointer ${
                  active
                    ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon size={15} />
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto pr-2 space-y-6">
          {category === 'workbench' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                VS Code Workbench & Görünüm
              </h2>

              <SettingToggleRow
                title="Renk Teması"
                description="Monochrome Koyu (Kiln Charcoal) ve Açık (Warm Parchment) tema arasında geçiş yapın."
                control={
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="px-3 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] cursor-pointer transition"
                  >
                    {theme === 'dark' ? 'Koyu Tema' : 'Açık Tema'}
                  </button>
                }
              />

              <SettingToggleRow
                title="Alt Status Bar (Opsiyonel)"
                description="Aktif Vault tipi, kırık [[Wikilink]] sayacı ve kelime sayısını gösteren VS Code alt durum çubuğu (⌘⇧B)."
                control={
                  <ToggleSwitch checked={showStatusBar} onChange={onToggleStatusBar} />
                }
              />

              <SettingToggleRow
                title="Alt Panel — Problems & Output"
                description="Kırık [[Wikilink]] listesi ve çalışma alanı çıktı günlüğünü gösteren açılır-kapanır alt panel (⌘J)."
                control={
                  <ToggleSwitch
                    checked={bottomPanelOpen}
                    onChange={onToggleBottomPanel}
                  />
                }
              />

              <SettingToggleRow
                title="Sol Gezgin Paneli (Primary Side Bar)"
                description="Açık sekmeler, Vault ağacı, Outline ve Backlinks panelini göster/gizle (⌘B)."
                control={
                  <ToggleSwitch checked={sidebarOpen} onChange={onToggleSidebar} />
                }
              />
            </div>
          )}

          {category === 'vaults' && (
            <div className="space-y-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                Kişisel & Ekip Çalışma Alanları
              </h2>

              {/* Active Vault Card */}
              <div className="p-4 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      {vaultKind === 'team' ? (
                        <Users size={15} className="text-[var(--accent)]" />
                      ) : (
                        <HardDrive size={15} className="text-[var(--accent)]" />
                      )}
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {vaultName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] bg-[var(--vsc-subtle)] text-[var(--text-secondary)]">
                        {vaultKind === 'team'
                          ? 'Ekip Vault · Gerçek Zamanlı'
                          : 'Kişisel Vault · Yerel Disk'}
                      </span>
                    </div>
                    <p className="text-xs font-mono-code text-[var(--text-muted)] break-all">
                      {vaultPath}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSwitchVault}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium shrink-0 cursor-pointer transition"
                  >
                    <FolderOpen size={13} />
                    <span>Klasör Seç</span>
                  </button>
                </div>
              </div>

              {/* Recent Personal Vault Profiles */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                  Kayıtlı Kişisel Vault Profilleri
                </h3>
                {vaultProfiles.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Kayıtlı başka Vault bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {vaultProfiles.map((prof) => {
                      const isCurrent = prof.path === vaultPath;
                      return (
                        <div
                          key={prof.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {prof.name}
                            </div>
                            <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate">
                              {prof.path}
                            </div>
                          </div>
                          {isCurrent ? (
                            <span className="text-[11px] text-[var(--sage)] font-medium shrink-0">
                              Aktif
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenVaultProfile(prof.path)}
                              className="px-2.5 py-1 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] shrink-0 cursor-pointer transition"
                            >
                              Aç
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Team Vault Architecture Status */}
              <div className="p-4 rounded-lg border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/40">
                <div className="flex items-center gap-2 mb-1">
                  <Users size={14} className="text-[var(--text-secondary)]" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Gerçek Zamanlı Ekip Vault (Yjs CRDT)
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                    Faz 3 Planlı
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Kişisel Vault&apos;larınız her zaman %100 yerel ve sunucusuz kalır. Ekip
                  Vault desteği aktif olduğunda gerçek zamanlı çok kullanıcılı düzenleme,
                  canlı imleçler ve rol bazlı yetkilendirme ayrı çalışma alanları olarak
                  buradan yönetilecektir.
                </p>
              </div>
            </div>
          )}

          {category === 'security' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                Güvenlik & Yerel Veri Bütünlüğü
              </h2>

              <StatusInfoRow
                icon={<Lock size={15} className="text-[var(--sage)]" />}
                title="İşletim Sistemi Şifreli Anahtar Deposu (safeStorage)"
                detail={
                  secretStorageAvailable
                    ? 'Aktif — OAuth token ve bağlantı sırları macOS Keychain / Windows DPAPI ile şifrelenir.'
                    : 'Tarayıcı önizleme modunda devre dışı (Electron masaüstünde otomatik aktiftir).'
                }
              />

              <StatusInfoRow
                icon={<CheckCircle2 size={15} className="text-[var(--sage)]" />}
                title="Atomik Dosya Yazımı & Artımlı Vault Önbelleği"
                detail="Tüm .md ve .terracota-base.json kayıtları geçici dosya + atomik yeniden adlandırma ile yazılır; değişmeyen dosyalar tekrar parse edilmez."
              />

              <StatusInfoRow
                icon={<CheckCircle2 size={15} className="text-[var(--sage)]" />}
                title="CSP-Uyumlu AST Formül Motoru & Sandbox"
                detail="Base formülleri eval()/Function() kullanmadan güvenli aritmetik parser ile çalışır; Renderer süreci sandbox + contextIsolation altındadır."
              />
            </div>
          )}

          {category === 'shortcuts' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                VS Code Klavye Kısayolları
              </h2>
              <div className="rounded-lg border border-[var(--vsc-border)] overflow-hidden">
                {filteredShortcuts.map((s) => (
                  <div
                    key={s.keys}
                    className="flex items-center justify-between px-3.5 py-2.5 border-b last:border-b-0 border-[var(--vsc-border)] text-xs"
                  >
                    <div>
                      <span className="text-[var(--text-primary)] font-medium">
                        {s.label}
                      </span>
                      <span className="ml-2 text-[11px] text-[var(--text-muted)]">
                        · {s.scope}
                      </span>
                    </div>
                    <kbd className="px-2 py-0.5 rounded bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)] font-mono-code text-[11px] text-[var(--text-secondary)]">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SettingToggleRow: React.FC<{
  title: string;
  description: string;
  control: React.ReactNode;
}> = ({ title, description, control }) => (
  <div className="flex items-center justify-between gap-4 py-3 border-b border-[var(--vsc-border)]/70">
    <div>
      <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
      <div className="text-xs text-[var(--text-muted)] mt-0.5">{description}</div>
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);

const ToggleSwitch: React.FC<{ checked: boolean; onChange: () => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onChange}
    className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${
      checked ? 'bg-[var(--accent)]' : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
    }`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${
        checked
          ? 'translate-x-4 bg-[var(--accent-fg)]'
          : 'translate-x-0 bg-[var(--text-muted)]'
      }`}
    />
  </button>
);

const StatusInfoRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  detail: string;
}> = ({ icon, title, detail }) => (
  <div className="flex items-start gap-3 p-3.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60">
    <div className="mt-0.5 shrink-0">{icon}</div>
    <div>
      <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
      <div className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
        {detail}
      </div>
    </div>
  </div>
);
