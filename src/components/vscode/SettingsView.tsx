import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccentColorPreset,
  AppearanceMode,
  LocaleSetting,
  ThemeMode,
  ThemeStyleId,
  VaultKind,
  VaultProfile,
} from '@shared/types';
import {
  ACCENT_PRESETS,
  getRelativeLuminance,
  resolveAccentHex,
  THEME_STYLES,
} from '@/lib/themeEngine';
import { useI18n } from '@/lib/i18n';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  FolderOpen,
  Globe,
  HardDrive,
  Keyboard,
  Lock,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';

export type SettingsCategory = 'workbench' | 'vaults' | 'security' | 'shortcuts';

interface SettingsViewProps {
  initialCategory?: SettingsCategory;
  theme: ThemeMode;
  appearanceMode: AppearanceMode;
  themeStyle: ThemeStyleId;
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
  onSelectAppearanceMode: (mode: AppearanceMode) => void;
  onSelectThemeStyle: (style: ThemeStyleId) => void;
  onSelectAccentPreset: (preset: AccentColorPreset) => void;
  onChangeCustomAccent: (hex: string) => void;
  onToggleStatusBar: () => void;
  onToggleBottomPanel: () => void;
  onToggleSidebar: () => void;
  onSwitchVault: () => void;
  onOpenVaultProfile: (path: string) => void;
  onUpdateVaultProfile?: (payload: {
    path: string;
    name?: string;
    kind?: VaultKind;
  }) => void;
  onRemoveVaultProfile?: (path: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialCategory = 'workbench',
  theme,
  appearanceMode,
  themeStyle,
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
  onSelectAppearanceMode,
  onSelectThemeStyle,
  onSelectAccentPreset,
  onChangeCustomAccent,
  onToggleStatusBar,
  onToggleBottomPanel,
  onToggleSidebar,
  onSwitchVault,
  onOpenVaultProfile,
  onUpdateVaultProfile,
  onRemoveVaultProfile,
}) => {
  const { t, locale, localeSetting, setLocaleSetting } = useI18n();
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const [query, setQuery] = useState('');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [editingProfilePath, setEditingProfilePath] = useState<string | null>(null);
  const [editingProfileName, setEditingProfileName] = useState('');
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const closeLangMenu = useCallback(() => setLangMenuOpen(false), []);
  useDismissable(langMenuOpen, closeLangMenu, langMenuRef);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (!q) return;
    if (
      'dil language türkçe english status bar tema theme renk color accent vurgu contrast monochrome catppuccin mocha latte koyu açık sistem dark light system ışık appearance panel workbench'.includes(
        q
      )
    ) {
      setCategory('workbench');
    } else if ('vault kişisel personal ekip team klasör folder profil profile'.includes(q)) {
      setCategory('vaults');
    } else if ('güvenlik security keychain csp safeStorage atomik atomic'.includes(q)) {
      setCategory('security');
    } else if ('kısayol shortcut klavye keyboard'.includes(q)) {
      setCategory('shortcuts');
    }
  }, [q]);

  const activeAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    theme
  );

  const shortcuts = useMemo(
    () =>
      locale === 'en'
        ? [
            { keys: '⌘P', label: 'Quick Open (Notes & Bases)', scope: 'Navigation' },
            { keys: '⌘⇧P', label: 'Command Palette (All Commands)', scope: 'Navigation' },
            { keys: '⌘⇧F', label: 'Search in Vault', scope: 'Navigation' },
            { keys: '⌘G', label: 'Open Graph View', scope: 'Navigation' },
            { keys: '⌘N', label: 'New Note', scope: 'Editor' },
            { keys: '⌘W', label: 'Close Active Tab', scope: 'Editor' },
            { keys: '⌘\\', label: 'Split Editor Right', scope: 'Editor' },
            { keys: '⌘B', label: 'Toggle Primary Side Bar', scope: 'Workbench' },
            { keys: '⌘J', label: 'Toggle Bottom Panel (Problems & Output)', scope: 'Workbench' },
            { keys: '⌘⇧B', label: 'Toggle Status Bar', scope: 'Workbench' },
            { keys: '⌘,', label: 'Open Settings', scope: 'Workbench' },
            { keys: '⌘⇧O', label: 'Switch Vault Folder', scope: 'Vault' },
          ]
        : [
            { keys: '⌘P', label: 'Hızlı Aç (Notlar & Bases)', scope: 'Gezinme' },
            { keys: '⌘⇧P', label: 'Komut Paleti (Tüm Komutlar)', scope: 'Gezinme' },
            { keys: '⌘⇧F', label: 'Vault İçi Arama', scope: 'Gezinme' },
            { keys: '⌘G', label: 'Graph View Aç', scope: 'Gezinme' },
            { keys: '⌘N', label: 'Yeni Not Oluştur', scope: 'Editör' },
            { keys: '⌘W', label: 'Aktif Sekmeyi Kapat', scope: 'Editör' },
            { keys: '⌘\\', label: 'Editörü Sağda Böl (Split View)', scope: 'Editör' },
            { keys: '⌘B', label: 'Sol Gezgin Panelini Aç/Kapat', scope: 'Workbench' },
            { keys: '⌘J', label: 'Alt Paneli Aç/Kapat (Problems & Output)', scope: 'Workbench' },
            { keys: '⌘⇧B', label: 'Status Bar Aç/Kapat', scope: 'Workbench' },
            { keys: '⌘,', label: 'Ayarlar Sekmesini Aç', scope: 'Workbench' },
            { keys: '⌘⇧O', label: 'Vault Klasörü Değiştir', scope: 'Vault' },
          ],
    [locale]
  );

  const filteredShortcuts = useMemo(() => {
    if (!q) return shortcuts;
    return shortcuts.filter((s) =>
      `${s.keys} ${s.label} ${s.scope}`.toLowerCase().includes(q)
    );
  }, [q, shortcuts]);

  const categories: {
    id: SettingsCategory;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
  }[] = [
    { id: 'workbench', label: t('settings.cat.workbench'), icon: Monitor },
    { id: 'vaults', label: t('settings.cat.vaults'), icon: HardDrive },
    { id: 'security', label: t('settings.cat.security'), icon: ShieldCheck },
    { id: 'shortcuts', label: t('settings.cat.shortcuts'), icon: Keyboard },
  ];

  const languageOptions: { value: LocaleSetting; label: string }[] = [
    { value: 'auto', label: t('settings.lang.auto') },
    { value: 'tr', label: t('settings.lang.tr') },
    { value: 'en', label: t('settings.lang.en') },
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* VS Code Settings Search Header */}
      <div className="shrink-0 px-8 pt-6 pb-4 border-b border-[var(--vsc-border)]">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-lg font-semibold text-[var(--text-primary)] mb-3">
            {t('settings.title')}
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
              placeholder={t('settings.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </div>

      {/* VS Code Split Category Nav + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden max-w-4xl w-full mx-auto px-8 py-6 gap-8">
        <nav className="w-[210px] shrink-0 flex flex-col gap-1 select-none">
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
              {/* Language Setting */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--vsc-border)] pb-2">
                  <Globe size={14} className="text-[var(--accent)]" />
                  <span>{t('settings.lang.title')}</span>
                </h2>
                <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                      {t('settings.lang.title')}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {t('settings.lang.desc')}
                    </div>
                  </div>
                  {/* Custom VS Code-styled Language Dropdown */}
                  <div className="relative shrink-0" ref={langMenuRef}>
                    <button
                      type="button"
                      onClick={() => setLangMenuOpen((v) => !v)}
                      aria-haspopup="listbox"
                      aria-expanded={langMenuOpen}
                      className="inline-flex items-center justify-between gap-2 min-w-[176px] px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] transition cursor-pointer"
                    >
                      <span className="truncate">
                        {languageOptions.find((o) => o.value === localeSetting)?.label}
                      </span>
                      <ChevronDown
                        size={13}
                        className={`text-[var(--text-muted)] shrink-0 transition-transform ${
                          langMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {langMenuOpen && (
                      <div
                        role="listbox"
                        style={{ boxShadow: 'var(--shadow-md)' }}
                        className="absolute right-0 mt-1.5 w-full min-w-[186px] z-40 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-[12px]"
                      >
                        {languageOptions.map((opt) => {
                          const active = localeSetting === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => {
                                setLocaleSetting(opt.value);
                                setLangMenuOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer ${
                                active
                                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active && (
                                <Check size={12} className="text-[var(--accent)] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Light Mode (Appearance: Dark / Light / System) */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--vsc-border)] pb-2">
                  <Sun size={14} className="text-[var(--accent)]" />
                  <span>{t('settings.appearance.title')}</span>
                </h2>
                <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                      {t('settings.appearance.title')}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {t('settings.appearance.desc')}
                    </div>
                  </div>
                  <div className="inline-flex rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] p-0.5 shrink-0">
                    {(
                      [
                        { value: 'dark' as const, label: t('common.dark'), Icon: Moon },
                        { value: 'light' as const, label: t('common.light'), Icon: Sun },
                        { value: 'system' as const, label: t('common.system'), Icon: Monitor },
                      ] as const
                    ).map(({ value, label, Icon }) => {
                      const active = appearanceMode === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => onSelectAppearanceMode(value)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] transition cursor-pointer ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon size={12} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3 Theme Styles + Inline Accent Color Circles */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 border-b border-[var(--vsc-border)] pb-2">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Palette size={14} className="text-[var(--accent)]" />
                    <span>{t('settings.themes.title')}</span>
                  </h2>

                  {/* Single compact row of circular accent swatches: White first, System (A), Presets, Custom */}
                  <div className="flex items-center gap-2">
                    {/* 1. White / Monochrome (First) */}
                    <button
                      type="button"
                      onClick={() => onSelectAccentPreset('monochrome')}
                      title={locale === 'en' ? 'White / Monochrome' : 'Beyaz / Monochrome'}
                      aria-label="White"
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                        accentPreset === 'monochrome'
                          ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                          : 'hover:scale-110 opacity-90 hover:opacity-100'
                      }`}
                      style={{
                        backgroundColor: '#f5f5f5',
                        border: '1px solid rgba(128,128,128,0.45)',
                      }}
                    >
                      {accentPreset === 'monochrome' && (
                        <Check size={10} strokeWidth={3} color="#111111" />
                      )}
                    </button>

                    {/* 2. System Auto Circle with "A" */}
                    {(() => {
                      const sysHex = systemAccentHex || '#007aff';
                      const sysFg = getRelativeLuminance(sysHex) > 0.42 ? '#111111' : '#ffffff';
                      const selected = accentPreset === 'system';
                      return (
                        <button
                          type="button"
                          onClick={() => onSelectAccentPreset('system')}
                          title={
                            systemAccentHex
                              ? t('settings.accent.detected', {
                                  hex: systemAccentHex.toUpperCase(),
                                })
                              : t('settings.accent.systemTitle')
                          }
                          aria-label={t('settings.accent.systemTitle')}
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold leading-none transition cursor-pointer ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                              : 'hover:scale-110 opacity-90 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: sysHex,
                            color: sysFg,
                            border: '1px solid rgba(128,128,128,0.35)',
                          }}
                        >
                          A
                        </button>
                      );
                    })()}

                    {/* 3. Curated Color Circles */}
                    {ACCENT_PRESETS.filter(
                      (p) => p.id !== 'system' && p.id !== 'monochrome'
                    ).map((preset) => {
                      const swatchHex = preset.hex!;
                      const selected = accentPreset === preset.id;
                      const fg =
                        getRelativeLuminance(swatchHex) > 0.42 ? '#111111' : '#ffffff';
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectAccentPreset(preset.id)}
                          title={preset.label}
                          aria-label={preset.label}
                          className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                            selected
                              ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                              : 'hover:scale-110 opacity-85 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: swatchHex,
                            border: '1px solid rgba(128,128,128,0.28)',
                          }}
                        >
                          {selected && <Check size={10} strokeWidth={3} color={fg} />}
                        </button>
                      );
                    })}

                    {/* 4. Custom Color Picker Circle */}
                    <label
                      title={t('settings.accent.customTooltip')}
                      className={`relative w-5 h-5 rounded-full overflow-hidden flex items-center justify-center transition cursor-pointer ${
                        accentPreset === 'custom'
                          ? 'ring-2 ring-offset-2 ring-offset-[var(--vsc-editor-bg)] ring-[var(--accent)] scale-105'
                          : 'hover:scale-110 opacity-90 hover:opacity-100'
                      }`}
                      style={{
                        background:
                          accentPreset === 'custom'
                            ? customAccentHex
                            : 'conic-gradient(#f43f5e, #f59e0b, #10b981, #3b82f6, #8b5cf6, #f43f5e)',
                        border: '1px solid rgba(128,128,128,0.35)',
                      }}
                    >
                      {accentPreset === 'custom' ? (
                        <Check
                          size={10}
                          strokeWidth={3}
                          color={
                            getRelativeLuminance(customAccentHex) > 0.42
                              ? '#111111'
                              : '#ffffff'
                          }
                        />
                      ) : (
                        <Plus size={10} strokeWidth={3} color="#ffffff" />
                      )}
                      <input
                        type="color"
                        value={customAccentHex}
                        onChange={(e) => {
                          onChangeCustomAccent(e.target.value);
                          onSelectAccentPreset('custom');
                        }}
                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {THEME_STYLES.map((styleDef) => {
                    const selected = styleDef.id === themeStyle;
                    const pv = styleDef.preview[theme];
                    return (
                      <button
                        key={styleDef.id}
                        type="button"
                        onClick={() => onSelectThemeStyle(styleDef.id)}
                        className={`group flex flex-col gap-2.5 p-3 rounded-lg border text-left transition cursor-pointer ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 hover:border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)]'
                        }`}
                      >
                        {/* Mini VS Code Workbench Preview adapting to active Dark/Light mode */}
                        <div
                          className="w-full h-14 rounded-md overflow-hidden flex border"
                          style={{
                            borderColor: pv.border,
                            backgroundColor: pv.editor,
                          }}
                        >
                          <div
                            className="w-3 h-full flex flex-col items-center pt-1.5 gap-1"
                            style={{
                              backgroundColor: pv.activity,
                              borderRight: `1px solid ${pv.border}`,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: activeAccentHex }}
                            />
                            <span
                              className="w-1.5 h-1.5 rounded-full opacity-35"
                              style={{ backgroundColor: pv.text }}
                            />
                          </div>
                          <div
                            className="w-9 h-full p-1.5 flex flex-col gap-1"
                            style={{
                              backgroundColor: pv.sidebar,
                              borderRight: `1px solid ${pv.border}`,
                            }}
                          >
                            <span
                              className="h-1 w-5 rounded opacity-50"
                              style={{ backgroundColor: pv.text }}
                            />
                            <span
                              className="h-1 w-4 rounded opacity-25"
                              style={{ backgroundColor: pv.text }}
                            />
                            <span
                              className="h-1 w-5 rounded opacity-25"
                              style={{ backgroundColor: pv.text }}
                            />
                          </div>
                          <div className="flex-1 h-full flex flex-col">
                            <div
                              className="h-2.5 flex items-center px-1 gap-1"
                              style={{
                                backgroundColor: pv.activity,
                                borderBottom: `1px solid ${pv.border}`,
                              }}
                            >
                              <span
                                className="h-full w-5 border-t-[1.5px]"
                                style={{
                                  backgroundColor: pv.editor,
                                  borderTopColor: activeAccentHex,
                                }}
                              />
                            </div>
                            <div className="flex-1 p-1.5 flex flex-col gap-1.5">
                              <span
                                className="h-1.5 w-10 rounded opacity-85"
                                style={{ backgroundColor: pv.text }}
                              />
                              <span
                                className="h-1 w-14 rounded opacity-35"
                                style={{ backgroundColor: pv.text }}
                              />
                              <span
                                className="h-1 w-11 rounded opacity-25"
                                style={{ backgroundColor: pv.text }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {styleDef.name[locale]}
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-2 leading-snug">
                              {styleDef.description[locale]}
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
                  {t('settings.panels.title')}
                </h2>

                <SettingToggleRow
                  title={t('settings.panels.statusBarTitle')}
                  description={t('settings.panels.statusBarDesc')}
                  control={
                    <ToggleSwitch checked={showStatusBar} onChange={onToggleStatusBar} />
                  }
                />

                <SettingToggleRow
                  title={t('settings.panels.bottomPanelTitle')}
                  description={t('settings.panels.bottomPanelDesc')}
                  control={
                    <ToggleSwitch
                      checked={bottomPanelOpen}
                      onChange={onToggleBottomPanel}
                    />
                  }
                />

                <SettingToggleRow
                  title={t('settings.panels.sidebarTitle')}
                  description={t('settings.panels.sidebarDesc')}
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
                {t('settings.vaults.title')}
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
                          ? t('settings.vaults.teamBadge')
                          : t('settings.vaults.personalBadge')}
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
                    <span>{t('settings.vaults.chooseFolder')}</span>
                  </button>
                </div>
              </div>

              {/* Vault Profiles Management */}
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t('settings.vaults.recentTitle')}
                  </h3>
                  <button
                    type="button"
                    onClick={onSwitchVault}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                  >
                    <Plus size={11} />
                    <span>{t('vaultSwitcher.addProfile')}</span>
                  </button>
                </div>
                {vaultProfiles.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t('settings.vaults.noRecent')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {vaultProfiles.map((prof) => {
                      const isCurrent = prof.path === vaultPath;
                      const isEditing = editingProfilePath === prof.path;
                      return (
                        <div
                          key={prof.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition ${
                            isCurrent
                              ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/50'
                              : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {prof.kind === 'team' ? (
                              <Users size={15} className="text-[var(--accent)] shrink-0" />
                            ) : (
                              <HardDrive
                                size={15}
                                className="text-[var(--text-secondary)] shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              {isEditing ? (
                                <input
                                  autoFocus
                                  type="text"
                                  value={editingProfileName}
                                  placeholder={t('vaultSwitcher.renamePlaceholder')}
                                  onChange={(e) => setEditingProfileName(e.target.value)}
                                  onBlur={() => {
                                    if (editingProfileName.trim()) {
                                      onUpdateVaultProfile?.({
                                        path: prof.path,
                                        name: editingProfileName.trim(),
                                      });
                                    }
                                    setEditingProfilePath(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      if (editingProfileName.trim()) {
                                        onUpdateVaultProfile?.({
                                          path: prof.path,
                                          name: editingProfileName.trim(),
                                        });
                                      }
                                      setEditingProfilePath(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingProfilePath(null);
                                    }
                                  }}
                                  className="w-full max-w-[220px] px-2 py-0.5 rounded border border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
                                />
                              ) : (
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                    {prof.name}
                                  </span>
                                  {isCurrent && (
                                    <span className="px-1.5 py-0.2 rounded-full text-[9.5px] bg-[var(--accent)] text-[var(--accent-fg)] font-medium shrink-0">
                                      {t('common.active')}
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate mt-0.5">
                                {prof.path}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Toggle Personal / Team label */}
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateVaultProfile?.({
                                  path: prof.path,
                                  kind: prof.kind === 'team' ? 'personal' : 'team',
                                })
                              }
                              className="px-2 py-0.5 rounded-full text-[10.5px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] cursor-pointer transition"
                            >
                              {prof.kind === 'team'
                                ? t('common.team')
                                : t('common.personal')}
                            </button>

                            {/* Rename profile */}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProfilePath(prof.path);
                                setEditingProfileName(prof.name);
                              }}
                              title={t('common.rename')}
                              className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                            >
                              <Pencil size={12} />
                            </button>

                            {!isCurrent && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenVaultProfile(prof.path)}
                                  className="px-2.5 py-1 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                                >
                                  {t('common.open')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveVaultProfile?.(prof.path)}
                                  title={t('vaultSwitcher.removeFromList')}
                                  className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>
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
                    {t('settings.vaults.teamTitle')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                    {t('settings.vaults.teamPlanned')}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {t('settings.vaults.teamDesc')}
                </p>
              </div>
            </div>
          )}

          {category === 'security' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                {t('settings.security.title')}
              </h2>

              <StatusInfoRow
                icon={<Lock size={15} className="text-[var(--sage)]" />}
                title={t('settings.security.safeStorageTitle')}
                detail={
                  secretStorageAvailable
                    ? t('settings.security.safeStorageActive')
                    : t('settings.security.safeStorageBrowser')
                }
              />

              <StatusInfoRow
                icon={<CheckCircle2 size={15} className="text-[var(--sage)]" />}
                title={t('settings.security.atomicTitle')}
                detail={t('settings.security.atomicDesc')}
              />

              <StatusInfoRow
                icon={<CheckCircle2 size={15} className="text-[var(--sage)]" />}
                title={t('settings.security.cspTitle')}
                detail={t('settings.security.cspDesc')}
              />
            </div>
          )}

          {category === 'shortcuts' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] border-b border-[var(--vsc-border)] pb-2">
                {t('settings.shortcuts.title')}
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
      checked
        ? 'bg-[var(--accent)]'
        : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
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
