import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AccentColorPreset,
  AppBuildInfo,
  AppearanceMode,
  AuthOtpRequestResult,
  AuthProfileUpdatePayload,
  AuthProfileUpdateResult,
  AuthState,
  AuthUsernameCheckResult,
  AuthVerifyResult,
  CloudVaultInvite,
  DeviceIdentityInfo,
  JoinTeamspaceResult,
  LocaleSetting,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  NoteSummary,
  ResolvedLocale,
  SaveUserProfilePayload,
  ServerlessTeamspaceSummary,
  TeamConfig,
  TeamspaceSyncStatus,
  ThemeMode,
  ThemeStyleId,
  UpdateApplyOptions,
  UpdateApplyResult,
  UpdateChannel,
  UpdateCheckResult,
  UpdateProgressEvent,
  VaultKind,
  VaultProfile,
} from '@shared/types';
import type { EffectiveVaultIdentity } from '@shared/permissions';
import {
  ALL_NEW_PAGE_SLOTS,
  DEFAULT_INTERFACE_PREFS,
  type InterfacePrefs,
  type NewPageButtonSlot,
} from '@/lib/interfacePrefs';
import type { NoteTemplateSettings } from '@/lib/noteTemplates';
import { ConnectionsSettingsSection } from './ConnectionsSettingsSection';
import { ProfileSettingsSection } from './ProfileSettingsSection';
import { TeamSettingsSection } from './TeamSettingsSection';
import { TemplateSettingsSection } from './TemplateSettingsSection';
import { UpdateSettingsSection } from './UpdateSettingsSection';
import { BOTTOM_PANEL_ENABLED } from '@/lib/featureFlags';
import { JoinTeamspaceModal } from '@/components/common/JoinTeamspaceModal';
import { VaultKindConfirmModal } from '@/components/common/VaultKindConfirmModal';
import {
  AppCheckbox,
  AppColorPicker,
  AppSelect,
} from '@/components/common/AppFormControls';
import {
  ACCENT_PRESETS,
  getRelativeLuminance,
  getThemeStylePreview,
  resolveAccentHex,
  THEME_STYLES,
} from '@/lib/themeEngine';
import { useI18n } from '@/lib/i18n';
import { getVaultClient } from '@/lib/vaultClient';
import { getPermissionMeta } from '@/lib/memberUtils';
import { formatShortTeamspaceId } from '@shared/teamspace';
import { useDismissable } from '@/hooks/useDismissable';
import {
  buildSettingsSearchEntries,
  normalizeSearchText,
  runSettingsSearch,
  type SearchableSettingsCategory,
} from '@/lib/settingsSearch';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  FolderOpen,
  Globe,
  HardDrive,
  Keyboard,
  Link2,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';

export type SettingsCategory =
  | 'workbench'
  | 'profile'
  | 'vaults'
  | 'team'
  | 'interface'
  | 'templates'
  | 'integrations'
  | 'shortcuts'
  | 'updates';

