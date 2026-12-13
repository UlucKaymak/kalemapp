import React, { useEffect, useMemo, useState } from 'react';
import type {
  AccentColorPreset,
  ColorThemeId,
  ThemeMode,
  VaultKind,
  VaultProfile,
} from '@shared/types';
import {
  ACCENT_PRESETS,
  COLOR_THEMES,
  resolveAccentHex,
} from '@/lib/themeEngine';
import {
  Check,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Keyboard,
  Lock,
  Monitor,
  Palette,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';

interface SettingsViewProps {
  initialCategory?: SettingsCategory;
  theme: ThemeMode;
  colorThemeId: ColorThemeId;
  accentPreset: AccentColorPreset;
  customAccentHex: string;
  systemAccentHex: string | null;
  vaultName: string;
  vaultPath: string;
  vaultKind: VaultKind;
  showStatusBar: boolean;
  bottomPanelOpen: boolean;
  sidebarOpen: boolean;
  vaultProfiles: VaultProfile[];
  secretStorageAvailable: boolean;
  onSelectColorTheme: (id: ColorThemeId) => void;
  onSelectAccentPreset: (preset: AccentColorPreset) => void;
  onChangeCustomAccent: (hex: string) => void;
  onToggleStatusBar: () => void;
  onToggleBottomPanel: () => void;
  onToggleSidebar: () => void;
  onSwitchVault: () => void;
  onOpenVaultProfile: (path: string) => void;
}

export type SettingsCategory = 'workbench' | 'vaults' | 'security' | 'shortcuts';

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
  initialCategory = 'workbench',
  theme,
  colorThemeId,
  accentPreset,
  customAccentHex,
  systemAccentHex,
  vaultName,
  vaultPath,
  vaultKind,
  showStatusBar,
  bottomPanelOpen,
  sidebarOpen,
  vaultProfiles,
  secretStorageAvailable,
  onSelectColorTheme,
  onSelectAccentPreset,
  onChangeCustomAccent,
  onToggleStatusBar,
  onToggleBottomPanel,
  onToggleSidebar,
  onSwitchVault,
  onOpenVaultProfile,
}) => {
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (!q) return;
    if ('status bar tema renk accent vurgu nord catppuccin solarized terracotta koyu açık panel workbench'.includes(q)) {
      setCategory('workbench');
    } else if ('vault kişisel ekip klasör profil'.includes(q)) {
      setCategory('vaults');
    } else if ('güvenlik keychain csp safeStorage atomik'.includes(q)) {
      setCategory('security');
    } else if ('kısayol shortcut klavye'.includes(q)) {
      setCategory('shortcuts');
    }
  }, [q]);

  const activeAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    theme
  );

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
            <div className="space-y-6">
              {/* Accent Color Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--vsc-border)] pb-2">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Sparkles size={14} className="text-[var(--accent)]" />
                    <span>Vurgu Rengi (Accent Color)</span>
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-code text-[var(--text-muted)]">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/15"
                      style={{ backgroundColor: activeAccentHex }}
                    />
                    {activeAccentHex.toUpperCase()}
                  </span>
                </div>

                {/* System OS Accent Auto Row */}
                <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-5 h-5 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: systemAccentHex || '#007aff' }}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                        Cihaz Vurgu Rengini Kullan (Otomatik)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {systemAccentHex
                          ? `Algılanan sistem rengi: ${systemAccentHex.toUpperCase()}`
                          : 'macOS / Windows sistem rengi otomatik izlenir'}
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={accentPreset === 'system'}
                    onChange={() =>
                      onSelectAccentPreset(
                        accentPreset === 'system' ? 'monochrome' : 'system'
                      )
                    }
                  />
                </div>

                {/* Uniform Swatch Palette Row */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Manuel Renk Seçimi
                  </span>
                  <div className="flex items-center gap-2">
                    {ACCENT_PRESETS.filter((p) => p.id !== 'system').map((preset) => {
                      const swatchHex =
                        preset.id === 'monochrome'
                          ? theme === 'dark'
                            ? '#f0f0f0'
                            : '#141414'
                          : preset.hex!;
                      const selected = accentPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectAccentPreset(preset.id)}
                          title={preset.label}
                          aria-label={preset.label}
                          className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                              : 'hover:scale-110 opacity-85 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: swatchHex,
                            border: '1px solid rgba(128,128,128,0.28)',
                          }}
                        >
                          {selected && (
                            <Check
                              size={11}
                              strokeWidth={3}
                              style={{
                                color:
                                  preset.id === 'monochrome' && theme === 'dark'
                                    ? '#111111'
                                    : '#ffffff',
                              }}
                            />
                          )}
                        </button>
                      );
                    })}

                    <label
                      title="Özel renk seç"
                      className={`w-6 h-6 rounded-full overflow-hidden flex items-center justify-center border border-[var(--vsc-border-strong)] transition cursor-pointer ${
                        accentPreset === 'custom'
                          ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                          : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: customAccentHex }}
                    >
                      <input
                        type="color"
                        value={customAccentHex}
                        onChange={(e) => {
                          onChangeCustomAccent(e.target.value);
                          onSelectAccentPreset('custom');
                        }}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Visual Color Theme Gallery */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--vsc-border)] pb-2">
                  <Palette size={14} className="text-[var(--accent)]" />
                  <span>Renk Temaları</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {COLOR_THEMES.map((t) => {
                    const selected = t.id === colorThemeId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectColorTheme(t.id)}
                        className={`group flex flex-col gap-2.5 p-3 rounded-lg border text-left transition cursor-pointer ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 hover:border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)]'
                        }`}
                      >
                        {/* Mini VS Code Workbench Preview */}
                        <div
                          className="w-full h-14 rounded-md overflow-hidden flex border"
                          style={{
                            borderColor: t.preview.border,
                            backgroundColor: t.preview.editor,
                          }}
                        >
                          <div
                            className="w-3 h-full flex flex-col items-center pt-1.5 gap-1"
                            style={{
                              backgroundColor: t.preview.activity,
                              borderRight: `1px solid ${t.preview.border}`,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: activeAccentHex }}
                            />
                            <span
                              className="w-1.5 h-1.5 rounded-full opacity-35"
                              style={{ backgroundColor: t.preview.text }}
                            />
                          </div>
                          <div
                            className="w-11 h-full p-1.5 flex flex-col gap-1"
                            style={{
                              backgroundColor: t.preview.sidebar,
                              borderRight: `1px solid ${t.preview.border}`,
                            }}
                          >
                            <span
                              className="h-1 w-7 rounded opacity-45"
                              style={{ backgroundColor: t.preview.text }}
                            />
                            <span
                              className="h-1 w-5 rounded opacity-25"
                              style={{ backgroundColor: t.preview.text }}
                            />
                            <span
                              className="h-1 w-6 rounded opacity-25"
                              style={{ backgroundColor: t.preview.text }}
                            />
                          </div>
                          <div className="flex-1 h-full flex flex-col">
                            <div
                              className="h-2.5 flex items-center px-1.5 gap-1"
                              style={{
                                backgroundColor: t.preview.activity,
                                borderBottom: `1px solid ${t.preview.border}`,
                              }}
                            >
                              <span
                                className="h-full w-6 border-t-[1.5px]"
                                style={{
                                  backgroundColor: t.preview.editor,
                                  borderTopColor: activeAccentHex,
                                }}
                              />
                            </div>
                            <div className="flex-1 p-2 flex flex-col gap-1.5">
                              <span
                                className="h-1.5 w-14 rounded opacity-80"
                                style={{ backgroundColor: t.preview.text }}
                              />
                              <span
                                className="h-1 w-20 rounded opacity-30"
                                style={{ backgroundColor: t.preview.text }}
                              />
                              <span
                                className="h-1 w-16 rounded opacity-25"
                                style={{ backgroundColor: t.preview.text }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {t.name}
                              </span>
                              <span className="px-1.5 py-0.2 rounded text-[9.5px] bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                                {t.mode === 'dark' ? 'Koyu' : 'Açık'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                              {t.description}
                            </p>
                          </div>
                          {selected && (
                            <span className="w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Workbench Panels */}
              <div className="space-y-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                  Workbench Panelleri
                </h2>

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