interface SettingsViewProps {
  initialCategory?: SettingsCategory;
  theme: ThemeMode;
  appearanceMode: AppearanceMode;
  themeStyle: ThemeStyleId;
  accentPreset: AccentColorPreset;
  customAccentHex: string;
  systemAccentHex: string | null;
  syncOsAppIcon?: boolean;
  onToggleSyncOsAppIcon?: () => void;
  onResetOsAppIcon?: () => void;
  vaultName: string;
  vaultPath: string;
  vaultKind: VaultKind;
  showStatusBar: boolean;
  showHiddenFolders?: boolean;
  onToggleShowHiddenFolders?: () => void;
  bottomPanelOpen: boolean;
  sidebarOpen: boolean;
  interfacePrefs: InterfacePrefs;
  templateSettings: NoteTemplateSettings;
  vaultProfiles: VaultProfile[];
  notes?: NoteSummary[];
  favoriteNoteIds?: string[];
  onToggleFavoriteNote?: (noteId: string) => void;
  secretStorageAvailable: boolean;
  userDataPath?: string | null;
  onOpenUserDataFolder?: () => void | Promise<boolean | undefined>;
  onSelectAppearanceMode: (mode: AppearanceMode) => void;
  onSelectThemeStyle: (style: ThemeStyleId) => void;
  onSelectAccentPreset: (preset: AccentColorPreset) => void;
  onChangeCustomAccent: (hex: string) => void;
  onToggleStatusBar: () => void;
  onToggleBottomPanel?: () => void;
  onToggleSidebar: () => void;
  onChangeInterfacePrefs: (patch: Partial<InterfacePrefs>) => void;
  onResetInterfacePrefs: () => void;
  onChangeTemplateSettings: (next: NoteTemplateSettings) => void;
  onResetTemplateSettings: () => void;
  onCreateNoteFromTemplate?: (templateId: string) => void;
  onSwitchVault: () => void;
  onRefreshVaultProfiles?: () => void;
  onOpenVaultProfile: (path: string) => void;
  onUpdateVaultProfile?: (payload: {
    path: string;
    newPath?: string;
    name?: string;
    kind?: VaultKind;
    favoriteNoteIds?: string[];
  }) => void;
  onRemoveVaultProfile?: (
    path: string,
    options?: { deleteFromDisk?: boolean }
  ) => void;
  onPickFolderPath?: () => Promise<string | null>;
  buildInfo?: AppBuildInfo | null;
  updateChannel?: UpdateChannel;
  updateCheck?: UpdateCheckResult | null;
  checkingUpdates?: boolean;
  applyingUpdate?: boolean;
  updateProgress?: UpdateProgressEvent | null;
  updateLogs?: string[];
  lastApplyResult?: UpdateApplyResult | null;
  autoCheckUpdates?: boolean;
  onChangeUpdateChannel?: (channel: UpdateChannel) => void;
  onToggleAutoCheckUpdates?: () => void;
  onCheckForUpdates?: (channel?: UpdateChannel) => void | Promise<unknown>;
  onApplyUpdate?: (options?: UpdateApplyOptions) => void | Promise<unknown>;
  onRelaunchApp?: () => void | Promise<unknown>;
  onOpenExternalUrl?: (url: string) => void | Promise<unknown>;
  userProfile?: LocalUserProfile | null;
  deviceIdentity?: DeviceIdentityInfo | null;
  authState?: AuthState | null;
  vaultIdentity?: EffectiveVaultIdentity;
  resolveAssetUrl?: (rel: string) => string;
  onSaveUserProfile?: (payload: SaveUserProfilePayload) => Promise<void> | void;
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
  onJoinTeamspaceById?: (
    input: string,
    inviteCode?: string
  ) => Promise<JoinTeamspaceResult>;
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
  teamConfig?: TeamConfig;
  members?: MemberProfile[];
  currentUserHandle?: string;
  rolePreview?: MemberPermissionRole | null;
  onChangeRolePreview?: (role: MemberPermissionRole | null) => void;
  onSelectCurrentUser?: (handle: string) => void;
  onSaveTeamConfig?: (patch: Partial<TeamConfig>) => Promise<void> | void;
  onPublishTeamspace?: () => Promise<{
    ok: boolean;
    space?: ServerlessTeamspaceSummary;
    teamConfig?: TeamConfig;
    error?: string;
  }>;
  onSyncTeamspaceNow?: () => Promise<TeamspaceSyncStatus>;
  onLeaveTeamspace?: () => Promise<{ ok: boolean; error?: string }>;
  onDeleteTeamspace?: (options?: {
    deleteLocalFolder?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenMembers?: (highlightMemberId?: string) => void;
  onOpenInviteMembers?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialCategory = 'workbench',
  theme,
  appearanceMode,
  themeStyle,
  accentPreset,
  customAccentHex,
  systemAccentHex,
  syncOsAppIcon = true,
  onToggleSyncOsAppIcon,
  onResetOsAppIcon,
  vaultName,
  vaultPath,
  vaultKind,
  showStatusBar,
  showHiddenFolders = false,
  onToggleShowHiddenFolders,
  bottomPanelOpen,
  sidebarOpen,
  interfacePrefs,
  templateSettings,
  vaultProfiles,
  notes = [],
  favoriteNoteIds = [],
  onToggleFavoriteNote,
  secretStorageAvailable,
  userDataPath,
  onOpenUserDataFolder,
  onSelectAppearanceMode,
  onSelectThemeStyle,
  onSelectAccentPreset,
  onChangeCustomAccent,
  onToggleStatusBar,
  onToggleBottomPanel,
  onToggleSidebar,
  onChangeInterfacePrefs,
  onResetInterfacePrefs,
  onChangeTemplateSettings,
  onResetTemplateSettings,
  onCreateNoteFromTemplate,
  onSwitchVault,
  onRefreshVaultProfiles,
  onOpenVaultProfile,
  onUpdateVaultProfile,
  onRemoveVaultProfile,
  onPickFolderPath,
  buildInfo = null,
  updateChannel = 'stable',
  updateCheck = null,
  checkingUpdates = false,
  applyingUpdate = false,
  updateProgress = null,
  updateLogs = [],
  lastApplyResult = null,
  autoCheckUpdates = true,
  onChangeUpdateChannel,
  onToggleAutoCheckUpdates,
  onCheckForUpdates,
  onApplyUpdate,
  onRelaunchApp,
  onOpenExternalUrl,
  userProfile = null,
  deviceIdentity = null,
  authState = null,
  vaultIdentity,
  resolveAssetUrl,
  onSaveUserProfile,
  onPickUserAvatar,
  onExportRecoveryKey,
  onImportRecoveryKey,
  onSetDefaultHomeserver,
  onJoinTeamspaceById,
  onSetAuthApiUrl,
  onRequestAuthOtp,
  onVerifyAuthOtp,
  onUpdateAuthProfile,
  onCheckAuthUsername,
  onLogoutAuth,
  onAcceptCloudInvite,
  onRefreshAuthState,
  teamConfig,
  members = [],
  currentUserHandle = '',
  rolePreview = null,
  onChangeRolePreview,
  onSelectCurrentUser,
  onSaveTeamConfig,
  onPublishTeamspace,
  onSyncTeamspaceNow,
  onLeaveTeamspace,
  onDeleteTeamspace,
  onOpenMembers,
  onOpenInviteMembers,
}) => {
  const { t, locale, localeSetting, setLocaleSetting } = useI18n();
  const [category, setCategory] = useState<SettingsCategory>(
    initialCategory === 'team' ? 'vaults' : initialCategory
  );
  const [query, setQuery] = useState('');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [editingProfilePath, setEditingProfilePath] = useState<string | null>(null);
  const [pendingRemoveProfile, setPendingRemoveProfile] =
    useState<VaultProfile | null>(null);
  const [removeDeleteFromDisk, setRemoveDeleteFromDisk] = useState(false);
  const [editingProfileName, setEditingProfileName] = useState('');
  const [editingProfileNewPath, setEditingProfileNewPath] = useState('');
  const [editingProfileKind, setEditingProfileKind] = useState<VaultKind>('personal');
  const [joinSpaceModalOpen, setJoinSpaceModalOpen] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<ServerlessTeamspaceSummary[]>([]);
  const [loadingPendingInvites, setLoadingPendingInvites] = useState(false);
  const [actingInviteSpaceId, setActingInviteSpaceId] = useState<string | null>(null);
  const [pendingInviteError, setPendingInviteError] = useState<string | null>(null);
  const [pendingKindChange, setPendingKindChange] = useState<{
    path: string;
    vaultName: string;
    targetKind: VaultKind;
    nextName?: string;
    nextPath?: string;
    closeEditAfter?: boolean;
  } | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const closeLangMenu = useCallback(() => setLangMenuOpen(false), []);
  useDismissable(langMenuOpen, closeLangMenu, langMenuRef);
  const q = normalizeSearchText(query);
  const categoryRef = useRef(category);
  categoryRef.current = category;

  useEffect(() => {
    setCategory(initialCategory === 'team' ? 'vaults' : initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (category === 'team') {
      setCategory('vaults');
    }
  }, [category]);

  const loadPendingInvites = useCallback(async () => {
    const client = getVaultClient();
    if (!client.listPendingTeamspaceInvites) return;
    setLoadingPendingInvites(true);
    setPendingInviteError(null);
    try {
      const list = await client.listPendingTeamspaceInvites();
      setPendingInvites(Array.isArray(list) ? list : []);
    } catch {
      // ignore offline
    } finally {
      setLoadingPendingInvites(false);
    }
  }, []);

  useEffect(() => {
    if (category === 'vaults') {
      onRefreshVaultProfiles?.();
      void loadPendingInvites();
    }
  }, [category, onRefreshVaultProfiles, loadPendingInvites]);

  const activeAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    theme
  );

  const shortcuts = useMemo(
    () => {
      const cmdNLabelEn =
        interfacePrefs.cmdNAction === 'home'
          ? 'Open New Tab (Start Screen)'
          : interfacePrefs.cmdNAction === 'canvas'
            ? 'New Canvas'
            : 'New Note';
      const cmdNLabelTr =
        interfacePrefs.cmdNAction === 'home'
          ? 'Yeni Sekme (Başlangıç Ekranı) Aç'
          : interfacePrefs.cmdNAction === 'canvas'
            ? 'Yeni Canvas Oluştur'
            : 'Yeni Not Oluştur';
      return locale === 'en'
        ? [
            // Navigation & Tabs (Kalem Desktop Parity)
            { keys: '⌘P / ⌘K', label: 'Quick Search (Notes, Bases & Canvas)', scope: 'Navigation' },
            { keys: '⌘F', label: 'Find in Current Page', scope: 'Navigation' },
            { keys: '⌘⇧F', label: 'Search Across Vault', scope: 'Navigation' },
            { keys: '⌘[ / ⌘]', label: 'Go Back / Go Forward in Page History', scope: 'Navigation' },
            { keys: '⌘⇧U', label: 'Go Up One Level (Parent Base / Folder)', scope: 'Navigation' },
            { keys: '⌘L', label: 'Copy Link to Current Page', scope: 'Navigation' },
            { keys: '⌘\\', label: 'Toggle Left Sidebar', scope: 'Workbench' },
            { keys: '⌘⇧L', label: 'Toggle Dark / Light Mode', scope: 'Workbench' },
            { keys: '⌘N', label: cmdNLabelEn, scope: 'Tabs', configurableCmdN: true },
            { keys: '⌘T', label: 'Open New Tab (Start Screen)', scope: 'Tabs' },
            { keys: '⌘⇧T', label: 'Reopen Last Closed Tab', scope: 'Tabs' },
            { keys: '⌘W', label: 'Close Active Tab', scope: 'Tabs' },
            { keys: '⌃Tab / ⌘⇧]', label: 'Next / Previous Tab (⌃⇧Tab / ⌘⇧[)', scope: 'Tabs' },
            { keys: '⌘1–⌘9', label: 'Switch to Tab 1–8 / Last Tab (9)', scope: 'Tabs' },
            { keys: '⌘,', label: 'Open Settings', scope: 'Workbench' },
            // Writing & Inline Formatting (Kalem Parity)
            { keys: '⌘B / ⌘I / ⌘U', label: 'Bold / Italic / Underline', scope: 'Writing' },
            { keys: '⌘⇧S / ⌘E', label: 'Strikethrough / Inline Code', scope: 'Writing' },
            { keys: '⌘⇧H', label: 'Apply Last Color or Highlight', scope: 'Writing' },
            { keys: '⌘K', label: 'Add or Edit Link (with text selected)', scope: 'Writing' },
            { keys: '() [] {} "" \'\'', label: 'Auto-close Pairs & Wrap Selected Text', scope: 'Writing' },
            // Block Creation & Manipulation (Kalem Parity)
            { keys: '⌘⌥0–3', label: 'Turn into Text / Heading 1–3 (Win: Ctrl+Shift+0–3)', scope: 'Blocks' },
            { keys: '⌘⌥4–6', label: 'Turn into To-do / Bullet / Numbered List (Win: Ctrl+Shift+4–6)', scope: 'Blocks' },
            { keys: '⌘⌥7–9', label: 'Turn into Toggle / Code Block / Quote (Win: Ctrl+Shift+7–9)', scope: 'Blocks' },
            { keys: '⌘⌥T', label: 'Expand / Collapse All Toggles on Page', scope: 'Blocks' },
            { keys: '⌘⇧↑ / ⌘⇧↓', label: 'Move Block(s) Up / Down', scope: 'Blocks' },
            { keys: '⌘D', label: 'Duplicate Current or Selected Block(s)', scope: 'Blocks' },
            { keys: '⌘/', label: 'Open Block Action Menu (Turn Into, Color, Delete)', scope: 'Blocks' },
            { keys: '⌘↵', label: 'Check To-do / Toggle Open-Close / Exit Code or Callout', scope: 'Blocks' },
            { keys: 'Tab / ⇧Tab', label: 'Indent / Outdent List Item(s) or Code', scope: 'Blocks' },
            { keys: 'Esc / ↑↓ / ↵', label: 'Select Block / Navigate Selected Blocks / Re-enter Edit', scope: 'Blocks' },
            // Kalemlique Workspace Power Shortcuts
            { keys: '⌘⇧P', label: 'Command Palette (All Commands)', scope: 'Workspace' },
            { keys: '⌘⌥\\', label: 'Split Editor Right (Split View)', scope: 'Workspace' },
            { keys: '⌘G', label: 'Open Graph View', scope: 'Workspace' },
            { keys: '⌘⇧D', label: 'Toggle Ink / Pen Mode', scope: 'Workspace' },
            { keys: '⌘J', label: 'Toggle Bottom Panel (Tasks, Scratchpad & Health)', scope: 'Workspace' },
            { keys: '⌘⇧B', label: 'Toggle Status Bar', scope: 'Workspace' },
            { keys: '⌘O / ⌘⇧O', label: 'Open File / Switch Vault Folder', scope: 'Vault' },
            { keys: '1 / 2 / 3', label: 'Start Screen: New Page / New Canvas / New Base', scope: 'Workspace' },
          ]
        : [
            // Gezinme & Sekmeler (Kalem Uyumlu)
            { keys: '⌘P / ⌘K', label: 'Hızlı Arama (Notlar, Bases & Canvas)', scope: 'Gezinme' },
            { keys: '⌘F', label: 'Sayfa İçi Bul', scope: 'Gezinme' },
            { keys: '⌘⇧F', label: 'Tüm Vault İçi Arama', scope: 'Gezinme' },
            { keys: '⌘[ / ⌘]', label: 'Sayfa Geçmişinde Geri / İleri Git', scope: 'Gezinme' },
            { keys: '⌘⇧U', label: 'Üst Düzeye Çık (Üst Base / Klasör)', scope: 'Gezinme' },
            { keys: '⌘L', label: 'Aktif Sayfa Bağlantısını Kopyala', scope: 'Gezinme' },
            { keys: '⌘\\', label: 'Sol Kenar Çubuğunu Aç / Kapat', scope: 'Arayüz' },
            { keys: '⌘⇧L', label: 'Koyu / Açık Tema Değiştir', scope: 'Arayüz' },
            { keys: '⌘N', label: cmdNLabelTr, scope: 'Sekmeler', configurableCmdN: true },
            { keys: '⌘T', label: 'Yeni Sekme (Başlangıç Ekranı) Aç', scope: 'Sekmeler' },
            { keys: '⌘⇧T', label: 'Son Kapatılan Sekmeyi Yeniden Aç', scope: 'Sekmeler' },
            { keys: '⌘W', label: 'Aktif Sekmeyi Kapat', scope: 'Sekmeler' },
            { keys: '⌃Tab / ⌘⇧]', label: 'Sonraki / Önceki Sekme (⌃⇧Tab / ⌘⇧[)', scope: 'Sekmeler' },
            { keys: '⌘1–⌘9', label: '1–8. Sekmeye / Son Sekmeye (9) Geç', scope: 'Sekmeler' },
            { keys: '⌘,', label: 'Ayarlar Sekmesini Aç', scope: 'Arayüz' },
            // Yazım & Biçimlendirme (Kalem Uyumlu)
            { keys: '⌘B / ⌘I / ⌘U', label: 'Kalın / İtalik / Altı Çizili', scope: 'Yazım' },
            { keys: '⌘⇧S / ⌘E', label: 'Üstü Çizili / Satır İçi Kod', scope: 'Yazım' },
            { keys: '⌘⇧H', label: 'Son Kullanılan Rengi veya Vurguyu Uygula', scope: 'Yazım' },
            { keys: '⌘K', label: 'Link Ekle / Düzenle (metin seçiliyken)', scope: 'Yazım' },
            { keys: '() [] {} "" \'\'', label: 'Otomatik Parantez/Tırnak Kapatma ve Seçimi Sarma', scope: 'Yazım' },
            // Blok Oluşturma & Düzenleme (Kalem Uyumlu)
            { keys: '⌘⌥0–3', label: 'Metin / Başlık 1–3 Olarak Dönüştür (Win: Ctrl+Shift+0–3)', scope: 'Bloklar' },
            { keys: '⌘⌥4–6', label: 'Yapılacaklar / Madde / Numaralı Liste (Win: Ctrl+Shift+4–6)', scope: 'Bloklar' },
            { keys: '⌘⌥7–9', label: 'Toggle / Kod Bloğu / Alıntı (Win: Ctrl+Shift+7–9)', scope: 'Bloklar' },
            { keys: '⌘⌥T', label: 'Sayfadaki Tüm Toggle Bloklarını Aç / Kapat', scope: 'Bloklar' },
            { keys: '⌘⇧↑ / ⌘⇧↓', label: 'Aktif veya Seçili Bloğu Yukarı / Aşağı Taşı', scope: 'Bloklar' },
            { keys: '⌘D', label: 'Aktif veya Seçili Blokları Çoğalt', scope: 'Bloklar' },
            { keys: '⌘/', label: 'Blok Aksiyon Menüsünü Aç (Dönüştür, Renk, Sil)', scope: 'Bloklar' },
            { keys: '⌘↵', label: 'Görev İşaretle / Toggle Aç-Kapat / Bloktan Çık', scope: 'Bloklar' },
            { keys: 'Tab / ⇧Tab', label: 'Liste Maddesini Girintile / Geri Al', scope: 'Bloklar' },
            { keys: 'Esc / ↑↓ / ↵', label: 'Bloğu Seç / Seçili Bloklarda Gezin / Düzenlemeye Dön', scope: 'Bloklar' },
            // Kalemlique Çalışma Alanı Kısayolları
            { keys: '⌘⇧P', label: 'Komut Paleti (Tüm Komutlar)', scope: 'Çalışma Alanı' },
            { keys: '⌘⌥\\', label: 'Editörü Sağda Böl (Split View)', scope: 'Çalışma Alanı' },
            { keys: '⌘G', label: 'Graph View Aç', scope: 'Çalışma Alanı' },
            { keys: '⌘⇧D', label: 'Kalem Modunu Aç / Kapat', scope: 'Çalışma Alanı' },
            { keys: '⌘J', label: 'Alt Paneli Aç/Kapat (Görevler, Karalama & Sağlık)', scope: 'Çalışma Alanı' },
            { keys: '⌘⇧B', label: 'Status Bar Aç/Kapat', scope: 'Çalışma Alanı' },
            { keys: '⌘O / ⌘⇧O', label: 'Dosya Aç / Vault Klasörü Değiştir', scope: 'Vault' },
            { keys: '1 / 2 / 3', label: 'Başlangıç Ekranı: Yeni Sayfa / Yeni Canvas / Yeni Base', scope: 'Çalışma Alanı' },
          ];
    },
    [locale, interfacePrefs.cmdNAction]
  );

  const filteredShortcuts = useMemo(() => {
    if (!q) return shortcuts;
    const tokens = q.split(' ').filter(Boolean);
    return shortcuts.filter((s) => {
      const hay = normalizeSearchText(`${s.keys} ${s.label} ${s.scope}`);
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [q, shortcuts]);

  const searchEntries = useMemo(
    () => buildSettingsSearchEntries({ locale, vaultKind }),
    [locale, vaultKind]
  );

  const searchResult = useMemo(
    () => runSettingsSearch(query, searchEntries, filteredShortcuts.length),
    [query, searchEntries, filteredShortcuts.length]
  );

  const totalSearchMatches = useMemo(
    () =>
      Object.values(searchResult.countsByCategory).reduce(
        (sum, count) => sum + count,
        0
      ),
    [searchResult.countsByCategory]
  );

  useEffect(() => {
    if (!q || !searchResult.topCategory) return;
    const currentCat = (
      categoryRef.current === 'team' ? 'vaults' : categoryRef.current
    ) as SearchableSettingsCategory;
    if (searchResult.countsByCategory[currentCat] === 0) {
      setCategory(searchResult.topCategory);
    }
  }, [q, searchResult]);

  const isSettingMatch = useCallback(
    (id: string) => !q || searchResult.matchedIds.has(id),
    [q, searchResult.matchedIds]
  );

  const categories: {
    id: SettingsCategory;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
  }[] = [
    { id: 'workbench', label: t('settings.cat.workbench'), icon: Monitor },
    {
      id: 'profile',
      label: locale === 'en' ? 'My Profile' : 'Profilim',
      icon: UserCircle2,
    },
    { id: 'vaults', label: t('settings.cat.vaults'), icon: HardDrive },
    {
      id: 'interface',
      label: locale === 'en' ? 'Interface Layout' : 'Arayüz Düzenleme',
      icon: SlidersHorizontal,
    },
    {
      id: 'templates',
      label: locale === 'en' ? 'Note Templates' : 'Not Şablonları',
      icon: FileCode2,
    },
    {
      id: 'integrations',
      label: 'Connections',
      icon: Plug,
    },
    { id: 'shortcuts', label: t('settings.cat.shortcuts'), icon: Keyboard },
    { id: 'updates', label: t('settings.cat.updates'), icon: RefreshCw },
  ];

  const hasAvailableUpdate =
    updateCheck?.status === 'update-available' ||
    Boolean(lastApplyResult?.ok && lastApplyResult.requiresRestart);

  const isEn = locale === 'en';
  const newPageSlotOptions: { value: NewPageButtonSlot; label: string; desc: string }[] = [
    {
      value: 'titlebar',
      label: isEn ? 'Top Title Bar' : 'Üst Başlık Çubuğu',
      desc: isEn ? 'Quick button in the top window bar' : 'Üst pencere çubuğunda hızlı düğme',
    },
    {
      value: 'activityBar',
      label: isEn ? 'Left Activity Bar' : 'Sol Aktivite Çubuğu',
      desc: isEn ? 'Top quick-create icon on the left rail' : 'En soldaki dikey çubuğun üstünde',
    },
    {
      value: 'sidebarHeader',
      label: isEn ? 'Explorer Header' : 'Sol Gezgin Üst Çubuğu',
      desc: isEn ? 'Action button next to the file tree title' : 'Dosya gezgini başlığının yanında',
    },
    {
      value: 'tabBar',
      label: isEn ? 'Editor Tab Bar' : 'Sekme Çubuğu',
      desc: isEn ? 'Button in each editor tab strip' : 'Her editör sekme çubuğunda',
    },
    {
      value: 'floating',
      label: isEn ? 'Floating Bottom-Right' : 'Sağ Alt Yüzer Buton',
      desc: isEn ? 'Floating quick-create button over editor' : 'Editör sağ alt köşesinde yüzer buton',
    },
  ];

  const languageOptions: { value: LocaleSetting; label: string }[] = [
    { value: 'auto', label: t('settings.lang.auto') },
    { value: 'tr', label: t('settings.lang.tr') },
    { value: 'en', label: t('settings.lang.en') },
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* VS Code Settings Search Header */}
      <div className="shrink-0 px-6 lg:px-10 pt-6 pb-4 border-b border-[var(--vsc-border)]">
        <div className="max-w-[1360px] w-full mx-auto">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h1 className="terracota-display-title text-[40px] sm:text-[48px] font-extrabold leading-[0.98] tracking-[-0.045em] text-[var(--text-primary)]">
              {t('settings.title')}
            </h1>
          </div>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder={t('settings.searchPlaceholder')}
              className="w-full pl-9 pr-8 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={isEn ? 'Clear search' : 'Aramayı temizle'}
                title={isEn ? 'Clear search' : 'Aramayı temizle'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* VS Code Split Category Nav + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden max-w-[1360px] w-full mx-auto px-6 lg:px-10 py-6 gap-8">
        <nav className="w-[220px] shrink-0 flex flex-col gap-1 select-none min-h-0">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            const showUpdateDot = cat.id === 'updates' && hasAvailableUpdate;
            const matchCount = q
              ? searchResult.countsByCategory[cat.id as SearchableSettingsCategory] ?? 0
              : 0;
            const dimmed = Boolean(q) && matchCount === 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] text-left transition cursor-pointer ${
                  active
                    ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]/60 hover:text-[var(--text-primary)]'
                } ${dimmed ? 'opacity-45' : ''}`}
              >
                <Icon size={15} />
                <span className="truncate flex-1">{cat.label}</span>
                {q && matchCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10.5px] font-medium leading-none shrink-0">
                    {matchCount}
                  </span>
                )}
                {showUpdateDot && (
                  <span
                    className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                    title={isEn ? 'Update available' : 'Güncelleme mevcut'}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto px-1.5 pr-2">
          <div className="terracota-settings-doc max-w-[820px] space-y-6 pb-16">
          {q && totalSearchMatches === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 px-4 text-center rounded-lg border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/40">
              <Search size={24} className="text-[var(--text-muted)] mb-2.5" />
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                {isEn
                  ? `No settings found matching "${query.trim()}"`
                  : `"${query.trim()}" ile eşleşen ayar bulunamadı`}
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-1">
                {isEn
                  ? 'Try another keyword like theme, status bar, template, shortcut, or update.'
                  : 'Tema, status bar, şablon, kısayol veya güncelleme gibi başka bir anahtar kelime deneyin.'}
              </div>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-4 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] transition cursor-pointer"
              >
                {isEn ? 'Clear search' : 'Aramayı temizle'}
              </button>
            </div>
          ) : (
            <>
              {!q && (() => {
                const activeCat = categories.find((c) => c.id === category);
                const introByCategory: Record<SettingsCategory, string> = {
                  workbench: isEn
                    ? 'Configure language, appearance mode, theme style, accent color, and workbench panels.'
                    : 'Uygulama dili, görünüm modu, tema stili, vurgu rengi ve çalışma alanı panellerini yapılandırın.',
                  profile: isEn
                    ? 'Manage your account, display identity, avatar, and recovery keys.'
                    : 'Hesabınızı, görünen kimliğinizi, avatarınızı ve kurtarma anahtarlarınızı yönetin.',
                  vaults: isEn
                    ? 'Switch between local or team vaults, inspect storage paths, and manage saved profiles.'
                    : 'Yerel veya takım vaultları arasında geçiş yapın, klasör yollarını ve kayıtlı profilleri yönetin.',
                  team: isEn
                    ? 'Configure teamspace publishing, member invitations, and synchronization.'
                    : 'Takım alanı yayını, üye davetleri ve senkronizasyon ayarlarını yapılandırın.',
                  interface: isEn
                    ? 'Customize quick-create button placement, navigation elements, and interface density.'
                    : 'Hızlı oluşturma butonlarının yerlerini, gezinme öğelerini ve arayüz yoğunluğunu özelleştirin.',
                  templates: isEn
                    ? 'Create and organize reusable Markdown note templates and date formats.'
                    : 'Yeniden kullanılabilir Markdown not şablonlarını ve tarih biçimlerini düzenleyin.',
                  integrations: isEn
                    ? 'Connect external services such as Google Drive and Google Calendar.'
                    : 'Google Drive ve Google Calendar gibi harici servisleri bağlayın.',
                  shortcuts: isEn
                    ? 'Browse keyboard shortcuts and customize quick-create command behavior.'
                    : 'Klavye kısayollarını inceleyin ve hızlı oluşturma komut davranışını özelleştirin.',
                  updates: isEn
                    ? 'Choose your release channel, inspect build metadata, and check for updates.'
                    : 'Sürüm kanalını seçin, derleme bilgilerini inceleyin ve güncellemeleri denetleyin.',
                };
                return activeCat ? (
                  <header className="pb-2">
                    <h1>{activeCat.label}</h1>
                    <p className="settings-doc-intro">{introByCategory[category]}</p>
                  </header>
                ) : null;
              })()}
          {category === 'workbench' && (
            <div className="space-y-6">
              {/* Language Setting */}
              {isSettingMatch('wb.language') && (
              <div className="space-y-3">
                <h2 className="flex items-center gap-2.5">
                  <Globe size={18} className="text-[var(--accent)] shrink-0" />
                  <span>{t('settings.lang.title')}</span>
                </h2>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {t('settings.lang.title')}
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)] mt-0.5 leading-snug">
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
              )}

              {/* Light Mode (Appearance: Dark / Light / System) */}
              {isSettingMatch('wb.appearance') && (
              <div className="space-y-3">
                <h2 className="flex items-center gap-2.5">
                  <Sun size={18} className="text-[var(--accent)] shrink-0" />
                  <span>{t('settings.appearance.title')}</span>
                </h2>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {t('settings.appearance.title')}
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)] mt-0.5 leading-snug">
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

                <SettingToggleRow
                  title={locale === 'en' ? 'Reduce Motion' : 'Azaltılmış Hareket'}
                  description={
                    locale === 'en'
                      ? 'Disable page switch and Side Peek slide animations.'
                      : 'Sayfa geçişi ve Side Peek kayma animasyonlarını kapatır.'
                  }
                  control={
                    <ToggleSwitch
                      checked={interfacePrefs.reduceMotion}
                      onChange={() =>
                        onChangeInterfacePrefs({
                          reduceMotion: !interfacePrefs.reduceMotion,
                        })
                      }
                    />
                  }
                />
              </div>
              )}

              {/* 3 Theme Styles + Inline Accent Color Circles */}
              {isSettingMatch('wb.themes') && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="flex items-center gap-2.5">
                    <Palette size={18} className="text-[var(--accent)] shrink-0" />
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
                    <AppColorPicker
                      value={customAccentHex}
                      active={accentPreset === 'custom'}
                      size="md"
                      align="right"
                      showPlusWhenInactive
                      title={t('settings.accent.customTooltip')}
                      onChange={(hex) => {
                        onChangeCustomAccent(hex);
                        onSelectAccentPreset('custom');
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {THEME_STYLES.map((styleDef) => {
                    const selected = styleDef.id === themeStyle;
                    const pv = getThemeStylePreview(styleDef, theme, activeAccentHex);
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
                {onToggleSyncOsAppIcon && (
                  <div className="pt-1">
                    <SettingToggleRow
                      title={
                        isEn
                          ? 'Sync OS App Icon with Accent Color'
                          : 'OS Uygulama İkonunu Temayla Eşitle'
                      }
                      description={
                        isEn
                          ? 'Applies the active accent color to the macOS Dock/Finder bundle icon and Windows Taskbar/Start Menu shortcuts (persists across restarts without breaking app signatures).'
                          : 'Seçilen vurgu rengini macOS Dock/Finder paket ikonuna ve Windows Görev Çubuğu/Başlat Menüsü kısayollarına uygular (uygulama kapandığında da kalıcıdır).'
                      }
                      control={
                        <div className="flex items-center gap-2">
                          {onResetOsAppIcon && (
                            <button
                              type="button"
                              onClick={onResetOsAppIcon}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                              title={
                                isEn
                                  ? 'Restore default bundled icon'
                                  : 'Varsayılan uygulama ikonuna sıfırla'
                              }
                            >
                              <RotateCcw size={11} />
                              <span>{isEn ? 'Reset' : 'Sıfırla'}</span>
                            </button>
                          )}
                          <ToggleSwitch
                            checked={syncOsAppIcon}
                            onChange={onToggleSyncOsAppIcon}
                          />
                        </div>
                      }
                    />
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                      {isEn ? 'Font Pairing' : 'Yazı Tipi Eşleşmesi'}
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                      {isEn
                        ? 'Pair contrasting display headings and body fonts across notes, bases, canvas, and settings.'
                        : 'Notlar, baseler, canvas ve ayarlar genelinde başlık ve gövde yazı tipi eşleşmesini seçin.'}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: 'sans',
                          label: isEn ? 'Default' : 'Varsayılan',
                          displayFont: "'Montserrat', sans-serif",
                          bodyFont: "'Google Sans Flex', var(--font-ui)",
                          weight: 900,
                          uppercase: false,
                        },
                        {
                          id: 'condensed',
                          label: 'Condensed',
                          displayFont: "'Teko', sans-serif",
                          bodyFont: "'Libre Baskerville', Georgia, serif",
                          weight: 700,
                          uppercase: true,
                        },
                        {
                          id: 'playful',
                          label: 'Extended',
                          displayFont: "'Syncopate', sans-serif",
                          bodyFont: "'Google Sans Flex', var(--font-ui)",
                          weight: 700,
                          uppercase: true,
                        },
                        {
                          id: 'dynamic',
                          label: 'Dynamic',
                          displayFont: "'Racing Sans One', sans-serif",
                          bodyFont: "'Libre Baskerville', Georgia, serif",
                          weight: 400,
                          uppercase: false,
                        },
                        {
                          id: 'industrial',
                          label: 'Industrial',
                          displayFont: "'Saira Extra Condensed', sans-serif",
                          bodyFont: "'IBM Plex Mono', monospace",
                          weight: 900,
                          uppercase: true,
                        },
                        {
                          id: 'y2k',
                          label: 'Y2K',
                          displayFont: "'Tomorrow', sans-serif",
                          bodyFont: "'Google Sans Flex', var(--font-ui)",
                          weight: 900,
                          uppercase: false,
                        },
                      ] as const
                    ).map((f) => {
                      const active = interfacePrefs.appFont === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onChangeInterfacePrefs({ appFont: f.id })}
                          className={`flex flex-col items-start gap-1 px-3.5 py-3 rounded-lg border text-left cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                              : 'border-[var(--vsc-border-strong)] bg-transparent hover:bg-[var(--vsc-hover)]/60 text-[var(--text-secondary)]'
                          }`}
                        >
                          <span
                            style={{
                              fontFamily: f.displayFont,
                              fontWeight: f.weight,
                              textTransform: f.uppercase ? 'uppercase' : 'none',
                            }}
                            className="text-[26px] leading-[1.02] tracking-[-0.03em] text-[var(--text-primary)]"
                          >
                            Kalemlique
                          </span>
                          <span
                            style={{ fontFamily: f.bodyFont }}
                            className="text-[13px] text-[var(--text-secondary)] leading-snug"
                          >
                            Local first note taking
                          </span>
                          <span className="mt-1 text-[10.5px] font-mono-code uppercase tracking-wider text-[var(--text-muted)]">
                            {f.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onChangeInterfacePrefs({ appFont: 'custom' })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onChangeInterfacePrefs({ appFont: 'custom' });
                      }
                    }}
                    className={`flex flex-col items-start gap-2 px-3.5 py-3 rounded-lg border text-left cursor-pointer ${
                      interfacePrefs.appFont === 'custom'
                        ? 'border-[var(--accent)] bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                        : 'border-[var(--vsc-border-strong)] bg-transparent hover:bg-[var(--vsc-hover)]/60 text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="flex flex-col items-start gap-1 w-full">
                      <span
                        style={{
                          fontFamily: interfacePrefs.appDisplayFont,
                          fontWeight: 900,
                        }}
                        className="text-[26px] leading-[1.02] tracking-[-0.03em] text-[var(--text-primary)]"
                      >
                        Kalemlique
                      </span>
                      <span
                        style={{ fontFamily: interfacePrefs.appBodyFont }}
                        className="text-[13px] text-[var(--text-secondary)] leading-snug"
                      >
                        Local first note taking
                      </span>
                    </div>
                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(
                        [
                          {
                            kind: 'header',
                            title: isEn ? 'Header' : 'Başlık',
                            value: interfacePrefs.appDisplayFont,
                            options: [
                              { value: "'Montserrat', sans-serif", label: 'Montserrat' },
                              { value: "'Teko', sans-serif", label: 'Teko' },
                              { value: "'Syncopate', sans-serif", label: 'Syncopate' },
                              { value: "'Racing Sans One', sans-serif", label: 'Racing Sans One' },
                              { value: "'Saira Extra Condensed', sans-serif", label: 'Saira Extra Condensed' },
                              { value: "'Tomorrow', sans-serif", label: 'Tomorrow' },
                              { value: "'Goldman', sans-serif", label: 'Goldman' },
                              { value: "'Big Shoulders Display', sans-serif", label: 'Big Shoulders Display' },
                              { value: "'Barlow Condensed', sans-serif", label: 'Barlow Condensed' },
                              { value: "'Antonio', sans-serif", label: 'Antonio' },
                              { value: "'Dela Gothic One', sans-serif", label: 'Dela Gothic One' },
                            ],
                            onSelect: (val: string) =>
                              onChangeInterfacePrefs({
                                appFont: 'custom',
                                appDisplayFont: val,
                              }),
                          },
                          {
                            kind: 'content',
                            title: isEn ? 'Content' : 'İçerik',
                            value: interfacePrefs.appBodyFont,
                            options: [
                              { value: "'Google Sans Flex', var(--font-ui)", label: 'Google Sans Flex' },
                              { value: "'Inter', sans-serif", label: 'Inter' },
                              { value: "'Libre Baskerville', Georgia, serif", label: 'Libre Baskerville' },
                              { value: "'Source Serif 4', Georgia, serif", label: 'Source Serif 4' },
                              { value: "'IBM Plex Mono', monospace", label: 'IBM Plex Mono' },
                            ],
                            onSelect: (val: string) =>
                              onChangeInterfacePrefs({
                                appFont: 'custom',
                                appBodyFont: val,
                              }),
                          },
                        ] as const
                      ).map((stepper) => {
                        const idx = Math.max(
                          0,
                          stepper.options.findIndex((o) => o.value === stepper.value)
                        );
                        const current = stepper.options[idx];
                        const step = (delta: number) => {
                          const next =
                            (idx + delta + stepper.options.length) %
                            stepper.options.length;
                          stepper.onSelect(stepper.options[next].value);
                        };
                        return (
                          <div key={stepper.kind} className="space-y-1">
                            <div className="text-[10.5px] font-mono-code uppercase tracking-wider text-[var(--text-muted)]">
                              {stepper.title}
                            </div>
                            <div className="flex items-center justify-between gap-1 h-8 px-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/70">
                              <button
                                type="button"
                                onClick={() => step(-1)}
                                aria-label={`Previous ${stepper.title}`}
                                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                              >
                                <ChevronLeft size={14} />
                              </button>
                              <span className="text-[12px] font-medium text-[var(--text-primary)] truncate px-1">
                                {current.label}
                              </span>
                              <button
                                type="button"
                                onClick={() => step(1)}
                                aria-label={`Next ${stepper.title}`}
                                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                              >
                                <ChevronRight size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <span className="text-[10.5px] font-mono-code uppercase tracking-wider text-[var(--text-muted)]">
                      {isEn ? 'Custom' : 'Özel'}
                    </span>
                  </div>
                </div>
              </div>
              )}

              {/* Workbench Panels */}
              {(isSettingMatch('wb.panel.titleBarSearch') ||
                isSettingMatch('wb.panel.statusBar') ||
                isSettingMatch('wb.panel.bottomPanel') ||
                isSettingMatch('wb.panel.sidebar') ||
                isSettingMatch('wb.panel.openEditors')) && (
              <div className="space-y-2">
                <h2 className="flex items-center gap-2.5">
                  <Monitor size={18} className="text-[var(--accent)] shrink-0" />
                  <span>{t('settings.panels.title')}</span>
                </h2>

                {isSettingMatch('wb.panel.titleBarSearch') && (
                <SettingToggleRow
                  title={t('settings.panels.titleBarSearchTitle')}
                  description={t('settings.panels.titleBarSearchDesc')}
                  control={
                    <ToggleSwitch
                      checked={interfacePrefs.titleBarSearch !== 'hidden'}
                      onChange={() =>
                        onChangeInterfacePrefs({
                          titleBarSearch:
                            interfacePrefs.titleBarSearch === 'hidden' ? 'full' : 'hidden',
                        })
                      }
                    />
                  }
                />
                )}

                {isSettingMatch('wb.panel.statusBar') && (
                <SettingToggleRow
                  title={t('settings.panels.statusBarTitle')}
                  description={t('settings.panels.statusBarDesc')}
                  control={
                    <ToggleSwitch checked={showStatusBar} onChange={onToggleStatusBar} />
                  }
                />
                )}

                {onToggleShowHiddenFolders &&
                  (!q ||
                    'show hidden folders gizli klasörleri göster .kalem _assets _'
                      .includes(q.toLowerCase())) && (
                <SettingToggleRow
                  title={isEn ? 'Show Hidden Folders (. & _)' : 'Gizli Klasörleri Göster (. ve _)'}
                  description={
                    isEn
                      ? 'Display system and underscore folders such as .kalem and _assets in the Explorer tree.'
                      : 'Explorer ağacında .kalem, _assets ve _ / . ile başlayan gizli klasörleri göster.'
                  }
                  control={
                    <ToggleSwitch
                      checked={showHiddenFolders}
                      onChange={onToggleShowHiddenFolders}
                    />
                  }
                />
                )}

                {BOTTOM_PANEL_ENABLED && isSettingMatch('wb.panel.bottomPanel') && (
                <SettingToggleRow
                  title={t('settings.panels.bottomPanelTitle')}
                  description={t('settings.panels.bottomPanelDesc')}
                  control={
                    <ToggleSwitch
                      checked={bottomPanelOpen}
                      onChange={() => onToggleBottomPanel?.()}
                    />
                  }
                />
                )}

                {isSettingMatch('wb.panel.sidebar') && (
                <SettingToggleRow
                  title={t('settings.panels.sidebarTitle')}
                  description={t('settings.panels.sidebarDesc')}
                  control={
                    <ToggleSwitch checked={sidebarOpen} onChange={onToggleSidebar} />
                  }
                />
                )}

                {isSettingMatch('wb.panel.openEditors') && (
                <SettingToggleRow
                  title={isEn ? 'Open Editors Menu' : 'Open Editors (Açık Sekmeler) Menüsü'}
                  description={
                    isEn
                      ? 'Show or hide the Open Editors list above the Explorer tree.'
                      : 'Sol Gezginde Vault ağacının üstündeki Open Editors (Açık Sekmeler) menüsünü açıp kapatın.'
                  }
                  control={
                    <ToggleSwitch
                      checked={interfacePrefs.showOpenEditors === 'show'}
                      onChange={() =>
                        onChangeInterfacePrefs({
                          showOpenEditors:
                            interfacePrefs.showOpenEditors === 'show' ? 'hide' : 'show',
                        })
                      }
                    />
                  }
                />
                )}
              </div>
              )}
            </div>
          )}

          {category === 'interface' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5">
                  <SlidersHorizontal size={18} className="text-[var(--accent)] shrink-0" />
                  <span>{isEn ? 'Interface Layout' : 'Arayüz Düzenleme'}</span>
                </h2>
                <button
                  type="button"
                  onClick={onResetInterfacePrefs}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                >
                  <RotateCcw size={11} />
                  <span>{isEn ? 'Reset to Defaults' : 'Varsayılanlara Sıfırla'}</span>
                </button>
              </div>

              {/* Section 1: Quick-Create Buttons (Page, Canvas, Base, Folder) */}
              {(isSettingMatch('if.newPageSlots') ||
                isSettingMatch('if.newCanvasSlots') ||
                isSettingMatch('if.newBaseSlots') ||
                isSettingMatch('if.newFolderSlots') ||
                isSettingMatch('if.cmdNAction') ||
                isSettingMatch('if.newPageDefaultAction') ||
                isSettingMatch('if.tabNewPosition')) && (
              <div className="space-y-1">
                <h3>
                  {isEn ? 'Quick-Create Buttons' : 'Hızlı Oluşturma Butonları'}
                </h3>

                {isSettingMatch('if.newPageSlots') && (
                <SettingToggleRow
                  title={isEn ? 'New Page Button Locations' : 'Yeni Sayfa Butonu Konumları'}
                  description={
                    isEn
                      ? 'Choose which workbench regions display a New Page button.'
                      : 'Yeni Sayfa butonunun arayüzde hangi alanlarda görüneceğini seçin.'
                  }
                  control={
                    <SettingsMultiDropdown
                      values={interfacePrefs.newPageSlots}
                      options={newPageSlotOptions}
                      emptyLabel={isEn ? 'Hidden everywhere' : 'Tümü gizli'}
                      defaultValues={DEFAULT_INTERFACE_PREFS.newPageSlots}
                      allValues={ALL_NEW_PAGE_SLOTS}
                      isEn={isEn}
                      onChange={(nextSlots) =>
                        onChangeInterfacePrefs({ newPageSlots: nextSlots })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.newCanvasSlots') && (
                <SettingToggleRow
                  title={isEn ? 'New Canvas Button Locations' : 'Yeni Canvas Butonu Konumları'}
                  description={
                    isEn
                      ? 'Choose which workbench regions display a New Canvas button.'
                      : 'Yeni Canvas butonunun arayüzde hangi alanlarda görüneceğini seçin.'
                  }
                  control={
                    <SettingsMultiDropdown
                      values={interfacePrefs.newCanvasSlots}
                      options={newPageSlotOptions}
                      emptyLabel={isEn ? 'Hidden everywhere' : 'Tümü gizli'}
                      defaultValues={DEFAULT_INTERFACE_PREFS.newCanvasSlots}
                      allValues={ALL_NEW_PAGE_SLOTS}
                      isEn={isEn}
                      onChange={(nextSlots) =>
                        onChangeInterfacePrefs({ newCanvasSlots: nextSlots })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.newBaseSlots') && (
                <SettingToggleRow
                  title={isEn ? 'New Base Button Locations' : 'Yeni Base Butonu Konumları'}
                  description={
                    isEn
                      ? 'Choose which workbench regions display a New Base button.'
                      : 'Yeni Base (Veritabanı) butonunun arayüzde hangi alanlarda görüneceğini seçin.'
                  }
                  control={
                    <SettingsMultiDropdown
                      values={interfacePrefs.newBaseSlots}
                      options={newPageSlotOptions}
                      emptyLabel={isEn ? 'Hidden everywhere' : 'Tümü gizli'}
                      defaultValues={DEFAULT_INTERFACE_PREFS.newBaseSlots}
                      allValues={ALL_NEW_PAGE_SLOTS}
                      isEn={isEn}
                      onChange={(nextSlots) =>
                        onChangeInterfacePrefs({ newBaseSlots: nextSlots })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.newFolderSlots') && (
                <SettingToggleRow
                  title={isEn ? 'New Folder Button Locations' : 'Yeni Klasör Butonu Konumları'}
                  description={
                    isEn
                      ? 'Choose which workbench regions display a New Folder button.'
                      : 'Yeni Klasör butonunun arayüzde hangi alanlarda görüneceğini seçin.'
                  }
                  control={
                    <SettingsMultiDropdown
                      values={interfacePrefs.newFolderSlots}
                      options={newPageSlotOptions}
                      emptyLabel={isEn ? 'Hidden everywhere' : 'Tümü gizli'}
                      defaultValues={DEFAULT_INTERFACE_PREFS.newFolderSlots}
                      allValues={ALL_NEW_PAGE_SLOTS}
                      isEn={isEn}
                      onChange={(nextSlots) =>
                        onChangeInterfacePrefs({ newFolderSlots: nextSlots })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.cmdNAction') && (
                <SettingToggleRow
                  title={isEn ? '⌘N Shortcut Behavior' : '⌘N Kısayol Davranışı'}
                  description={
                    isEn
                      ? 'Choose what opens when you press ⌘N (or Ctrl+N). On the Start Screen, pressing ⌘N again creates a new note.'
                      : '⌘N (veya Ctrl+N) tuşuna basıldığında ne açılacağını seçin. Başlangıç ekranındayken ⌘N tekrar basıldığında yeni not oluşturur.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.cmdNAction}
                      options={[
                        {
                          value: 'home',
                          label: isEn
                            ? 'New Tab (Start Screen)'
                            : 'Yeni Sekme (Başlangıç Ekranı)',
                        },
                        {
                          value: 'note',
                          label: isEn
                            ? 'New Note Directly (.md)'
                            : 'Doğrudan Yeni Not (.md)',
                        },
                        {
                          value: 'canvas',
                          label: isEn
                            ? 'New Canvas Directly (.canvas)'
                            : 'Doğrudan Yeni Canvas (.canvas)',
                        },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ cmdNAction: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.newPageDefaultAction') && (
                <SettingToggleRow
                  title={isEn ? 'New Page Default Action' : 'Yeni Sayfa Butonu Varsayılan Eylemi'}
                  description={
                    isEn
                      ? 'Choose what happens when you click any New Page button.'
                      : 'Herhangi bir Yeni Sayfa butonuna tıklandığında ne oluşturulacağını seçin.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.newPageAction}
                      options={[
                        {
                          value: 'note',
                          label: isEn ? 'New Note (.md)' : 'Yeni Not (.md)',
                        },
                        {
                          value: 'home',
                          label: isEn
                            ? 'New Tab (Start Screen)'
                            : 'Yeni Sekme (Başlangıç Ekranı)',
                        },
                        {
                          value: 'canvas',
                          label: isEn ? 'New Canvas (.canvas)' : 'Yeni Canvas (.canvas)',
                        },
                        {
                          value: 'picker',
                          label: isEn
                            ? 'Open Type Menu (Note / Canvas / Base)'
                            : 'Tür Seçim Menüsü Aç (Not / Canvas / Base)',
                        },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ newPageAction: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.tabNewPosition') && (
                <SettingToggleRow
                  title={isEn ? 'Tab Bar (+) Button Position' : 'Sekme Çubuğu (+) Buton Konumu'}
                  description={
                    isEn
                      ? 'Place the tab bar New Page button right after tabs, in right actions, or both.'
                      : 'Sekme çubuğundaki yeni sayfa butonunu sekmelerin hemen yanına veya sağ aksiyonlara yerleştirin.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.tabBarNewStyle}
                      options={[
                        {
                          value: 'rightActions',
                          label: isEn ? 'Right Actions Bar' : 'Sağ Aksiyon Çubuğunda',
                        },
                        {
                          value: 'afterTabs',
                          label: isEn ? 'Right After Tabs (+)' : 'Sekmelerin Hemen Yanında (+)',
                        },
                        {
                          value: 'both',
                          label: isEn ? 'Both Positions' : 'Her İkisinde',
                        },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ tabBarNewStyle: val })
                      }
                    />
                  }
                />
                )}
              </div>
              )}

              {/* Section 2: Bars, Navigation & Density */}
              {(isSettingMatch('if.titleBarSearch') ||
                isSettingMatch('if.tabBarActions') ||
                isSettingMatch('if.breadcrumbs') ||
                isSettingMatch('if.openEditors') ||
                isSettingMatch('if.activityBar') ||
                isSettingMatch('if.density')) && (
              <div className="space-y-1 pt-2">
                <h3>
                  {isEn ? 'Bars, Navigation & Density' : 'Çubuklar, Gezinme ve Yoğunluk'}
                </h3>

                {isSettingMatch('if.titleBarSearch') && (
                <SettingToggleRow
                  title={
                    isEn
                      ? 'Title Bar Search (Search or Run Command)'
                      : 'Üst Başlık Çubuğu Arama Alanı (Ara veya Komut Çalıştır)'
                  }
                  description={
                    isEn
                      ? 'Hidden by default for a clean title bar. Enable Full or Compact style if desired.'
                      : 'Sade bir üst çubuk için varsayılan olarak gizlidir. İsterseniz Tam veya Kompakt görünümü açabilirsiniz.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.titleBarSearch}
                      options={[
                        {
                          value: 'hidden',
                          label: isEn ? 'Hidden (Default)' : 'Gizli (Varsayılan)',
                        },
                        {
                          value: 'full',
                          label: isEn ? 'Full Search Bar' : 'Tam Arama Çubuğu',
                        },
                        {
                          value: 'compact',
                          label: isEn ? 'Compact (Vault Name)' : 'Kompakt (Sadece Vault Adı)',
                        },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ titleBarSearch: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.tabBarActions') && (
                <SettingToggleRow
                  title={isEn ? 'Tab Bar Action Controls' : 'Sekme Çubuğu Aksiyonları'}
                  description={
                    isEn
                      ? 'Choose which action buttons appear on the right side of each tab bar.'
                      : 'Sekme çubuğunun sağındaki araç düğmelerini (Markdown, Kalem, Split) belirleyin.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.tabBarActions}
                      options={[
                        {
                          value: 'all',
                          label: isEn ? 'All (Pen, Markdown, Split)' : 'Tümü (Kalem, Markdown, Split)',
                        },
                        {
                          value: 'essential',
                          label: isEn ? 'Essential Only (Split & New)' : 'Sadece Temel (Split & Yeni)',
                        },
                        {
                          value: 'minimal',
                          label: isEn ? 'Minimal (Hide Extra Actions)' : 'Minimalist (Ekstra Gizle)',
                        },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ tabBarActions: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.breadcrumbs') && (
                <SettingToggleRow
                  title={
                    isEn ? 'Footer Breadcrumbs Path' : 'Alt Çubuk Yol Göstergesi (Breadcrumbs)'
                  }
                  description={
                    isEn
                      ? 'Display folder and document path inside the bottom Status Bar (visible when Status Bar is enabled).'
                      : 'Alt durum çubuğunda (Status Bar) klasör ve sayfa yolunu gösterin veya gizleyin (Status Bar açıkken görünür).'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.breadcrumbs}
                      options={[
                        { value: 'show', label: isEn ? 'Show' : 'Göster' },
                        { value: 'hide', label: isEn ? 'Hide' : 'Gizle' },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ breadcrumbs: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.openEditors') && (
                <SettingToggleRow
                  title={isEn ? 'Explorer "Open Editors" Menu' : 'Gezgin "Open Editors" (Açık Sekmeler) Menüsü'}
                  description={
                    isEn
                      ? 'Show or hide the Open Editors accordion above the Vault tree.'
                      : 'Sol Gezginde Vault ağacının üstündeki Open Editors (Açık Sekmeler) menüsünü açıp kapatın.'
                  }
                  control={
                    <ToggleSwitch
                      checked={interfacePrefs.showOpenEditors === 'show'}
                      onChange={() =>
                        onChangeInterfacePrefs({
                          showOpenEditors:
                            interfacePrefs.showOpenEditors === 'show' ? 'hide' : 'show',
                        })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.activityBar') && (
                <SettingToggleRow
                  title={isEn ? 'Left Activity Bar' : 'Sol Aktivite Çubuğu'}
                  description={
                    isEn
                      ? 'Keep the far-left icon rail visible or hide it for focus mode.'
                      : 'En soldaki ikon çubuğunu görünür tutun veya odak modu için gizleyin.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.activityBar}
                      options={[
                        { value: 'left', label: isEn ? 'Visible (Left Edge)' : 'Görünür (Sol Kenar)' },
                        { value: 'hidden', label: isEn ? 'Hidden (Focus Mode)' : 'Gizli (Odak Modu)' },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ activityBar: val })
                      }
                    />
                  }
                />

                )}

                {isSettingMatch('if.density') && (
                <SettingToggleRow
                  title={isEn ? 'Interface Density' : 'Arayüz Yoğunluğu'}
                  description={
                    isEn
                      ? 'Adjust vertical spacing of tabs and file tree rows.'
                      : 'Sekme çubuğu ve dosya ağacı satırlarının dikey sıkılığını ayarlayın.'
                  }
                  control={
                    <SettingsDropdown
                      value={interfacePrefs.density}
                      options={[
                        { value: 'comfortable', label: isEn ? 'Comfortable' : 'Rahat (Varsayılan)' },
                        { value: 'compact', label: isEn ? 'Compact' : 'Kompakt' },
                      ]}
                      onChange={(val) =>
                        onChangeInterfacePrefs({ density: val })
                      }
                    />
                  }
                />
                )}
              </div>
              )}
            </div>
          )}

          {category === 'templates' && (
            <TemplateSettingsSection
              settings={templateSettings}
              locale={locale}
              onChange={onChangeTemplateSettings}
              onResetAll={onResetTemplateSettings}
              onCreateNoteFromTemplate={onCreateNoteFromTemplate}
            />
          )}

          {category === 'integrations' && (
            <ConnectionsSettingsSection locale={locale} />
          )}

          {category === 'profile' && vaultIdentity && (
            <ProfileSettingsSection
              locale={locale}
              userProfile={userProfile}
              deviceIdentity={deviceIdentity}
              vaultName={vaultName}
              vaultKind={vaultKind}
              vaultIdentity={vaultIdentity}
              userDataPath={userDataPath}
              onOpenUserDataFolder={onOpenUserDataFolder}
              resolveAssetUrl={resolveAssetUrl}
              onSaveUserProfile={(p) => onSaveUserProfile?.(p)}
              onPickUserAvatar={onPickUserAvatar}
              onExportRecoveryKey={onExportRecoveryKey}
              onImportRecoveryKey={onImportRecoveryKey}
              onSetDefaultHomeserver={onSetDefaultHomeserver}
            />
          )}

          {category === 'vaults' && (
            <div className="space-y-6">
              <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="flex items-center gap-2.5">
                  <HardDrive size={18} className="text-[var(--accent)] shrink-0" />
                  <span>{t('settings.vaults.title')}</span>
                </h2>
                <div className="flex items-center gap-2">
                  {onJoinTeamspaceById && (
                    <button
                      type="button"
                      onClick={() => setJoinSpaceModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-soft)]/55 hover:bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium cursor-pointer transition"
                    >
                      <Link2 size={12} />
                      <span>
                        {isEn ? 'Join Teamspace (ID)' : 'Teamspace ID ile Katıl'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSwitchVault}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                  >
                    <Plus size={12} />
                    <span>{t('vaultSwitcher.addProfile')}</span>
                  </button>
                </div>
              </div>
              {onJoinTeamspaceById && (
                <JoinTeamspaceModal
                  open={joinSpaceModalOpen}
                  locale={locale}
                  onClose={() => setJoinSpaceModalOpen(false)}
                  onJoinTeamspaceById={onJoinTeamspaceById}
                />
              )}

              {vaultProfiles.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {t('settings.vaults.noRecent')}
                </p>
              ) : (
                <div className="space-y-2">
                  {vaultProfiles.map((prof) => {
                    const isCurrent = prof.path === vaultPath;
                    const isEditing = editingProfilePath === prof.path;

                    const commitEdit = () => {
                      const nextName = editingProfileName.trim() || prof.name;
                      const nextPath = editingProfileNewPath.trim() || prof.path;
                      const currentKind: VaultKind = prof.kind === 'team' ? 'team' : 'personal';
                      if (editingProfileKind !== currentKind) {
                        setPendingKindChange({
                          path: prof.path,
                          vaultName: nextName,
                          targetKind: editingProfileKind,
                          nextName,
                          nextPath,
                          closeEditAfter: true,
                        });
                        return;
                      }
                      onUpdateVaultProfile?.({
                        path: prof.path,
                        name: nextName,
                        newPath: nextPath,
                        kind: editingProfileKind,
                      });
                      setEditingProfilePath(null);
                    };

                    return (
                      <div
                        key={prof.id}
                        className={`py-2.5 ${
                          isCurrent
                            ? 'pl-3 border-l-2 border-[var(--accent)]'
                            : ''
                        }`}
                      >
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                                {t('settings.vaults.nameLabel')}
                              </label>
                              <input
                                autoFocus
                                type="text"
                                value={editingProfileName}
                                placeholder={t('vaultSwitcher.renamePlaceholder')}
                                onChange={(e) => setEditingProfileName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEdit();
                                  if (e.key === 'Escape') setEditingProfilePath(null);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                                {t('settings.vaults.pathLabel')}
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editingProfileNewPath}
                                  onChange={(e) => setEditingProfileNewPath(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitEdit();
                                    if (e.key === 'Escape') setEditingProfilePath(null);
                                  }}
                                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-xs text-[var(--text-primary)] outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const picked = await onPickFolderPath?.();
                                    if (picked) setEditingProfileNewPath(picked);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-primary)] shrink-0 cursor-pointer transition"
                                >
                                  <FolderOpen size={12} />
                                  <span>{t('settings.vaults.chooseFolder')}</span>
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                                {isEn ? 'Workspace Type' : 'Vault Türü'}
                              </label>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingProfileKind('personal')}
                                  className={`flex items-start gap-2 px-2.5 py-2 rounded-md border text-left transition cursor-pointer ${
                                    editingProfileKind === 'personal'
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                      : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <HardDrive
                                    size={13}
                                    className={`mt-0.5 shrink-0 ${
                                      editingProfileKind === 'personal'
                                        ? 'text-[var(--accent)]'
                                        : 'text-[var(--text-muted)]'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[11.5px] font-semibold leading-tight">
                                      {t('common.personal')}
                                    </div>
                                    <div className="text-[10px] text-[var(--text-muted)] leading-snug mt-0.5">
                                      {isEn
                                        ? '100% local, single-user disk vault'
                                        : '%100 yerel, tek kullanıcılı kasa'}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingProfileKind('team')}
                                  className={`flex items-start gap-2 px-2.5 py-2 rounded-md border text-left transition cursor-pointer ${
                                    editingProfileKind === 'team'
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                      : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  <Users
                                    size={13}
                                    className={`mt-0.5 shrink-0 ${
                                      editingProfileKind === 'team'
                                        ? 'text-[var(--accent)]'
                                        : 'text-[var(--text-muted)]'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[11.5px] font-semibold leading-tight">
                                      {t('common.team')}
                                    </div>
                                    <div className="text-[10px] text-[var(--text-muted)] leading-snug mt-0.5">
                                      {isEn
                                        ? 'Members, roles & real-time sync'
                                        : 'Üyeler, roller ve canlı senkron'}
                                    </div>
                                  </div>
                                </button>
                              </div>
                            </div>

                            {isCurrent && onToggleFavoriteNote && (() => {
                              const favSet = new Set(favoriteNoteIds);
                              const favList = favoriteNoteIds
                                .map((id) => notes.find((n) => n.id === id))
                                .filter((n): n is NoteSummary => Boolean(n));
                              const otherNotes = notes.filter((n) => !favSet.has(n.id));
                              return (
                                <div className="space-y-1.5">
                                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                                    <Star size={11} fill="currentColor" className="text-[var(--accent)]" />
                                    <span>
                                      {isEn ? 'Favorites' : 'Favoriler (Favorites)'}
                                    </span>
                                  </label>
                                  {favList.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {favList.map((n) => (
                                        <span
                                          key={n.id}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)]"
                                        >
                                          <Star size={10} fill="currentColor" className="text-[var(--accent)] shrink-0" />
                                          <span className="truncate max-w-[180px]">
                                            {n.name}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => onToggleFavoriteNote(n.id)}
                                            className="p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                            title={isEn ? 'Remove from favorites' : 'Favorilerden çıkar'}
                                          >
                                            <X size={10} />
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <AppSelect
                                    value=""
                                    onChange={(val) => {
                                      if (val) onToggleFavoriteNote(val);
                                    }}
                                    searchable
                                    placeholder={
                                      isEn
                                        ? '+ Add page to favorites...'
                                        : '+ Favorilere sayfa ekle...'
                                    }
                                    searchPlaceholder={
                                      isEn ? 'Search pages...' : 'Sayfa ara...'
                                    }
                                    emptyText={
                                      isEn ? 'No matching pages' : 'Eşleşen sayfa yok'
                                    }
                                    className="w-full"
                                    options={otherNotes.map((n) => ({
                                      value: n.id,
                                      label: n.name,
                                      description: n.folder || undefined,
                                    }))}
                                  />
                                </div>
                              );
                            })()}

                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingProfilePath(null)}
                                className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                onClick={commitEdit}
                                className="px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
                              >
                                {t('settings.vaults.save')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {prof.kind === 'team' ? (
                                <Users
                                  size={15}
                                  className={
                                    isCurrent
                                      ? 'text-[var(--accent)] shrink-0'
                                      : 'text-[var(--text-secondary)] shrink-0'
                                  }
                                />
                              ) : (
                                <HardDrive
                                  size={15}
                                  className={
                                    isCurrent
                                      ? 'text-[var(--accent)] shrink-0'
                                      : 'text-[var(--text-secondary)] shrink-0'
                                  }
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                    {prof.name}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                                      prof.kind === 'team'
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {prof.kind === 'team' ? t('common.team') : t('common.personal')}
                                  </span>
                                  {isCurrent && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--accent)] text-[var(--accent-fg)] font-medium shrink-0">
                                      {t('common.active')}
                                    </span>
                                  )}
                                  {(() => {
                                    const favs = prof.favoriteNoteIds?.length
                                      ? prof.favoriteNoteIds
                                      : prof.pinnedNoteIds?.length
                                        ? prof.pinnedNoteIds
                                        : prof.homeNoteId
                                          ? [prof.homeNoteId]
                                          : [];
                                    if (favs.length === 0) return null;
                                    const label =
                                      favs.length === 1
                                        ? favs[0].split('/').pop()?.replace(/\.md$/i, '')
                                        : isEn
                                          ? `${favs.length} favorites`
                                          : `${favs.length} favori`;
                                    return (
                                      <span
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--vsc-subtle)] text-[var(--text-secondary)] shrink-0 max-w-[140px] truncate"
                                        title={favs.join(', ')}
                                      >
                                        <Star size={9.5} fill="currentColor" className="text-[var(--accent)] shrink-0" />
                                        <span className="truncate">{label}</span>
                                      </span>
                                    );
                                  })()}
                                </div>
                                <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate mt-0.5">
                                  {prof.path}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                              {isCurrent && prof.kind === 'team' && onOpenMembers && (
                                <button
                                  type="button"
                                  onClick={() => onOpenMembers()}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--accent)]/45 bg-[var(--accent-soft)]/60 hover:bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent)] cursor-pointer transition"
                                >
                                  <Users size={11} />
                                  <span>
                                    {isEn
                                      ? `Members (${members.filter((m) => m.status !== 'archived').length})`
                                      : `Üyeler (${members.filter((m) => m.status !== 'archived').length})`}
                                  </span>
                                </button>
                              )}
                              {!isCurrent && (
                                <button
                                  type="button"
                                  onClick={() => onOpenVaultProfile(prof.path)}
                                  className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                                >
                                  {t('common.open')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProfilePath(prof.path);
                                  setEditingProfileName(prof.name);
                                  setEditingProfileNewPath(prof.path);
                                  setEditingProfileKind(prof.kind || 'personal');
                                }}
                                title={t('vaultSwitcher.edit')}
                                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                              >
                                <Pencil size={12} />
                              </button>
                              {!isCurrent && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingRemoveProfile(prof);
                                    setRemoveDeleteFromDisk(false);
                                  }}
                                  title={t('common.delete')}
                                  className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              </div>

              {/* Pending Teamspace Invites */}
              <div className="pt-5 border-t border-[var(--vsc-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail size={15} className="text-[var(--accent)] shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {isEn ? 'Pending Invites' : 'Bekleyen Davetler'}
                    </span>
                    {pendingInvites.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-semibold">
                        {pendingInvites.length}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={loadingPendingInvites}
                    onClick={() => void loadPendingInvites()}
                    title={isEn ? 'Refresh invites' : 'Davetleri yenile'}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition disabled:opacity-60"
                  >
                    <RefreshCw
                      size={11}
                      className={loadingPendingInvites ? 'animate-spin' : ''}
                    />
                    <span>{isEn ? 'Refresh' : 'Yenile'}</span>
                  </button>
                </div>

                {pendingInviteError && (
                  <div className="text-xs text-[var(--crimson)]">
                    {pendingInviteError}
                  </div>
                )}

                {pendingInvites.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {loadingPendingInvites
                      ? isEn
                        ? 'Checking for invites...'
                        : 'Davetler kontrol ediliyor...'
                      : isEn
                        ? 'No pending Teamspace invites.'
                        : 'Bekleyen Teamspace daveti yok.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pendingInvites.map((inv) => {
                      const roleMeta = getPermissionMeta(inv.myPermission);
                      const isActing = actingInviteSpaceId === inv.spaceId;
                      return (
                        <div
                          key={inv.spaceId}
                          className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {inv.name}
                              </span>
                              <span
                                style={{
                                  backgroundColor: roleMeta.badgeBg,
                                  color: roleMeta.badgeFg,
                                }}
                                className="px-1.5 py-0.2 rounded-full text-[10px] font-medium"
                              >
                                {isEn ? roleMeta.labelEn : roleMeta.labelTr}
                              </span>
                            </div>
                            <div className="font-mono-code text-[10.5px] text-[var(--text-muted)] truncate">
                              {formatShortTeamspaceId(inv.spaceId)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isActing}
                              onClick={async () => {
                                const client = getVaultClient();
                                if (!client.declineTeamspaceInvite) return;
                                setActingInviteSpaceId(inv.spaceId);
                                setPendingInviteError(null);
                                try {
                                  const res = await client.declineTeamspaceInvite(
                                    inv.spaceId
                                  );
                                  if (res.ok) {
                                    setPendingInvites((prev) =>
                                      prev.filter((x) => x.spaceId !== inv.spaceId)
                                    );
                                  } else {
                                    setPendingInviteError(
                                      res.error ||
                                        (isEn
                                          ? 'Could not decline invite.'
                                          : 'Davet reddedilemedi.')
                                    );
                                  }
                                } finally {
                                  setActingInviteSpaceId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition disabled:opacity-55"
                            >
                              {isEn ? 'Decline' : 'Reddet'}
                            </button>
                            {onJoinTeamspaceById && (
                              <button
                                type="button"
                                disabled={isActing}
                                onClick={async () => {
                                  setActingInviteSpaceId(inv.spaceId);
                                  setPendingInviteError(null);
                                  try {
                                    const res = await onJoinTeamspaceById(inv.spaceId);
                                    if (res.ok) {
                                      setPendingInvites((prev) =>
                                        prev.filter((x) => x.spaceId !== inv.spaceId)
                                      );
                                    } else {
                                      setPendingInviteError(
                                        res.error ||
                                          (isEn
                                            ? 'Could not accept invite.'
                                            : 'Davet kabul edilemedi.')
                                      );
                                    }
                                  } finally {
                                    setActingInviteSpaceId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition disabled:opacity-55"
                              >
                                {isActing ? (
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
                )}
              </div>

              {vaultKind === 'team' && (
                <div className="pt-6 border-t border-[var(--vsc-border)]">
                  <TeamSettingsSection
                    key={vaultPath}
                    locale={locale}
                    vaultName={vaultName}
                    vaultKind={vaultKind}
                    teamConfig={
                      teamConfig || {
                        version: 1,
                        enabled: true,
                        teamName: '',
                        autoAuthorMetadata: true,
                        updatedAt: 0,
                      }
                    }
                    members={members}
                    currentUserHandle={currentUserHandle}
                    rolePreview={rolePreview}
                    onChangeRolePreview={onChangeRolePreview}
                    onSelectCurrentUser={(h) => onSelectCurrentUser?.(h)}
                    onSaveTeamConfig={(patch) => onSaveTeamConfig?.(patch)}
                    onPublishTeamspace={onPublishTeamspace}
                    onSyncTeamspaceNow={onSyncTeamspaceNow}
                    onLeaveTeamspace={onLeaveTeamspace}
                    onDeleteTeamspace={onDeleteTeamspace}
                    onOpenMembers={onOpenMembers}
                    onOpenInviteMembers={onOpenInviteMembers}
                  />
                </div>
              )}
            </div>
          )}

          {category === 'shortcuts' && (
            <div className="space-y-3">
              <h2 className="flex items-center gap-2.5">
                <Keyboard size={18} className="text-[var(--accent)] shrink-0" />
                <span>{t('settings.shortcuts.title')}</span>
              </h2>
              {filteredShortcuts.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-[var(--vsc-border)] text-xs text-[var(--text-muted)] text-center">
                  {isEn
                    ? 'No shortcuts match your search.'
                    : 'Aramanızla eşleşen kısayol bulunamadı.'}
                </div>
              ) : (
              <div className="space-y-1">
                {filteredShortcuts.map((s) => (
                  <div
                    key={s.keys}
                    className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]"
                  >
                    <div className="min-w-0">
                      <span className="text-[var(--text-primary)] font-medium">
                        {s.label}
                      </span>
                      <span className="ml-2 text-[11px] text-[var(--text-muted)]">
                        · {s.scope}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {'configurableCmdN' in s && s.configurableCmdN && (
                        <SettingsDropdown
                          value={interfacePrefs.cmdNAction}
                          options={[
                            {
                              value: 'home',
                              label: isEn
                                ? 'New Tab (Start Screen)'
                                : 'Yeni Sekme (Başlangıç)',
                            },
                            {
                              value: 'note',
                              label: isEn ? 'New Note (.md)' : 'Yeni Not (.md)',
                            },
                            {
                              value: 'canvas',
                              label: isEn ? 'New Canvas' : 'Yeni Canvas',
                            },
                          ]}
                          onChange={(val) =>
                            onChangeInterfacePrefs({ cmdNAction: val })
                          }
                        />
                      )}
                      <kbd className="px-2 py-0.5 rounded bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)] font-mono-code text-[11px] text-[var(--text-secondary)]">
                        {s.keys}
                      </kbd>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </div>
          )}

          {category === 'updates' && (
            <UpdateSettingsSection
              locale={locale}
              buildInfo={buildInfo}
              updateChannel={updateChannel}
              updateCheck={updateCheck}
              checkingUpdates={checkingUpdates}
              applyingUpdate={applyingUpdate}
              updateProgress={updateProgress}
              updateLogs={updateLogs}
              lastApplyResult={lastApplyResult}
              autoCheckUpdates={autoCheckUpdates}
              onChangeUpdateChannel={(ch) => onChangeUpdateChannel?.(ch)}
              onToggleAutoCheckUpdates={() => onToggleAutoCheckUpdates?.()}
              onCheckForUpdates={(ch) => onCheckForUpdates?.(ch)}
              onApplyUpdate={(opts) => onApplyUpdate?.(opts)}
              onRelaunchApp={() => onRelaunchApp?.()}
              onOpenExternalUrl={(url) => onOpenExternalUrl?.(url)}
            />
          )}
            </>
          )}
          </div>
        </div>
      </div>

      <VaultKindConfirmModal
        open={pendingKindChange !== null}
        locale={locale}
        vaultName={pendingKindChange?.vaultName || vaultName}
        targetKind={pendingKindChange?.targetKind || 'team'}
        onCancel={() => setPendingKindChange(null)}
        onConfirm={() => {
          if (!pendingKindChange) return;
          const change = pendingKindChange;
          setPendingKindChange(null);
          onUpdateVaultProfile?.({
            path: change.path,
            ...(change.nextName ? { name: change.nextName } : {}),
            ...(change.nextPath ? { newPath: change.nextPath } : {}),
            kind: change.targetKind,
          });
          if (change.closeEditAfter) {
            setEditingProfilePath(null);
          }
        }}
      />

      {pendingRemoveProfile &&
        createPortal(
          <div
            className="fixed inset-0 z-[180] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            onClick={() => {
              setPendingRemoveProfile(null);
              setRemoveDeleteFromDisk(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              style={{ boxShadow: 'var(--shadow-lg)' }}
              className="w-full max-w-md rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-5 space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Trash2 size={15} className="text-[var(--crimson)] shrink-0" />
                  <span>
                    {isEn
                      ? `Remove "${pendingRemoveProfile.name}"`
                      : `"${pendingRemoveProfile.name}" Kasasını Kaldır`}
                  </span>
                </h3>
                <p className="text-[11px] font-mono-code text-[var(--text-muted)] break-all">
                  {pendingRemoveProfile.path}
                </p>
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {pendingRemoveProfile.kind === 'team'
                  ? isEn
                    ? 'Removing this Vault hides it from Saved Vaults on this device. Server data and teammates are NOT affected. To permanently wipe a Teamspace from the server, open it and use "Delete Teamspace" in Team settings.'
                    : 'Bu işlem kasayı yalnızca bu cihazdaki Kayıtlı Vault listesinden çıkarır. Sunucu ve ekip arkadaşları etkilenmez. Bir Teamspace’i sunucudan kalıcı silmek için o kasayı açıp Ekip ayarlarındaki "Teamspace’i Sil" seçeneğini kullanın.'
                  : isEn
                    ? 'By default, this only removes the Vault from Kalemlique’s Saved Vaults list — your folder and Markdown files stay untouched on disk.'
                    : 'Varsayılan olarak kasa yalnızca Kalemlique’deki Kayıtlı Vault listesinden kaldırılır — klasörünüz ve Markdown dosyalarınız diskte güvende kalır.'}
              </p>

              <AppCheckbox
                checked={removeDeleteFromDisk}
                onChange={setRemoveDeleteFromDisk}
                tone="danger"
                boxClassName="mt-0.5"
                className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/60 p-3 text-xs text-[var(--text-primary)] hover:border-[var(--crimson)]/50 transition"
              >
                <span className="space-y-0.5 block">
                  <span className="block font-medium text-[var(--crimson)]">
                    {isEn
                      ? 'Also move local folder to OS Trash'
                      : 'Yerel klasörü diskten de sil (Çöp Kutusuna taşı)'}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Moves the folder to Trash/Recycle Bin so it can still be recovered if needed.'
                      : 'Klasör kalıcı yok edilmez, sistem Çöp Kutusuna taşınır.'}
                  </span>
                </span>
              </AppCheckbox>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPendingRemoveProfile(null);
                    setRemoveDeleteFromDisk(false);
                  }}
                  className="px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-secondary)] cursor-pointer transition"
                >
                  {isEn ? 'Cancel' : 'İptal'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingRemoveProfile.path;
                    const deleteFromDisk = removeDeleteFromDisk;
                    setPendingRemoveProfile(null);
                    setRemoveDeleteFromDisk(false);
                    onRemoveVaultProfile?.(target, { deleteFromDisk });
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition ${
                    removeDeleteFromDisk
                      ? 'bg-[var(--crimson)] text-white hover:opacity-90'
                      : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                  }`}
                >
                  <Trash2 size={12} />
                  <span>
                    {removeDeleteFromDisk
                      ? isEn
                        ? 'Remove & Move to Trash'
                        : 'Kaldır ve Çöp Kutusuna Taşı'
                      : isEn
                        ? 'Remove from List'
                        : 'Listeden Kaldır'}
                  </span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

const SettingToggleRow: React.FC<{
  title: string;
  description: string;
  control: React.ReactNode;
}> = ({ title, description, control }) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div>
      <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">{title}</div>
      <div className="text-[13px] text-[var(--text-secondary)] mt-0.5 leading-snug">{description}</div>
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

function SettingsDropdown<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(
    null
  );

  const close = useCallback(() => setOpen(false), []);
  useDismissable(open, close, menuRef);

  useEffect(() => {
    if (!open || !btnRef.current) {
      setCoords(null);
      return;
    }
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const width = Math.max(210, rect.width);
      const estHeight = Math.min(260, options.length * 34 + 16);
      const left = Math.min(
        Math.max(10, rect.right - width),
        window.innerWidth - width - 10
      );
      const fitsBelow = rect.bottom + 6 + estHeight <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(10, rect.top - estHeight - 6);
      setCoords({ top, left, width });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, options.length]);

  const activeLabel = options.find((o) => o.value === value)?.label || value;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center justify-between gap-2 min-w-[210px] max-w-[250px] px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] transition cursor-pointer outline-none"
      >
        <span className="truncate">{activeLabel}</span>
        <ChevronDown
          size={13}
          className={`text-[var(--text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[165] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-[12px] select-none kalem-font-sans space-y-0.5"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <Check size={12} className="text-[var(--accent)] shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

function SettingsMultiDropdown<T extends string>({
  values,
  options,
  emptyLabel,
  defaultValues,
  allValues,
  isEn,
  onChange,
}: {
  values: T[];
  options: { value: T; label: string; desc?: string }[];
  emptyLabel: string;
  defaultValues: T[];
  allValues: T[];
  isEn: boolean;
  onChange: (next: T[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(
    null
  );

  const close = useCallback(() => setOpen(false), []);
  useDismissable(open, close, menuRef);

  useEffect(() => {
    if (!open || !btnRef.current) {
      setCoords(null);
      return;
    }
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const width = 276;
      const estHeight = 290;
      const left = Math.min(
        Math.max(10, rect.right - width),
        window.innerWidth - width - 10
      );
      const fitsBelow = rect.bottom + 6 + estHeight <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(10, rect.top - estHeight - 6);
      setCoords({ top, left, width });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  const summary = useMemo(() => {
    if (values.length === 0) return emptyLabel;
    if (values.length === options.length) {
      return isEn ? `All locations (${values.length})` : `Tüm alanlar (${values.length})`;
    }
    const labels = options
      .filter((o) => values.includes(o.value))
      .map((o) => o.label);
    if (labels.length <= 2) return labels.join(', ');
    return `${labels[0]}, ${labels[1]} +${labels.length - 2}`;
  }, [values, options, emptyLabel, isEn]);

  const toggleVal = (val: T) => {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center justify-between gap-2 min-w-[210px] max-w-[260px] px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] transition cursor-pointer outline-none"
      >
        <span className="truncate">{summary}</span>
        <ChevronDown
          size={13}
          className={`text-[var(--text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-multiselectable="true"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[165] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 text-[12px] select-none kalem-font-sans space-y-1"
          >
            <div className="space-y-0.5">
              {options.map((opt) => {
                const checked = values.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    onClick={() => toggleVal(opt.value)}
                    className={`w-full flex items-start gap-2.5 px-2 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                      checked
                        ? 'bg-[var(--accent-soft)]/70 text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border-[var(--vsc-border-strong)] bg-transparent'
                      }`}
                    >
                      {checked && <Check size={10} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium leading-tight">{opt.label}</span>
                      {opt.desc && (
                        <span className="block text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5">
                          {opt.desc}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1 border-t border-[var(--vsc-border)] flex items-center justify-between gap-1 px-1">
              <button
                type="button"
                onClick={() => onChange(allValues)}
                className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer outline-none"
              >
                {isEn ? 'Select all' : 'Tümü'}
              </button>
              <button
                type="button"
                onClick={() => onChange(defaultValues)}
                className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer outline-none"
              >
                {isEn ? 'Default' : 'Varsayılan'}
              </button>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
              >
                {isEn ? 'Hide all' : 'Gizle'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
