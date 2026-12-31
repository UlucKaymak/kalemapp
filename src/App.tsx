import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPrivateVaultPath } from '@shared/teamspace';
import type {
  AccentColorPreset,
  AppBuildInfo,
  AppearanceMode,
  AuthProfileUpdatePayload,
  AuthState,
  CanvasColorCode,
  CanvasData,
  CanvasDocument,
  CanvasNode,
  CreateMemberPayload,
  DatabaseConfig,
  DeviceIdentityInfo,
  ExternalOpenTarget,
  InviteMemberPayload,
  LocaleSetting,
  LocalUserProfile,
  MemberPermissionRole,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  SaveUserProfilePayload,
  TeamConfig,
  TeamspaceSyncStatus,
  ThemeMode,
  ThemeStyleId,
  UpdateApplyOptions,
  UpdateApplyResult,
  UpdateChannel,
  UpdateCheckResult,
  UpdateMemberPayload,
  UpdateProgressEvent,
  VaultIndex,
  VaultKind,
  VaultProfile,
  VaultTaskEntry,
  WindowMenuCommand,
} from '@shared/types';
import {
  applyAutoAuthorOnCreate,
  applyAutoAuthorOnSave,
  getPermissionMeta,
} from '@/lib/memberUtils';
import { resolveVaultIdentity } from '@shared/permissions';
import {
  MEMBERS_BASE_ID,
  buildInviteEmailContent,
  createDefaultMembersBaseConfig,
  ensureMembersBaseSystemDefaults,
  frontmatterPatchToMemberUpdate,
  isMembersBaseSource,
} from '@shared/membersBase';
import {
  decodeHtmlEntities,
  getBaseMatchKeys,
  getNoteLinkTarget,
  getNoteMatchKeys,
  linkFirstUnlinkedMention,
  normalizeNoteMatchKey,
  resolveBaseByTarget,
  resolveCanvasByTarget,
  resolveMemberNote,
  resolveNoteByTarget,
  toggleMarkdownTaskAtLine,
} from '@shared/frontmatter';
import {
  computeMainViewFolderMoves,
  computeTwoWayRelationSyncPatches,
  evaluateFormula,
  isUnresolvedBaseRecordId,
  noteMatchesBase,
} from '@shared/baseEngine';
import { getVaultClient } from '@/lib/vaultClient';
import { pickDefaultWelcomeNote } from '../electron/starterVault';
import {
  applyThemeAndAccentToDom,
  getTitleBarOverlayColors,
  resolveAppearanceMode,
} from '@/lib/themeEngine';
import {
  renderKalemIconPngDataUrl,
  syncDocumentFavicon,
} from '@/lib/appIcon';
import {
  getCursorInkColorCode,
  loadInkSettings,
  saveInkSettings,
  type InkToolSettings,
} from '@/lib/inkEngine';
import {
  isInkOverlayEnabled,
  isButtonsEnabled,
  BOTTOM_PANEL_ENABLED,
} from '@/lib/featureFlags';
import {
  I18nProvider,
  resolveLocale,
  translate,
  type TranslationKey,
} from '@/lib/i18n';
import { WorkspaceProvider } from '@/context/WorkspaceContext';
import { ContextMenuProvider } from '@/context/ContextMenuContext';
import { useDismissable } from '@/hooks/useDismissable';
import { useGoogleCalendarAutoSync } from '@/hooks/useGoogleCalendarAutoSync';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppIcon, MODAL_BASE_ICON_PRESETS } from '@/components/common/AppIcon';
import { KalemLogo } from '@/components/common/KalemLogo';
import {
  DEFAULT_INTERFACE_PREFS,
  loadInterfacePrefs,
  saveInterfacePrefs,
  ALL_STATUS_BAR_ITEMS,
  type InterfacePrefs,
  type StatusBarItemKey,
} from '@/lib/interfacePrefs';
import {
  getDefaultTemplateSettings,
  loadNoteTemplateSettings,
  renderNoteTemplate,
  saveNoteTemplateSettings,
  type NoteTemplateSettings,
} from '@/lib/noteTemplates';
import { NewPageQuickMenu } from '@/components/common/NewPageQuickMenu';
import { ButtonEditorModal } from '@/components/buttons/ButtonEditorModal';
import { ButtonRunModal } from '@/components/buttons/ButtonRunModal';
import {
  baseMetaMatchesQuery,
  canvasDataMatchesQuery,
  cleanLinksInMarkdown,
  countItemsInText,
  createActionId,
  createEmptyPipelineContext,
  evaluateLogicGroup,
  extractMatchingLinksFromMarkdown,
  extractUrlsFromText,
  findEmptyFoldersInTree,
  findMatchingNotesInBases,
  folderMatchesQuery,
  formatMatchedBasesOutput,
  formatMatchedCanvasesOutput,
  formatMatchedFoldersOutput,
  formatMatchedNotesOutput,
  formatMemberMentions,
  getParentFolderPath,
  isFolderEmptyInTree,
  loadActionButtons,
  noteContentMatchesQuery,
  noteMatchesFolderScope,
  PREV_BASE_TOKEN,
  PREV_CANVAS_TOKEN,
  PREV_FOLDER_TOKEN,
  PREV_NOTE_TOKEN,
  recordStepOutput,
  resolveActionParams,
  resolveFolderNameTemplate,
  sanitizeActionButton,
  saveActionButtons,
  type ActionButtonConfig,
  type ButtonAction,
} from '@/lib/actionButtons';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { JoinTeamspaceModal } from '@/components/common/JoinTeamspaceModal';
import { ImportModal, type ImportFileKind } from '@/components/common/ImportModal';
import { ActivityBar, type ActivityPanel } from '@/components/vscode/ActivityBar';
import { SideBar, type EditorTab } from '@/components/vscode/SideBar';
import { TitleBar } from '@/components/vscode/TitleBar';
import {
  TabBar,
  readTabDragPayload,
  type EditorGroupId,
  type TabDragPayload,
} from '@/components/vscode/TabBar';
import { StatusBar } from '@/components/vscode/StatusBar';
import {
  BottomPanel,
  type BottomPanelTab,
  type OutputLogEntry,
  type VaultProblem,
} from '@/components/vscode/BottomPanel';
import { SettingsView, type SettingsCategory } from '@/components/vscode/SettingsView';
import { StartPageView } from '@/components/vscode/StartPageView';
import { NoteEditor } from '@/components/editor/NoteEditor';
import { SidePeekPanel } from '@/components/editor/SidePeekPanel';
import {
  InspectorPanel,
  type InspectorContext,
} from '@/components/inspector/InspectorPanel';
import { GraphView } from '@/components/graph/GraphView';
import { MembersView } from '@/components/team/MembersView';
import { BaseView } from '@/components/database/BaseView';
import {
  CanvasView,
  clearCanvasHistoryCache,
} from '@/components/canvas/CanvasView';
import { FileViewer } from '@/components/vscode/FileViewer';
import { CommandPalette } from '@/components/search/CommandPalette';
import {
  extractFallbackEntriesFromDrop,
  extractNativePathsFromDrop,
  isExternalFileDrag,
} from '@/lib/externalDrop';
import {
  applyFrontmatterDeltas,
  computeFrontmatterDeltas,
  isTextEditableElement,
} from '@/lib/frontmatterUndo';
import {
  WorkspaceUndoStack,
  formatWorkspaceHistoryToast,
} from '@/lib/workspaceUndo';
import {
  FilePlus,
  FolderPlus,
  LayoutDashboard,
  Database,
  Upload,
  X,
} from 'lucide-react';

interface PromptModalState {
  type: 'folder' | 'database';
  parentFolder: string;
}

export const App: React.FC = () => {
  const client = useMemo(() => getVaultClient(), []);

  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(() => {
    const saved = localStorage.getItem('terracota_appearance_mode');
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      return saved;
    }
    const legacy = localStorage.getItem('terracota_theme');
    if (legacy === 'dark' || legacy === 'light') return legacy;
    return 'system';
  });

  const [themeStyle, setThemeStyle] = useState<ThemeStyleId>(() => {
    const saved = localStorage.getItem('terracota_theme_style');
    if (saved === 'monochrome' || saved === 'dim' || saved === 'catppuccin') {
      return saved;
    }
    if (saved === 'contrast') return 'dim';
    const legacy = localStorage.getItem('terracota_color_theme');
    if (legacy === 'catppuccin-mocha') return 'catppuccin';
    return 'monochrome';
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [accentPreset, setAccentPreset] = useState<AccentColorPreset>(() => {
    const saved = localStorage.getItem('terracota_accent_preset');
    const valid: AccentColorPreset[] = [
      'system',
      'monochrome',
      'terracotta',
      'blue',
      'emerald',
      'violet',
      'amber',
      'rose',
      'custom',
    ];
    return saved && valid.includes(saved as AccentColorPreset)
      ? (saved as AccentColorPreset)
      : 'system';
  });

  const [customAccentHex, setCustomAccentHex] = useState<string>(() => {
    return localStorage.getItem('terracota_custom_accent') || '#d96b43';
  });

  const [syncOsAppIcon, setSyncOsAppIcon] = useState<boolean>(() => {
    const saved = localStorage.getItem('kalem_sync_os_app_icon');
    return saved === null ? true : saved === 'true';
  });

  const [localeSetting, setLocaleSetting] = useState<LocaleSetting>(() => {
    const saved = localStorage.getItem('terracota_locale');
    return saved === 'auto' || saved === 'tr' || saved === 'en' ? saved : 'auto';
  });

  const locale = useMemo(() => resolveLocale(localeSetting), [localeSetting]);
  const localeRef = useRef<ResolvedLocale>(locale);
  localeRef.current = locale;
  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale]
  );

  useEffect(() => {
    localStorage.setItem('terracota_locale', localeSetting);
    document.documentElement.lang = locale;
    void client.setAppLocale?.(locale);
    // Keep open Settings, Members & New Tab titles in sync with active language
    const syncLocaleTitles = (prev: EditorTab[]) =>
      prev.map((tab) =>
        tab.kind === 'settings'
          ? { ...tab, title: translate(locale, 'settings.title') }
          : tab.kind === 'members'
            ? { ...tab, title: locale === 'en' ? 'Members' : 'Üyeler' }
            : tab.kind === 'home'
              ? { ...tab, title: translate(locale, 'empty.newTab') }
              : tab
      );
    setOpenTabs(syncLocaleTitles);
    setSplitTabs(syncLocaleTitles);
  }, [localeSetting, locale, client]);

  const i18nCtxValue = useMemo(
    () => ({ localeSetting, locale, setLocaleSetting, t }),
    [localeSetting, locale, t]
  );

  const [systemAccentHex, setSystemAccentHex] = useState<string | null>(null);

  const theme: ThemeMode = useMemo(
    () => resolveAppearanceMode(appearanceMode, systemPrefersDark),
    [appearanceMode, systemPrefersDark]
  );

  // Detect live OS accent color (macOS / Windows) and subscribe to changes
  useEffect(() => {
    let mounted = true;
    void client.getSystemAccentColor?.().then((hex) => {
      if (mounted && hex) setSystemAccentHex(hex);
    });
    const unsubscribe = client.onSystemAccentColorChanged?.((hex) => {
      if (mounted && hex) setSystemAccentHex(hex);
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [client]);

  const handleToggleDarkLight = useCallback(() => {
    setAppearanceMode((curr) => {
      const resolved = resolveAppearanceMode(curr, systemPrefersDark);
      return resolved === 'dark' ? 'light' : 'dark';
    });
  }, [systemPrefersDark]);

  const [vault, setVault] = useState<VaultIndex | null>(null);
  const vaultRef = useRef<VaultIndex | null>(null);
  vaultRef.current = vault;

  // VS Code Shell Layout State
  const [activePanel, setActivePanel] = useState<ActivityPanel>('explorer');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [revealInSidebarReq, setRevealInSidebarReq] = useState<{
    id: string;
    kind?: EditorTab['kind'];
    seq: number;
  } | null>(null);
  const handleRevealTabInSidebar = useCallback((tab: EditorTab) => {
    setActivePanel('explorer');
    setSidebarOpen(true);
    setRevealInSidebarReq({ id: tab.id, kind: tab.kind, seq: Date.now() });
  }, []);
  const handleRevealTabInFileManager = useCallback(
    (tab: EditorTab) => {
      const relPath = tab.id.replace(/^(note|db|canvas|file):/, '');
      void client.revealInFileManager(relPath);
    },
    [client]
  );
  const [sidebarWidth, setSidebarWidth] = useState(280);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('kalem_inspector_width'));
    return Number.isFinite(saved) && saved >= 230 && saved <= 420 ? saved : 284;
  });
  const [vaultKind, setVaultKind] = useState<VaultKind>('personal');
  const [userProfile, setUserProfile] = useState<LocalUserProfile | null>(null);
  const [deviceIdentity, setDeviceIdentity] = useState<DeviceIdentityInfo | null>(null);
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [rolePreview, setRolePreview] = useState<MemberPermissionRole | null>(null);
  const [inviteCodeOpen, setInviteCodeOpen] = useState(false);
  const [inviteCodeDraft, setInviteCodeDraft] = useState('');
  const [inviteCodeError, setInviteCodeError] = useState<string | null>(null);
  const [showStatusBar, setShowStatusBar] = useState<boolean>(() => {
    return localStorage.getItem('terracota_show_status_bar') === 'true';
  });
  const [showHiddenFolders, setShowHiddenFolders] = useState<boolean>(() => {
    return localStorage.getItem('terracota_show_hidden_folders') === 'true';
  });
  const handleToggleShowHiddenFolders = useCallback(async () => {
    const next = !showHiddenFolders;
    setShowHiddenFolders(next);
    localStorage.setItem('terracota_show_hidden_folders', String(next));
    const index = await client.scanVault({ showHiddenFolders: next });
    setVault(index);
  }, [client, showHiddenFolders]);
  const [interfacePrefs, setInterfacePrefs] = useState<InterfacePrefs>(() =>
    loadInterfacePrefs()
  );
  const [templateSettings, setTemplateSettings] = useState<NoteTemplateSettings>(() =>
    loadNoteTemplateSettings(resolveLocale(localeSetting, navigator.language))
  );
  const [newPageMenu, setNewPageMenu] = useState<{
    anchorEl: HTMLElement;
    group: EditorGroupId;
  } | null>(null);

  const vaultButtonKey = vault?.vaultPath || vault?.vaultName || 'default';
  const [actionButtons, setActionButtons] = useState<ActionButtonConfig[]>(() =>
    loadActionButtons('default', resolveLocale(localeSetting, navigator.language))
  );
  const buttonsHydratedVaultRef = useRef<string | null>(null);
  const [buttonEditorModal, setButtonEditorModal] = useState<{
    editing?: ActionButtonConfig | null;
    presetActionType?: ButtonAction['type'];
  } | null>(null);
  const [buttonRunModal, setButtonRunModal] = useState<ActionButtonConfig | null>(null);
  const [runningButtonId, setRunningButtonId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    buttonsHydratedVaultRef.current = null;

    const hydrateButtons = async () => {
      const localFallback = loadActionButtons(vaultButtonKey, locale);
      try {
        if (client.readActionButtons) {
          const rawDisk = await client.readActionButtons();
          if (cancelled) return;
          if (Array.isArray(rawDisk) && rawDisk.length > 0) {
            const sanitized = rawDisk.map((item) =>
              sanitizeActionButton(item as Partial<ActionButtonConfig>, locale)
            );
            setActionButtons(sanitized);
            saveActionButtons(sanitized, vaultButtonKey);
          } else if (localFallback.length > 0) {
            // Migrate existing localStorage buttons into .kalem/buttons.json
            setActionButtons(localFallback);
            await client.writeActionButtons?.(localFallback);
          } else {
            setActionButtons([]);
          }
        } else {
          setActionButtons(localFallback);
        }
      } catch {
        if (!cancelled) setActionButtons(localFallback);
      } finally {
        if (!cancelled) {
          buttonsHydratedVaultRef.current = vaultButtonKey;
        }
      }
    };

    void hydrateButtons();
    return () => {
      cancelled = true;
    };
  }, [client, vaultButtonKey, locale]);

  useEffect(() => {
    if (buttonsHydratedVaultRef.current !== vaultButtonKey) return;
    saveActionButtons(actionButtons, vaultButtonKey);
    void client.writeActionButtons?.(actionButtons);
  }, [client, actionButtons, vaultButtonKey]);

  useEffect(() => {
    localStorage.setItem('terracota_show_status_bar', String(showStatusBar));
  }, [showStatusBar]);

  useEffect(() => {
    saveInterfacePrefs(interfacePrefs);
    const root = document.documentElement;
    root.classList.toggle('reduce-motion', Boolean(interfacePrefs.reduceMotion));
    delete root.dataset.appFont;
    root.dataset.headingFont = interfacePrefs.headingFont;
    root.dataset.bodyFont = interfacePrefs.bodyFont;
    root.style.removeProperty('--font-display');
    root.style.removeProperty('--font-body');
    root.style.removeProperty('--font-ui');
    root.style.removeProperty('--font-mono');
  }, [interfacePrefs]);

  useEffect(() => {
    saveNoteTemplateSettings(templateSettings);
  }, [templateSettings]);

  const handleChangeInterfacePrefs = useCallback((patch: Partial<InterfacePrefs>) => {
    setInterfacePrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetInterfacePrefs = useCallback(() => {
    setInterfacePrefs({ ...DEFAULT_INTERFACE_PREFS });
  }, []);

  const handleChangeTemplateSettings = useCallback((next: NoteTemplateSettings) => {
    setTemplateSettings(next);
  }, []);

  const handleResetTemplateSettings = useCallback(() => {
    setTemplateSettings(getDefaultTemplateSettings(locale));
  }, [locale]);

  // Multi-Tab & Split Editor Workbench State (VS Code style — two independent tab groups)
  const [openTabs, setOpenTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [splitTabs, setSplitTabs] = useState<EditorTab[]>([]);
  const [splitActiveTabId, setSplitActiveTabId] = useState<string | null>(null);
  const [focusedGroup, setFocusedGroup] = useState<'primary' | 'split'>('primary');
  const [draggingTab, setDraggingTab] = useState<TabDragPayload | null>(null);
  const [paneDropZone, setPaneDropZone] = useState<
    'primary' | 'split' | 'split-create' | null
  >(null);
  const [splitRatio, setSplitRatio] = useState<number>(50);
  const [loadedNotes, setLoadedNotes] = useState<Record<string, NoteDocument>>({});
  const loadedNotesRef = useRef<Record<string, NoteDocument>>({});
  loadedNotesRef.current = loadedNotes;
  const workspaceUndoStackRef = useRef<WorkspaceUndoStack>(
    new WorkspaceUndoStack(80)
  );
  const isReplayingWorkspaceHistoryRef = useRef(false);

  const getActiveMutationScopeKey = useCallback((fallbackScopeKey: string): string => {
    const activeTab =
      focusedGroupRef.current === 'split'
        ? splitTabsRef.current.find((t) => t.id === splitActiveTabIdRef.current)
        : openTabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (activeTab?.kind === 'database') {
      return `base:${activeTab.id.replace(/^db:/, '')}`;
    }
    if (activeTab?.kind === 'note' || activeTab?.kind === 'canvas') {
      return activeTab.id;
    }
    return fallbackScopeKey;
  }, []);
  const pendingFrontmatterByNoteRef = useRef<Record<string, NoteFrontmatter>>({});
  const handleEditHistoryActionRef = useRef<(direction: 'undo' | 'redo') => void>(() => {});
  const syncMainViewFoldersForNoteRef = useRef<
    (
      note: { id: string; folder: string; frontmatter: NoteFrontmatter },
      initialIndex: VaultIndex
    ) => Promise<{ finalIndex: VaultIndex; finalNote: NoteDocument | null }>
  >(async (_note, initialIndex) => ({ finalIndex: initialIndex, finalNote: null }));
  const [loadedCanvases, setLoadedCanvases] = useState<Record<string, CanvasDocument>>({});
  const [peekNoteId, setPeekNoteId] = useState<string | null>(null);
  const [renderedPeekNoteId, setRenderedPeekNoteId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'rich' | 'source'>('rich');
  const [splitEditorMode, setSplitEditorMode] = useState<'rich' | 'source'>('rich');
  const [graphLocalMode, setGraphLocalMode] = useState(false);

  // Global Pen / Ink Everywhere state (shared across Notes, Bases, Graph, and Canvas)
  const [inkSettings, setInkSettings] = useState<InkToolSettings>(() => loadInkSettings());
  const [primaryInkActive, setPrimaryInkActive] = useState(false);
  const [splitInkActive, setSplitInkActive] = useState(false);
  const [inkStrokeCounts, setInkStrokeCounts] = useState<Record<string, number>>({});

  const updateInkSettings = useCallback((patch: Partial<InkToolSettings>) => {
    setInkSettings((prev) => {
      const next = { ...prev, ...patch };
      saveInkSettings(next);
      return next;
    });
  }, []);

  const wasInkActiveRef = useRef(false);
  const cursorColorId = userProfile?.color;
  useEffect(() => {
    const isAnyInkActive = primaryInkActive || splitInkActive;
    if (isAnyInkActive && !wasInkActiveRef.current) {
      const initialInkColor = getCursorInkColorCode(cursorColorId);
      updateInkSettings({
        colorCode: initialInkColor,
        penColorCode: initialInkColor,
        highlighterColorCode: initialInkColor,
      });
    }
    wasInkActiveRef.current = isAnyInkActive;
  }, [primaryInkActive, splitInkActive, cursorColorId, updateInkSettings]);

  const reportInkStrokeCount = useCallback((docKey: string, count: number) => {
    setInkStrokeCounts((prev) => {
      if ((prev[docKey] || 0) === count) return prev;
      return { ...prev, [docKey]: count };
    });
  }, []);

  const toggleFocusedInkMode = useCallback(() => {
    if (!canEditContentRef.current) return;
    if (isSplitOpenRef.current && focusedGroupRef.current === 'split') {
      setSplitInkActive((v) => !v);
    } else {
      setPrimaryInkActive((v) => !v);
    }
  }, []);

  const isSplitOpen = splitTabs.length > 0;
  const focusedGroupRef = useRef<'primary' | 'split'>('primary');
  const isSplitOpenRef = useRef<boolean>(false);
  const openTabsRef = useRef<EditorTab[]>([]);
  const activeTabIdRef = useRef<string | null>(null);
  const splitTabsRef = useRef<EditorTab[]>([]);
  const splitActiveTabIdRef = useRef<string | null>(null);
  focusedGroupRef.current = focusedGroup;
  isSplitOpenRef.current = isSplitOpen;
  openTabsRef.current = openTabs;
  activeTabIdRef.current = activeTabId;
  splitTabsRef.current = splitTabs;
  splitActiveTabIdRef.current = splitActiveTabId;

  // PKM Bottom Panel (Tasks, Scratchpad, Vault Health, Activity) + Vault Profiles + Secret Store state
  const [bottomPanelOpen, setBottomPanelOpen] = useState<boolean>(false);
  const [bottomPanelTab, setBottomPanelTab] = useState<BottomPanelTab>('tasks');
  const [bottomPanelHeight, setBottomPanelHeight] = useState<number>(220);
  const [scratchpadText, setScratchpadText] = useState<string>('');
  const [settingsCategory, setSettingsCategory] =
    useState<SettingsCategory>('workbench');
  const [highlightedMemberId, setHighlightedMemberId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [outputLogs, setOutputLogs] = useState<OutputLogEntry[]>([]);
  const [vaultProfiles, setVaultProfiles] = useState<VaultProfile[]>([]);
  const favoriteNoteIds = useMemo(() => {
    if (!vault) return [];
    const profile = vaultProfiles.find((p) => p.path === vault.vaultPath);
    const rawList = profile?.favoriteNoteIds?.length
      ? profile.favoriteNoteIds
      : profile?.pinnedNoteIds?.length
        ? profile.pinnedNoteIds
        : profile?.homeNoteId
          ? [profile.homeNoteId]
          : [];
    if (rawList.length === 0) return [];
    const existingIds = new Set<string>();
    for (const n of vault.notes) existingIds.add(n.id);
    for (const b of vault.bases) existingIds.add(b.id);
    for (const c of vault.canvases) existingIds.add(c.id);
    const collectTreeIds = (nodes: typeof vault.tree) => {
      for (const node of nodes) {
        existingIds.add(node.id);
        if (node.children?.length) collectTreeIds(node.children);
      }
    };
    collectTreeIds(vault.tree);
    return rawList.filter((id) => existingIds.has(id));
  }, [vault, vaultProfiles]);
  const favoriteNoteIdsRef = useRef<string[]>([]);
  favoriteNoteIdsRef.current = favoriteNoteIds;
  const handleSetFavoriteNoteIds = useCallback(
    async (nextIds: string[]) => {
      const currentVault = vaultRef.current;
      if (!currentVault || !client.updateVaultProfile) return;
      const updated = await client.updateVaultProfile({
        path: currentVault.vaultPath,
        favoriteNoteIds: nextIds,
      });
      setVaultProfiles(updated);
    },
    [client]
  );
  const handleToggleFavoriteNote = useCallback(
    (noteId: string) => {
      const curr = favoriteNoteIdsRef.current;
      const next = curr.includes(noteId)
        ? curr.filter((id) => id !== noteId)
        : [...curr, noteId];
      void handleSetFavoriteNoteIds(next);
    },
    [handleSetFavoriteNoteIds]
  );
  const [secretStorageAvailable, setSecretStorageAvailable] = useState<boolean>(false);
  const [userDataPath, setUserDataPath] = useState<string | null>(null);
  const [buildInfo, setBuildInfo] = useState<AppBuildInfo | null>(null);
  const [updateChannel, setUpdateChannel] = useState<UpdateChannel>(() => {
    const saved = localStorage.getItem('kalem_update_channel');
    if (saved === 'stable' || saved === 'beta' || saved === 'dev') return saved;
    return 'stable';
  });
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState<boolean>(false);
  const [applyingUpdate, setApplyingUpdate] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [updateLogs, setUpdateLogs] = useState<string[]>([]);
  const [lastApplyResult, setLastApplyResult] = useState<UpdateApplyResult | null>(null);
  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    const saved = localStorage.getItem('kalem_auto_check_updates');
    return saved === null ? true : saved === 'true';
  });
  const pendingTargetsConsumedRef = useRef(false);
  const handleOpenTargetRef = useRef<((target: ExternalOpenTarget) => Promise<void>) | null>(null);
  const handleOpenFileDialogRef = useRef<(() => Promise<void>) | null>(null);
  const sessionRestoredRef = useRef<string | null>(null);

  const appendLog = useCallback((message: string, level: 'info' | 'warn' = 'info') => {
    const now = new Date();
    const timestamp = now.toTimeString().slice(0, 8);
    setOutputLogs((prev) => [
      ...prev.slice(-149),
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp, level, message },
    ]);
  }, []);

  useEffect(() => {
    localStorage.setItem('kalem_auto_check_updates', String(autoCheckUpdates));
  }, [autoCheckUpdates]);

  useEffect(() => {
    localStorage.setItem('kalem_update_channel', updateChannel);
  }, [updateChannel]);

  const inkOverlayEnabled = useMemo(
    () => isInkOverlayEnabled(updateChannel, buildInfo),
    [updateChannel, buildInfo]
  );

  const buttonsEnabled = useMemo(
    () => isButtonsEnabled(updateChannel, buildInfo),
    [updateChannel, buildInfo]
  );

  useEffect(() => {
    if (!inkOverlayEnabled) {
      setPrimaryInkActive(false);
      setSplitInkActive(false);
    }
  }, [inkOverlayEnabled]);

  useEffect(() => {
    if (!buttonsEnabled && activePanel === 'buttons') {
      setActivePanel('explorer');
    }
  }, [buttonsEnabled, activePanel]);

  const handleToggleAutoCheckUpdates = useCallback(() => {
    setAutoCheckUpdates((v) => !v);
  }, []);

  const handleCheckForUpdates = useCallback(
    async (explicitChannel?: UpdateChannel) => {
      if (!client.checkForUpdates) return null;
      const targetChannel = explicitChannel ?? updateChannel;
      setCheckingUpdates(true);
      try {
        const result = await client.checkForUpdates(targetChannel);
        setUpdateCheck(result);
        setBuildInfo(result.current);
        if (result.channel !== targetChannel) {
          setUpdateChannel(result.channel);
        }
        if (result.status === 'update-available') {
          appendLog(
            result.latestRelease
              ? localeRef.current === 'en'
                ? `New GitHub release available (${result.channel}): ${result.latestRelease.tagName}`
                : `Yeni GitHub sürümü mevcut (${result.channel}): ${result.latestRelease.tagName}`
              : localeRef.current === 'en'
                ? `GitHub origin/main update available: ${result.latestCommit?.shortHash || ''} (+${result.behindBy || 1} commits)`
                : `GitHub origin/main güncellemesi mevcut: ${result.latestCommit?.shortHash || ''} (+${result.behindBy || 1} commit)`
          );
        } else if (result.status === 'error' && result.error) {
          appendLog(
            localeRef.current === 'en'
              ? `Update check failed: ${result.error}`
              : `Güncelleme denetimi başarısız: ${result.error}`,
            'warn'
          );
        }
        return result;
      } finally {
        setCheckingUpdates(false);
      }
    },
    [appendLog, client, updateChannel]
  );

  const handleChangeUpdateChannel = useCallback(
    (nextChannel: UpdateChannel) => {
      setUpdateChannel(nextChannel);
      setLastApplyResult(null);
      setUpdateProgress(null);
      void handleCheckForUpdates(nextChannel);
    },
    [handleCheckForUpdates]
  );

  const handleApplyUpdate = useCallback(
    async (options?: UpdateApplyOptions) => {
      if (!client.applyUpdate) return null;
      setApplyingUpdate(true);
      setLastApplyResult(null);
      setUpdateLogs([]);
      setUpdateProgress({
        stage: 'checking',
        message:
          localeRef.current === 'en'
            ? 'Starting GitHub update…'
            : 'GitHub güncellemesi başlatılıyor…',
        percent: 5,
      });
      try {
        const res = await client.applyUpdate({
          channel: updateChannel,
          ...options,
        });
        setLastApplyResult(res);
        if (res.logs?.length) {
          setUpdateLogs(res.logs);
        }
        if (res.ok) {
          appendLog(
            res.newShortHash
              ? localeRef.current === 'en'
                ? `GitHub update completed (${res.newShortHash}).`
                : `GitHub güncellemesi tamamlandı (${res.newShortHash}).`
              : localeRef.current === 'en'
                ? 'GitHub update completed.'
                : 'GitHub güncellemesi tamamlandı.'
          );
          const refreshedInfo = await client.getAppBuildInfo?.().catch(() => null);
          if (refreshedInfo) setBuildInfo(refreshedInfo);
        } else if (res.error && res.error !== 'DIRTY_WORKTREE') {
          appendLog(
            localeRef.current === 'en'
              ? `GitHub update failed: ${res.error}`
              : `GitHub güncellemesi başarısız: ${res.error}`,
            'warn'
          );
        }
        return res;
      } finally {
        setApplyingUpdate(false);
      }
    },
    [appendLog, client, updateChannel]
  );

  const handleRelaunchApp = useCallback(async () => {
    await client.relaunchApp?.();
  }, [client]);

  const handleOpenExternalUrl = useCallback(
    async (url: string) => {
      if (!url) return;
      if (client.openExternalUrl) {
        await client.openExternalUrl(url);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    },
    [client]
  );

  useEffect(() => {
    const unsub = client.onUpdateProgress?.((evt) => {
      setUpdateProgress(evt);
      if (evt.log) {
        setUpdateLogs((prev) => [...prev.slice(-199), evt.log!]);
      }
    });
    return () => {
      unsub?.();
    };
  }, [client]);

  useEffect(() => {
    if (!autoCheckUpdates) return;
    const timer = window.setTimeout(() => {
      void handleCheckForUpdates();
    }, 3000);
    return () => window.clearTimeout(timer);
    // Run once on startup when autoCheckUpdates is enabled
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [searchOpen, setSearchOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<'files' | 'commands'>('files');
  const openQuickOpen = useCallback(() => {
    setPaletteMode('files');
    setSearchOpen(true);
  }, []);
  const openCommandPalette = useCallback(() => {
    setPaletteMode('commands');
    setSearchOpen(true);
  }, []);
  const [modal, setModal] = useState<PromptModalState | null>(null);
  const [deepLinkJoinPrompt, setDeepLinkJoinPrompt] = useState<{
    spaceInput: string;
    inviteCode?: string;
  } | null>(null);
  const [teamspaceStatus, setTeamspaceStatus] = useState<TeamspaceSyncStatus | null>(null);
  const [modalInput, setModalInput] = useState('');
  const [modalIcon, setModalIcon] = useState('ms:database');
  const [modalIconPickerOpen, setModalIconPickerOpen] = useState(false);
  const closeModal = useCallback(() => {
    setModalIconPickerOpen(false);
    setModal(null);
  }, []);
  useDismissable(modal !== null, closeModal);

  // Local-first "Who am I?" user identity (per-vault) & read @mention tracking
  const [currentUserHandle, setCurrentUserHandle] = useState<string>(() => {
    return localStorage.getItem('terracota_current_user') || '';
  });
  const [readMentionIds, setReadMentionIds] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem('terracota_read_mentions') || '[]'
      ) as string[];
      return new Set(saved);
    } catch {
      return new Set();
    }
  });

  const handleSelectCurrentUser = useCallback(
    (handle: string) => {
      setCurrentUserHandle(handle);
      if (vault?.vaultPath) {
        localStorage.setItem(`kalem_current_user:${vault.vaultPath}`, handle);
      }
      if (handle) {
        localStorage.setItem('terracota_current_user', handle);
      } else {
        localStorage.removeItem('terracota_current_user');
      }
    },
    [vault?.vaultPath]
  );

  useEffect(() => {
    if (!vault) return;
    const perVaultKey = `kalem_current_user:${vault.vaultPath}`;
    const storedForVault = localStorage.getItem(perVaultKey);
    if (storedForVault !== null) {
      if (
        storedForVault === '' ||
        vault.members.some((m) => m.handle.toLowerCase() === storedForVault.toLowerCase())
      ) {
        if (storedForVault !== currentUserHandle) {
          setCurrentUserHandle(storedForVault);
        }
        return;
      }
    }
    if (!currentUserHandle && vault.members.length > 0) {
      const firstHandle = vault.members[0].handle;
      setCurrentUserHandle(firstHandle);
      localStorage.setItem(perVaultKey, firstHandle);
    }
  }, [vault?.vaultPath, vault?.members.length]);

  // When switching back to a Personal Vault, close Team-only views cleanly
  useEffect(() => {
    if (vaultKind !== 'team') {
      setRolePreview(null);
      setActivePanel((prev) => (prev === 'inbox' ? 'explorer' : prev));
      setOpenTabs((prev) => prev.filter((tab) => tab.kind !== 'members'));
      setSplitTabs((prev) => prev.filter((tab) => tab.kind !== 'members'));
    }
  }, [vaultKind]);

  const vaultIdentity = useMemo(
    () =>
      resolveVaultIdentity(vaultKind, userProfile, vault?.members || [], {
        legacyHandleFallback: currentUserHandle,
        previewRole: rolePreview,
        customRoles: vault?.teamConfig?.customRoles,
      }),
    [
      vaultKind,
      userProfile,
      vault?.members,
      currentUserHandle,
      rolePreview,
      vault?.teamConfig?.customRoles,
    ]
  );

  const canEditContentRef = useRef(true);
  canEditContentRef.current = vaultIdentity.canEditContent;

  const effectiveAuthorHandle = vaultIdentity.authorHandle;

  const autoAuthorEnabled = useMemo(() => {
    if (!effectiveAuthorHandle) return false;
    return vault?.teamConfig?.autoAuthorMetadata ?? true;
  }, [effectiveAuthorHandle, vault?.teamConfig?.autoAuthorMetadata]);

  const markMentionRead = useCallback((mentionId: string) => {
    setReadMentionIds((prev) => {
      if (prev.has(mentionId)) return prev;
      const next = new Set(prev);
      next.add(mentionId);
      localStorage.setItem('terracota_read_mentions', JSON.stringify(Array.from(next)));
      return next;
    });
  }, []);

  const markAllMentionsRead = useCallback(() => {
    if (!vault || !currentUserHandle) return;
    const list = vault.mentions[currentUserHandle] || [];
    setReadMentionIds((prev) => {
      const next = new Set(prev);
      for (const m of list) next.add(m.id);
      localStorage.setItem('terracota_read_mentions', JSON.stringify(Array.from(next)));
      return next;
    });
  }, [vault, currentUserHandle]);

  const isResizingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const { resolvedAccentHex, iconPalette } = applyThemeAndAccentToDom(
      themeStyle,
      theme,
      accentPreset,
      systemAccentHex,
      customAccentHex
    );
    syncDocumentFavicon(iconPalette);
    if (syncOsAppIcon && client.setAppIcon) {
      const paddingRatio = client.platform === 'darwin' ? 0.085 : 0.02;
      void renderKalemIconPngDataUrl(iconPalette, { size: 512, paddingRatio }).then(
        (pngDataUrl) => {
          if (!cancelled && pngDataUrl) {
            void client.setAppIcon?.(pngDataUrl, { syncOsBundle: true });
          }
        }
      );
    } else if (!syncOsAppIcon && client.resetOsAppIcon) {
      void client.resetOsAppIcon();
    }
    if (client.hasTitleBarOverlay && client.setTitleBarOverlay) {
      const overlayColors = getTitleBarOverlayColors(
        themeStyle,
        theme,
        resolvedAccentHex
      );
      void client.setTitleBarOverlay({ ...overlayColors, height: 35 });
    }
    localStorage.setItem('terracota_appearance_mode', appearanceMode);
    localStorage.setItem('terracota_theme_style', themeStyle);
    localStorage.setItem('terracota_theme', theme);
    localStorage.setItem('terracota_accent_preset', accentPreset);
    localStorage.setItem('terracota_custom_accent', customAccentHex);
    localStorage.setItem('kalem_sync_os_app_icon', String(syncOsAppIcon));
    return () => {
      cancelled = true;
    };
  }, [
    client,
    appearanceMode,
    themeStyle,
    theme,
    accentPreset,
    systemAccentHex,
    customAccentHex,
    syncOsAppIcon,
  ]);

  // Resizable VS Code Sidebar Sash handlers
  const handleStartResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      if (!isResizingRef.current) return;
      const next = Math.min(Math.max(startWidth + (ev.clientX - startX), 200), 460);
      setSidebarWidth(next);
    };

    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  const normalizeTabOrder = useCallback((list: EditorTab[]): EditorTab[] => {
    const pinned = list.filter((t) => t.pinned);
    const regular = list.filter((t) => !t.pinned);
    return [...pinned, ...regular];
  }, []);

  // Upsert & activate a tab inside the target (or currently focused) VS Code editor group.
  // If the currently active tab in that group is a transient Start Page ('home') tab,
  // replace it in-place (just like a browser / Vault New Tab).
  const openTabInGroup = useCallback(
    (tab: EditorTab, group?: 'primary' | 'split') => {
      const target =
        group ?? (isSplitOpenRef.current ? focusedGroupRef.current : 'primary');

      const mergeIntoList = (
        prev: EditorTab[],
        currentActiveId: string | null
      ): EditorTab[] => {
        const activeHomeIdx =
          tab.kind !== 'home' && currentActiveId
            ? prev.findIndex(
                (item) =>
                  item.id === currentActiveId && item.kind === 'home' && !item.pinned
              )
            : -1;

        if (prev.some((t) => t.id === tab.id)) {
          const updated = prev.map((t) =>
            t.id === tab.id ? { ...t, title: tab.title, icon: tab.icon } : t
          );
          if (activeHomeIdx !== -1) {
            return normalizeTabOrder(
              updated.filter((item) => item.id !== currentActiveId)
            );
          }
          return normalizeTabOrder(updated);
        }

        if (activeHomeIdx !== -1) {
          const next = [...prev];
          next[activeHomeIdx] = tab;
          return normalizeTabOrder(next);
        }
        return normalizeTabOrder([...prev, tab]);
      };

      if (target === 'split') {
        setSplitTabs((prev) => mergeIntoList(prev, splitActiveTabIdRef.current));
        setSplitActiveTabId(tab.id);
        setFocusedGroup('split');
      } else {
        setOpenTabs((prev) => mergeIntoList(prev, activeTabIdRef.current));
        setActiveTabId(tab.id);
        setFocusedGroup('primary');
      }
    },
    [normalizeTabOrder]
  );

  const materializeAndScanNote = useCallback(
    async (noteId: string): Promise<NoteDocument | null> => {
      if (!client.materializeBaseRecord) return null;
      const doc = await client.materializeBaseRecord(noteId);
      if (!doc) return null;
      setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
      const index = await client.scanVault();
      setVault(index);
      return doc;
    },
    [client]
  );

  // Open a Note in a VS Code Tab
  const openNote = useCallback(
    async (noteId: string, group?: 'primary' | 'split') => {
      const doc = isUnresolvedBaseRecordId(noteId)
        ? await materializeAndScanNote(noteId)
        : await client.readNote(noteId);
      if (!doc) return;
      setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
      openTabInGroup(
        { id: `note:${doc.id}`, kind: 'note', title: doc.title, icon: doc.icon },
        group
      );
    },
    [client, materializeAndScanNote, openTabInGroup]
  );

  // Open a Note in Kalem Side Peek (right drawer, without leaving current page/Base).
  const openPeekNote = useCallback(
    async (noteId: string, e?: React.MouseEvent) => {
      if (e?.metaKey || e?.ctrlKey) {
        await openNote(noteId);
        return;
      }
      const doc = isUnresolvedBaseRecordId(noteId)
        ? await materializeAndScanNote(noteId)
        : await client.readNote(noteId);
      if (!doc) return;
      setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
      setPeekNoteId(doc.id);
    },
    [client, materializeAndScanNote, openNote]
  );

  // Open a Canvas (.canvas) in a VS Code Tab
  const openCanvas = useCallback(
    async (canvasId: string, group?: 'primary' | 'split') => {
      const doc = await client.readCanvas(canvasId);
      if (!doc) return;
      setLoadedCanvases((prev) => ({ ...prev, [doc.id]: doc }));
      openTabInGroup(
        { id: `canvas:${doc.id}`, kind: 'canvas', title: doc.name },
        group
      );
    },
    [client, openTabInGroup]
  );

  const openFile = useCallback(
    (node: { path: string; name: string }, group?: 'primary' | 'split') => {
      openTabInGroup(
        {
          id: `file:${node.path}`,
          kind: 'file',
          title: node.name,
        },
        group
      );
    },
    [openTabInGroup]
  );

  // Open a Database in a VS Code Tab
  const openDatabase = useCallback(
    (dbId: string, dbMeta?: DatabaseConfig, group?: 'primary' | 'split') => {
      if (dbId === MEMBERS_BASE_ID) {
        openMembersTab(undefined, group);
        return;
      }
      const db = dbMeta || vault?.databases.find((d) => d.id === dbId);
      openTabInGroup(
        {
          id: `db:${dbId}`,
          kind: 'database',
          title: db?.name || dbId,
          icon: db?.icon || 'database',
        },
        group
      );
    },
    [vault, openTabInGroup]
  );

  // Open Graph View in a VS Code Tab
  const openGraphTab = useCallback(
    (local = false, group?: 'primary' | 'split') => {
      setGraphLocalMode(local);
      openTabInGroup({ id: 'graph:main', kind: 'graph', title: 'Graph View' }, group);
    },
    [openTabInGroup]
  );

  // Open Team Members full-page workspace tab (Team Vaults)
  const openMembersTab = useCallback(
    (highlightId?: string, group?: 'primary' | 'split') => {
      setHighlightedMemberId(highlightId ?? null);
      openTabInGroup(
        {
          id: 'members:main',
          kind: 'members',
          title: locale === 'en' ? 'Members' : 'Üyeler',
        },
        group
      );
    },
    [locale, openTabInGroup]
  );

  // Open Settings in a VS Code Tab (⌘,)
  const openSettingsTab = useCallback(
    (section: SettingsCategory = 'workbench', group?: 'primary' | 'split') => {
      setSettingsCategory(section);
      openTabInGroup(
        {
          id: 'settings:main',
          kind: 'settings',
          title: t('settings.title'),
        },
        group
      );
    },
    [t, openTabInGroup]
  );

  // Open a Start Page / New Tab launcher in the target editor group
  const openHomeTab = useCallback(
    (group?: 'primary' | 'split') => {
      const target =
        group ?? (isSplitOpenRef.current ? focusedGroupRef.current : 'primary');
      const tab: EditorTab = {
        id: `home:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'home',
        title: t('empty.newTab'),
      };
      if (target === 'split') {
        setSplitTabs((prev) => [...prev, tab]);
        setSplitActiveTabId(tab.id);
        setFocusedGroup('split');
      } else {
        setOpenTabs((prev) => [...prev, tab]);
        setActiveTabId(tab.id);
        setFocusedGroup('primary');
      }
    },
    [t]
  );

  const handleDragTabEnd = useCallback(() => {
    setDraggingTab(null);
    setPaneDropZone(null);
  }, []);

  // Reorder tabs within a group OR move tabs across Primary <-> Split editor groups (VS Code behavior)
  const handleMoveTab = useCallback(
    (
      payload: TabDragPayload,
      toGroup: EditorGroupId,
      targetTabId?: string,
      placeAfter = false
    ) => {
      const { tabId, fromGroup } = payload;

      const insertIntoList = (list: EditorTab[], tab: EditorTab): EditorTab[] => {
        const cleaned = list.filter((t) => t.id !== tab.id);
        if (!targetTabId) {
          return [...cleaned, tab];
        }
        const idx = cleaned.findIndex((t) => t.id === targetTabId);
        if (idx === -1) {
          return [...cleaned, tab];
        }
        const insertAt = placeAfter ? idx + 1 : idx;
        const next = [...cleaned];
        next.splice(insertAt, 0, tab);
        return normalizeTabOrder(next);
      };

      // 1. Same-group reorder
      if (fromGroup === toGroup) {
        if (targetTabId === tabId) return;
        const reorder = (prev: EditorTab[]): EditorTab[] => {
          const moved = prev.find((t) => t.id === tabId);
          if (!moved) return prev;
          return insertIntoList(prev, moved);
        };
        if (toGroup === 'primary') {
          setOpenTabs(reorder);
        } else {
          setSplitTabs(reorder);
        }
        return;
      }

      // 2. Cross-group move (primary <-> split)
      const sourceList = fromGroup === 'primary' ? openTabs : splitTabs;
      const destList = toGroup === 'primary' ? openTabs : splitTabs;
      const sourceIdx = sourceList.findIndex((t) => t.id === tabId);
      if (sourceIdx === -1) return;
      const movedTab = sourceList[sourceIdx];

      const nextSource = sourceList.filter((t) => t.id !== tabId);
      const nextDest = insertIntoList(destList, movedTab);

      if (fromGroup === 'primary' && toGroup === 'split') {
        // If the last remaining primary tab was moved to split, promote split back to primary cleanly
        if (nextSource.length === 0) {
          setOpenTabs(nextDest);
          setActiveTabId(movedTab.id);
          setSplitTabs([]);
          setSplitActiveTabId(null);
          setFocusedGroup('primary');
          return;
        }
        setOpenTabs(nextSource);
        if (activeTabId === tabId) {
          const fallback = nextSource[Math.min(sourceIdx, nextSource.length - 1)] || null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        setSplitTabs(nextDest);
        setSplitActiveTabId(movedTab.id);
        setFocusedGroup('split');
      } else {
        // split -> primary
        setOpenTabs(nextDest);
        setActiveTabId(movedTab.id);
        setSplitTabs(nextSource);
        if (nextSource.length === 0) {
          setSplitActiveTabId(null);
        } else if (splitActiveTabId === tabId) {
          const fallback = nextSource[Math.min(sourceIdx, nextSource.length - 1)] || null;
          setSplitActiveTabId(fallback ? fallback.id : null);
        }
        setFocusedGroup('primary');
      }
    },
    [openTabs, splitTabs, activeTabId, splitActiveTabId, normalizeTabOrder]
  );

  const handleTogglePinTab = useCallback((tabId: string, group: EditorGroupId) => {
    const toggle = (prev: EditorTab[]): EditorTab[] => {
      const target = prev.find((t) => t.id === tabId);
      if (!target) return prev;
      const nextPinned = !target.pinned;
      const updatedTab: EditorTab = nextPinned
        ? { ...target, pinned: true }
        : { id: target.id, kind: target.kind, title: target.title, icon: target.icon };
      const rest = prev.filter((t) => t.id !== tabId);
      const pinnedList = rest.filter((t) => t.pinned);
      const regularList = rest.filter((t) => !t.pinned);
      if (nextPinned) {
        // Accumulate newly pinned tabs at the end of the left pinned block
        return [...pinnedList, updatedTab, ...regularList];
      }
      // Unpinned tab lands right after the pinned block (start of regular tabs)
      return [...pinnedList, updatedTab, ...regularList];
    };
    if (group === 'split') {
      setSplitTabs(toggle);
    } else {
      setOpenTabs(toggle);
    }
  }, []);

  const handleCloseOtherTabs = useCallback((tabId: string, group: EditorGroupId) => {
    if (group === 'split') {
      setSplitTabs((prev) => prev.filter((t) => t.id === tabId || t.pinned));
      setSplitActiveTabId(tabId);
    } else {
      setOpenTabs((prev) => prev.filter((t) => t.id === tabId || t.pinned));
      setActiveTabId(tabId);
    }
  }, []);

  const handleCloseTabsToRight = useCallback((tabId: string, group: EditorGroupId) => {
    const pruneRight = (prev: EditorTab[]): EditorTab[] => {
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx === -1) return prev;
      return prev.filter((t, i) => i <= idx || t.pinned);
    };
    if (group === 'split') {
      setSplitTabs((prev) => {
        const next = pruneRight(prev);
        if (splitActiveTabIdRef.current && !next.some((t) => t.id === splitActiveTabIdRef.current)) {
          setSplitActiveTabId(tabId);
        }
        return next;
      });
    } else {
      setOpenTabs((prev) => {
        const next = pruneRight(prev);
        if (activeTabIdRef.current && !next.some((t) => t.id === activeTabIdRef.current)) {
          setActiveTabId(tabId);
        }
        return next;
      });
    }
  }, []);

  const closeSplitGroup = useCallback(() => {
    setSplitTabs([]);
    setSplitActiveTabId(null);
    setFocusedGroup('primary');
  }, []);

  // Toggle VS Code Split Editor Right (⌘\)
  const handleToggleSplit = useCallback(() => {
    if (splitTabs.length > 0) {
      closeSplitGroup();
      return;
    }
    const candidate =
      openTabs.find((t) => t.id !== activeTabId) ||
      openTabs.find((t) => t.id === activeTabId) ||
      null;
    if (!candidate) return;
    setSplitTabs([candidate]);
    setSplitActiveTabId(candidate.id);
    setFocusedGroup('split');
  }, [splitTabs.length, openTabs, activeTabId, closeSplitGroup]);

  // Close a VS Code Tab in Primary Group
  const closedTabsRef = useRef<{ tab: EditorTab; group: 'primary' | 'split' }[]>([]);
  const navHistoryRef = useRef<{
    primary: { stack: EditorTab[]; index: number };
    split: { stack: EditorTab[]; index: number };
  }>({
    primary: { stack: [], index: -1 },
    split: { stack: [], index: -1 },
  });
  const isNavigatingHistoryRef = useRef(false);
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);
  const shortcutToastTimerRef = useRef<number | null>(null);

  const showShortcutToast = useCallback((msg: string) => {
    setShortcutToast(msg);
    if (shortcutToastTimerRef.current) {
      window.clearTimeout(shortcutToastTimerRef.current);
    }
    shortcutToastTimerRef.current = window.setTimeout(() => {
      setShortcutToast(null);
      shortcutToastTimerRef.current = null;
    }, 1800);
  }, []);

  // Track navigation history per editor group for Kalem Cmd+[ (Back) and Cmd+] (Forward)
  useEffect(() => {
    if (!activeTabId) return;
    if (isNavigatingHistoryRef.current) {
      isNavigatingHistoryRef.current = false;
      return;
    }
    const tab = openTabs.find((t) => t.id === activeTabId);
    if (!tab) return;
    const h = navHistoryRef.current.primary;
    if (h.stack[h.index]?.id === tab.id) return;
    const nextStack = [...h.stack.slice(0, h.index + 1), tab].slice(-50);
    navHistoryRef.current.primary = { stack: nextStack, index: nextStack.length - 1 };
  }, [activeTabId, openTabs]);

  useEffect(() => {
    if (!splitActiveTabId) return;
    if (isNavigatingHistoryRef.current) {
      isNavigatingHistoryRef.current = false;
      return;
    }
    const tab = splitTabs.find((t) => t.id === splitActiveTabId);
    if (!tab) return;
    const h = navHistoryRef.current.split;
    if (h.stack[h.index]?.id === tab.id) return;
    const nextStack = [...h.stack.slice(0, h.index + 1), tab].slice(-50);
    navHistoryRef.current.split = { stack: nextStack, index: nextStack.length - 1 };
  }, [splitActiveTabId, splitTabs]);

  const navigateHistory = useCallback(
    (delta: -1 | 1) => {
      const group: 'primary' | 'split' =
        isSplitOpenRef.current && focusedGroupRef.current === 'split' ? 'split' : 'primary';
      const h = navHistoryRef.current[group];
      const nextIdx = h.index + delta;
      if (nextIdx < 0 || nextIdx >= h.stack.length) return;
      const targetTab = h.stack[nextIdx];
      if (!targetTab) return;
      h.index = nextIdx;
      isNavigatingHistoryRef.current = true;
      openTabInGroup(targetTab, group);
    },
    [openTabInGroup]
  );

  const reopenLastClosedTab = useCallback(() => {
    const entry = closedTabsRef.current.pop();
    if (!entry) return;
    const group: 'primary' | 'split' =
      entry.group === 'split' && isSplitOpenRef.current ? 'split' : 'primary';
    openTabInGroup(entry.tab, group);
  }, [openTabInGroup]);

  const switchRelativeTab = useCallback((delta: -1 | 1) => {
    const group: 'primary' | 'split' =
      isSplitOpenRef.current && focusedGroupRef.current === 'split' ? 'split' : 'primary';
    const list = group === 'split' ? splitTabsRef.current : openTabsRef.current;
    const currentId = group === 'split' ? splitActiveTabIdRef.current : activeTabIdRef.current;
    if (list.length <= 1) return;
    const curIdx = list.findIndex((t) => t.id === currentId);
    const nextIdx = ((curIdx === -1 ? 0 : curIdx) + delta + list.length) % list.length;
    const target = list[nextIdx];
    if (!target) return;
    if (group === 'split') setSplitActiveTabId(target.id);
    else setActiveTabId(target.id);
  }, []);

  const switchTabByDigit = useCallback((digit: number) => {
    const group: 'primary' | 'split' =
      isSplitOpenRef.current && focusedGroupRef.current === 'split' ? 'split' : 'primary';
    const list = group === 'split' ? splitTabsRef.current : openTabsRef.current;
    if (list.length === 0) return;
    const idx = digit === 9 ? list.length - 1 : digit - 1;
    const target = list[idx];
    if (!target) return;
    if (group === 'split') setSplitActiveTabId(target.id);
    else setActiveTabId(target.id);
  }, []);

  const handleCopyCurrentPageLink = useCallback(() => {
    const group: 'primary' | 'split' =
      isSplitOpenRef.current && focusedGroupRef.current === 'split' ? 'split' : 'primary';
    const list = group === 'split' ? splitTabsRef.current : openTabsRef.current;
    const currentId = group === 'split' ? splitActiveTabIdRef.current : activeTabIdRef.current;
    const tab = list.find((t) => t.id === currentId);
    if (!tab) return;
    const linkText =
      tab.kind === 'note' || tab.kind === 'database' || tab.kind === 'canvas'
        ? `[[${tab.title}]]`
        : tab.title;
    void navigator.clipboard.writeText(linkText).then(
      () => {
        showShortcutToast(
          locale === 'en' ? `Copied link: ${linkText}` : `Bağlantı kopyalandı: ${linkText}`
        );
      },
      () => {}
    );
  }, [locale, showShortcutToast]);

  const handleGoUpOneLevel = useCallback(() => {
    const group: 'primary' | 'split' =
      isSplitOpenRef.current && focusedGroupRef.current === 'split' ? 'split' : 'primary';
    const list = group === 'split' ? splitTabsRef.current : openTabsRef.current;
    const currentId = group === 'split' ? splitActiveTabIdRef.current : activeTabIdRef.current;
    const tab = list.find((t) => t.id === currentId);
    if (!tab || !vault) return;

    if (tab.kind === 'note') {
      const noteId = tab.id.replace(/^note:/, '');
      const summary = vault.notes.find((n) => n.id === noteId);
      const folder = summary?.folder || '';
      // If a Base lives directly in this note's folder, jump up to that parent Base (Kalem database-row -> database)
      const parentBase = folder
        ? vault.databases.find((db) => db.sourceFolder === folder || db.id === folder)
        : undefined;
      if (parentBase) {
        openDatabase(parentBase.id, parentBase, group);
        return;
      }
      setActivePanel('explorer');
      setSidebarOpen(true);
      showShortcutToast(
        folder
          ? locale === 'en'
            ? `Folder: ${folder}`
            : `Klasör: ${folder}`
          : locale === 'en'
            ? 'Vault Root'
            : 'Vault Kök Klasörü'
      );
      return;
    }

    setActivePanel('explorer');
    setSidebarOpen(true);
  }, [vault, openDatabase, locale, showShortcutToast]);

  const closeTab = useCallback(
    (tabId: string) => {
      setOpenTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1) return prev;
        const closing = prev[idx];
        if (closing && closing.kind !== 'home') {
          closedTabsRef.current = [...closedTabsRef.current.slice(-24), { tab: closing, group: 'primary' }];
        }
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] || null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [activeTabId]
  );

  // Close a VS Code Tab in Split Group (auto-closes split pane if last tab is closed)
  const closeSplitTab = useCallback(
    (tabId: string) => {
      setSplitTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1) return prev;
        const closing = prev[idx];
        if (closing && closing.kind !== 'home') {
          closedTabsRef.current = [...closedTabsRef.current.slice(-24), { tab: closing, group: 'split' }];
        }
        const next = prev.filter((t) => t.id !== tabId);
        if (next.length === 0) {
          setSplitActiveTabId(null);
          setFocusedGroup('primary');
        } else if (splitActiveTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] || null;
          setSplitActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [splitActiveTabId]
  );

  // Lazy-load note & canvas documents whenever activeTabId or splitActiveTabId points to a restored tab
  useEffect(() => {
    const tabIds = [activeTabId, splitActiveTabId].filter(
      (id): id is string => Boolean(id)
    );
    for (const tabId of tabIds) {
      if (tabId.startsWith('note:')) {
        const noteId = tabId.replace(/^note:/, '');
        if (!loadedNotes[noteId]) {
          void client.readNote(noteId).then((doc) => {
            if (doc) {
              setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
            }
          });
        }
      } else if (tabId.startsWith('canvas:')) {
        const canvasId = tabId.replace(/^canvas:/, '');
        if (!loadedCanvases[canvasId]) {
          void client.readCanvas(canvasId).then((doc) => {
            if (doc) {
              setLoadedCanvases((prev) => ({ ...prev, [doc.id]: doc }));
            }
          });
        }
      }
    }
  }, [activeTabId, splitActiveTabId, loadedNotes, loadedCanvases, client]);

  // Persist VS Code workbench session per vault (open tabs, split tabs, layout)
  useEffect(() => {
    if (!vault || sessionRestoredRef.current !== vault.vaultPath) return;
    try {
      const key = `terracota_session_v1:${vault.vaultPath}`;
      localStorage.setItem(
        key,
        JSON.stringify({
          openTabs,
          activeTabId,
          splitTabs,
          splitActiveTabId,
          sidebarOpen,
          sidebarWidth,
          bottomPanelOpen,
          bottomPanelHeight,
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [
    vault,
    openTabs,
    activeTabId,
    splitTabs,
    splitActiveTabId,
    sidebarOpen,
    sidebarWidth,
    bottomPanelOpen,
    bottomPanelHeight,
  ]);

  // Prevent unmount flushPendingSave() from resurrecting a just-renamed, moved, or deleted note
  const suppressedNoteSaveIdsRef = useRef<Set<string>>(new Set());
  const suppressStaleNoteSave = useCallback((noteId: string) => {
    suppressedNoteSaveIdsRef.current.add(noteId);
    window.setTimeout(() => {
      suppressedNoteSaveIdsRef.current.delete(noteId);
    }, 5_000);
  }, []);

  // Initial Vault load + Session Restore + Chokidar watcher
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        index,
        info,
        profiles,
        secAvail,
        userDataDir,
        appBuild,
        loadedProfile,
        loadedIdentity,
        loadedAuth,
      ] = await Promise.all([
        client.scanVault({ showHiddenFolders }),
        client.getVaultInfo().catch(() => null),
        client.getVaultProfiles().catch(() => []),
        client.isSecretStorageAvailable().catch(() => false),
        client.getUserDataPath?.().catch(() => null) ?? Promise.resolve(null),
        client.getAppBuildInfo?.().catch(() => null) ?? Promise.resolve(null),
        client.getUserProfile?.().catch(() => null) ?? Promise.resolve(null),
        client.getDeviceIdentity?.().catch(() => null) ?? Promise.resolve(null),
        client.getAuthState?.().catch(() => null) ?? Promise.resolve(null),
      ]);
      if (!mounted) return;
      if (loadedProfile) setUserProfile(loadedProfile);
      if (loadedIdentity) setDeviceIdentity(loadedIdentity);
      if (loadedAuth) setAuthState(loadedAuth);
      if (info?.vaultKind) setVaultKind(info.vaultKind);
      setVaultProfiles(profiles);
      setSecretStorageAvailable(secAvail);
      setUserDataPath(userDataDir);
      if (appBuild) {
        setBuildInfo(appBuild);
        const savedChannel = localStorage.getItem('kalem_update_channel');
        if (!savedChannel) {
          setUpdateChannel(appBuild.defaultChannel);
        } else if (savedChannel === 'dev' && !appBuild.canUseDevChannel) {
          setUpdateChannel('stable');
        }
      }
      setVault(index);
      appendLog(
        localeRef.current === 'en'
          ? `Vault loaded: ${index.vaultName} (${index.notes.length} notes, ${index.bases.length} Bases)`
          : `Vault yüklendi: ${index.vaultName} (${index.notes.length} not, ${index.bases.length} Base)`
      );

      // Attempt to restore previous session tabs for this vault
      let restored = false;
      try {
        const raw = localStorage.getItem(`terracota_session_v1:${index.vaultPath}`);
        if (raw) {
          const saved = JSON.parse(raw) as {
            openTabs?: EditorTab[];
            activeTabId?: string | null;
            splitTabs?: EditorTab[];
            splitActiveTabId?: string | null;
            splitTabId?: string | null;
            sidebarOpen?: boolean;
            sidebarWidth?: number;
            bottomPanelOpen?: boolean;
            bottomPanelHeight?: number;
          };
          if (typeof saved.sidebarOpen === 'boolean') setSidebarOpen(saved.sidebarOpen);
          if (typeof saved.sidebarWidth === 'number') setSidebarWidth(saved.sidebarWidth);
          if (BOTTOM_PANEL_ENABLED && typeof saved.bottomPanelOpen === 'boolean') {
            setBottomPanelOpen(saved.bottomPanelOpen);
          }
          if (typeof saved.bottomPanelHeight === 'number') {
            setBottomPanelHeight(saved.bottomPanelHeight);
          }
          const noteIdSet = new Set(index.notes.map((n) => n.id));
          const baseIdSet = new Set(index.bases.map((b) => b.id));
          const canvasIdSet = new Set((index.canvases || []).map((c) => c.id));
          const filterValid = (list?: EditorTab[]) =>
            (list || []).filter((t) => {
              if (t.kind === 'note') return noteIdSet.has(t.id.replace(/^note:/, ''));
              if (t.kind === 'database') return baseIdSet.has(t.id.replace(/^db:/, ''));
              if (t.kind === 'canvas') return canvasIdSet.has(t.id.replace(/^canvas:/, ''));
              return t.kind === 'graph' || t.kind === 'settings' || t.kind === 'home';
            });
          const validTabs = normalizeTabOrder(filterValid(saved.openTabs));
          const validSplitTabs = normalizeTabOrder(filterValid(saved.splitTabs));
          if (validTabs.length > 0) {
            const nextActive =
              saved.activeTabId && validTabs.some((t) => t.id === saved.activeTabId)
                ? saved.activeTabId
                : validTabs[0].id;
            setOpenTabs(validTabs);
            setActiveTabId(nextActive);
            if (validSplitTabs.length > 0) {
              const nextSplitActive =
                saved.splitActiveTabId &&
                validSplitTabs.some((t) => t.id === saved.splitActiveTabId)
                  ? saved.splitActiveTabId
                  : validSplitTabs[0].id;
              setSplitTabs(validSplitTabs);
              setSplitActiveTabId(nextSplitActive);
            } else if (saved.splitTabId) {
              const legacy = validTabs.find((t) => t.id === saved.splitTabId);
              if (legacy) {
                setSplitTabs([legacy]);
                setSplitActiveTabId(legacy.id);
              }
            }
            restored = true;
          }
        }
      } catch {
        // fallback to default note
      }

      if (!restored && index.notes.length > 0) {
        const activeProfile = profiles.find((p) => p.path === index.vaultPath);
        const profileFavorites = activeProfile?.favoriteNoteIds?.length
          ? activeProfile.favoriteNoteIds
          : activeProfile?.pinnedNoteIds?.length
            ? activeProfile.pinnedNoteIds
            : activeProfile?.homeNoteId
              ? [activeProfile.homeNoteId]
              : [];
        const preferredFirst = profileFavorites
          .map((id) => index.notes.find((n) => n.id === id))
          .find(Boolean);
        const welcome = preferredFirst || pickDefaultWelcomeNote(index.notes);
        const doc = welcome ? await client.readNote(welcome.id) : null;
        if (mounted && doc) {
          setLoadedNotes({ [doc.id]: doc });
          const tabId = `note:${doc.id}`;
          setOpenTabs([
            { id: tabId, kind: 'note', title: doc.title, icon: doc.icon },
          ]);
          setActiveTabId(tabId);
        }
      }
      sessionRestoredRef.current = index.vaultPath;
    })();

    const unsubscribe = client.onVaultChanged(async (changedPaths) => {
      const index = await client.scanVault();
      if (!mounted) return;
      setVault(index);
      appendLog(
        localeRef.current === 'en'
          ? `External file change synced (${index.notes.length} notes)`
          : `Harici dosya değişikliği senkronlandı (${index.notes.length} not)`
      );

      const changedSet =
        changedPaths && changedPaths.length > 0
          ? new Set(
              changedPaths.map((p) =>
                p.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC')
              )
            )
          : null;

      // Refresh any currently loaded open notes whose mtime changed on disk (WS sync / external edit / Git pull),
      // and suppress stale unmount saves for notes that were remotely deleted/renamed.
      const removedNoteIds: string[] = [];
      setLoadedNotes((prev) => {
        const idsToCheck = Object.keys(prev);
        let nextMap: Record<string, NoteDocument> | null = null;
        for (const id of idsToCheck) {
          if (id.startsWith('ext::')) continue;
          const summary = index.notes.find((n) => n.id === id);
          if (!summary && changedSet && changedSet.has(id)) {
            removedNoteIds.push(id);
            suppressStaleNoteSave(id);
            if (!nextMap) nextMap = { ...prev };
            delete nextMap[id];
            continue;
          }
          if (
            summary &&
            (summary.updatedAt !== prev[id].updatedAt ||
              (changedSet && changedSet.has(id.normalize('NFC'))))
          ) {
            void client.readNote(id).then((fresh) => {
              if (!mounted || !fresh) return;
              setLoadedNotes((curr) =>
                curr[id] &&
                (fresh.updatedAt >= curr[id].updatedAt ||
                  (changedSet && changedSet.has(id)))
                  ? { ...curr, [id]: fresh }
                  : curr
              );
            });
          }
        }
        return nextMap || prev;
      });
      if (removedNoteIds.length > 0) {
        const removedTabIds = new Set(removedNoteIds.map((id) => `note:${id}`));
        setOpenTabs((prev) => prev.filter((t) => !removedTabIds.has(t.id)));
        setSplitTabs((prev) => prev.filter((t) => !removedTabIds.has(t.id)));
        setActiveTabId((curr) => (curr && removedTabIds.has(curr) ? null : curr));
        setSplitActiveTabId((curr) => (curr && removedTabIds.has(curr) ? null : curr));
        setPeekNoteId((curr) => (curr && removedNoteIds.includes(curr) ? null : curr));
      }

      // Refresh any currently loaded open canvases updated by remote Teamspace peers
      setLoadedCanvases((prev) => {
        const idsToCheck = Object.keys(prev);
        for (const id of idsToCheck) {
          const summary = index.canvases.find((c) => c.id === id);
          if (
            summary &&
            (summary.updatedAt !== prev[id].updatedAt ||
              (changedSet && changedSet.has(id.normalize('NFC'))))
          ) {
            void client.readCanvas(id).then((fresh) => {
              if (!mounted || !fresh) return;
              setLoadedCanvases((curr) =>
                curr[id] &&
                (fresh.updatedAt >= curr[id].updatedAt ||
                  (changedSet && changedSet.has(id)))
                  ? { ...curr, [id]: fresh }
                  : curr
              );
            });
          }
        }
        return prev;
      });
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [client]);

  const handleCreateNoteFromTemplate = useCallback(
    async (
      templateId: string,
      options?: {
        folderOverride?: string;
        titleOverride?: string;
        extraFrontmatter?: NoteFrontmatter;
        group?: 'primary' | 'split';
      }
    ) => {
      if (
        !canEditContentRef.current &&
        !isPrivateVaultPath(options?.folderOverride || '')
      )
        return;
      const tpl =
        templateSettings.templates.find((item) => item.id === templateId) ||
        templateSettings.templates[0];
      if (!tpl) return;
      const rendered = renderNoteTemplate(tpl, {
        now: new Date(),
        locale,
        folderOverride: options?.folderOverride,
        titleOverride: options?.titleOverride,
        extraFrontmatter: options?.extraFrontmatter,
      });
      const stampedFrontmatter = applyAutoAuthorOnCreate(
        rendered.frontmatter,
        effectiveAuthorHandle,
        autoAuthorEnabled
      );
      const created = await client.createNote({
        folder: rendered.folder,
        title: rendered.title,
        frontmatter: stampedFrontmatter,
        content: rendered.content,
      });
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      const target =
        options?.group ?? (isSplitOpenRef.current ? focusedGroupRef.current : 'primary');
      openTabInGroup(
        { id: `note:${created.id}`, kind: 'note', title: created.title, icon: created.icon },
        target
      );
      if (target === 'split') setSplitEditorMode('rich');
      else setEditorMode('rich');
    },
    [client, openTabInGroup, templateSettings, locale, effectiveAuthorHandle, autoAuthorEnabled]
  );

  const handleCreateNote = useCallback(
    async (
      folder = '',
      title?: string,
      frontmatter?: NoteFrontmatter,
      group?: 'primary' | 'split',
      options?: { skipDefaultTemplate?: boolean }
    ) => {
      if (
        !canEditContentRef.current &&
        !isPrivateVaultPath(folder || '')
      ) {
        showShortcutToast(
          locale === 'en'
            ? 'Read-only mode: cannot create page'
            : 'Salt okunur mod: yeni sayfa oluşturulamıyor'
        );
        return;
      }
      const effectiveTitle = title ?? 'New Page';
      const isGenericBlankRequest =
        !options?.skipDefaultTemplate &&
        !frontmatter &&
        (!effectiveTitle ||
          effectiveTitle === 'New Page' ||
          effectiveTitle === 'Adsız' ||
          effectiveTitle === 'Untitled');
      if (isGenericBlankRequest) {
        const defaultTpl =
          templateSettings.templates.find(
            (item) => item.id === templateSettings.defaultTemplateId
          ) || templateSettings.templates[0];
        if (defaultTpl) {
          await handleCreateNoteFromTemplate(defaultTpl.id, {
            folderOverride: folder ? folder : undefined,
            group,
          });
          return;
        }
      }

      const stampedFrontmatter = applyAutoAuthorOnCreate(
        frontmatter,
        effectiveAuthorHandle,
        autoAuthorEnabled
      );
      const created = await client.createNote({
        folder,
        title: effectiveTitle,
        frontmatter: stampedFrontmatter,
        content: '',
      });
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      const target =
        group ?? (isSplitOpenRef.current ? focusedGroupRef.current : 'primary');
      openTabInGroup(
        { id: `note:${created.id}`, kind: 'note', title: created.title, icon: created.icon },
        target
      );
      if (target === 'split') setSplitEditorMode('rich');
      else setEditorMode('rich');
    },
    [
      client,
      locale,
      openTabInGroup,
      templateSettings,
      handleCreateNoteFromTemplate,
      effectiveAuthorHandle,
      autoAuthorEnabled,
      showShortcutToast,
    ]
  );

  const handleCreateCanvas = useCallback(
    async (folder = '', name?: string, group?: 'primary' | 'split') => {
      if (!canEditContentRef.current) return;
      const effectiveName =
        name ?? (locale === 'en' ? 'New Canvas' : 'Yeni Canvas');
      const created = await client.createCanvas({ folder, name: effectiveName });
      const index = await client.scanVault();
      setVault(index);
      setLoadedCanvases((prev) => ({ ...prev, [created.id]: created }));
      openTabInGroup(
        {
          id: `canvas:${created.id}`,
          kind: 'canvas',
          title: created.name,
        },
        group
      );
    },
    [client, locale, openTabInGroup]
  );

  // Configurable ⌘N / Ctrl+N behavior (Settings -> Interface Layout / Keyboard Shortcuts)
  const handleCmdNAction = useCallback(
    (group?: 'primary' | 'split') => {
      const target =
        group ?? (isSplitOpenRef.current ? focusedGroupRef.current : 'primary');
      const action = interfacePrefs.cmdNAction;
      if (action === 'canvas') {
        void handleCreateCanvas('', undefined, target);
        return;
      }
      if (action === 'note') {
        void handleCreateNote('', undefined, undefined, target);
        return;
      }
      // 'home' (default): open Start Page / New Tab first; if already on Start Page, create a new note
      const currentActiveId =
        target === 'split' ? splitActiveTabIdRef.current : activeTabIdRef.current;
      const currentTabs =
        target === 'split' ? splitTabsRef.current : openTabsRef.current;
      const currentActive = currentActiveId
        ? currentTabs.find((tab) => tab.id === currentActiveId) || currentTabs[0] || null
        : null;
      if (!currentActive || currentActive.kind === 'home') {
        void handleCreateNote('', undefined, undefined, target);
        return;
      }
      openHomeTab(target);
    },
    [interfacePrefs.cmdNAction, handleCreateCanvas, handleCreateNote, openHomeTab]
  );

  const handleNewPageButtonAction = useCallback(
    (anchorEl?: HTMLElement, group?: 'primary' | 'split') => {
      const target = group ?? focusedGroupRef.current;
      if (interfacePrefs.newPageAction === 'picker' && anchorEl) {
        setNewPageMenu({ anchorEl, group: target });
      } else if (interfacePrefs.newPageAction === 'canvas') {
        void handleCreateCanvas('', undefined, target);
      } else if (interfacePrefs.newPageAction === 'home') {
        openHomeTab(target);
      } else {
        void handleCreateNote('', undefined, undefined, target);
      }
    },
    [interfacePrefs.newPageAction, handleCreateCanvas, handleCreateNote, openHomeTab]
  );

  // Global Kalem-Aligned Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      // Ctrl+Tab / Ctrl+Shift+Tab -> Next / Previous Tab (macOS & Win/Linux)
      if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab') {
        e.preventDefault();
        switchRelativeTab(e.shiftKey ? -1 : 1);
        return;
      }

      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const key = e.key.toLowerCase();
      const code = e.code;

      // Global Undo / Redo fallback (browser mode & Ctrl+Shift+Z on Windows/Linux)
      // when focus is not in a text input / contentEditable element.
      if ((key === 'z' || code === 'KeyZ') && !e.altKey) {
        if (!isTextEditableElement(document.activeElement)) {
          e.preventDefault();
          handleEditHistoryActionRef.current(e.shiftKey ? 'redo' : 'undo');
        }
        return;
      }
      if (
        (key === 'y' || code === 'KeyY') &&
        !e.shiftKey &&
        !e.altKey &&
        !(typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent))
      ) {
        if (!isTextEditableElement(document.activeElement)) {
          e.preventDefault();
          handleEditHistoryActionRef.current('redo');
        }
        return;
      }

      if ((key === 'p' || code === 'KeyP') && e.shiftKey && !e.altKey) {
        e.preventDefault();
        openCommandPalette();
      } else if ((key === 'p' || code === 'KeyP') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (searchOpen && paletteMode === 'files') {
          setSearchOpen(false);
        } else {
          openQuickOpen();
        }
      } else if ((key === 'k' || code === 'KeyK') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (searchOpen && paletteMode === 'files') {
          setSearchOpen(false);
        } else {
          openQuickOpen();
        }
      } else if ((e.key === '\\' || code === 'Backslash') && !e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + \ toggles Left Sidebar everywhere
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if ((e.key === '\\' || code === 'Backslash') && e.altKey && !e.shiftKey) {
        // Split Editor Right moved to Cmd/Ctrl + Opt/Alt + \
        e.preventDefault();
        handleToggleSplit();
      } else if ((key === 'l' || code === 'KeyL') && e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + Shift + L toggles Dark / Light Mode
        e.preventDefault();
        handleToggleDarkLight();
      } else if ((key === 'l' || code === 'KeyL') && !e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + L copies link to current page
        e.preventDefault();
        handleCopyCurrentPageLink();
      } else if ((e.key === '[' || code === 'BracketLeft') && !e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + [ goes back in page history
        e.preventDefault();
        navigateHistory(-1);
      } else if ((e.key === ']' || code === 'BracketRight') && !e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + ] goes forward in page history
        e.preventDefault();
        navigateHistory(1);
      } else if ((e.key === '[' || code === 'BracketLeft') && e.shiftKey && !e.altKey) {
        // Kalem / macOS: Cmd+Shift+[ -> Previous Tab
        e.preventDefault();
        switchRelativeTab(-1);
      } else if ((e.key === ']' || code === 'BracketRight') && e.shiftKey && !e.altKey) {
        // Kalem / macOS: Cmd+Shift+] -> Next Tab
        e.preventDefault();
        switchRelativeTab(1);
      } else if ((key === 'u' || code === 'KeyU') && e.shiftKey && !e.altKey) {
        // Kalem: Cmd/Ctrl + Shift + U -> Go up one level in hierarchy
        e.preventDefault();
        handleGoUpOneLevel();
      } else if ((key === 't' || code === 'KeyT') && !e.shiftKey && !e.altKey) {
        // Kalem Desktop: Cmd/Ctrl + T -> New Tab (Start Screen)
        e.preventDefault();
        openHomeTab();
      } else if ((key === 't' || code === 'KeyT') && e.shiftKey && !e.altKey) {
        // Kalem Desktop: Cmd/Ctrl + Shift + T -> Reopen Last Closed Tab
        e.preventDefault();
        reopenLastClosedTab();
      } else if ((key === 'b' || code === 'KeyB') && e.shiftKey && !e.altKey) {
        e.preventDefault();
        setShowStatusBar((v) => !v);
      } else if (BOTTOM_PANEL_ENABLED && (key === 'j' || code === 'KeyJ') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setBottomPanelOpen((v) => !v);
      } else if ((key === ',' || code === 'Comma') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        openSettingsTab();
      } else if ((key === 'f' || code === 'KeyF') && e.shiftKey && !e.altKey) {
        e.preventDefault();
        setActivePanel('search');
        setSidebarOpen(true);
      } else if ((key === 'd' || code === 'KeyD') && e.shiftKey && !e.altKey) {
        e.preventDefault();
        toggleFocusedInkMode();
      } else if ((key === 'g' || code === 'KeyG') && !e.shiftKey && !e.altKey) {
        const currentTab =
          focusedGroup === 'split'
            ? splitTabs.find((t) => t.id === splitActiveTabId)
            : openTabs.find((t) => t.id === activeTabId);
        if (currentTab?.kind === 'canvas') {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        openGraphTab(false);
      } else if ((key === 'o' || code === 'KeyO') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void handleOpenFileDialogRef.current?.();
      } else if ((key === 'n' || code === 'KeyN') && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        handleCmdNAction();
      } else if ((key === 'w' || code === 'KeyW') && !e.shiftKey && !e.altKey) {
        if (focusedGroup === 'split' && splitActiveTabId) {
          e.preventDefault();
          closeSplitTab(splitActiveTabId);
        } else if (activeTabId) {
          e.preventDefault();
          closeTab(activeTabId);
        }
      } else if (!e.shiftKey && !e.altKey) {
        // Kalem Desktop: Cmd/Ctrl + 1..8 switch to tab 1..8, Cmd/Ctrl + 9 -> last tab
        const digitMatch = code.match(/^Digit([1-9])$/);
        if (digitMatch) {
          e.preventDefault();
          switchTabByDigit(Number(digitMatch[1]));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCmdNAction,
    handleToggleDarkLight,
    handleCopyCurrentPageLink,
    handleGoUpOneLevel,
    navigateHistory,
    openHomeTab,
    reopenLastClosedTab,
    switchRelativeTab,
    switchTabByDigit,
    openGraphTab,
    openSettingsTab,
    openQuickOpen,
    openCommandPalette,
    searchOpen,
    paletteMode,
    handleToggleSplit,
    closeTab,
    closeSplitTab,
    activeTabId,
    splitActiveTabId,
    openTabs,
    splitTabs,
    focusedGroup,
    toggleFocusedInkMode,
  ]);

  const syncTwoWayRelations = useCallback(
    async (
      sourceNote: Pick<NoteSummary, 'id' | 'name' | 'title' | 'folder'>,
      prevFrontmatter: NoteFrontmatter,
      nextFrontmatter: NoteFrontmatter
    ) => {
      const currentVault = vaultRef.current;
      if (!currentVault) return;
      const syncPatches = computeTwoWayRelationSyncPatches(
        sourceNote,
        prevFrontmatter,
        nextFrontmatter,
        currentVault.bases,
        currentVault.notes
      );
      if (syncPatches.length === 0) return;

      for (const { noteId: targetId, patch } of syncPatches) {
        try {
          const targetDoc = await client.readNote(targetId);
          if (!targetDoc) continue;
          const nextTargetFm: NoteFrontmatter = {
            ...targetDoc.frontmatter,
            ...patch,
          };
          const savedTarget = await client.writeNote(targetId, {
            content: targetDoc.content,
            frontmatter: nextTargetFm,
          });
          setLoadedNotes((prev) =>
            prev[targetId] ? { ...prev, [targetId]: savedTarget } : prev
          );
        } catch (err) {
          console.error('[kalem] Two-way relation sync failed for', targetId, err);
        }
      }
    },
    [client]
  );

  const handleSaveNote = useCallback(
    async (
      noteId: string,
      content: string,
      frontmatter: NoteFrontmatter,
      source?: 'yjs'
    ) => {
      if (suppressedNoteSaveIdsRef.current.has(noteId)) return;
      if (
        !noteId.startsWith('ext::') &&
        !isPrivateVaultPath(noteId) &&
        !canEditContentRef.current
      )
        return;
      const prevSummary = !noteId.startsWith('ext::')
        ? vaultRef.current?.notes.find((n) => n.id === noteId)
        : undefined;
      if (!noteId.startsWith('ext::') && !isReplayingWorkspaceHistoryRef.current) {
        const beforeFm =
          pendingFrontmatterByNoteRef.current[noteId] ??
          loadedNotesRef.current[noteId]?.frontmatter ??
          prevSummary?.frontmatter;
        const deltas = computeFrontmatterDeltas(beforeFm, frontmatter);
        if (deltas.length > 0) {
          workspaceUndoStackRef.current.push(
            {
              kind: 'frontmatter',
              noteId,
              noteTitle:
                loadedNotesRef.current[noteId]?.title || prevSummary?.title || '',
              deltas,
              timestamp: Date.now(),
            },
            `note:${noteId}`
          );
        }
        pendingFrontmatterByNoteRef.current[noteId] = frontmatter;
      }
      const stampedFrontmatter = noteId.startsWith('ext::')
        ? frontmatter
        : applyAutoAuthorOnSave(
            frontmatter,
            effectiveAuthorHandle,
            autoAuthorEnabled
          );
      const updated = await client.writeNote(noteId, {
        content,
        frontmatter: stampedFrontmatter,
        source,
      });
      if (pendingFrontmatterByNoteRef.current[noteId] === frontmatter) {
        delete pendingFrontmatterByNoteRef.current[noteId];
      }
      setLoadedNotes((prev) => ({ ...prev, [noteId]: updated }));
      const syncTab = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === `note:${noteId}`
            ? { ...t, title: updated.title, icon: updated.icon }
            : t
        );
      setOpenTabs(syncTab);
      setSplitTabs(syncTab);
      if (!noteId.startsWith('ext::')) {
        if (prevSummary) {
          await syncTwoWayRelations(
            updated,
            prevSummary.frontmatter,
            updated.frontmatter
          );
        }
        const index = await client.scanVault();
        const fmChanged =
          prevSummary &&
          computeFrontmatterDeltas(prevSummary.frontmatter, updated.frontmatter).length > 0;
        const { finalIndex } = fmChanged
          ? await syncMainViewFoldersForNoteRef.current(updated, index)
          : { finalIndex: index };
        setVault(finalIndex);
      }
    },
    [client, effectiveAuthorHandle, autoAuthorEnabled, syncTwoWayRelations]
  );

  const handleSaveNoteRaw = useCallback(
    async (noteId: string, raw: string) => {
      if (suppressedNoteSaveIdsRef.current.has(noteId)) return;
      if (
        !noteId.startsWith('ext::') &&
        !isPrivateVaultPath(noteId) &&
        !canEditContentRef.current
      )
        return;
      const updated = await client.writeNoteRaw(noteId, raw);
      setLoadedNotes((prev) => ({ ...prev, [noteId]: updated }));
      const syncTab = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === `note:${noteId}`
            ? { ...t, title: updated.title, icon: updated.icon }
            : t
        );
      setOpenTabs(syncTab);
      setSplitTabs(syncTab);
      if (!noteId.startsWith('ext::')) {
        const index = await client.scanVault();
        setVault(index);
      }
    },
    [client]
  );

  const handleRenameNote = useCallback(
    async (noteId: string, newTitle: string) => {
      if (isUnresolvedBaseRecordId(noteId) && client.updateUnresolvedBaseRecord) {
        const prevSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
        const prevTitle = prevSummary?.title || noteId;
        const updated = await client.updateUnresolvedBaseRecord(noteId, {
          title: newTitle,
        });
        if (!updated) return;
        if (!isReplayingWorkspaceHistoryRef.current && updated.title !== prevTitle) {
          workspaceUndoStackRef.current.push(
            {
              kind: 'rename-note',
              beforeId: noteId,
              afterId: updated.id,
              beforeTitle: prevTitle,
              afterTitle: updated.title,
              isUnresolved: true,
              timestamp: Date.now(),
            },
            getActiveMutationScopeKey('__global__')
          );
        }
        const index = await client.scanVault();
        const { finalIndex } = await syncMainViewFoldersForNoteRef.current(updated, index);
        setVault(finalIndex);
        return;
      }
      const prevSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
      const prevTitle = prevSummary?.title || loadedNotesRef.current[noteId]?.title || noteId;
      const renamed = await client.renameNote(noteId, newTitle);
      if (!renamed) return;
      if (!isReplayingWorkspaceHistoryRef.current && renamed.title !== prevTitle) {
        const activeTab =
          focusedGroupRef.current === 'split'
            ? splitTabsRef.current.find((t) => t.id === splitActiveTabIdRef.current)
            : openTabsRef.current.find((t) => t.id === activeTabIdRef.current);
        const scopeKey =
          activeTab?.kind === 'database'
            ? `base:${activeTab.id.replace(/^db:/, '')}`
            : activeTab?.kind === 'note'
              ? activeTab.id
              : `note:${noteId}`;
        if (renamed.id !== noteId) {
          workspaceUndoStackRef.current.renameScope(
            `note:${noteId}`,
            `note:${renamed.id}`
          );
        }
        workspaceUndoStackRef.current.push(
          {
            kind: 'rename-note',
            beforeId: noteId,
            afterId: renamed.id,
            beforeTitle: prevTitle,
            afterTitle: renamed.title,
            timestamp: Date.now(),
          },
          scopeKey === `note:${noteId}` ? `note:${renamed.id}` : scopeKey
        );
      }
      if (renamed.id !== noteId) {
        suppressStaleNoteSave(noteId);
      }
      suppressedNoteSaveIdsRef.current.delete(renamed.id);
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        next[renamed.id] = renamed;
        return next;
      });
      const oldTabId = `note:${noteId}`;
      const newTabId = `note:${renamed.id}`;
      const renameInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: renamed.title, icon: renamed.icon }
            : t
        );
      setOpenTabs(renameInList);
      setSplitTabs(renameInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      setPeekNoteId((curr) => (curr === noteId ? renamed.id : curr));
      if (renamed.id !== noteId && favoriteNoteIdsRef.current.includes(noteId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === noteId ? renamed.id : id))
        );
      }
      const index = await client.scanVault();
      const { finalIndex } = await syncMainViewFoldersForNoteRef.current(renamed, index);
      setVault(finalIndex);
      // Reload other open notes in memory so propagated wikilink updates are reflected immediately
      const otherLoadedIds = Object.keys(loadedNotesRef.current).filter(
        (id) => id !== noteId && id !== renamed.id && !id.startsWith('ext::')
      );
      if (otherLoadedIds.length > 0) {
        void Promise.all(
          otherLoadedIds.map(async (id) => {
            const fresh = await client.readNote(id);
            return fresh ? ([id, fresh] as const) : null;
          })
        ).then((entries) => {
          const valid = entries.filter(
            (e): e is readonly [string, NoteDocument] => Boolean(e)
          );
          if (valid.length === 0) return;
          setLoadedNotes((prev) => {
            const next = { ...prev };
            for (const [id, fresh] of valid) {
              if (next[id]) next[id] = fresh;
            }
            return next;
          });
        });
      }
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleMoveNote = useCallback(
    async (noteId: string, targetFolder: string) => {
      const prevSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
      const prevFolder = prevSummary?.folder ?? loadedNotesRef.current[noteId]?.folder ?? '';
      const moved = await client.moveNote(noteId, targetFolder);
      if (!moved || moved.id === noteId) return;
      if (!isReplayingWorkspaceHistoryRef.current) {
        const activeTab =
          focusedGroupRef.current === 'split'
            ? splitTabsRef.current.find((t) => t.id === splitActiveTabIdRef.current)
            : openTabsRef.current.find((t) => t.id === activeTabIdRef.current);
        const scopeKey =
          activeTab?.kind === 'database'
            ? `base:${activeTab.id.replace(/^db:/, '')}`
            : activeTab?.kind === 'note'
              ? activeTab.id
              : `note:${noteId}`;
        workspaceUndoStackRef.current.renameScope(
          `note:${noteId}`,
          `note:${moved.id}`
        );
        workspaceUndoStackRef.current.push(
          {
            kind: 'move-note',
            beforeId: noteId,
            afterId: moved.id,
            title: moved.title,
            beforeFolder: prevFolder,
            afterFolder: moved.folder,
            timestamp: Date.now(),
          },
          scopeKey === `note:${noteId}` ? `note:${moved.id}` : scopeKey
        );
      }
      suppressStaleNoteSave(noteId);
      suppressedNoteSaveIdsRef.current.delete(moved.id);
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        next[moved.id] = moved;
        return next;
      });
      const oldTabId = `note:${noteId}`;
      const newTabId = `note:${moved.id}`;
      const moveInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: moved.title, icon: moved.icon }
            : t
        );
      setOpenTabs(moveInList);
      setSplitTabs(moveInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      setPeekNoteId((curr) => (curr === noteId ? moved.id : curr));
      if (favoriteNoteIdsRef.current.includes(noteId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === noteId ? moved.id : id))
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleDuplicateNote = useCallback(
    async (noteId: string, options?: { openTab?: boolean }) => {
      if (!canEditContentRef.current) return;
      if (isUnresolvedBaseRecordId(noteId) && client.createUnresolvedBaseRecord) {
        const existingSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
        if (!existingSummary) return;
        const copySuffix = locale === 'en' ? '(Copy)' : '(Kopya)';
        await client.createUnresolvedBaseRecord({
          folder: existingSummary.folder,
          title: `${existingSummary.title} ${copySuffix}`,
          frontmatter: {
            ...existingSummary.frontmatter,
            title: `${existingSummary.title} ${copySuffix}`,
          },
          icon: existingSummary.icon,
          cover: existingSummary.cover,
        });
        const index = await client.scanVault();
        setVault(index);
        return;
      }
      const existing = await client.readNote(noteId);
      if (!existing) return;
      const copySuffix = locale === 'en' ? '(Copy)' : '(Kopya)';
      const created = await client.createNote({
        folder: existing.folder,
        title: `${existing.title} ${copySuffix}`,
        frontmatter: {
          ...existing.frontmatter,
          title: `${existing.title} ${copySuffix}`,
        },
        content: existing.content,
      });
      await syncTwoWayRelations(created, {}, created.frontmatter);
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      if (options?.openTab !== false) {
        openTabInGroup({
          id: `note:${created.id}`,
          kind: 'note',
          title: created.title,
          icon: created.icon,
        });
      }
    },
    [client, locale, openTabInGroup, syncTwoWayRelations]
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      if (isUnresolvedBaseRecordId(noteId) && client.deleteUnresolvedBaseRecord) {
        const deletingSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
        await client.deleteUnresolvedBaseRecord(noteId);
        if (!isReplayingWorkspaceHistoryRef.current && deletingSummary) {
          workspaceUndoStackRef.current.push(
            {
              kind: 'delete-note',
              noteId: deletingSummary.id,
              title: deletingSummary.title,
              folder: deletingSummary.folder,
              content: '',
              frontmatter: deletingSummary.frontmatter,
              isUnresolved: true,
              timestamp: Date.now(),
            },
            getActiveMutationScopeKey('__global__')
          );
        }
        const index = await client.scanVault();
        setVault(index);
        return;
      }
      suppressStaleNoteSave(noteId);
      const deletingDoc = !isReplayingWorkspaceHistoryRef.current
        ? await client.readNote(noteId)
        : null;
      const deletingSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
      if (deletingSummary) {
        await syncTwoWayRelations(deletingSummary, deletingSummary.frontmatter, {});
      }
      await client.deleteNote(noteId);
      if (!isReplayingWorkspaceHistoryRef.current && deletingDoc) {
        const scopeKey = getActiveMutationScopeKey(`note:${deletingDoc.id}`);
        workspaceUndoStackRef.current.push(
          {
            kind: 'delete-note',
            noteId: deletingDoc.id,
            title: deletingDoc.title,
            folder: deletingDoc.folder,
            content: deletingDoc.content,
            frontmatter: deletingDoc.frontmatter,
            timestamp: Date.now(),
          },
          scopeKey
        );
      }
      closeTab(`note:${noteId}`);
      closeSplitTab(`note:${noteId}`);
      setPeekNoteId((curr) => (curr === noteId ? null : curr));
      if (favoriteNoteIdsRef.current.includes(noteId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.filter((id) => id !== noteId)
        );
      }
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
      const index = await client.scanVault();
      setVault(index);
    },
    [client, closeTab, closeSplitTab, syncTwoWayRelations, handleSetFavoriteNoteIds]
  );

  const applyFolderPathRemap = useCallback(
    (oldPath: string, newPath: string) => {
      const remapRel = (p: string): string =>
        p === oldPath
          ? newPath
          : p.startsWith(`${oldPath}/`)
            ? `${newPath}${p.slice(oldPath.length)}`
            : p;
      const remapTabId = (id: string): string => {
        if (id.startsWith('note:')) return `note:${remapRel(id.slice(5))}`;
        if (id.startsWith('canvas:')) return `canvas:${remapRel(id.slice(7))}`;
        if (id.startsWith('db:')) return `db:${remapRel(id.slice(3))}`;
        return id;
      };
      const remapTabs = (list: EditorTab[]) =>
        list.map((t) => {
          const nextId = remapTabId(t.id);
          return nextId === t.id ? t : { ...t, id: nextId };
        });

      setOpenTabs(remapTabs);
      setSplitTabs(remapTabs);
      setActiveTabId((curr) => (curr ? remapTabId(curr) : curr));
      setSplitActiveTabId((curr) => (curr ? remapTabId(curr) : curr));
      setPeekNoteId((curr) => (curr ? remapRel(curr) : curr));
      if (favoriteNoteIdsRef.current.length > 0) {
        const nextFavs = favoriteNoteIdsRef.current.map(remapRel);
        if (nextFavs.some((id, i) => id !== favoriteNoteIdsRef.current[i])) {
          void handleSetFavoriteNoteIds(nextFavs);
        }
      }

      setLoadedNotes((prev) => {
        const next: Record<string, NoteDocument> = {};
        for (const [id, doc] of Object.entries(prev)) {
          const nextId = remapRel(id);
          next[nextId] =
            nextId === id
              ? doc
              : {
                  ...doc,
                  id: nextId,
                  path: nextId,
                  folder: remapRel(doc.folder),
                };
        }
        return next;
      });

      setLoadedCanvases((prev) => {
        const next: Record<string, CanvasDocument> = {};
        for (const [id, doc] of Object.entries(prev)) {
          const nextId = remapRel(id);
          next[nextId] =
            nextId === id
              ? doc
              : {
                  ...doc,
                  id: nextId,
                  path: nextId,
                  folder: remapRel(doc.folder),
                };
        }
        return next;
      });
    },
    [handleSetFavoriteNoteIds]
  );

  const handleRenameFolder = useCallback(
    async (folderPath: string, newName: string) => {
      const res = await client.renameFolder(folderPath, newName);
      if (!res || res.oldPath === res.newPath) return;
      applyFolderPathRemap(res.oldPath, res.newPath);
      const index = await client.scanVault();
      setVault(index);
    },
    [client, applyFolderPathRemap]
  );

  const handleMoveFolder = useCallback(
    async (folderPath: string, targetFolder: string) => {
      if (!client.moveFolder) return;
      const res = await client.moveFolder(folderPath, targetFolder);
      if (!res || res.oldPath === res.newPath) return;
      applyFolderPathRemap(res.oldPath, res.newPath);
      const index = await client.scanVault();
      setVault(index);
    },
    [client, applyFolderPathRemap]
  );

  const [windowExternalDropActive, setWindowExternalDropActive] = useState(false);

  const handleImportExternalDrop = useCallback(
    async (dataTransfer: DataTransfer, targetFolder = '') => {
      const cleanTarget = targetFolder.replace(/^\/+|\/+$/g, '');
      if (
        vaultKind === 'team' &&
        !vaultIdentity.canEditContent &&
        !isPrivateVaultPath(cleanTarget)
      ) {
        showShortcutToast(
          locale === 'en'
            ? 'Viewers can only import external files into Private/'
            : 'İzleyici rolü dışarıdan dosyaları yalnızca Private/ klasörüne aktarabilir'
        );
        return;
      }

      try {
        let result: import('@shared/types').ExternalImportResult | null = null;
        const nativePaths = extractNativePathsFromDrop(
          dataTransfer,
          client.getPathForFile
        );
        if (nativePaths.length > 0 && client.importExternalPaths) {
          result = await client.importExternalPaths(nativePaths, cleanTarget);
        } else if (client.importExternalFiles) {
          const entries = await extractFallbackEntriesFromDrop(dataTransfer);
          if (entries.length > 0) {
            result = await client.importExternalFiles(entries, cleanTarget);
          }
        }

        if (!result) return;

        const importedCount =
          result.importedNotes.length +
          result.importedCanvases.length +
          result.importedBases.length +
          result.importedFolders.length;

        if (importedCount === 0 && result.importedAssets.length === 0) {
          showShortcutToast(
            locale === 'en'
              ? 'Nothing to import'
              : 'İçe aktarılacak uygun öğe bulunamadı'
          );
          return;
        }

        const index = await client.scanVault();
        setVault(index);

        if (result.firstOpenedTarget) {
          if (result.firstOpenedTarget.kind === 'note') {
            void openNote(result.firstOpenedTarget.id);
          } else if (result.firstOpenedTarget.kind === 'canvas') {
            void openCanvas(result.firstOpenedTarget.id);
          } else if (result.firstOpenedTarget.kind === 'base') {
            openDatabase(result.firstOpenedTarget.id);
          } else if (result.firstOpenedTarget.kind === 'file') {
            const filePath = result.firstOpenedTarget.id;
            const fileName = filePath.split('/').pop() || filePath;
            openFile({ path: filePath, name: fileName });
          }
        }

        const parts: string[] = [];
        if (result.importedFolders.length > 0) {
          parts.push(
            locale === 'en'
              ? `${result.importedFolders.length} folder${result.importedFolders.length > 1 ? 's' : ''}`
              : `${result.importedFolders.length} klasör`
          );
        }
        if (result.importedNotes.length > 0) {
          parts.push(
            locale === 'en'
              ? `${result.importedNotes.length} page${result.importedNotes.length > 1 ? 's' : ''}`
              : `${result.importedNotes.length} sayfa`
          );
        }
        if (result.importedCanvases.length > 0) {
          parts.push(
            locale === 'en'
              ? `${result.importedCanvases.length} canvas${result.importedCanvases.length > 1 ? 'es' : ''}`
              : `${result.importedCanvases.length} canvas`
          );
        }
        if (result.importedBases.length > 0) {
          parts.push(
            locale === 'en'
              ? `${result.importedBases.length} base${result.importedBases.length > 1 ? 's' : ''}`
              : `${result.importedBases.length} base`
          );
        }
        if (parts.length === 0 && result.importedAssets.length > 0) {
          parts.push(
            locale === 'en'
              ? `${result.importedAssets.length} file${result.importedAssets.length > 1 ? 's' : ''}`
              : `${result.importedAssets.length} dosya`
          );
        }
        const destLabel = cleanTarget ? ` → ${cleanTarget}/` : '';
        showShortcutToast(
          locale === 'en'
            ? `Imported ${parts.join(', ')}${destLabel}`
            : `İçe aktarıldı: ${parts.join(', ')}${destLabel}`
        );
      } catch (err) {
        console.error('[kalem] External import failed:', err);
        showShortcutToast(
          locale === 'en'
            ? 'Failed to import dropped files'
            : 'Sürüklenen öğeler içe aktarılamadı'
        );
      }
    },
    [
      client,
      vaultKind,
      vaultIdentity.canEditContent,
      locale,
      showShortcutToast,
      openNote,
      openCanvas,
      openDatabase,
    ]
  );

  const handleDeleteFolder = useCallback(
    async (folderPath: string) => {
      await client.deleteFolder(folderPath);
      const keep = (list: EditorTab[]) =>
        list.filter(
          (t) =>
            t.id !== `db:${folderPath}` &&
            !t.id.startsWith(`note:${folderPath}/`)
        );
      setOpenTabs(keep);
      setSplitTabs((prev) => {
        const next = keep(prev);
        if (next.length === 0) {
          setSplitActiveTabId(null);
          setFocusedGroup('primary');
        }
        return next;
      });
      if (
        activeTabId === `db:${folderPath}` ||
        activeTabId?.startsWith(`note:${folderPath}/`)
      ) {
        setActiveTabId(null);
      }
      if (
        splitActiveTabId === `db:${folderPath}` ||
        splitActiveTabId?.startsWith(`note:${folderPath}/`)
      ) {
        setSplitActiveTabId(null);
      }
      setPeekNoteId((curr) => (curr?.startsWith(`${folderPath}/`) ? null : curr));
      if (
        favoriteNoteIdsRef.current.some(
          (id) => id === folderPath || id.startsWith(`${folderPath}/`)
        )
      ) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.filter(
            (id) => id !== folderPath && !id.startsWith(`${folderPath}/`)
          )
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleOpenMemberPage = useCallback(
    async (
      memberRef: string,
      opts?: { peek?: boolean; fallbackLabel?: string }
    ) => {
      if (!vault) return;
      const cleanRef = memberRef.trim().replace(/^@/, '');
      const refKey = normalizeNoteMatchKey(cleanRef);
      const labelKey = opts?.fallbackLabel
        ? normalizeNoteMatchKey(opts.fallbackLabel)
        : '';

      const findMember = (list: typeof vault.members) =>
        list.find(
          (m) =>
            m.id === memberRef ||
            m.handle.toLowerCase() === cleanRef.toLowerCase() ||
            (refKey && normalizeNoteMatchKey(m.name) === refKey) ||
            (labelKey && normalizeNoteMatchKey(m.name) === labelKey)
        );

      const openTarget = async (noteId: string) => {
        if (opts?.peek) {
          await openPeekNote(noteId);
        } else {
          await openNote(noteId);
        }
      };

      const matchedMember = findMember(vault.members);
      const existingNote = matchedMember
        ? resolveMemberNote(vault.notes, matchedMember)
        : resolveNoteByTarget(vault.notes, cleanRef) ||
          (opts?.fallbackLabel
            ? resolveNoteByTarget(vault.notes, opts.fallbackLabel)
            : undefined);

      if (existingNote) {
        if (
          matchedMember &&
          matchedMember.noteId !== existingNote.id &&
          client.updateMember
        ) {
          void client
            .updateMember({ id: matchedMember.id, noteId: existingNote.id })
            .then(() => client.scanVault())
            .then((idx) => setVault(idx))
            .catch(() => {});
        }
        await openTarget(existingNote.id);
        return;
      }

      // Re-scan once before creating to avoid duplicates
      const freshVault = await client.scanVault();
      setVault(freshVault);

      const freshMember = findMember(freshVault.members) || matchedMember;
      const freshNote = freshMember
        ? resolveMemberNote(freshVault.notes, freshMember)
        : resolveNoteByTarget(freshVault.notes, cleanRef) ||
          (opts?.fallbackLabel
            ? resolveNoteByTarget(freshVault.notes, opts.fallbackLabel)
            : undefined);

      if (freshNote) {
        if (
          freshMember &&
          freshMember.noteId !== freshNote.id &&
          client.updateMember
        ) {
          void client
            .updateMember({ id: freshMember.id, noteId: freshNote.id })
            .then(() => client.scanVault())
            .then((idx) => setVault(idx))
            .catch(() => {});
        }
        await openTarget(freshNote.id);
        return;
      }

      const createTitle =
        freshMember?.name || opts?.fallbackLabel?.trim() || cleanRef;
      if (!createTitle) return;

      const created = await client.createNote({
        folder: freshMember ? 'Members' : '',
        title: createTitle,
        frontmatter: freshMember
          ? {
              handle: freshMember.handle,
              permission: freshMember.permission,
              status: freshMember.status,
              ...(freshMember.email ? { email: freshMember.email } : {}),
              ...(freshMember.color ? { color: freshMember.color } : {}),
              ...(freshMember.avatar || freshMember.icon
                ? { icon: freshMember.avatar || freshMember.icon }
                : {}),
            }
          : {},
        content: '',
      });

      if (created?.id) {
        if (freshMember && client.updateMember) {
          try {
            await client.updateMember({
              id: freshMember.id,
              noteId: created.id,
            });
          } catch {
            // non-fatal
          }
        }
        const refreshed = await client.scanVault();
        setVault(refreshed);
        await openTarget(created.id);
      }
    },
    [vault, client, openNote, openPeekNote]
  );

  const handleNavigateWikilink = useCallback(
    async (target: string, sourceFolder?: string, opts?: { peek?: boolean }) => {
      if (!vault) return;
      const cleanTarget = decodeHtmlEntities(target).trim().normalize('NFC');
      if (!cleanTarget) return;

      const dispatchHeadingScroll = (noteId: string, headingText: string) => {
        if (!headingText) return;
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('kalem:scroll-to-heading', {
              detail: { noteId, headingIndex: -1, headingText },
            })
          );
        }, 120);
      };

      const hashIdx = cleanTarget.indexOf('#');
      const headingPart = hashIdx >= 0 ? cleanTarget.slice(hashIdx + 1).trim() : '';
      const pagePartRaw = (hashIdx >= 0 ? cleanTarget.slice(0, hashIdx) : cleanTarget)
        .replace(/^note:/i, '')
        .replace(/^base:/i, '')
        .replace(/^canvas:/i, '')
        .trim();

      // Same-page heading / TOC anchor (`#Section`)
      if (!pagePartRaw && headingPart) {
        const currentTabId =
          isSplitOpenRef.current && focusedGroupRef.current === 'split'
            ? splitActiveTabIdRef.current
            : activeTabIdRef.current;
        if (currentTabId?.startsWith('note:')) {
          const currentNoteId = currentTabId.slice('note:'.length);
          window.dispatchEvent(
            new CustomEvent('kalem:scroll-to-heading', {
              detail: { noteId: currentNoteId, headingIndex: -1, headingText: headingPart },
            })
          );
        }
        return;
      }

      const lookupTarget = pagePartRaw || cleanTarget;

      if (isMembersBaseSource(lookupTarget, vault.membersBase)) {
        openMembersTab();
        return;
      }

      const foundBase = resolveBaseByTarget(vault.bases, lookupTarget);
      if (foundBase) {
        openDatabase(foundBase.id, foundBase);
        return;
      }

      const foundCanvas = resolveCanvasByTarget(vault.canvases, lookupTarget);
      if (foundCanvas) {
        openCanvas(foundCanvas.id);
        return;
      }

      const found = resolveNoteByTarget(vault.notes, lookupTarget);
      if (found) {
        if (opts?.peek) {
          await openPeekNote(found.id);
        } else {
          await openNote(found.id);
          dispatchHeadingScroll(found.id, headingPart);
        }
        return;
      }

      const targetKey = normalizeNoteMatchKey(lookupTarget);
      const matchedMember = vault.members.find(
        (m) =>
          normalizeNoteMatchKey(m.name) === targetKey ||
          m.handle.toLowerCase() === lookupTarget.replace(/^@/, '').toLowerCase()
      );
      if (matchedMember) {
        await handleOpenMemberPage(matchedMember.id, { peek: opts?.peek });
        return;
      }

      // Re-scan vault before creating a new note to prevent duplicates when a page
      // already exists in any folder or was recently synced externally (e.g. iCloud).
      const freshVault = await client.scanVault();
      setVault(freshVault);

      const freshBase = resolveBaseByTarget(freshVault.bases, lookupTarget);
      if (freshBase) {
        openDatabase(freshBase.id, freshBase);
        return;
      }

      const freshCanvas = resolveCanvasByTarget(freshVault.canvases, lookupTarget);
      if (freshCanvas) {
        openCanvas(freshCanvas.id);
        return;
      }

      const freshNote = resolveNoteByTarget(freshVault.notes, lookupTarget);
      if (freshNote) {
        if (opts?.peek) {
          await openPeekNote(freshNote.id);
        } else {
          await openNote(freshNote.id);
          dispatchHeadingScroll(freshNote.id, headingPart);
        }
        return;
      }

      const rawCreate = lookupTarget.replace(/\.md$/i, '').trim();
      if (!rawCreate) return;
      const pathParts = rawCreate
        .split(/[\\/]/)
        .map((p) => p.trim())
        .filter((p) => p && p !== '.' && p !== '..');
      if (pathParts.length === 0) return;
      const createFolder =
        pathParts.length > 1
          ? pathParts.slice(0, -1).join('/')
          : (sourceFolder ?? '').replace(/^\/+|\/+$/g, '');
      const createTitle = pathParts[pathParts.length - 1];
      if (!createTitle) return;
      await handleCreateNote(createFolder, createTitle, undefined, undefined, {
        skipDefaultTemplate: true,
      });
    },
    [
      vault,
      client,
      openDatabase,
      openCanvas,
      openNote,
      openPeekNote,
      handleCreateNote,
      handleOpenMemberPage,
    ]
  );

  const applyMainViewFolderMoves = useCallback(
    async (
      basesToSync: DatabaseConfig[],
      initialIndex: VaultIndex,
      preferredNoteId?: string
    ): Promise<{ finalIndex: VaultIndex; movedPrimaryNote: NoteDocument | null }> => {
      let finalIndex = initialIndex;
      let movedPrimaryNote: NoteDocument | null = null;
      if (basesToSync.length === 0) {
        return { finalIndex, movedPrimaryNote };
      }
      let movedAny = false;
      const movedIdPairs: Array<{ fromId: string; moved: NoteDocument }> = [];

      for (const ownerBase of basesToSync) {
        const moves = computeMainViewFolderMoves(ownerBase, finalIndex.notes);
        for (const mv of moves) {
          if (isUnresolvedBaseRecordId(mv.noteId) && client.updateUnresolvedBaseRecord) {
            await client.updateUnresolvedBaseRecord(mv.noteId, {
              folder: mv.targetFolder,
            });
            movedAny = true;
          } else if (client.moveNote) {
            const moved = await client.moveNote(mv.noteId, mv.targetFolder);
            if (moved) {
              movedAny = true;
              movedIdPairs.push({ fromId: mv.noteId, moved });
              if (!preferredNoteId || mv.noteId === preferredNoteId) {
                movedPrimaryNote = moved;
              }
              if (moved.id !== mv.noteId) {
                suppressStaleNoteSave(mv.noteId);
                workspaceUndoStackRef.current.renameScope(
                  `note:${mv.noteId}`,
                  `note:${moved.id}`
                );
                workspaceUndoStackRef.current.remapNoteId(mv.noteId, moved.id);
              }
            }
          }
        }
        if (movedAny) {
          finalIndex = await client.scanVault();
        }
      }

      if (movedIdPairs.length > 0) {
        const idMap = new Map(movedIdPairs.map((p) => [p.fromId, p.moved]));
        setLoadedNotes((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const [fromId, moved] of idMap.entries()) {
            if (next[fromId]) {
              delete next[fromId];
              next[moved.id] = moved;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        const remapTabs = (list: EditorTab[]) =>
          list.map((t) => {
            if (t.kind !== 'note') return t;
            const rawId = t.id.replace(/^note:/, '');
            const moved = idMap.get(rawId);
            return moved
              ? { ...t, id: `note:${moved.id}`, title: moved.title, icon: moved.icon }
              : t;
          });
        setOpenTabs(remapTabs);
        setSplitTabs(remapTabs);
        setActiveTabId((curr) => {
          if (!curr || !curr.startsWith('note:')) return curr;
          const moved = idMap.get(curr.replace(/^note:/, ''));
          return moved ? `note:${moved.id}` : curr;
        });
        setSplitActiveTabId((curr) => {
          if (!curr || !curr.startsWith('note:')) return curr;
          const moved = idMap.get(curr.replace(/^note:/, ''));
          return moved ? `note:${moved.id}` : curr;
        });
        setPeekNoteId((curr) => {
          if (!curr) return curr;
          const moved = idMap.get(curr);
          return moved ? moved.id : curr;
        });
        const favs = favoriteNoteIdsRef.current;
        if (favs.some((id) => idMap.has(id))) {
          void handleSetFavoriteNoteIds(
            favs.map((id) => idMap.get(id)?.id ?? id)
          );
        }
      }

      return { finalIndex, movedPrimaryNote };
    },
    [client, suppressStaleNoteSave, handleSetFavoriteNoteIds]
  );

  const syncMainViewFoldersForNote = useCallback(
    async (
      note: { id: string; folder: string; frontmatter: NoteFrontmatter },
      initialIndex: VaultIndex
    ) => {
      const matchingMainBases = initialIndex.databases.filter(
        (b) => (b.mainViewId || b.folderPerRecord) && noteMatchesBase(note, b)
      );
      const { finalIndex, movedPrimaryNote } = await applyMainViewFolderMoves(
        matchingMainBases,
        initialIndex,
        note.id
      );
      return {
        finalIndex,
        finalNote: movedPrimaryNote ?? ('content' in note ? (note as NoteDocument) : null),
      };
    },
    [applyMainViewFolderMoves]
  );
  syncMainViewFoldersForNoteRef.current = syncMainViewFoldersForNote;

  const handleUpdateRecordFrontmatter = useCallback(
    async (noteId: string, patch: Partial<NoteFrontmatter>) => {
      if (!canEditContentRef.current) return;
      if (isUnresolvedBaseRecordId(noteId) && client.updateUnresolvedBaseRecord) {
        const existingSummary = vaultRef.current?.notes.find((n) => n.id === noteId);
        if (!existingSummary) return;
        const mergedFm: NoteFrontmatter = { ...existingSummary.frontmatter };
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === undefined) {
            delete mergedFm[k];
          } else {
            mergedFm[k] = v;
          }
        }
        if (!isReplayingWorkspaceHistoryRef.current) {
          const deltas = computeFrontmatterDeltas(existingSummary.frontmatter, mergedFm);
          if (deltas.length > 0) {
            workspaceUndoStackRef.current.push(
              {
                kind: 'frontmatter',
                noteId,
                noteTitle: existingSummary.title || '',
                deltas,
                isUnresolved: true,
                timestamp: Date.now(),
              },
              getActiveMutationScopeKey('__global__')
            );
          }
        }
        const nextFm = applyAutoAuthorOnSave(
          mergedFm,
          effectiveAuthorHandle,
          autoAuthorEnabled
        );
        await client.updateUnresolvedBaseRecord(noteId, { frontmatter: nextFm });
        const index = await client.scanVault();
        const updatedSummary = index.notes.find((n) => n.id === noteId);
        const { finalIndex } = updatedSummary
          ? await syncMainViewFoldersForNote(updatedSummary, index)
          : { finalIndex: index };
        setVault(finalIndex);
        return;
      }
      const existing = await client.readNote(noteId);
      if (!existing) return;
      const mergedFm: NoteFrontmatter = { ...existing.frontmatter };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined) {
          delete mergedFm[k];
        } else {
          mergedFm[k] = v;
        }
      }
      if (!isReplayingWorkspaceHistoryRef.current) {
        const deltas = computeFrontmatterDeltas(existing.frontmatter, mergedFm);
        if (deltas.length > 0) {
          const scopeKey = getActiveMutationScopeKey(`note:${noteId}`);
          workspaceUndoStackRef.current.push(
            {
              kind: 'frontmatter',
              noteId,
              noteTitle: existing.title || '',
              deltas,
              timestamp: Date.now(),
            },
            scopeKey
          );
        }
      }
      const nextFm = applyAutoAuthorOnSave(
        mergedFm,
        effectiveAuthorHandle,
        autoAuthorEnabled
      );
      const updated = await client.writeNote(noteId, {
        content: existing.content,
        frontmatter: nextFm,
      });
      delete pendingFrontmatterByNoteRef.current[noteId];
      setLoadedNotes((prev) => (prev[noteId] ? { ...prev, [noteId]: updated } : prev));
      await syncTwoWayRelations(updated, existing.frontmatter, updated.frontmatter);
      const index = await client.scanVault();
      const { finalIndex } = await syncMainViewFoldersForNote(updated, index);
      setVault(finalIndex);
    },
    [client, effectiveAuthorHandle, autoAuthorEnabled, syncTwoWayRelations, syncMainViewFoldersForNote]
  );

  const vaultFolderPaths = useMemo(() => {
    const out: string[] = [];
    const walk = (nodes: VaultIndex['tree']) => {
      for (const n of nodes) {
        if (n.type === 'folder') {
          out.push(n.path);
          if (n.children?.length) walk(n.children);
        }
      }
    };
    if (vault?.tree) walk(vault.tree);
    return out;
  }, [vault?.tree]);

  const executeActionButton = useCallback(
    async (
      button: ActionButtonConfig,
      overrides?: {
        folderOverrides?: Record<string, string>;
        inputOverrides?: Record<string, string>;
      }
    ) => {
      const folderOverrides = overrides?.folderOverrides;
      const inputOverrides = overrides?.inputOverrides;
      if (!vaultRef.current || !canEditContentRef.current) return;
      setRunningButtonId(button.id);
      let deletedCount = 0;
      let updatedCount = 0;
      let createdFoldersCount = 0;
      let createdNotesCount = 0;
      const pipelineCtx = createEmptyPipelineContext();
      let customToastMessage: string | undefined;
      let stopped = false;
      let currentNotes = vaultRef.current.notes;
      let currentTree = vaultRef.current.tree;
      const currentBases = vaultRef.current.databases;

      const runActionList = async (list: ButtonAction[]): Promise<void> => {
        for (let stepIdx = 0; stepIdx < list.length; stepIdx++) {
          if (stopped) return;
          const action = list[stepIdx];
          const stepNum = stepIdx + 1;

          if (action.type === 'delete-base-records') {
            const resolvedValue = resolveActionParams(action.value, pipelineCtx);
            const matched = findMatchingNotesInBases(
              currentBases,
              currentNotes,
              action.baseIds,
              action.propertyKey,
              action.operator,
              resolvedValue
            );
            for (const note of matched) {
              await handleDeleteNote(note.id);
              deletedCount += 1;
            }
            recordStepOutput(pipelineCtx, stepNum, {
              count: matched.length,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
            currentTree = refreshed.tree;
          } else if (action.type === 'delete-folder') {
            const rawFolder =
              action.folder === PREV_FOLDER_TOKEN
                ? pipelineCtx.prev.folder || ''
                : resolveActionParams(action.folder, pipelineCtx);
            const targetFolder = rawFolder.trim().replace(/^\/+|\/+$/g, '');
            let stepDeleted = 0;
            if (targetFolder) {
              const latestTree = vaultRef.current?.tree ?? currentTree;
              const onlyIfEmpty = action.onlyIfEmpty ?? true;
              const canDelete =
                !onlyIfEmpty || isFolderEmptyInTree(latestTree, targetFolder);
              if (canDelete) {
                await handleDeleteFolder(targetFolder);
                deletedCount += 1;
                stepDeleted += 1;
                let latestIndex = await client.scanVault();
                setVault(latestIndex);
                currentNotes = latestIndex.notes;
                currentTree = latestIndex.tree;

                if (action.recursive) {
                  let parent = getParentFolderPath(targetFolder);
                  while (parent && isFolderEmptyInTree(currentTree, parent)) {
                    await handleDeleteFolder(parent);
                    deletedCount += 1;
                    stepDeleted += 1;
                    latestIndex = await client.scanVault();
                    setVault(latestIndex);
                    currentNotes = latestIndex.notes;
                    currentTree = latestIndex.tree;
                    parent = getParentFolderPath(parent);
                  }
                }
              }
            }
            recordStepOutput(pipelineCtx, stepNum, {
              count: stepDeleted,
              folder: targetFolder || undefined,
            });
          } else if (action.type === 'update-base-property') {
            const resolvedFilterVal = resolveActionParams(action.value, pipelineCtx);
            const resolvedTargetVal = resolveActionParams(
              action.targetValue,
              pipelineCtx
            );
            const matched = findMatchingNotesInBases(
              currentBases,
              currentNotes,
              action.baseIds,
              action.propertyKey,
              action.operator,
              resolvedFilterVal
            );
            for (const note of matched) {
              await handleUpdateRecordFrontmatter(note.id, {
                [action.targetPropertyKey]: resolvedTargetVal,
              });
              updatedCount += 1;
            }
            recordStepOutput(pipelineCtx, stepNum, {
              count: matched.length,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'create-folder-with-templates') {
            const resolvedParent =
              action.parentFolder === PREV_FOLDER_TOKEN
                ? pipelineCtx.prev.folder || ''
                : resolveActionParams(action.parentFolder, pipelineCtx);
            const rawFolderName =
              folderOverrides?.[action.id] ??
              resolveActionParams(action.folderName, pipelineCtx);
            const resolvedName = resolveFolderNameTemplate(rawFolderName).trim();
            if (!resolvedName) continue;
            await client.createFolder(resolvedParent, resolvedName);
            createdFoldersCount += 1;
            const targetFolder = resolvedParent
              ? `${resolvedParent}/${resolvedName}`
              : resolvedName;

            let lastCreatedNoteId: string | undefined;
            let lastCreatedNoteTitle: string | undefined;
            let stepCreatedNotes = 0;

            for (const tplId of action.templateIds) {
              const tpl = templateSettings.templates.find((t) => t.id === tplId);
              if (!tpl) continue;
              const rendered = renderNoteTemplate(tpl, {
                now: new Date(),
                locale,
                folderOverride: targetFolder,
              });
              const stampedFrontmatter = applyAutoAuthorOnCreate(
                rendered.frontmatter,
                effectiveAuthorHandle,
                autoAuthorEnabled
              );
              const created = await client.createNote({
                folder: targetFolder,
                title: rendered.title,
                frontmatter: stampedFrontmatter,
                content: rendered.content,
              });
              createdNotesCount += 1;
              stepCreatedNotes += 1;
              lastCreatedNoteId = created.id;
              lastCreatedNoteTitle = created.title;
              setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
              if (action.openCreatedNotes !== false) {
                const targetGroup = isSplitOpenRef.current
                  ? focusedGroupRef.current
                  : 'primary';
                openTabInGroup(
                  {
                    id: `note:${created.id}`,
                    kind: 'note',
                    title: created.title,
                    icon: created.icon,
                  },
                  targetGroup
                );
              }
            }
            recordStepOutput(pipelineCtx, stepNum, {
              folder: targetFolder,
              noteId: lastCreatedNoteId,
              noteTitle: lastCreatedNoteTitle,
              count: stepCreatedNotes,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'create-note') {
            const resolvedFolder =
              action.folder === PREV_FOLDER_TOKEN
                ? pipelineCtx.prev.folder || ''
                : resolveActionParams(action.folder, pipelineCtx);
            const rawTitle = resolveActionParams(action.title, pipelineCtx);
            const resolvedTitle = resolveFolderNameTemplate(rawTitle || 'Yeni Not');
            const resolvedContent = resolveActionParams(action.content, pipelineCtx);
            const stampedFrontmatter = applyAutoAuthorOnCreate(
              {},
              effectiveAuthorHandle,
              autoAuthorEnabled
            );
            const created = await client.createNote({
              folder: resolvedFolder,
              title: resolvedTitle,
              frontmatter: stampedFrontmatter,
              content: resolvedContent,
            });
            createdNotesCount += 1;
            setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
            if (action.openInTab !== false) {
              const targetGroup = isSplitOpenRef.current
                ? focusedGroupRef.current
                : 'primary';
              openTabInGroup(
                {
                  id: `note:${created.id}`,
                  kind: 'note',
                  title: created.title,
                  icon: created.icon,
                },
                targetGroup
              );
            }
            recordStepOutput(pipelineCtx, stepNum, {
              folder: resolvedFolder,
              noteId: created.id,
              noteTitle: created.title,
              count: 1,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'create-note-from-template') {
            if (!action.templateId) continue;
            const resolvedFolder =
              action.folderOverride === PREV_FOLDER_TOKEN
                ? pipelineCtx.prev.folder
                : resolveActionParams(action.folderOverride, pipelineCtx) || undefined;
            const resolvedTitle =
              resolveActionParams(action.titleOverride, pipelineCtx).trim() || undefined;
            const tpl = templateSettings.templates.find(
              (t) => t.id === action.templateId
            );
            await handleCreateNoteFromTemplate(action.templateId, {
              folderOverride: resolvedFolder,
              titleOverride: resolvedTitle,
            });
            createdNotesCount += 1;
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
            const newest = refreshed.notes.find(
              (n) =>
                (!resolvedFolder || n.folder === resolvedFolder) &&
                (!resolvedTitle || n.title === resolvedTitle)
            );
            recordStepOutput(pipelineCtx, stepNum, {
              folder: resolvedFolder ?? newest?.folder,
              noteId: newest?.id,
              noteTitle: resolvedTitle ?? newest?.title ?? tpl?.name,
              count: 1,
            });
          } else if (action.type === 'open-base') {
            const targetBaseId =
              action.baseId === PREV_BASE_TOKEN
                ? pipelineCtx.prev.baseId
                : action.baseId;
            if (targetBaseId) {
              openDatabase(targetBaseId);
              const b = currentBases.find((item) => item.id === targetBaseId);
              recordStepOutput(pipelineCtx, stepNum, {
                baseId: targetBaseId,
                baseName: b?.name,
              });
            }
          } else if (action.type === 'open-note') {
            const targetNoteId =
              action.noteId === PREV_NOTE_TOKEN
                ? pipelineCtx.prev.noteId
                : action.noteId;
            if (targetNoteId) {
              openNote(targetNoteId);
              const n = currentNotes.find((item) => item.id === targetNoteId);
              recordStepOutput(pipelineCtx, stepNum, {
                noteId: targetNoteId,
                noteTitle: n?.title,
                folder: n?.folder,
              });
            }
          } else if (action.type === 'open-canvas') {
            const targetCanvasId =
              action.canvasId === PREV_CANVAS_TOKEN
                ? pipelineCtx.prev.canvasId
                : action.canvasId;
            if (targetCanvasId) {
              await openCanvas(targetCanvasId);
              const c = (vaultRef.current?.canvases || []).find(
                (item) => item.id === targetCanvasId
              );
              recordStepOutput(pipelineCtx, stepNum, {
                canvasId: targetCanvasId,
                canvasName: c?.name,
                folder: c?.folder,
              });
            }
          } else if (action.type === 'show-toast') {
            const msg = resolveActionParams(action.message, pipelineCtx).trim();
            if (msg) customToastMessage = msg;
          } else if (action.type === 'ask-input') {
            const val =
              inputOverrides?.[action.id] ??
              resolveActionParams(action.defaultValue, pipelineCtx);
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { input: val },
              action.outputVar
            );
          } else if (action.type === 'text-block') {
            const resolved = resolveActionParams(action.text, pipelineCtx);
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { result: resolved, input: resolved },
              action.outputVar
            );
          } else if (action.type === 'set-variable') {
            const resolved = resolveActionParams(action.value, pipelineCtx);
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { result: resolved },
              action.varName
            );
          } else if (action.type === 'get-clipboard') {
            let clipText = '';
            try {
              if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
                clipText = await navigator.clipboard.readText();
              }
            } catch {
              clipText = '';
            }
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { result: clipText, input: clipText },
              action.outputVar
            );
          } else if (action.type === 'copy-to-clipboard') {
            const resolved = resolveActionParams(action.value, pipelineCtx);
            try {
              if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(resolved);
              }
            } catch {
              // ignore clipboard permission errors
            }
            recordStepOutput(pipelineCtx, stepNum, { result: resolved });
          } else if (action.type === 'count-items') {
            const resolved = resolveActionParams(action.source, pipelineCtx);
            const count = countItemsInText(resolved, action.mode);
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { count, result: String(count) },
              action.outputVar
            );
          } else if (action.type === 'get-urls') {
            const resolved = resolveActionParams(action.source, pipelineCtx);
            const urls = extractUrlsFromText(resolved);
            const joined = urls.join('\n');
            recordStepOutput(
              pipelineCtx,
              stepNum,
              { result: joined, count: urls.length, matchedLinks: joined },
              action.outputVar
            );
          } else if (action.type === 'comment') {
            // Comment blocks are documentation-only and skipped at runtime.
          } else if (action.type === 'mention-members') {
            const targetId =
              action.targetNoteId === PREV_NOTE_TOKEN
                ? pipelineCtx.prev.noteId
                : action.targetNoteId;
            if (!targetId) continue;
            const doc = await client.readNote(targetId);
            if (!doc) continue;
            const mentionsStr = formatMemberMentions(
              vaultRef.current?.members || [],
              action.includeAll,
              action.memberHandles
            );
            const msg = resolveActionParams(action.message, pipelineCtx).trim();
            const rawLine = [mentionsStr, msg].filter(Boolean).join(' ');
            const formattedLine =
              action.asTask !== false ? `- [ ] ${rawLine}` : rawLine;
            const existing = doc.content || '';
            const nextContent =
              action.position === 'prepend'
                ? existing.trim()
                  ? `${formattedLine}\n\n${existing}`
                  : formattedLine
                : existing.trim()
                  ? `${existing.trimEnd()}\n${formattedLine}`
                  : formattedLine;
            const saved = await client.writeNote(targetId, {
              content: nextContent,
              frontmatter: doc.frontmatter,
            });
            setLoadedNotes((prev) => ({ ...prev, [targetId]: saved }));
            recordStepOutput(pipelineCtx, stepNum, {
              noteId: targetId,
              noteTitle: saved.title,
              folder: saved.folder,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'append-to-note') {
            const targetId =
              action.targetNoteId === PREV_NOTE_TOKEN
                ? pipelineCtx.prev.noteId
                : action.targetNoteId;
            if (!targetId) continue;
            const doc = await client.readNote(targetId);
            if (!doc) continue;
            const text = resolveActionParams(action.content, pipelineCtx).trim();
            if (!text) continue;
            const formattedLine = action.asTask ? `- [ ] ${text}` : text;
            const existing = doc.content || '';
            const nextContent =
              action.position === 'prepend'
                ? existing.trim()
                  ? `${formattedLine}\n\n${existing}`
                  : formattedLine
                : existing.trim()
                  ? `${existing.trimEnd()}\n${formattedLine}`
                  : formattedLine;
            const saved = await client.writeNote(targetId, {
              content: nextContent,
              frontmatter: doc.frontmatter,
            });
            setLoadedNotes((prev) => ({ ...prev, [targetId]: saved }));
            recordStepOutput(pipelineCtx, stepNum, {
              noteId: targetId,
              noteTitle: saved.title,
              folder: saved.folder,
            });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'if-condition') {
            const passed = evaluateLogicGroup(
              action.logicMode,
              action.conditions,
              pipelineCtx
            );
            const branch = passed ? action.thenActions : action.elseActions;
            if (branch.length > 0) {
              await runActionList(branch);
            }
            recordStepOutput(pipelineCtx, stepNum, {
              result: pipelineCtx.prev.result ?? '',
            });
          } else if (action.type === 'stop-flow') {
            const msg = resolveActionParams(action.message, pipelineCtx).trim();
            if (msg) customToastMessage = msg;
            stopped = true;
            return;
          } else if (action.type === 'collect-links') {
            const targetId =
              action.targetNoteId === PREV_NOTE_TOKEN
                ? pipelineCtx.prev.noteId
                : action.targetNoteId;
            if (!targetId) continue;

            const scopedBases =
              action.scope === 'bases'
                ? currentBases.filter((b) => action.baseIds.includes(b.id))
                : [];
            const scopedNotes =
              action.scope === 'bases'
                ? currentNotes.filter((n) =>
                    scopedBases.some((b) => noteMatchesBase(n, b))
                  )
                : currentNotes;
            const scopedNoteIds = new Set(scopedNotes.map((n) => n.id));

            const linesOut: string[] = [];
            const seenTargets = new Set<string>();

            if (action.linkFilter === 'unlinked') {
              const unlinkedMap = vaultRef.current?.unlinkedMentions || {};
              for (const [mentionedNoteId, entries] of Object.entries(unlinkedMap)) {
                const mentionedNote = currentNotes.find((n) => n.id === mentionedNoteId);
                const mentionedTitle = mentionedNote?.title || mentionedNoteId;
                for (const entry of entries) {
                  if (!scopedNoteIds.has(entry.sourceId)) continue;
                  const dedupeKey = `${mentionedTitle.toLowerCase()}::${
                    action.deduplicate !== false ? '' : entry.sourceId
                  }`;
                  if (action.deduplicate !== false && seenTargets.has(dedupeKey)) continue;
                  seenTargets.add(dedupeKey);
                  if (action.format === 'plain') {
                    linesOut.push(`- [[${mentionedTitle}]]`);
                  } else if (action.format === 'tasks') {
                    linesOut.push(`- [ ] [[${mentionedTitle}]] — [[${entry.sourceTitle}]]`);
                  } else {
                    linesOut.push(`- [[${mentionedTitle}]] — [[${entry.sourceTitle}]]`);
                  }
                }
              }
            } else {
              for (const n of scopedNotes) {
                if (n.id === targetId) continue;
                const doc = await client.readNote(n.id);
                if (!doc) continue;
                const found = extractMatchingLinksFromMarkdown(
                  doc.content || '',
                  currentNotes,
                  action.linkFilter,
                  { bases: currentBases, canvases: vaultRef.current?.canvases || [] }
                );
                for (const item of found) {
                  const dedupeKey = item.target.toLowerCase();
                  if (action.deduplicate !== false && seenTargets.has(dedupeKey)) continue;
                  seenTargets.add(dedupeKey);
                  const displayLink = item.isWikilink
                    ? `[[${item.target}]]`
                    : `[${item.label || item.target}](${item.target})`;
                  if (action.format === 'plain') {
                    linesOut.push(`- ${displayLink}`);
                  } else if (action.format === 'tasks') {
                    linesOut.push(`- [ ] ${displayLink} — [[${n.title}]]`);
                  } else {
                    linesOut.push(`- ${displayLink} — [[${n.title}]]`);
                  }
                }
              }
            }

            const targetDoc = await client.readNote(targetId);
            if (targetDoc) {
              const blockText =
                linesOut.length > 0
                  ? linesOut.join('\n')
                  : locale === 'en'
                    ? '_No matching links found._'
                    : '_Eşleşen bağlantı bulunamadı._';
              const existing = targetDoc.content || '';
              const nextContent = existing.trim()
                ? `${existing.trimEnd()}\n\n${blockText}`
                : blockText;
              const saved = await client.writeNote(targetId, {
                content: nextContent,
                frontmatter: targetDoc.frontmatter,
              });
              setLoadedNotes((prev) => ({ ...prev, [targetId]: saved }));
              recordStepOutput(pipelineCtx, stepNum, {
                count: linesOut.length,
                noteId: targetId,
                noteTitle: saved.title,
                folder: saved.folder,
              });
              const refreshed = await client.scanVault();
              setVault(refreshed);
              currentNotes = refreshed.notes;
            }
          } else if (action.type === 'clean-links') {
            const scopedBases =
              action.scope === 'bases'
                ? currentBases.filter((b) => action.baseIds.includes(b.id))
                : [];
            const scopedNotes =
              action.scope === 'bases'
                ? currentNotes.filter((n) =>
                    scopedBases.some((b) => noteMatchesBase(n, b))
                  )
                : currentNotes;
            let cleanedTotal = 0;
            for (const n of scopedNotes) {
              const doc = await client.readNote(n.id);
              if (!doc) continue;
              const res = cleanLinksInMarkdown(
                doc.content || '',
                currentNotes,
                action.linkFilter,
                action.mode,
                { bases: currentBases, canvases: vaultRef.current?.canvases || [] }
              );
              if (res.count > 0 && res.content !== doc.content) {
                const saved = await client.writeNote(n.id, {
                  content: res.content,
                  frontmatter: doc.frontmatter,
                });
                setLoadedNotes((prev) => ({ ...prev, [n.id]: saved }));
                cleanedTotal += res.count;
              }
            }
            updatedCount += cleanedTotal;
            recordStepOutput(pipelineCtx, stepNum, { count: cleanedTotal });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'link-unlinked-mentions') {
            const scopedBases =
              action.scope === 'bases'
                ? currentBases.filter((b) => action.baseIds.includes(b.id))
                : [];
            const scopedNoteIds = new Set(
              (action.scope === 'bases'
                ? currentNotes.filter((n) =>
                    scopedBases.some((b) => noteMatchesBase(n, b))
                  )
                : currentNotes
              ).map((n) => n.id)
            );
            const unlinkedMap = vaultRef.current?.unlinkedMentions || {};
            let linkedTotal = 0;
            for (const [mentionedId, entries] of Object.entries(unlinkedMap)) {
              const mentionedNote = currentNotes.find((n) => n.id === mentionedId);
              if (!mentionedNote) continue;
              const uniqueSources = Array.from(
                new Set(entries.map((e) => e.sourceId))
              ).filter((sid) => scopedNoteIds.has(sid));
              for (const sourceId of uniqueSources) {
                const doc = await client.readNote(sourceId);
                if (!doc) continue;
                const nextContent = linkFirstUnlinkedMention(
                  doc.content || '',
                  mentionedNote.title,
                  getNoteLinkTarget(mentionedNote)
                );
                if (nextContent !== doc.content) {
                  const saved = await client.writeNote(sourceId, {
                    content: nextContent,
                    frontmatter: doc.frontmatter,
                  });
                  setLoadedNotes((prev) => ({ ...prev, [sourceId]: saved }));
                  linkedTotal += 1;
                }
              }
            }
            updatedCount += linkedTotal;
            recordStepOutput(pipelineCtx, stepNum, { count: linkedTotal });
            const refreshed = await client.scanVault();
            setVault(refreshed);
            currentNotes = refreshed.notes;
          } else if (action.type === 'find-notes-containing') {
            const resolvedQuery = resolveActionParams(
              action.query,
              pipelineCtx
            ).trim();
            const scopedBases =
              action.scope === 'bases'
                ? currentBases.filter((b) => action.baseIds.includes(b.id))
                : [];
            const resolvedTargetFolder =
              action.scope === 'folder'
                ? action.folderPath === PREV_FOLDER_TOKEN
                  ? pipelineCtx.prev.folder || ''
                  : resolveActionParams(action.folderPath || '', pipelineCtx)
                : '';
            const scopedNotes =
              action.scope === 'bases'
                ? currentNotes.filter((n) =>
                    scopedBases.some((b) => noteMatchesBase(n, b))
                  )
                : action.scope === 'folder'
                  ? currentNotes.filter((n) =>
                      noteMatchesFolderScope(
                        n.folder,
                        resolvedTargetFolder,
                        action.includeSubfolders !== false
                      )
                    )
                  : currentNotes;

            const matchedNotes: NoteSummary[] = [];
            if (resolvedQuery) {
              for (const n of scopedNotes) {
                const doc = await client.readNote(n.id);
                if (!doc) continue;
                if (
                  noteContentMatchesQuery(n, doc.content || '', resolvedQuery, {
                    searchIn: action.searchIn,
                    caseSensitive: action.caseSensitive,
                  })
                ) {
                  matchedNotes.push(n);
                }
              }
            }

            const outputs = formatMatchedNotesOutput(matchedNotes);
            recordStepOutput(pipelineCtx, stepNum, outputs);

            if (action.eachActions?.length && matchedNotes.length > 0) {
              const savedPrev = { ...pipelineCtx.prev };
              for (const matchedNote of matchedNotes) {
                if (stopped) break;
                pipelineCtx.prev = {
                  ...savedPrev,
                  noteId: matchedNote.id,
                  noteTitle: matchedNote.title,
                  folder: matchedNote.folder,
                };
                await runActionList(action.eachActions);
              }
              pipelineCtx.prev = { ...pipelineCtx.prev, ...savedPrev };
            }
          } else if (action.type === 'find-folders-containing') {
            const resolvedQuery = resolveActionParams(
              action.query,
              pipelineCtx
            ).trim();
            const parentFilter = resolveActionParams(
              action.parentFolder || '',
              pipelineCtx
            ).trim();
            const allFolders = Array.from(
              new Set(
                [
                  ...vaultFolderPaths,
                  ...currentNotes.map((n) => n.folder),
                ].filter(Boolean)
              )
            ).filter((f) =>
              parentFilter
                ? noteMatchesFolderScope(f, parentFilter, true)
                : true
            );

            const matchedFolders: string[] = [];
            if (resolvedQuery) {
              if (action.matchTarget === 'note_content') {
                const matchedSet = new Set<string>();
                for (const n of currentNotes) {
                  if (!n.folder) continue;
                  if (
                    parentFilter &&
                    !noteMatchesFolderScope(n.folder, parentFilter, true)
                  ) {
                    continue;
                  }
                  if (matchedSet.has(n.folder)) continue;
                  const doc = await client.readNote(n.id);
                  if (!doc) continue;
                  if (
                    noteContentMatchesQuery(n, doc.content || '', resolvedQuery, {
                      searchIn: 'title_and_content',
                      caseSensitive: action.caseSensitive,
                    })
                  ) {
                    matchedSet.add(n.folder);
                    matchedFolders.push(n.folder);
                  }
                }
              } else {
                for (const f of allFolders) {
                  if (folderMatchesQuery(f, resolvedQuery, action.caseSensitive)) {
                    matchedFolders.push(f);
                  }
                }
              }
            }

            const outputs = formatMatchedFoldersOutput(matchedFolders);
            recordStepOutput(pipelineCtx, stepNum, outputs);

            if (action.eachActions?.length && matchedFolders.length > 0) {
              const savedPrev = { ...pipelineCtx.prev };
              for (const folder of matchedFolders) {
                if (stopped) break;
                pipelineCtx.prev = {
                  ...savedPrev,
                  folder,
                };
                await runActionList(action.eachActions);
              }
              pipelineCtx.prev = { ...pipelineCtx.prev, ...savedPrev };
            }
          } else if (action.type === 'find-empty-folders') {
            const parentFilter = resolveActionParams(
              action.parentFolder || '',
              pipelineCtx
            ).trim();
            const latestTree = vaultRef.current?.tree ?? currentTree;
            const matchedFolders = findEmptyFoldersInTree(latestTree, {
              parentFolder: parentFilter || undefined,
              includeNestedEmpty: Boolean(action.includeNestedEmpty),
            });

            const outputs = formatMatchedFoldersOutput(matchedFolders);
            recordStepOutput(pipelineCtx, stepNum, outputs);

            if (action.eachActions?.length && matchedFolders.length > 0) {
              const savedPrev = { ...pipelineCtx.prev };
              for (const folder of matchedFolders) {
                if (stopped) break;
                pipelineCtx.prev = {
                  ...savedPrev,
                  folder,
                };
                await runActionList(action.eachActions);
              }
              pipelineCtx.prev = { ...pipelineCtx.prev, ...savedPrev };
            }
          } else if (action.type === 'find-canvases-containing') {
            const resolvedQuery = resolveActionParams(
              action.query,
              pipelineCtx
            ).trim();
            const allCanvases = vaultRef.current?.canvases || [];
            const matchedCanvases: typeof allCanvases = [];
            if (resolvedQuery) {
              for (const c of allCanvases) {
                const doc = await client.readCanvas(c.id);
                if (
                  canvasDataMatchesQuery(c, doc?.data, resolvedQuery, {
                    searchIn: action.searchIn,
                    caseSensitive: action.caseSensitive,
                  })
                ) {
                  matchedCanvases.push(c);
                }
              }
            }

            const outputs = formatMatchedCanvasesOutput(matchedCanvases);
            recordStepOutput(pipelineCtx, stepNum, outputs);

            if (action.eachActions?.length && matchedCanvases.length > 0) {
              const savedPrev = { ...pipelineCtx.prev };
              for (const canvas of matchedCanvases) {
                if (stopped) break;
                pipelineCtx.prev = {
                  ...savedPrev,
                  canvasId: canvas.id,
                  canvasName: canvas.name,
                  folder: canvas.folder,
                };
                await runActionList(action.eachActions);
              }
              pipelineCtx.prev = { ...pipelineCtx.prev, ...savedPrev };
            }
          } else if (action.type === 'find-bases-containing') {
            const resolvedQuery = resolveActionParams(
              action.query,
              pipelineCtx
            ).trim();
            const searchIn = action.searchIn ?? 'all';
            const matchedBases: typeof currentBases = [];
            if (resolvedQuery) {
              for (const b of currentBases) {
                let isMatch = false;
                if (
                  (searchIn === 'meta' || searchIn === 'all') &&
                  baseMetaMatchesQuery(b, resolvedQuery, action.caseSensitive)
                ) {
                  isMatch = true;
                }
                if (!isMatch && (searchIn === 'records' || searchIn === 'all')) {
                  const baseNotes = currentNotes.filter((n) =>
                    noteMatchesBase(n, b)
                  );
                  for (const n of baseNotes) {
                    const doc = await client.readNote(n.id);
                    if (
                      noteContentMatchesQuery(
                        n,
                        doc?.content || '',
                        resolvedQuery,
                        {
                          searchIn: 'title_and_content',
                          caseSensitive: action.caseSensitive,
                        }
                      )
                    ) {
                      isMatch = true;
                      break;
                    }
                  }
                }
                if (isMatch) {
                  matchedBases.push(b);
                }
              }
            }

            const outputs = formatMatchedBasesOutput(matchedBases);
            recordStepOutput(pipelineCtx, stepNum, outputs);

            if (action.eachActions?.length && matchedBases.length > 0) {
              const savedPrev = { ...pipelineCtx.prev };
              for (const base of matchedBases) {
                if (stopped) break;
                pipelineCtx.prev = {
                  ...savedPrev,
                  baseId: base.id,
                  baseName: base.name,
                };
                await runActionList(action.eachActions);
              }
              pipelineCtx.prev = { ...pipelineCtx.prev, ...savedPrev };
            }
          }
        }
      };

      try {
        await runActionList(button.actions);

        const parts: string[] = [];
        if (deletedCount > 0) {
          parts.push(
            locale === 'en' ? `${deletedCount} deleted` : `${deletedCount} dosya silindi`
          );
        }
        if (updatedCount > 0) {
          parts.push(
            locale === 'en' ? `${updatedCount} updated` : `${updatedCount} dosya güncellendi`
          );
        }
        if (createdFoldersCount > 0) {
          parts.push(
            locale === 'en'
              ? `${createdFoldersCount} folder created`
              : `${createdFoldersCount} klasör açıldı`
          );
        }
        if (createdNotesCount > 0) {
          parts.push(
            locale === 'en'
              ? `${createdNotesCount} note(s) created`
              : `${createdNotesCount} not oluşturuldu`
          );
        }
        showShortcutToast(
          customToastMessage
            ? customToastMessage
            : parts.length > 0
              ? `${button.name}: ${parts.join(', ')}`
              : locale === 'en'
                ? `${button.name}: completed`
                : `${button.name}: tamamlandı`
        );
      } catch (err) {
        console.error('Action button execution failed:', err);
        showShortcutToast(
          locale === 'en'
            ? `Failed to run "${button.name}"`
            : `"${button.name}" çalıştırılamadı`
        );
      } finally {
        setRunningButtonId(null);
      }
    },
    [
      client,
      locale,
      templateSettings.templates,
      effectiveAuthorHandle,
      autoAuthorEnabled,
      handleDeleteNote,
      handleUpdateRecordFrontmatter,
      handleCreateNoteFromTemplate,
      openDatabase,
      openNote,
      openTabInGroup,
      showShortcutToast,
    ]
  );

  const handleTriggerActionButton = useCallback(
    (button: ActionButtonConfig) => {
      if (!canEditContentRef.current) {
        showShortcutToast(
          locale === 'en'
            ? 'Read-only mode: cannot run button'
            : 'Salt okunur mod: buton çalıştırılamıyor'
        );
        return;
      }
      const needsPrompt = button.actions.some(
        (a) =>
          (a.type === 'create-folder-with-templates' && a.askFolderNameOnRun) ||
          a.type === 'ask-input'
      );
      if (button.confirmBeforeRun || needsPrompt) {
        setButtonRunModal(button);
        return;
      }
      void executeActionButton(button);
    },
    [executeActionButton, locale, showShortcutToast]
  );

  const handleSaveActionButton = useCallback((saved: ActionButtonConfig) => {
    setActionButtons((prev) => {
      const idx = prev.findIndex((b) => b.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
    setButtonEditorModal(null);
  }, []);

  const handleDuplicateActionButton = useCallback((btn: ActionButtonConfig) => {
    const now = Date.now();
    const copy: ActionButtonConfig = {
      ...btn,
      id: createActionId('btn'),
      name: `${btn.name} (Copy)`,
      actions: btn.actions.map((a) => ({ ...a, id: createActionId('act') })),
      createdAt: now,
      updatedAt: now,
    };
    setActionButtons((prev) => [...prev, copy]);
  }, []);

  const handleDeleteActionButton = useCallback((buttonId: string) => {
    setActionButtons((prev) => prev.filter((b) => b.id !== buttonId));
  }, []);

  // Clear workspace undo/redo history when switching vaults
  const currentVaultPath = vault?.vaultPath ?? null;
  useEffect(() => {
    workspaceUndoStackRef.current.clear();
    clearCanvasHistoryCache();
    pendingFrontmatterByNoteRef.current = {};
  }, [currentVaultPath]);

  const handleReplayWorkspaceHistory = useCallback(
    async (direction: 'undo' | 'redo', scopeKey?: string): Promise<boolean> => {
      if (!canEditContentRef.current) return false;
      if (isReplayingWorkspaceHistoryRef.current) return false;
      const stack = workspaceUndoStackRef.current;
      const entry =
        direction === 'undo'
          ? stack.popUndo(scopeKey)
          : stack.popRedo(scopeKey);
      if (!entry) return false;

      isReplayingWorkspaceHistoryRef.current = true;
      try {
        if (entry.kind === 'frontmatter') {
          if (
            (entry.isUnresolved || isUnresolvedBaseRecordId(entry.noteId)) &&
            client.updateUnresolvedBaseRecord
          ) {
            const existingSummary = vaultRef.current?.notes.find(
              (n) => n.id === entry.noteId
            );
            if (!existingSummary) return false;
            const restoredFm = applyFrontmatterDeltas(
              existingSummary.frontmatter,
              entry.deltas,
              direction
            );
            const nextFm = applyAutoAuthorOnSave(
              restoredFm,
              effectiveAuthorHandle,
              autoAuthorEnabled
            );
            await client.updateUnresolvedBaseRecord(entry.noteId, { frontmatter: nextFm });
            const index = await client.scanVault();
            setVault(index);
            showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
            return true;
          }
          const existing = await client.readNote(entry.noteId);
          if (!existing) return false;

          const restoredFm = applyFrontmatterDeltas(
            existing.frontmatter,
            entry.deltas,
            direction
          );
          const nextFm = applyAutoAuthorOnSave(
            restoredFm,
            effectiveAuthorHandle,
            autoAuthorEnabled
          );
          const updated = await client.writeNote(entry.noteId, {
            content: existing.content,
            frontmatter: nextFm,
          });
          delete pendingFrontmatterByNoteRef.current[entry.noteId];
          setLoadedNotes((prev) =>
            prev[entry.noteId] ? { ...prev, [entry.noteId]: updated } : prev
          );
          const syncTab = (list: EditorTab[]) =>
            list.map((t) =>
              t.id === `note:${entry.noteId}`
                ? { ...t, title: updated.title, icon: updated.icon }
                : t
            );
          setOpenTabs(syncTab);
          setSplitTabs(syncTab);
          window.dispatchEvent(
            new CustomEvent('kalemlique:frontmatter-replayed', {
              detail: {
                noteId: entry.noteId,
                frontmatter: updated.frontmatter,
                raw: updated.raw,
              },
            })
          );
          await syncTwoWayRelations(updated, existing.frontmatter, updated.frontmatter);
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        if (entry.kind === 'base-config') {
          const targetConfig = direction === 'undo' ? entry.before : entry.after;
          await client.updateDatabaseConfig(targetConfig);
          const syncDb = (list: EditorTab[]) =>
            list.map((t) =>
              t.id === `db:${targetConfig.id}`
                ? { ...t, title: targetConfig.name, icon: targetConfig.icon }
                : t
            );
          setOpenTabs(syncDb);
          setSplitTabs(syncDb);
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        if (entry.kind === 'create-note') {
          if (entry.isUnresolved || isUnresolvedBaseRecordId(entry.noteId)) {
            if (direction === 'undo') {
              await client.deleteUnresolvedBaseRecord?.(entry.noteId);
            } else if (client.createUnresolvedBaseRecord) {
              const recreated = await client.createUnresolvedBaseRecord({
                folder: entry.folder,
                title: entry.title,
                frontmatter: entry.frontmatter,
              });
              const oldId = entry.noteId;
              entry.noteId = recreated.id;
              stack.remapNoteId(oldId, recreated.id);
            }
            const index = await client.scanVault();
            setVault(index);
            showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
            return true;
          }
          if (direction === 'undo') {
            await client.deleteNote(entry.noteId);
            closeTab(`note:${entry.noteId}`);
            closeSplitTab(`note:${entry.noteId}`);
            setPeekNoteId((curr) => (curr === entry.noteId ? null : curr));
            setLoadedNotes((prev) => {
              const next = { ...prev };
              delete next[entry.noteId];
              return next;
            });
          } else {
            const recreated = await client.createNote({
              folder: entry.folder,
              title: entry.title,
              frontmatter: entry.frontmatter,
              content: entry.content,
            });
            entry.noteId = recreated.id;
            setLoadedNotes((prev) => ({ ...prev, [recreated.id]: recreated }));
          }
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        if (entry.kind === 'delete-note') {
          if (entry.isUnresolved || isUnresolvedBaseRecordId(entry.noteId)) {
            if (direction === 'undo') {
              if (client.createUnresolvedBaseRecord) {
                const restored = await client.createUnresolvedBaseRecord({
                  folder: entry.folder,
                  title: entry.title,
                  frontmatter: entry.frontmatter,
                });
                const oldId = entry.noteId;
                entry.noteId = restored.id;
                stack.remapNoteId(oldId, restored.id);
              }
            } else {
              await client.deleteUnresolvedBaseRecord?.(entry.noteId);
            }
            const index = await client.scanVault();
            setVault(index);
            showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
            return true;
          }
          if (direction === 'undo') {
            const restored = await client.createNote({
              folder: entry.folder,
              title: entry.title,
              frontmatter: entry.frontmatter,
              content: entry.content,
            });
            entry.noteId = restored.id;
            setLoadedNotes((prev) => ({ ...prev, [restored.id]: restored }));
          } else {
            await client.deleteNote(entry.noteId);
            closeTab(`note:${entry.noteId}`);
            closeSplitTab(`note:${entry.noteId}`);
            setPeekNoteId((curr) => (curr === entry.noteId ? null : curr));
            setLoadedNotes((prev) => {
              const next = { ...prev };
              delete next[entry.noteId];
              return next;
            });
          }
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        if (entry.kind === 'rename-note') {
          const fromId = direction === 'undo' ? entry.afterId : entry.beforeId;
          const toTitle = direction === 'undo' ? entry.beforeTitle : entry.afterTitle;
          if (
            (entry.isUnresolved || isUnresolvedBaseRecordId(fromId)) &&
            client.updateUnresolvedBaseRecord
          ) {
            await client.updateUnresolvedBaseRecord(fromId, { title: toTitle });
            const index = await client.scanVault();
            setVault(index);
            showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
            return true;
          }
          const renamed = await client.renameNote(fromId, toTitle);
          if (renamed) {
            if (direction === 'undo') entry.beforeId = renamed.id;
            else entry.afterId = renamed.id;
            setLoadedNotes((prev) => {
              const next = { ...prev };
              delete next[fromId];
              next[renamed.id] = renamed;
              return next;
            });
          }
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        if (entry.kind === 'move-note') {
          const fromId = direction === 'undo' ? entry.afterId : entry.beforeId;
          const toFolder = direction === 'undo' ? entry.beforeFolder : entry.afterFolder;
          const moved = await client.moveNote(fromId, toFolder);
          if (moved) {
            if (direction === 'undo') entry.beforeId = moved.id;
            else entry.afterId = moved.id;
            setLoadedNotes((prev) => {
              const next = { ...prev };
              delete next[fromId];
              next[moved.id] = moved;
              return next;
            });
          }
          const index = await client.scanVault();
          setVault(index);
          showShortcutToast(formatWorkspaceHistoryToast(entry, direction, locale));
          return true;
        }

        return false;
      } finally {
        isReplayingWorkspaceHistoryRef.current = false;
      }
    },
    [
      client,
      effectiveAuthorHandle,
      autoAuthorEnabled,
      syncTwoWayRelations,
      showShortcutToast,
      locale,
      closeTab,
      closeSplitTab,
    ]
  );

  const handleEditHistoryAction = useCallback(
    (direction: 'undo' | 'redo') => {
      const stack = workspaceUndoStackRef.current;
      const focusedTab =
        focusedGroup === 'split'
          ? splitTabs.find((t) => t.id === splitActiveTabId) ?? null
          : openTabs.find((t) => t.id === activeTabId) ?? null;
      const scopeKey =
        focusedTab?.kind === 'note'
          ? focusedTab.id
          : focusedTab?.kind === 'database'
            ? `base:${focusedTab.id.replace(/^db:/, '')}`
            : focusedTab?.kind === 'canvas'
              ? focusedTab.id
              : '__global__';
      const topEntry =
        direction === 'undo'
          ? stack.peekUndo(scopeKey)
          : stack.peekRedo(scopeKey);

      const detail: {
        direction: 'undo' | 'redo';
        topFrontmatterNoteId?: string;
        hasWorkspaceHistory?: boolean;
        activeTabType?: string;
        activeTabId?: string;
        allowFrontmatterFallback?: boolean;
      } = {
        direction,
        topFrontmatterNoteId:
          topEntry?.kind === 'frontmatter' ? topEntry.noteId : undefined,
        hasWorkspaceHistory: Boolean(topEntry),
        activeTabType: focusedTab?.kind,
        activeTabId: focusedTab?.id,
      };
      const historyEvent = new CustomEvent('kalemlique:edit-history', {
        detail,
        cancelable: true,
      });
      window.dispatchEvent(historyEvent);
      if (historyEvent.defaultPrevented) return;

      if (!detail.allowFrontmatterFallback && isTextEditableElement(document.activeElement)) {
        if (client.runWindowMenuCommand) {
          void client.runWindowMenuCommand(direction);
        } else {
          document.execCommand?.(direction);
        }
        return;
      }

      if (!scopeKey) return;
      if (direction === 'undo' ? stack.canUndo(scopeKey) : stack.canRedo(scopeKey)) {
        void handleReplayWorkspaceHistory(direction, scopeKey);
      }
    },
    [
      client,
      focusedGroup,
      openTabs,
      activeTabId,
      splitTabs,
      splitActiveTabId,
      handleReplayWorkspaceHistory,
    ]
  );
  handleEditHistoryActionRef.current = handleEditHistoryAction;

  const handleCreateDatabaseRecord = useCallback(
    async (
      folder: string,
      title: string,
      frontmatter: NoteFrontmatter,
      options?: { openPeek?: boolean }
    ) => {
      if (!canEditContentRef.current) return;
      const stampedFrontmatter = applyAutoAuthorOnCreate(
        frontmatter,
        effectiveAuthorHandle,
        autoAuthorEnabled
      );
      if (client.createUnresolvedBaseRecord && options?.openPeek !== true) {
        const createdSummary = await client.createUnresolvedBaseRecord({
          folder,
          title,
          frontmatter: stampedFrontmatter,
        });
        if (!isReplayingWorkspaceHistoryRef.current) {
          workspaceUndoStackRef.current.push(
            {
              kind: 'create-note',
              noteId: createdSummary.id,
              title: createdSummary.title,
              folder: createdSummary.folder,
              content: '',
              frontmatter: createdSummary.frontmatter,
              isUnresolved: true,
              timestamp: Date.now(),
            },
            getActiveMutationScopeKey('__global__')
          );
        }
        const index = await client.scanVault();
        setVault(index);
        return createdSummary;
      }
      const created = await client.createNote({
        folder,
        title,
        frontmatter: stampedFrontmatter,
        content: '',
      });
      await syncTwoWayRelations(created, {}, created.frontmatter);
      const index = await client.scanVault();
      const { finalIndex, finalNote } = await syncMainViewFoldersForNote(created, index);
      const resolvedFinalNote = finalNote ?? created;
      setVault(finalIndex);
      setLoadedNotes((prev) => ({ ...prev, [resolvedFinalNote.id]: resolvedFinalNote }));
      if (!isReplayingWorkspaceHistoryRef.current) {
        const scopeKey = getActiveMutationScopeKey(`note:${resolvedFinalNote.id}`);
        workspaceUndoStackRef.current.push(
          {
            kind: 'create-note',
            noteId: resolvedFinalNote.id,
            title: resolvedFinalNote.title,
            folder: resolvedFinalNote.folder,
            content: resolvedFinalNote.content,
            frontmatter: resolvedFinalNote.frontmatter,
            timestamp: Date.now(),
          },
          scopeKey
        );
      }
      if (options?.openPeek !== false) {
        setPeekNoteId(resolvedFinalNote.id);
      }
      return resolvedFinalNote;
    },
    [client, effectiveAuthorHandle, autoAuthorEnabled, syncTwoWayRelations, syncMainViewFoldersForNote]
  );

  const handleSaveCanvas = useCallback(
    async (canvasId: string, nextData: CanvasData) => {
      if (!canvasId.startsWith('ext::') && !canEditContentRef.current) return;
      const saved = await client.writeCanvas(canvasId, nextData);
      setLoadedCanvases((prev) => ({ ...prev, [canvasId]: saved }));
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleRenameCanvas = useCallback(
    async (canvasId: string, newName: string) => {
      const renamed = await client.renameCanvas(canvasId, newName);
      if (!renamed) return;
      setLoadedCanvases((prev) => {
        const next = { ...prev };
        delete next[canvasId];
        next[renamed.id] = renamed;
        return next;
      });
      const oldTabId = `canvas:${canvasId}`;
      const newTabId = `canvas:${renamed.id}`;
      const renameInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId ? { ...t, id: newTabId, title: renamed.name } : t
        );
      setOpenTabs(renameInList);
      setSplitTabs(renameInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (renamed.id !== canvasId && favoriteNoteIdsRef.current.includes(canvasId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === canvasId ? renamed.id : id))
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleMoveCanvas = useCallback(
    async (canvasId: string, targetFolder: string) => {
      if (!client.moveCanvas) return;
      const moved = await client.moveCanvas(canvasId, targetFolder);
      if (!moved || moved.id === canvasId) return;
      setLoadedCanvases((prev) => {
        const next = { ...prev };
        delete next[canvasId];
        next[moved.id] = moved;
        return next;
      });
      const oldTabId = `canvas:${canvasId}`;
      const newTabId = `canvas:${moved.id}`;
      const moveInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId ? { ...t, id: newTabId, title: moved.name } : t
        );
      setOpenTabs(moveInList);
      setSplitTabs(moveInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (favoriteNoteIdsRef.current.includes(canvasId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === canvasId ? moved.id : id))
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleDeleteCanvas = useCallback(
    async (canvasId: string) => {
      await client.deleteCanvas(canvasId);
      closeTab(`canvas:${canvasId}`);
      closeSplitTab(`canvas:${canvasId}`);
      setLoadedCanvases((prev) => {
        const next = { ...prev };
        delete next[canvasId];
        return next;
      });
      if (favoriteNoteIdsRef.current.includes(canvasId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.filter((id) => id !== canvasId)
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, closeTab, closeSplitTab, handleSetFavoriteNoteIds]
  );

  const handleUpdateDatabaseConfig = useCallback(
    async (config: DatabaseConfig) => {
      const prevConfig = vaultRef.current?.bases.find((b) => b.id === config.id);
      if (!isReplayingWorkspaceHistoryRef.current && prevConfig) {
        workspaceUndoStackRef.current.push(
          {
            kind: 'base-config',
            baseId: config.id,
            baseName: config.name,
            before: prevConfig,
            after: config,
            timestamp: Date.now(),
          },
          getActiveMutationScopeKey(`base:${config.id}`)
        );
      }
      await client.updateDatabaseConfig(config);
      const syncDb = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === `db:${config.id}`
            ? { ...t, title: config.name, icon: config.icon }
            : t
        );
      setOpenTabs(syncDb);
      setSplitTabs(syncDb);
      const index = await client.scanVault();
      const { finalIndex } =
        config.mainViewId || config.folderPerRecord
          ? await applyMainViewFolderMoves([config], index)
          : { finalIndex: index };
      setVault(finalIndex);
    },
    [client, applyMainViewFolderMoves]
  );

  const handleRenameDatabase = useCallback(
    async (baseId: string, newName: string) => {
      if (!client.renameDatabase) return;
      const renamed = await client.renameDatabase(baseId, newName);
      if (!renamed) return;
      const oldTabId = `db:${baseId}`;
      const newTabId = `db:${renamed.id}`;
      const renameInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: renamed.name, icon: renamed.icon }
            : t
        );
      setOpenTabs(renameInList);
      setSplitTabs(renameInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (renamed.id !== baseId && favoriteNoteIdsRef.current.includes(baseId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === baseId ? renamed.id : id))
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleMoveDatabase = useCallback(
    async (baseId: string, targetFolder: string) => {
      if (!client.moveDatabase) return;
      const moved = await client.moveDatabase(baseId, targetFolder);
      if (!moved || moved.id === baseId) return;
      const oldTabId = `db:${baseId}`;
      const newTabId = `db:${moved.id}`;
      const moveInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: moved.name, icon: moved.icon }
            : t
        );
      setOpenTabs(moveInList);
      setSplitTabs(moveInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (favoriteNoteIdsRef.current.includes(baseId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) => (id === baseId ? moved.id : id))
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleDeleteDatabase = useCallback(
    async (baseId: string) => {
      if (!client.deleteDatabase) return;
      await client.deleteDatabase(baseId);
      closeTab(`db:${baseId}`);
      closeSplitTab(`db:${baseId}`);
      if (favoriteNoteIdsRef.current.includes(baseId)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.filter((id) => id !== baseId)
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, closeTab, closeSplitTab, handleSetFavoriteNoteIds]
  );

  const handleRenameFile = useCallback(
    async (filePath: string, newName: string) => {
      if (!client.renameVaultFile) return;
      const res = await client.renameVaultFile(filePath, newName);
      if (!res || res.newPath === res.oldPath) return;
      const oldTabId = `file:${res.oldPath}`;
      const newTabId = `file:${res.newPath}`;
      const nextName = res.newPath.split('/').pop() || newName;
      const renameInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId ? { ...t, id: newTabId, title: nextName } : t
        );
      setOpenTabs(renameInList);
      setSplitTabs(renameInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (favoriteNoteIdsRef.current.includes(res.oldPath)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) =>
            id === res.oldPath ? res.newPath : id
          )
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleMoveFile = useCallback(
    async (filePath: string, targetFolder: string) => {
      if (!client.moveVaultFile) return;
      const res = await client.moveVaultFile(filePath, targetFolder);
      if (!res || res.newPath === res.oldPath) return;
      const oldTabId = `file:${res.oldPath}`;
      const newTabId = `file:${res.newPath}`;
      const nextName = res.newPath.split('/').pop() || res.newPath;
      const moveInList = (list: EditorTab[]) =>
        list.map((t) =>
          t.id === oldTabId ? { ...t, id: newTabId, title: nextName } : t
        );
      setOpenTabs(moveInList);
      setSplitTabs(moveInList);
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      if (splitActiveTabId === oldTabId) setSplitActiveTabId(newTabId);
      if (favoriteNoteIdsRef.current.includes(res.oldPath)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.map((id) =>
            id === res.oldPath ? res.newPath : id
          )
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId, splitActiveTabId, handleSetFavoriteNoteIds]
  );

  const handleDeleteFile = useCallback(
    async (filePath: string) => {
      if (!client.deleteVaultFile) return;
      await client.deleteVaultFile(filePath);
      closeTab(`file:${filePath}`);
      closeSplitTab(`file:${filePath}`);
      if (favoriteNoteIdsRef.current.includes(filePath)) {
        void handleSetFavoriteNoteIds(
          favoriteNoteIdsRef.current.filter((id) => id !== filePath)
        );
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, closeTab, closeSplitTab, handleSetFavoriteNoteIds]
  );

  const applySwitchedVault = useCallback(
    async (newIndex: VaultIndex, options?: { skipDefaultNote?: boolean }) => {
      // Prevent session persistence effect from overwriting the target vault's saved session with []
      sessionRestoredRef.current = null;
      setRolePreview(null);
      setVault(newIndex);
      setOpenTabs([]);
      setSplitTabs([]);
      setLoadedNotes({});
      setLoadedCanvases({});
      setActiveTabId(null);
      setSplitActiveTabId(null);
      setFocusedGroup('primary');
      setPeekNoteId(null);

      let restored = false;
      try {
        const raw = localStorage.getItem(`terracota_session_v1:${newIndex.vaultPath}`);
        if (raw) {
          const saved = JSON.parse(raw) as {
            openTabs?: EditorTab[];
            activeTabId?: string | null;
            splitTabs?: EditorTab[];
            splitActiveTabId?: string | null;
            splitTabId?: string | null;
          };
          const noteIdSet = new Set(newIndex.notes.map((n) => n.id));
          const baseIdSet = new Set(newIndex.bases.map((b) => b.id));
          const canvasIdSet = new Set((newIndex.canvases || []).map((c) => c.id));
          const filterValid = (list?: EditorTab[]) =>
            (list || []).filter((t) => {
              if (t.kind === 'note') return noteIdSet.has(t.id.replace(/^note:/, ''));
              if (t.kind === 'database') return baseIdSet.has(t.id.replace(/^db:/, ''));
              if (t.kind === 'canvas') return canvasIdSet.has(t.id.replace(/^canvas:/, ''));
              return t.kind === 'graph' || t.kind === 'settings' || t.kind === 'home';
            });
          const validTabs = normalizeTabOrder(filterValid(saved.openTabs));
          const validSplitTabs = normalizeTabOrder(filterValid(saved.splitTabs));
          if (validTabs.length > 0) {
            const nextActive =
              saved.activeTabId && validTabs.some((t) => t.id === saved.activeTabId)
                ? saved.activeTabId
                : validTabs[0].id;
            setOpenTabs(validTabs);
            setActiveTabId(nextActive);
            if (validSplitTabs.length > 0) {
              const nextSplitActive =
                saved.splitActiveTabId &&
                validSplitTabs.some((t) => t.id === saved.splitActiveTabId)
                  ? saved.splitActiveTabId
                  : validSplitTabs[0].id;
              setSplitTabs(validSplitTabs);
              setSplitActiveTabId(nextSplitActive);
            } else if (saved.splitTabId) {
              const legacy = validTabs.find((t) => t.id === saved.splitTabId);
              if (legacy) {
                setSplitTabs([legacy]);
                setSplitActiveTabId(legacy.id);
              }
            }
            restored = true;
          }
        }
      } catch {
        // fallback to default note
      }

      sessionRestoredRef.current = newIndex.vaultPath;
      const [info, profiles] = await Promise.all([
        client.getVaultInfo().catch(() => null),
        client.getVaultProfiles().catch(() => []),
      ]);
      if (info?.vaultKind) setVaultKind(info.vaultKind);
      setVaultProfiles(profiles);
      appendLog(
        localeRef.current === 'en'
          ? `Vault switched: ${newIndex.vaultName}`
          : `Vault değiştirildi: ${newIndex.vaultName}`
      );
      if (!restored && !options?.skipDefaultNote && newIndex.notes.length > 0) {
        const activeProfile = profiles.find((p) => p.path === newIndex.vaultPath);
        const profileFavorites = activeProfile?.favoriteNoteIds?.length
          ? activeProfile.favoriteNoteIds
          : activeProfile?.pinnedNoteIds?.length
            ? activeProfile.pinnedNoteIds
            : activeProfile?.homeNoteId
              ? [activeProfile.homeNoteId]
              : [];
        const preferredFirst = profileFavorites
          .map((id) => newIndex.notes.find((n) => n.id === id))
          .find(Boolean);
        const welcome = preferredFirst || pickDefaultWelcomeNote(newIndex.notes);
        const first = welcome ? await client.readNote(welcome.id) : null;
        if (first) {
          setLoadedNotes({ [first.id]: first });
          const tabId = `note:${first.id}`;
          setOpenTabs([
            { id: tabId, kind: 'note', title: first.title, icon: first.icon },
          ]);
          setActiveTabId(tabId);
        }
      }
    },
    [client, appendLog, normalizeTabOrder]
  );

  const handleOpenTarget = useCallback(
    async (target: ExternalOpenTarget) => {
      let currentIndex = vault;
      if (target.vaultSwitched) {
        const scanned = await client.scanVault();
        currentIndex = scanned;
        await applySwitchedVault(scanned, {
          skipDefaultNote: target.kind !== 'vault',
        });
      }

      if (target.kind === 'note') {
        await openNote(target.id);
        appendLog(
          target.externalPath
            ? localeRef.current === 'en'
              ? `Opened external file: ${target.externalPath}`
              : `Harici dosya açıldı: ${target.externalPath}`
            : localeRef.current === 'en'
              ? `Opened file: ${target.id}`
              : `Dosya açıldı: ${target.id}`
        );
      } else if (target.kind === 'canvas') {
        await openCanvas(target.id);
        appendLog(
          target.externalPath
            ? localeRef.current === 'en'
              ? `Opened external Canvas: ${target.externalPath}`
              : `Harici Canvas açıldı: ${target.externalPath}`
            : localeRef.current === 'en'
              ? `Opened Canvas: ${target.id}`
              : `Canvas açıldı: ${target.id}`
        );
      } else if (target.kind === 'base') {
        const baseMeta = currentIndex?.bases.find((b) => b.id === target.id);
        openDatabase(target.id, baseMeta);
        appendLog(
          localeRef.current === 'en'
            ? `Opened Base: ${target.id}`
            : `Base açıldı: ${target.id}`
        );
      } else if (target.kind === 'teamspace-join') {
        setDeepLinkJoinPrompt({
          spaceInput: target.spaceId || target.joinUrl || target.id,
          inviteCode: target.inviteCode,
        });
        appendLog(
          localeRef.current === 'en'
            ? `Opened Teamspace invite link: ${target.spaceId || target.id}`
            : `Teamspace davet linki açıldı: ${target.spaceId || target.id}`
        );
      }
    },
    [
      vault,
      client,
      applySwitchedVault,
      openNote,
      openCanvas,
      openDatabase,
      appendLog,
    ]
  );

  const handleOpenFileDialog = useCallback(async () => {
    const target = await client.openFileDialog?.();
    if (target) {
      await handleOpenTarget(target);
    }
  }, [client, handleOpenTarget]);

  handleOpenTargetRef.current = handleOpenTarget;
  handleOpenFileDialogRef.current = handleOpenFileDialog;

  // OS "Open With" / Dock Drop / Second-Instance live target listener
  useEffect(() => {
    const unsubscribe = client.onOpenTarget?.((target) => {
      void handleOpenTargetRef.current?.(target);
    });
    return () => {
      unsubscribe?.();
    };
  }, [client]);

  // Flush any cold-launch "Open With" file paths once the initial Vault is ready
  useEffect(() => {
    if (!vault || pendingTargetsConsumedRef.current) return;
    pendingTargetsConsumedRef.current = true;
    (async () => {
      const pending = await client.consumePendingOpenTargets?.();
      if (!pending || pending.length === 0) return;
      for (const target of pending) {
        await handleOpenTargetRef.current?.(target);
      }
    })();
  }, [vault, client]);

  const handleSwitchVault = useCallback(async () => {
    const newIndex = await client.selectVaultFolder();
    if (!newIndex) return;
    await applySwitchedVault(newIndex);
  }, [client, applySwitchedVault]);

  const handleOpenVaultProfile = useCallback(
    async (targetPath: string) => {
      const newIndex = await client.openVaultProfile(targetPath);
      if (!newIndex) return;
      await applySwitchedVault(newIndex);
    },
    [client, applySwitchedVault]
  );

  const handleUpdateVaultProfile = useCallback(
    async (payload: {
      path: string;
      newPath?: string;
      name?: string;
      kind?: VaultKind;
      favoriteNoteIds?: string[];
    }) => {
      if (!client.updateVaultProfile) return;
      const updated = await client.updateVaultProfile(payload);
      setVaultProfiles(updated);
      const nextPath = payload.newPath?.trim();
      if (vault && payload.path === vault.vaultPath) {
        if (payload.kind) {
          setVaultKind(payload.kind);
          if (payload.kind === 'personal') {
            setOpenTabs((prev) => prev.filter((t) => t.kind !== 'members'));
            setSplitTabs((prev) => prev.filter((t) => t.kind !== 'members'));
          }
          const refreshed = await client.scanVault();
          setVault(refreshed);
        }
        if (nextPath && nextPath !== payload.path) {
          const switched = await client.openVaultProfile(nextPath);
          if (switched) {
            await applySwitchedVault(switched);
          }
        }
      }
    },
    [client, vault, applySwitchedVault]
  );

  const handleRemoveVaultProfile = useCallback(
    async (targetPath: string, options?: { deleteFromDisk?: boolean }) => {
      if (!client.removeVaultProfile) return;
      const updated = await client.removeVaultProfile(targetPath, options);
      setVaultProfiles(updated);
    },
    [client]
  );

  const handleSaveUserProfile = useCallback(
    async (payload: SaveUserProfilePayload) => {
      if (!client.saveUserProfile) return;
      const saved = await client.saveUserProfile(payload);
      setUserProfile(saved);
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handlePickUserAvatar = useCallback(async () => {
    if (!client.pickUserAvatar) return null;
    return client.pickUserAvatar();
  }, [client]);

  const handleExportRecoveryKey = useCallback(async () => {
    if (!client.exportRecoveryKey) return null;
    return client.exportRecoveryKey();
  }, [client]);

  const handleImportRecoveryKey = useCallback(
    async (recoveryKey: string) => {
      if (!client.importRecoveryKey) {
        return { ok: false, error: 'Unavailable' };
      }
      const res = await client.importRecoveryKey(recoveryKey);
      if (res.ok) {
        if (res.profile) setUserProfile(res.profile);
        if (res.identity) setDeviceIdentity(res.identity);
        const index = await client.scanVault();
        setVault(index);
      }
      return res;
    },
    [client]
  );

  const handleSetDefaultHomeserver = useCallback(
    async (url: string) => {
      if (!client.setDefaultHomeserver) {
        return { ok: false, url, error: 'Unavailable' };
      }
      const res = await client.setDefaultHomeserver(url);
      if (res.ok) {
        setDeviceIdentity((prev) =>
          prev ? { ...prev, defaultHomeserver: res.url } : prev
        );
      }
      return res;
    },
    [client]
  );

  const handlePublishTeamspace = useCallback(async () => {
    if (!client.publishTeamspace) {
      return { ok: false, error: 'Serverless Teamspace publish is unavailable.' };
    }
    const res = await client.publishTeamspace();
    if (res.ok) {
      const [index, profiles] = await Promise.all([
        client.scanVault(),
        client.getVaultProfiles(),
      ]);
      setVault(index);
      setVaultProfiles(profiles);
      setVaultKind('team');
    }
    return res;
  }, [client]);

  const handleJoinTeamspaceById = useCallback(
    async (input: string, inviteCode?: string) => {
      if (!client.joinTeamspaceById) {
        return { ok: false, error: 'Unavailable' };
      }
      const res = await client.joinTeamspaceById(input, inviteCode);
      if (res.ok && res.status === 'active' && res.vaultIndex) {
        await applySwitchedVault(res.vaultIndex);
      }
      return res;
    },
    [client, applySwitchedVault]
  );

  const handleCreateTeamspaceInvite = useCallback(
    async (options?: { permission?: MemberPermissionRole; maxUses?: number }) => {
      if (!client.createTeamspaceInvite) {
        return { ok: false, error: 'Unavailable' };
      }
      return client.createTeamspaceInvite(options);
    },
    [client]
  );

  const handleAddTeamspaceMemberById = useCallback(
    async (userId: string, permission?: MemberPermissionRole) => {
      if (!client.addTeamspaceMemberById) {
        return { ok: false, error: 'Unavailable' };
      }
      const res = await client.addTeamspaceMemberById(userId, permission);
      if (res.ok) {
        const index = await client.scanVault();
        setVault(index);
      }
      return res;
    },
    [client]
  );

  const handleSyncTeamspaceNow = useCallback(async () => {
    if (!client.syncTeamspaceNow) {
      return { connected: false, rev: 0, syncing: false };
    }
    const status = await client.syncTeamspaceNow();
    setTeamspaceStatus(status);
    const index = await client.scanVault();
    setVault(index);
    return status;
  }, [client]);

  const handleListTeamspaceInvites = useCallback(async () => {
    if (!client.listTeamspaceInvites) {
      return { ok: false, invites: [], error: 'Unavailable' };
    }
    return client.listTeamspaceInvites();
  }, [client]);

  const handleRevokeTeamspaceInvite = useCallback(
    async (code: string) => {
      if (!client.revokeTeamspaceInvite) {
        return { ok: false, error: 'Unavailable' };
      }
      return client.revokeTeamspaceInvite(code);
    },
    [client]
  );

  const handleLeaveTeamspace = useCallback(async () => {
    if (!client.leaveTeamspace) {
      return { ok: false, error: 'Unavailable' };
    }
    const res = await client.leaveTeamspace();
    if (res.ok) {
      setTeamspaceStatus(null);
      const index = await client.scanVault();
      setVault(index);
    }
    return res;
  }, [client]);

  const handleDeleteTeamspace = useCallback(
    async (options?: { deleteLocalFolder?: boolean }) => {
      if (!client.deleteTeamspace) {
        return { ok: false, error: 'Unavailable' };
      }
      const res = await client.deleteTeamspace(options);
      if (res.ok) {
        setTeamspaceStatus(null);
        if (res.switchedVault) {
          await applySwitchedVault(res.switchedVault);
        } else {
          const index = await client.scanVault();
          setVault(index);
        }
      }
      return res;
    },
    [client, applySwitchedVault]
  );

  // Subscribe to live WebSocket sync status & presence updates from Electron main
  useEffect(() => {
    const unsubStatus = client.onTeamspaceStatusChanged?.((nextStatus) => {
      setTeamspaceStatus(nextStatus);
    });
    const unsubProfiles = client.onVaultProfilesChanged?.((profiles) => {
      setVaultProfiles(profiles);
    });
    return () => {
      unsubStatus?.();
      unsubProfiles?.();
    };
  }, [client]);

  const handleRefreshVaultProfiles = useCallback(() => {
    void client
      .getVaultProfiles()
      .then((profiles) => setVaultProfiles(profiles))
      .catch(() => {});
  }, [client]);

  // Refresh Saved Vaults (and discover newly approved Teamspaces) when opening Settings -> Vaults
  useEffect(() => {
    if (activeTabId !== 'settings' || settingsCategory !== 'vaults') return;
    handleRefreshVaultProfiles();
  }, [activeTabId, settingsCategory, handleRefreshVaultProfiles]);

  useEffect(() => {
    if (!vault || vaultKind !== 'team') {
      setTeamspaceStatus(null);
      return;
    }
    void client.getTeamspaceSyncStatus?.().then((s) => {
      if (s) setTeamspaceStatus(s);
    });
  }, [client, vault?.vaultPath, vaultKind, vault?.teamConfig?.spaceId]);

  useEffect(() => {
    if (vaultKind !== 'team' || !vault?.teamConfig?.spaceId) return;
    const rawActiveDocId = activeTabId?.startsWith('note:')
      ? activeTabId.slice('note:'.length)
      : activeTabId?.startsWith('canvas:')
        ? activeTabId.slice('canvas:'.length)
        : undefined;
    const activeDocId =
      rawActiveDocId && !isPrivateVaultPath(rawActiveDocId)
        ? rawActiveDocId
        : undefined;
    void client.setTeamspacePresence?.(activeDocId);
  }, [client, vaultKind, vault?.teamConfig?.spaceId, activeTabId]);

  const handleRefreshAuthState = useCallback(async () => {
    if (!client.getAuthState) return;
    const next = await client.getAuthState();
    setAuthState(next);
    const prof = await client.getUserProfile?.().catch(() => null);
    if (prof) setUserProfile(prof);
  }, [client]);

  const handleSetAuthApiUrl = useCallback(
    async (url: string) => {
      if (!client.setAuthApiUrl) {
        return { ok: false, apiUrl: url, error: 'Auth API unavailable.' };
      }
      const res = await client.setAuthApiUrl(url);
      if (res.ok) {
        setAuthState((prev) =>
          prev
            ? { ...prev, apiUrl: res.apiUrl }
            : { authenticated: false, user: null, apiUrl: res.apiUrl, pendingInvites: [] }
        );
      }
      return res;
    },
    [client]
  );

  const handleRequestAuthOtp = useCallback(
    async (email: string, reqLocale?: ResolvedLocale) => {
      if (!client.requestAuthOtp) {
        return { ok: false, error: 'Auth API unavailable.' };
      }
      return client.requestAuthOtp(email, reqLocale || locale);
    },
    [client, locale]
  );

  const handleVerifyAuthOtp = useCallback(
    async (email: string, code: string) => {
      if (!client.verifyAuthOtp) {
        return { ok: false, error: 'Auth API unavailable.' };
      }
      const res = await client.verifyAuthOtp(email, code);
      if (res.ok && res.user) {
        setAuthState((prev) => ({
          authenticated: true,
          user: res.user!,
          apiUrl:
            prev?.apiUrl || 'https://kalemlique-auth-api.uluckaymak.workers.dev',
          pendingInvites: res.pendingInvites || [],
          offline: false,
        }));
        const [prof, index] = await Promise.all([
          client.getUserProfile?.().catch(() => null) ?? Promise.resolve(null),
          client.scanVault(),
        ]);
        if (prof) setUserProfile(prof);
        setVault(index);
      }
      return res;
    },
    [client]
  );

  const handleUpdateAuthProfile = useCallback(
    async (payload: AuthProfileUpdatePayload) => {
      if (!client.updateAuthProfile) {
        return { ok: false, error: 'Auth API unavailable.' };
      }
      const res = await client.updateAuthProfile(payload);
      if (res.ok && res.user) {
        setAuthState((prev) => (prev ? { ...prev, user: res.user! } : prev));
        const [prof, index] = await Promise.all([
          client.getUserProfile?.().catch(() => null) ?? Promise.resolve(null),
          client.scanVault(),
        ]);
        if (prof) setUserProfile(prof);
        setVault(index);
      }
      return res;
    },
    [client]
  );

  const handleCheckAuthUsername = useCallback(
    async (username: string) => {
      if (!client.checkAuthUsername) {
        return { ok: false, available: false };
      }
      return client.checkAuthUsername(username);
    },
    [client]
  );

  const handleLogoutAuth = useCallback(async () => {
    if (!client.logoutAuth) return false;
    const ok = await client.logoutAuth();
    setAuthState((prev) =>
      prev
        ? { ...prev, authenticated: false, user: null, pendingInvites: [], offline: false }
        : null
    );
    return ok;
  }, [client]);

  const handleAcceptCloudInvite = useCallback(
    async (inviteToken: string) => {
      if (!client.acceptCloudInvite) {
        return { ok: false, error: 'Auth API unavailable.' };
      }
      const res = await client.acceptCloudInvite(inviteToken);
      if (res.ok) {
        setAuthState((prev) =>
          prev
            ? {
                ...prev,
                pendingInvites: prev.pendingInvites.filter(
                  (inv) => inv.token !== inviteToken
                ),
              }
            : prev
        );
        const index = await client.scanVault();
        setVault(index);
      }
      return res;
    },
    [client]
  );

  const handleRequestJoinTeam = useCallback(async () => {
    if (!client.requestJoinTeam) return null;
    const requested = await client.requestJoinTeam();
    const index = await client.scanVault();
    setVault(index);
    return requested;
  }, [client]);

  const handleSaveMembersBase = useCallback(
    async (config: DatabaseConfig) => {
      if (!client.saveMembersBase) return;
      const saved = await client.saveMembersBase(config);
      setVault((prev) => (prev ? { ...prev, membersBase: saved } : prev));
    },
    [client]
  );

  const effectiveMembersBase = useMemo(() => {
    if (!vault) return undefined;
    if (vault.membersBase) {
      return ensureMembersBaseSystemDefaults(
        vault.membersBase,
        locale,
        vault.teamConfig?.teamName
      );
    }
    if (vaultKind === 'team' || vault.members.length > 0) {
      return createDefaultMembersBaseConfig(locale, vault.teamConfig?.teamName);
    }
    return undefined;
  }, [vault, vaultKind, locale]);

  const handleSaveTeamConfig = useCallback(
    async (patch: Partial<TeamConfig>) => {
      if (!client.saveTeamConfig) return;
      const saved = await client.saveTeamConfig(patch);
      if (typeof patch.enabled === 'boolean') {
        setVaultKind(saved.enabled ? 'team' : 'personal');
        if (!saved.enabled) {
          setOpenTabs((prev) => prev.filter((t) => t.kind !== 'members'));
          setSplitTabs((prev) => prev.filter((t) => t.kind !== 'members'));
        }
      }
      const [index, profiles] = await Promise.all([
        client.scanVault(),
        client.getVaultProfiles(),
      ]);
      setVault(index);
      setVaultProfiles(profiles);
    },
    [client]
  );

  const handleCreateMember = useCallback(
    async (payload: CreateMemberPayload) => {
      if (!client.createMember) return null;
      const created = await client.createMember(payload);
      const index = await client.scanVault();
      setVault(index);
      return created;
    },
    [client]
  );

  const handleUpdateMember = useCallback(
    async (payload: UpdateMemberPayload) => {
      if (!client.updateMember) return null;
      const updated = await client.updateMember(payload);
      const index = await client.scanVault();
      setVault(index);
      return updated;
    },
    [client]
  );

  const handleUpdateMemberFrontmatter = useCallback(
    async (memberId: string, patch: Partial<NoteFrontmatter>) => {
      const target = vaultRef.current?.members.find((m) => m.id === memberId);
      if (!target) return;
      const payload = frontmatterPatchToMemberUpdate(target, patch);
      if (Object.keys(payload).length <= 1) return;
      await handleUpdateMember(payload);
    },
    [handleUpdateMember]
  );

  const handleDeleteMember = useCallback(
    async (memberId: string) => {
      if (!client.deleteMember) return false;
      const ok = await client.deleteMember(memberId);
      if (ok) {
        const index = await client.scanVault();
        setVault(index);
      }
      return ok;
    },
    [client]
  );

  const handleInviteMember = useCallback(
    async (payload: InviteMemberPayload) => {
      if (!client.inviteMember) return null;
      const invited = await client.inviteMember(payload);
      const index = await client.scanVault();
      setVault(index);
      return invited;
    },
    [client]
  );

  const handleAcceptInvite = useCallback(
    async (inviteToken?: string) => {
      if (!client.acceptInvite) return null;
      setInviteCodeError(null);
      const activated = await client.acceptInvite(inviteToken);
      if (!activated) {
        if (inviteToken) {
          setInviteCodeError(
            locale === 'en'
              ? 'Invalid or already used invite code.'
              : 'Geçersiz veya kullanılmış davet kodu.'
          );
        }
        return null;
      }
      setInviteCodeOpen(false);
      setInviteCodeDraft('');
      const index = await client.scanVault();
      setVault(index);
      return activated;
    },
    [client, locale]
  );

  const handleQuickInviteMember = useCallback(
    async (email: string) => {
      const invited = await handleInviteMember({ email, permission: 'editor' });
      if (invited && client.openExternalUrl) {
        const mail = buildInviteEmailContent({
          email: invited.email || email,
          permission: invited.permission,
          inviteToken: invited.inviteToken,
          teamName: vault?.teamConfig?.teamName || vault?.vaultName || 'Kalemlique',
          inviterName: userProfile?.displayName || vaultIdentity.member?.name,
          locale,
        });
        void client.openExternalUrl(mail.mailtoUrl);
      }
    },
    [
      handleInviteMember,
      client,
      vault?.teamConfig?.teamName,
      vault?.vaultName,
      userProfile?.displayName,
      vaultIdentity.member?.name,
      locale,
    ]
  );

  // Shared Menu Action Dispatcher (Native macOS Menu + Windows VS Code Inline MenuBar)
  const handleMenuAction = useCallback(
    (action: string) => {
      switch (action) {
        case 'new-note':
          handleCmdNAction();
          break;
        case 'new-tab':
          openHomeTab();
          break;
        case 'reopen-closed-tab':
          reopenLastClosedTab();
          break;
        case 'copy-page-link':
          handleCopyCurrentPageLink();
          break;
        case 'nav-back':
          navigateHistory(-1);
          break;
        case 'nav-forward':
          navigateHistory(1);
          break;
        case 'go-up-level':
          handleGoUpOneLevel();
          break;
        case 'new-base':
          setModal({ type: 'database', parentFolder: '' });
          setModalInput('');
          setModalIcon('database');
          break;
        case 'new-folder':
          setModal({ type: 'folder', parentFolder: '' });
          setModalInput('');
          break;
        case 'open-file':
          void handleOpenFileDialog();
          break;
        case 'switch-vault':
          void handleSwitchVault();
          break;
        case 'close-tab':
          if (focusedGroup === 'split' && splitActiveTabId) {
            closeSplitTab(splitActiveTabId);
          } else if (activeTabId) {
            closeTab(activeTabId);
          }
          break;
        case 'find-in-vault':
          setActivePanel('search');
          setSidebarOpen(true);
          break;
        case 'command-palette':
          openCommandPalette();
          break;
        case 'quick-open':
          openQuickOpen();
          break;
        case 'toggle-sidebar':
          setSidebarOpen((v) => !v);
          break;
        case 'toggle-bottom-panel':
          setBottomPanelOpen((v) => !v);
          break;
        case 'toggle-inspector':
          setInspectorOpen((v) => !v);
          break;
        case 'toggle-status-bar':
          setShowStatusBar((v) => !v);
          break;
        case 'toggle-split':
          handleToggleSplit();
          break;
        case 'open-graph':
          openGraphTab(false);
          break;
        case 'toggle-theme':
          handleToggleDarkLight();
          break;
        case 'open-settings':
          openSettingsTab('workbench');
          break;
        case 'open-shortcuts':
          openSettingsTab('shortcuts');
          break;
        case 'go-explorer':
          setActivePanel('explorer');
          setSidebarOpen(true);
          break;
        case 'go-search':
          setActivePanel('search');
          setSidebarOpen(true);
          break;
        case 'go-inbox':
          setActivePanel('inbox');
          setSidebarOpen(true);
          break;
        case 'go-tags':
          setActivePanel('tags');
          setSidebarOpen(true);
          break;
        case 'go-bases':
          setActivePanel('databases');
          setSidebarOpen(true);
          break;
        case 'edit-undo':
          handleEditHistoryAction('undo');
          break;
        case 'edit-redo':
          handleEditHistoryAction('redo');
          break;
        default:
          break;
      }
    },
    [
      activeTabId,
      splitActiveTabId,
      focusedGroup,
      closeTab,
      closeSplitTab,
      handleCmdNAction,
      openHomeTab,
      reopenLastClosedTab,
      handleCopyCurrentPageLink,
      navigateHistory,
      handleGoUpOneLevel,
      handleOpenFileDialog,
      handleSwitchVault,
      handleToggleSplit,
      handleToggleDarkLight,
      openGraphTab,
      openSettingsTab,
      openQuickOpen,
      openCommandPalette,
      handleEditHistoryAction,
    ]
  );

  const handleWindowMenuCommand = useCallback(
    (command: WindowMenuCommand) => {
      if (command === 'undo' || command === 'redo') {
        handleEditHistoryAction(command);
        return;
      }
      void client.runWindowMenuCommand?.(command);
    },
    [client, handleEditHistoryAction]
  );

  // Native Electron Application Menu IPC Actions
  useEffect(() => {
    const unsubscribe = client.onMenuAction?.(handleMenuAction);
    return () => {
      unsubscribe?.();
    };
  }, [client, handleMenuAction]);

  const handleSelectActivityPanel = (panel: ActivityPanel) => {
    if (sidebarOpen && activePanel === panel) {
      setSidebarOpen(false);
    } else {
      setActivePanel(panel);
      setSidebarOpen(true);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = modalInput.trim();
    if (!trimmed || !modal) return;

    if (modal.type === 'folder') {
      await client.createFolder(modal.parentFolder, trimmed);
      const index = await client.scanVault();
      setVault(index);
    } else {
      const db = await client.createDatabase({
        parentFolder: modal.parentFolder,
        name: trimmed,
        icon: modalIcon,
      });
      const index = await client.scanVault();
      setVault(index);
      openDatabase(db.id, db);
    }

    setModal(null);
    setModalInput('');
  };

  // Derive active tab context
  const activeTab = useMemo(
    () => openTabs.find((t) => t.id === activeTabId) || null,
    [openTabs, activeTabId]
  );

  const activeNoteId =
    activeTab?.kind === 'note' ? activeTab.id.replace(/^note:/, '') : null;
  const activeNote = activeNoteId ? loadedNotes[activeNoteId] || null : null;
  const peekNote = peekNoteId ? loadedNotes[peekNoteId] || null : null;
  const renderedPeekNote = renderedPeekNoteId ? loadedNotes[renderedPeekNoteId] || null : null;
  const isPeekClosing = Boolean(!peekNote && renderedPeekNote);

  useEffect(() => {
    if (peekNoteId) {
      setRenderedPeekNoteId(peekNoteId);
      return;
    }
    if (!renderedPeekNoteId) return;
    const timer = window.setTimeout(() => {
      setRenderedPeekNoteId(null);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [peekNoteId, renderedPeekNoteId]);

  const activeDatabaseId =
    activeTab?.kind === 'database' ? activeTab.id.replace(/^db:/, '') : null;
  const activeDatabase = useMemo(
    () => vault?.databases.find((d) => d.id === activeDatabaseId) || null,
    [vault, activeDatabaseId]
  );
  const activeCanvasId =
    activeTab?.kind === 'canvas' ? activeTab.id.replace(/^canvas:/, '') : null;
  const activeCanvas = activeCanvasId ? loadedCanvases[activeCanvasId] || null : null;

  const activeBacklinks = useMemo(() => {
    if (!vault || !activeNote) return [];
    return vault.backlinks[activeNote.id] || [];
  }, [vault, activeNote]);

  const myMentions = useMemo(() => {
    if (!vault || !currentUserHandle) return [];
    return vault.mentions[currentUserHandle] || [];
  }, [vault, currentUserHandle]);

  const unreadMentionsCount = useMemo(
    () => myMentions.filter((m) => !readMentionIds.has(m.id)).length,
    [myMentions, readMentionIds]
  );

  // Live Vault Health diagnostics (broken links, missing assets, formula errors, sync conflicts, orphans)
  const vaultProblems = useMemo<VaultProblem[]>(() => {
    if (!vault) return [];
    const validTargets = new Set<string>();
    for (const n of vault.notes) {
      for (const key of getNoteMatchKeys(n)) {
        validTargets.add(key);
      }
    }
    for (const b of vault.bases) {
      for (const key of getBaseMatchKeys(b)) {
        validTargets.add(key);
      }
    }
    for (const c of vault.canvases || []) {
      const idKey = normalizeNoteMatchKey(c.id);
      if (idKey) {
        validTargets.add(idKey);
        validTargets.add(idKey.replace(/\.canvas$/i, ''));
      }
      const nameKey = normalizeNoteMatchKey(c.name);
      if (nameKey) {
        validTargets.add(nameKey);
        validTargets.add(nameKey.replace(/\.canvas$/i, ''));
      }
    }
    const problems: VaultProblem[] = [];

    // 1. Unresolved [[Wikilinks]]
    for (const n of vault.notes) {
      for (const link of n.outgoingLinks) {
        if (!validTargets.has(normalizeNoteMatchKey(link))) {
          problems.push({
            id: `broken:${n.id}:${link}`,
            kind: 'broken-link',
            severity: 'warning',
            sourceId: n.id,
            sourceTitle: n.title,
            sourceKind: 'note',
            target: link,
            message: t('problem.unresolvedLink', { target: link }),
          });
        }
      }
    }

    // 2. Missing local _assets references
    for (const missing of vault.missingAssets || []) {
      problems.push({
        id: missing.id,
        kind: 'missing-asset',
        severity: 'error',
        sourceId: missing.sourceId,
        sourceTitle: missing.sourceTitle,
        sourceKind: 'note',
        message:
          locale === 'en'
            ? `Missing local file: ${missing.assetPath}`
            : `Eksik yerel dosya: ${missing.assetPath}`,
      });
    }

    // 3. Base formula evaluation errors
    for (const base of vault.bases) {
      const formulaProps = base.properties.filter(
        (p) => p.type === 'formula' && p.formulaExpr && p.formulaExpr.trim()
      );
      if (formulaProps.length === 0) continue;
      const matchingNotes = vault.notes.filter((n) => noteMatchesBase(n, base));
      if (matchingNotes.length === 0) continue;
      for (const prop of formulaProps) {
        const sample = matchingNotes[0];
        const evaluated = evaluateFormula(prop.formulaExpr, sample);
        if (evaluated === '—') {
          problems.push({
            id: `formula:${base.id}:${prop.key}`,
            kind: 'formula-error',
            severity: 'error',
            sourceId: base.id,
            sourceTitle: base.name,
            sourceKind: 'base',
            message:
              locale === 'en'
                ? `Formula error in "${prop.label}": ${prop.formulaExpr}`
                : `"${prop.label}" formül hatası: ${prop.formulaExpr}`,
          });
        }
      }
    }

    // 4. Teamspace sync conflicts
    if (vaultKind === 'team' && (teamspaceStatus?.conflictCount || 0) > 0) {
      problems.push({
        id: `sync-conflict:${teamspaceStatus?.spaceId || 'team'}`,
        kind: 'sync-conflict',
        severity: 'warning',
        sourceId: '',
        sourceTitle: vault.vaultName,
        sourceKind: 'sync',
        message:
          locale === 'en'
            ? `${teamspaceStatus!.conflictCount} Teamspace sync conflict(s) detected`
            : `${teamspaceStatus!.conflictCount} Teamspace senkron çakışması tespit edildi`,
      });
    }

    // 5. Orphan notes (0 incoming & 0 outgoing links)
    if (vault.notes.length > 1) {
      for (const n of vault.notes) {
        const incomingCount = (vault.backlinks[n.id] || []).length;
        if (incomingCount === 0 && n.outgoingLinks.length === 0) {
          problems.push({
            id: `orphan:${n.id}`,
            kind: 'orphan-note',
            severity: 'info',
            sourceId: n.id,
            sourceTitle: n.folder || vault.vaultName,
            sourceKind: 'note',
            message:
              locale === 'en'
                ? `Orphan note (no links): ${n.title}`
                : `Yetim not (bağlantısız): ${n.title}`,
          });
        }
      }
    }

    return problems;
  }, [vault, vaultKind, teamspaceStatus, locale, t]);

  const brokenLinkCount = useMemo(
    () => vaultProblems.filter((p) => p.severity !== 'info').length,
    [vaultProblems]
  );

  const recentNotes = useMemo(
    () =>
      vault ? [...vault.notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8) : [],
    [vault]
  );

  // Persist Inspector Panel width
  useEffect(() => {
    localStorage.setItem('kalem_inspector_width', String(inspectorWidth));
  }, [inspectorWidth]);

  // Load & persist Vault-scoped Scratchpad
  useEffect(() => {
    if (!vault?.vaultPath) return;
    const saved = localStorage.getItem(`kalem_scratchpad:${vault.vaultPath}`) || '';
    setScratchpadText(saved);
  }, [vault?.vaultPath]);

  const handleChangeScratchpad = useCallback(
    (nextText: string) => {
      setScratchpadText(nextText);
      if (vault?.vaultPath) {
        localStorage.setItem(`kalem_scratchpad:${vault.vaultPath}`, nextText);
      }
    },
    [vault?.vaultPath]
  );

  const handleToggleVaultTask = useCallback(
    async (task: VaultTaskEntry) => {
      if (!canEditContentRef.current) return;
      const doc = loadedNotes[task.sourceId] || (await client.readNote(task.sourceId));
      if (!doc) return;
      const updatedContent = toggleMarkdownTaskAtLine(doc.content, task.lineIndex);
      if (updatedContent === doc.content) return;
      await handleSaveNote(doc.id, updatedContent, doc.frontmatter);
      appendLog(
        locale === 'en'
          ? `Task ${task.checked ? 'reopened' : 'completed'} in "${doc.title}"`
          : `"${doc.title}" içinde görev ${task.checked ? 'yeniden açıldı' : 'tamamlandı'}`
      );
    },
    [loadedNotes, client, handleSaveNote, appendLog, locale]
  );

  const handlePromoteScratchpadToNote = useCallback(async () => {
    if (!canEditContentRef.current) return;
    const trimmed = scratchpadText.trim();
    if (!trimmed) return;
    const firstLine = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    const cleanedTitle = (firstLine || '')
      .replace(/^#+\s*/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s*/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/[\\/:*?"<>|]/g, '')
      .trim()
      .slice(0, 60);
    const today = new Date().toISOString().slice(0, 10);
    const title =
      cleanedTitle ||
      (locale === 'en' ? `Scratchpad ${today}` : `Karalama ${today}`);
    const frontmatter = applyAutoAuthorOnCreate(
      { title },
      effectiveAuthorHandle,
      autoAuthorEnabled
    );
    const created = await client.createNote({
      folder: '',
      title,
      content: trimmed,
      frontmatter,
    });
    setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
    const index = await client.scanVault();
    setVault(index);
    openTabInGroup({
      id: `note:${created.id}`,
      kind: 'note',
      title: created.title,
      icon: created.icon,
    });
    handleChangeScratchpad('');
    appendLog(
      locale === 'en'
        ? `Promoted scratchpad to note "${created.title}"`
        : `Karalama "${created.title}" notuna dönüştürüldü`
    );
  }, [
    scratchpadText,
    locale,
    effectiveAuthorHandle,
    autoAuthorEnabled,
    client,
    openTabInGroup,
    handleChangeScratchpad,
    appendLog,
  ]);

  const handleLinkUnlinkedMention = useCallback(
    async (sourceNoteId: string, targetTitle: string, targetPath?: string) => {
      if (!canEditContentRef.current) return;
      const doc = loadedNotes[sourceNoteId] || (await client.readNote(sourceNoteId));
      if (!doc) return;
      const updatedContent = linkFirstUnlinkedMention(
        doc.content,
        targetTitle,
        targetPath
      );
      if (updatedContent === doc.content) return;
      await handleSaveNote(doc.id, updatedContent, doc.frontmatter);
      appendLog(
        locale === 'en'
          ? `Linked [[${targetPath || targetTitle}]] in "${doc.title}"`
          : `"${doc.title}" içinde [[${targetPath || targetTitle}]] bağlandı`
      );
    },
    [loadedNotes, client, handleSaveNote, appendLog, locale]
  );

  const handleScrollToHeading = useCallback(
    (noteId: string, headingIndex: number, headingText: string) => {
      window.dispatchEvent(
        new CustomEvent('kalem:scroll-to-heading', {
          detail: { noteId, headingIndex, headingText },
        })
      );
    },
    []
  );

  const handleFocusCanvasNode = useCallback((canvasId: string, nodeId: string) => {
    window.dispatchEvent(
      new CustomEvent('kalem:canvas-focus-node', {
        detail: { canvasId, nodeId },
      })
    );
  }, []);

  const handleUpdateCanvasNodeColor = useCallback(
    async (canvasId: string, nodeId: string, color: CanvasColorCode) => {
      if (!canEditContentRef.current) return;
      const doc = loadedCanvases[canvasId];
      if (!doc) return;
      const nextData: CanvasData = {
        ...doc.data,
        nodes: doc.data.nodes.map((n) => (n.id === nodeId ? { ...n, color } : n)),
      };
      await handleSaveCanvas(canvasId, nextData);
    },
    [loadedCanvases, handleSaveCanvas]
  );

  const handleUpdateCanvasNodes = useCallback(
    async (canvasId: string, updater: (nodes: CanvasNode[]) => CanvasNode[]) => {
      if (!canEditContentRef.current) return;
      const doc = loadedCanvases[canvasId];
      if (!doc) return;
      const nextData: CanvasData = {
        ...doc.data,
        nodes: updater(doc.data.nodes || []),
      };
      await handleSaveCanvas(canvasId, nextData);
    },
    [loadedCanvases, handleSaveCanvas]
  );

  const handleCreateBaseInline = useCallback(
    async (options: { name: string; icon?: string }) => {
      const created = await client.createDatabase(options);
      const index = await client.scanVault();
      setVault(index);
      return created;
    },
    [client]
  );

  const teamspaceCollab = useMemo(() => {
    if (vaultKind !== 'team' || !vault?.teamConfig?.spaceId) return null;
    const uid = deviceIdentity?.userId || userProfile?.userId || 'local';
    const name =
      userProfile?.displayName ||
      vaultIdentity.member?.name ||
      effectiveAuthorHandle ||
      'Kalem Quill';
    const color =
      userProfile?.color ||
      vaultIdentity.member?.color ||
      'terracotta';
    return {
      spaceId: vault.teamConfig.spaceId,
      userId: uid,
      displayName: name,
      color,
    };
  }, [
    vaultKind,
    vault?.teamConfig?.spaceId,
    deviceIdentity?.userId,
    userProfile?.userId,
    userProfile?.displayName,
    userProfile?.color,
    vaultIdentity.member?.name,
    vaultIdentity.member?.color,
    effectiveAuthorHandle,
  ]);

  useGoogleCalendarAutoSync({
    bases: vault?.bases || [],
    notes: vault?.notes || [],
    members: vault?.members || [],
    currentUserHandle: effectiveAuthorHandle,
    readOnly: vaultIdentity.isReadOnly,
    onUpdateNoteFrontmatter: handleUpdateRecordFrontmatter,
    onCreateRecord: handleCreateDatabaseRecord,
  });

  const vaultFolders = useMemo(() => {
    if (!vault) return [];
    const out: string[] = [];
    const walk = (nodes: typeof vault.tree) => {
      for (const n of nodes) {
        if (n.type === 'folder') {
          if (n.path && !n.path.startsWith('.')) out.push(n.path);
          if (n.children) walk(n.children);
        }
      }
    };
    walk(vault.tree);
    return out.sort((a, b) => a.localeCompare(b, locale));
  }, [vault, locale]);

  const workspaceCtxValue = useMemo(
    () => ({
      bases: vault?.bases || [],
      canvases: vault?.canvases || [],
      membersBase: effectiveMembersBase,
      notes: vault?.notes || [],
      folders: vaultFolders,
      members: vault?.members || [],
      currentUserHandle: effectiveAuthorHandle,
      readOnly: vaultIdentity.isReadOnly,
      vaultIdentity,
      teamspaceCollab,
      favoriteNoteIds,
      onToggleFavoriteNote: handleToggleFavoriteNote,
      onOpenNote: openNote,
      onPeekNote: openPeekNote,
      onRenameNote: handleRenameNote,
      onDuplicateNote: handleDuplicateNote,
      onDeleteNote: handleDeleteNote,
      onOpenBase: (baseId: string) => openDatabase(baseId),
      onOpenCanvas: (canvasId: string) => openCanvas(canvasId),
      onOpenMembers: (highlightId?: string) => openMembersTab(highlightId),
      onEditMemberPermissions: (memberId: string) =>
        openMembersTab(`__edit__:${memberId}:${Date.now()}`),
      onOpenMemberPage: handleOpenMemberPage,
      onUpdateNoteFrontmatter: handleUpdateRecordFrontmatter,
      onUpdateMemberFrontmatter: handleUpdateMemberFrontmatter,
      onSaveMembersBase: handleSaveMembersBase,
      onCreateRecord: handleCreateDatabaseRecord,
      onUpdateBaseConfig: handleUpdateDatabaseConfig,
      onCreateBase: handleCreateBaseInline,
      resolveAssetUrl: (rel: string) => client.resolveAssetUrl(rel),
      openAsset: (rel: string) => client.openAsset(rel),
      openFile: (file: { path: string; name: string }) => openFile(file),
      pickAssetFile: (opts?: { kind?: 'image' | 'media' | 'pdf' | 'any' }) =>
        client.pickAssetFile(opts),
      fetchLinkPreview: (url: string) =>
        client.fetchLinkPreview
          ? client.fetchLinkPreview(url)
          : Promise.resolve({ url, title: url }),
      saveAsset: (payload: {
        fileName: string;
        base64Data: string;
        contextPath?: string;
      }) => {
        const focusedTab =
          focusedGroup === 'split'
            ? splitTabs.find((t) => t.id === splitActiveTabId)
            : openTabs.find((t) => t.id === activeTabId);
        const derivedContext =
          payload.contextPath ||
          peekNoteId ||
          (focusedTab?.id
            ? focusedTab.id.replace(/^(note|db|canvas|file):/, '')
            : undefined);
        return client.saveAsset({
          ...payload,
          contextPath: derivedContext,
        });
      },
      showEmojiPanel: () =>
        client.showEmojiPanel ? client.showEmojiPanel() : Promise.resolve(false),
      inkSettings,
      updateInkSettings,
      reportInkStrokeCount,
      inkOverlayEnabled,
    }),
    [
      vault,
      vaultFolders,
      effectiveMembersBase,
      effectiveAuthorHandle,
      vaultIdentity,
      teamspaceCollab,
      favoriteNoteIds,
      handleToggleFavoriteNote,
      openNote,
      openPeekNote,
      handleRenameNote,
      handleDuplicateNote,
      handleDeleteNote,
      openDatabase,
      openMembersTab,
      handleOpenMemberPage,
      handleUpdateRecordFrontmatter,
      handleUpdateMemberFrontmatter,
      handleSaveMembersBase,
      handleCreateDatabaseRecord,
      handleUpdateDatabaseConfig,
      handleCreateBaseInline,
      client,
      inkSettings,
      updateInkSettings,
      reportInkStrokeCount,
      inkOverlayEnabled,
    ]
  );

  const isDrawableTab = (tab: EditorTab | null, mode: 'rich' | 'source' = 'rich') => {
    if (!tab) return false;
    if (tab.kind === 'graph') return true;
    if (
      mode === 'source' &&
      (tab.kind === 'note' || tab.kind === 'database' || tab.kind === 'canvas')
    ) {
      return false;
    }
    return tab.kind === 'note' || tab.kind === 'database' || tab.kind === 'canvas';
  };

  const tabHasInkStrokes = (tab: EditorTab | null) => {
    if (!tab) return false;
    if (tab.kind === 'note' || tab.kind === 'canvas') {
      return (inkStrokeCounts[tab.id] || 0) > 0;
    }
    if (tab.kind === 'database') {
      const baseId = tab.id.replace(/^db:/, '');
      const prefix = `base:${baseId}:`;
      return Object.entries(inkStrokeCounts).some(
        ([k, v]) => k.startsWith(prefix) && v > 0
      );
    }
    if (tab.kind === 'graph') {
      return Object.entries(inkStrokeCounts).some(
        ([k, v]) => k.startsWith('graph:') && v > 0
      );
    }
    return false;
  };

  // VS Code Breadcrumbs segments
  const breadcrumbSegments = useMemo(() => {
    if (!vault || !activeTab) return [];
    if (activeTab.kind === 'note' && activeNote) {
      return [vault.vaultName, ...activeNote.path.split('/')];
    }
    if (activeTab.kind === 'database' && activeDatabase) {
      return [vault.vaultName, ...activeDatabase.id.split('/'), 'Base'];
    }
    if (activeTab.kind === 'canvas' && activeCanvas) {
      return [vault.vaultName, ...activeCanvas.path.split('/')];
    }
    if (activeTab.kind === 'graph') {
      return [vault.vaultName, 'Graph View'];
    }
    if (activeTab.kind === 'members') {
      return [vault.vaultName, locale === 'en' ? 'Members' : 'Üyeler'];
    }
    if (activeTab.kind === 'settings') {
      return [vault.vaultName, t('settings.title')];
    }
    return [];
  }, [vault, activeTab, activeNote, activeDatabase, activeCanvas, t]);

  const splitTab = useMemo(
    () =>
      splitActiveTabId
        ? splitTabs.find((t) => t.id === splitActiveTabId) || splitTabs[0] || null
        : null,
    [splitTabs, splitActiveTabId]
  );
  const splitNoteId =
    splitTab?.kind === 'note' ? splitTab.id.replace(/^note:/, '') : null;
  const splitNote = splitNoteId ? loadedNotes[splitNoteId] || null : null;
  const splitDatabaseId =
    splitTab?.kind === 'database' ? splitTab.id.replace(/^db:/, '') : null;
  const splitDatabase = useMemo(
    () => vault?.databases.find((d) => d.id === splitDatabaseId) || null,
    [vault, splitDatabaseId]
  );
  const splitCanvasId =
    splitTab?.kind === 'canvas' ? splitTab.id.replace(/^canvas:/, '') : null;
  const splitCanvas = splitCanvasId ? loadedCanvases[splitCanvasId] || null : null;

  const splitBreadcrumbSegments = useMemo(() => {
    if (!vault || !splitTab) return [];
    if (splitTab.kind === 'note' && splitNote) {
      return [vault.vaultName, ...splitNote.path.split('/')];
    }
    if (splitTab.kind === 'database' && splitDatabase) {
      return [vault.vaultName, ...splitDatabase.id.split('/'), 'Base'];
    }
    if (splitTab.kind === 'canvas' && splitCanvas) {
      return [vault.vaultName, ...splitCanvas.path.split('/')];
    }
    if (splitTab.kind === 'graph') {
      return [vault.vaultName, 'Graph View'];
    }
    if (splitTab.kind === 'members') {
      return [vault.vaultName, locale === 'en' ? 'Members' : 'Üyeler'];
    }
    if (splitTab.kind === 'settings') {
      return [vault.vaultName, t('settings.title')];
    }
    return [];
  }, [vault, splitTab, splitNote, splitDatabase, splitCanvas, t]);

  const handleStartSplitResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const container = (e.currentTarget as HTMLElement).parentElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const onMove = (ev: MouseEvent) => {
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        setSplitRatio(Math.min(Math.max(pct, 25), 75));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    []
  );

  if (!vault) {
    return (
      <div className="h-screen w-screen flex flex-col bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)]">
        <div className="titlebar-drag h-[36px] shrink-0 bg-[var(--vsc-titlebar-bg)]" />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <KalemLogo size={44} />
            <span className="text-xs text-[var(--text-muted)]">
              {t('app.loading')}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <I18nProvider value={i18nCtxValue}>
    <WorkspaceProvider value={workspaceCtxValue}>
    <ContextMenuProvider>
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] relative"
      onDragOverCapture={(e) => {
        if (!isExternalFileDrag(e.dataTransfer)) {
          if (windowExternalDropActive) setWindowExternalDropActive(false);
          return;
        }
        const target = e.target as HTMLElement | null;
        const inSpecializedZone = Boolean(
          target?.closest('[data-explorer-drop-zone], .ProseMirror, [data-canvas-viewport]')
        );
        if (inSpecializedZone) {
          if (windowExternalDropActive) setWindowExternalDropActive(false);
        } else if (!windowExternalDropActive) {
          setWindowExternalDropActive(true);
        }
      }}
      onDragOver={(e) => {
        if (!isExternalFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setWindowExternalDropActive(false);
        }
      }}
      onDropCapture={() => {
        if (windowExternalDropActive) setWindowExternalDropActive(false);
      }}
      onDrop={(e) => {
        setWindowExternalDropActive(false);
        if (!isExternalFileDrag(e.dataTransfer)) return;
        e.preventDefault();
        void handleImportExternalDrop(e.dataTransfer, '');
      }}
    >
      {/* 1. VS Code Top Title Bar with Command Center */}
      <TitleBar
        vaultName={vault.vaultName}
        platform={client.platform}
        hasTitleBarOverlay={Boolean(client.hasTitleBarOverlay)}
        sidebarOpen={sidebarOpen}
        bottomPanelOpen={bottomPanelOpen}
        inspectorOpen={inspectorOpen}
        showNewPageButton={interfacePrefs.newPageSlots.includes('titlebar')}
        showNewCanvasButton={interfacePrefs.newCanvasSlots.includes('titlebar')}
        showNewBaseButton={interfacePrefs.newBaseSlots.includes('titlebar')}
        showNewFolderButton={interfacePrefs.newFolderSlots.includes('titlebar')}
        searchStyle={interfacePrefs.titleBarSearch}
        showSettingsButton={interfacePrefs.activityBar === 'hidden'}
        onMenuAction={handleMenuAction}
        onWindowCommand={handleWindowMenuCommand}
        onNewPage={(anchorEl) => handleNewPageButtonAction(anchorEl, focusedGroup)}
        onNewCanvas={() => void handleCreateCanvas('')}
        onNewBase={() => {
          setModal({ type: 'database', parentFolder: '' });
          setModalInput('');
          setModalIcon('ms:database');
        }}
        onNewFolder={() => {
          setModal({ type: 'folder', parentFolder: '' });
          setModalInput('');
        }}
        onOpenSettings={() => openSettingsTab('interface')}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleBottomPanel={
          BOTTOM_PANEL_ENABLED ? () => setBottomPanelOpen((v) => !v) : undefined
        }
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        onOpenCommandPalette={openQuickOpen}
      />

      {/* 2. VS Code Workbench Body: ActivityBar | SideBar | Editor Area | Auxiliary Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {interfacePrefs.activityBar !== 'hidden' && (
          <ActivityBar
            activePanel={activePanel}
            sidebarOpen={sidebarOpen}
            vaultKind={vaultKind}
            isGraphActive={activeTab?.kind === 'graph'}
            isMembersActive={activeTab?.kind === 'members'}
            isSettingsActive={activeTab?.kind === 'settings'}
            memberCount={vault.members.filter((m) => m.status !== 'archived').length}
            showStatusBar={showStatusBar}
            bottomPanelOpen={bottomPanelOpen}
            showNewPageButton={interfacePrefs.newPageSlots.includes('activityBar')}
            showNewCanvasButton={interfacePrefs.newCanvasSlots.includes('activityBar')}
            showNewBaseButton={interfacePrefs.newBaseSlots.includes('activityBar')}
            showNewFolderButton={interfacePrefs.newFolderSlots.includes('activityBar')}
            showButtonsPanel={buttonsEnabled}
            unreadMentionsCount={unreadMentionsCount}
            theme={theme}
            onSelectPanel={handleSelectActivityPanel}
            onOpenGraph={() => openGraphTab(false)}
            onOpenMembers={() => openMembersTab()}
            onNewPage={(anchorEl) => handleNewPageButtonAction(anchorEl, focusedGroup)}
            onNewCanvas={() => void handleCreateCanvas('')}
            onNewBase={() => {
              setModal({ type: 'database', parentFolder: '' });
              setModalInput('');
              setModalIcon('ms:database');
            }}
            onNewFolder={() => {
              setModal({ type: 'folder', parentFolder: '' });
              setModalInput('');
            }}
            onOpenSettings={openSettingsTab}
            onOpenCommandPalette={openCommandPalette}
            onToggleStatusBar={() => setShowStatusBar((v) => !v)}
            onToggleBottomPanel={
          BOTTOM_PANEL_ENABLED ? () => setBottomPanelOpen((v) => !v) : undefined
        }
            onSwitchVault={handleSwitchVault}
            onToggleTheme={handleToggleDarkLight}
          />
        )}

        {sidebarOpen && (
          <SideBar
            width={sidebarWidth}
            activePanel={buttonsEnabled || activePanel !== 'buttons' ? activePanel : 'explorer'}
            revealRequest={revealInSidebarReq}
            vaultName={vault.vaultName}
            vaultPath={vault.vaultPath}
            vaultKind={vaultKind}
            canManageMembers={vaultIdentity.canManageMembers}
            canEditContent={vaultIdentity.canEditContent}
            vaultProfiles={vaultProfiles}
            resolveAssetUrl={(rel) => client.resolveAssetUrl(rel)}
            tree={vault.tree}
            notes={vault.notes}
            canvases={vault.canvases}
            databases={vault.databases}
            membersBase={effectiveMembersBase}
            allTags={vault.allTags}
            members={vault.members}
            onlinePeers={teamspaceStatus?.peers}
            currentUserId={deviceIdentity?.userId || userProfile?.userId || ''}
            currentUserHandle={effectiveAuthorHandle}
            myMentions={myMentions}
            readMentionIds={readMentionIds}
            openTabs={openTabs}
            activeTabId={activeTabId}
            favoriteNoteIds={favoriteNoteIds}
            onToggleFavoriteNote={handleToggleFavoriteNote}
            onReorderFavoriteNotes={handleSetFavoriteNoteIds}
            showNewPageButton={interfacePrefs.newPageSlots.includes('sidebarHeader')}
            showNewCanvasButton={interfacePrefs.newCanvasSlots.includes('sidebarHeader')}
            showNewBaseButton={interfacePrefs.newBaseSlots.includes('sidebarHeader')}
            showNewFolderButton={interfacePrefs.newFolderSlots.includes('sidebarHeader')}
            showOpenEditors={interfacePrefs.showOpenEditors === 'show'}
            compactDensity={interfacePrefs.density === 'compact'}
            onNewPageAction={(anchorEl) => handleNewPageButtonAction(anchorEl, focusedGroup)}
            actionButtons={actionButtons}
            runningButtonId={runningButtonId}
            onRunActionButton={handleTriggerActionButton}
            onCreateActionButton={(preset) =>
              setButtonEditorModal({ editing: null, presetActionType: preset })
            }
            onEditActionButton={(btn) => setButtonEditorModal({ editing: btn })}
            onDuplicateActionButton={handleDuplicateActionButton}
            onDeleteActionButton={handleDeleteActionButton}
            onSelectNote={(noteId, e) =>
              e?.altKey ? void openPeekNote(noteId) : void openNote(noteId)
            }
            onSelectDatabase={(dbId) => openDatabase(dbId)}
            onSelectCanvas={(canvasId) => openCanvas(canvasId)}
            onSelectFile={(node) => openFile(node)}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
            onCreateNote={(folder) => handleCreateNote(folder || '')}
            onCreateFolder={(parentFolder) => {
              setModal({ type: 'folder', parentFolder: parentFolder || '' });
              setModalInput('');
            }}
            onCreateDatabase={(parentFolder) => {
              setModal({ type: 'database', parentFolder: parentFolder || '' });
              setModalInput('');
              setModalIcon('database');
            }}
            onCreateCanvas={(folder) => handleCreateCanvas(folder || '')}
            onOpenImport={() => setImportModalOpen(true)}
            onRenameNote={handleRenameNote}
            onRenameCanvas={handleRenameCanvas}
            onRenameDatabase={handleRenameDatabase}
            onRenameFile={handleRenameFile}
            onRenameFolder={handleRenameFolder}
            onMoveNote={handleMoveNote}
            onMoveDatabase={handleMoveDatabase}
            onMoveCanvas={handleMoveCanvas}
            onMoveFile={handleMoveFile}
            onMoveFolder={handleMoveFolder}
            onImportExternalDrop={handleImportExternalDrop}
            onDuplicateNote={handleDuplicateNote}
            onDeleteNote={handleDeleteNote}
            onDeleteCanvas={handleDeleteCanvas}
            onDeleteDatabase={handleDeleteDatabase}
            onDeleteFile={handleDeleteFile}
            onDeleteFolder={handleDeleteFolder}
            onRevealInFileManager={(relPath) => client.revealInFileManager(relPath)}
            platform={client.platform}
            onSelectCurrentUser={handleSelectCurrentUser}
            onMarkMentionRead={markMentionRead}
            onMarkAllMentionsRead={markAllMentionsRead}
            onSwitchVault={handleSwitchVault}
            onOpenVaultProfile={handleOpenVaultProfile}
            onOpenSettings={openSettingsTab}
            onOpenMembers={(id) => openMembersTab(id)}
            onQuickInviteMember={handleQuickInviteMember}
            onStartResize={handleStartResize}
          />
        )}

        {/* Main Editor Group + Optional Split Editor Group + Collapsible Bottom Panel */}
        <main className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
          {/* Team Vault Invited / Read-Only / Guest / Pending / Role Preview Banner */}
          {vaultKind === 'team' &&
            (vaultIdentity.member?.status === 'invited' ||
              vaultIdentity.isReadOnly ||
              vaultIdentity.isPreviewingRole) && (
              <div className="shrink-0 px-4 py-1.5 border-b border-[var(--vsc-border)] bg-[var(--accent-soft)]/55 text-[11.5px] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
                <span className="truncate">
                  {vaultIdentity.member?.status === 'invited'
                    ? locale === 'en'
                      ? `You've been invited to this Team Vault as ${getPermissionMeta(vaultIdentity.member.permission).labelEn}.`
                      : `Bu Ekip Vault'una ${getPermissionMeta(vaultIdentity.member.permission).labelTr} olarak davet edildin.`
                    : vaultIdentity.isPreviewingRole
                      ? locale === 'en'
                        ? `Role Preview Active: ${getPermissionMeta(vaultIdentity.effectivePermission).labelEn}${
                            vaultIdentity.isReadOnly ? ' (Read-Only)' : ''
                          }`
                        : `Rol Önizleme Aktif: ${getPermissionMeta(vaultIdentity.effectivePermission).labelTr}${
                            vaultIdentity.isReadOnly ? ' (Salt Okunur)' : ''
                          }`
                      : vaultIdentity.mode === 'guest'
                        ? locale === 'en'
                          ? 'Read-Only Guest — Your User ID is not a member of this Team Vault yet.'
                          : 'Salt Okunur (Misafir) — User ID\'in bu Ekip Vault\'unda henüz üye değil.'
                        : vaultIdentity.mode === 'pending'
                          ? locale === 'en'
                            ? 'Read-Only — Your join request is awaiting Owner/Admin approval.'
                            : 'Salt Okunur — Katılım isteğin Sahip/Yönetici onayı bekliyor.'
                          : vaultIdentity.mode === 'archived'
                            ? locale === 'en'
                              ? 'Read-Only — Your membership in this Vault is archived.'
                              : 'Salt Okunur — Bu Vault\'taki üyeliğin arşivlenmiş durumda.'
                            : locale === 'en'
                              ? 'Read-Only (Viewer) — You have view-only permission in this Team Vault.'
                              : 'Salt Okunur (İzleyici) — Bu Ekip Vault\'unda yalnızca okuma yetkin var.'}
                </span>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {vaultIdentity.member?.status === 'invited' && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptInvite()}
                      className="px-2.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
                    >
                      {locale === 'en' ? 'Accept Invite' : 'Daveti Kabul Et'}
                    </button>
                  )}
                  {vaultIdentity.isPreviewingRole && (
                    <button
                      type="button"
                      onClick={() => setRolePreview(null)}
                      className="px-2.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
                    >
                      {locale === 'en' ? 'Exit Preview' : 'Önizlemeden Çık'}
                    </button>
                  )}
                  {vaultIdentity.mode === 'guest' && (
                    <>
                      {inviteCodeOpen ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (inviteCodeDraft.trim()) {
                              void handleAcceptInvite(inviteCodeDraft.trim());
                            }
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            autoFocus
                            type="text"
                            value={inviteCodeDraft}
                            onChange={(e) => {
                              setInviteCodeDraft(e.target.value);
                              setInviteCodeError(null);
                            }}
                            placeholder="inv_..."
                            className="w-32 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="submit"
                            className="px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
                          >
                            {locale === 'en' ? 'Join' : 'Katıl'}
                          </button>
                          {inviteCodeError && (
                            <span className="text-[10.5px] text-[var(--crimson)]">
                              {inviteCodeError}
                            </span>
                          )}
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setInviteCodeOpen(true)}
                          className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/80 hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer"
                        >
                          {locale === 'en' ? 'Enter Invite Code' : 'Davet Kodu Gir'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRequestJoinTeam()}
                        className="px-2.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
                      >
                        {locale === 'en' ? 'Request to Join' : 'Katılım İsteği Gönder'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openMembersTab()}
                    className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/80 hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer"
                  >
                    {locale === 'en' ? 'Members' : 'Üyeler'}
                  </button>
                </div>
              </div>
            )}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Primary Editor Group */}
            <div
              onMouseDown={() => setFocusedGroup('primary')}
              className="flex flex-col min-w-0 min-h-0 overflow-hidden"
              style={{ flex: isSplitOpen ? `0 0 ${splitRatio}%` : '1 1 0%' }}
            >
              <TabBar
                groupId="primary"
                tabs={openTabs}
                activeTabId={activeTabId}
                editorMode={editorMode}
                isNoteActive={activeTab?.kind === 'note'}
                activeTabKind={activeTab?.kind}
                canDraw={vaultIdentity.canDrawInk && isDrawableTab(activeTab, editorMode)}
                isDrawActive={
                  vaultIdentity.canDrawInk &&
                  primaryInkActive &&
                  isDrawableTab(activeTab, editorMode)
                }
                hasInkStrokes={tabHasInkStrokes(activeTab)}
                isSplitOpen={isSplitOpen}
                isGroupFocused={!isSplitOpen || focusedGroup === 'primary'}
                showNewPageButton={interfacePrefs.newPageSlots.includes('tabBar')}
                showNewCanvasButton={interfacePrefs.newCanvasSlots.includes('tabBar')}
                showNewBaseButton={interfacePrefs.newBaseSlots.includes('tabBar')}
                showNewFolderButton={interfacePrefs.newFolderSlots.includes('tabBar')}
                newButtonStyle={interfacePrefs.tabBarNewStyle}
                actionsVisibility={interfacePrefs.tabBarActions}
                compactDensity={interfacePrefs.density === 'compact'}
                draggingTab={draggingTab}
                onDragTabStart={setDraggingTab}
                onDragTabEnd={handleDragTabEnd}
                onDropTab={handleMoveTab}
                onSelectTab={(id) => {
                  setFocusedGroup('primary');
                  setActiveTabId(id);
                }}
                onCloseTab={closeTab}
                onTogglePinTab={(id) => handleTogglePinTab(id, 'primary')}
                onCloseOtherTabs={(id) => handleCloseOtherTabs(id, 'primary')}
                onCloseTabsToRight={(id) => handleCloseTabsToRight(id, 'primary')}
                onRevealInSidebar={handleRevealTabInSidebar}
                onRevealInFileManager={handleRevealTabInFileManager}
                platform={client.platform}
                onToggleDraw={() => setPrimaryInkActive((v) => !v)}
                onToggleSplit={handleToggleSplit}
                onNewNote={(anchorEl) => handleNewPageButtonAction(anchorEl, 'primary')}
                onNewCanvas={() => void handleCreateCanvas('')}
                onNewBase={() => {
                  setModal({ type: 'database', parentFolder: '' });
                  setModalInput('');
                  setModalIcon('ms:database');
                }}
                onNewFolder={() => {
                  setModal({ type: 'folder', parentFolder: '' });
                  setModalInput('');
                }}
                onToggleEditorMode={() => {
                  setEditorMode((m) => {
                    const next = m === 'rich' ? 'source' : 'rich';
                    if (next === 'source') setPrimaryInkActive(false);
                    return next;
                  });
                }}
              />
              <div
                className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative"
                onDragOverCapture={(e) => {
                  if (!draggingTab) return;
                  if (draggingTab.fromGroup === 'split') {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    if (paneDropZone !== 'primary') setPaneDropZone('primary');
                    return;
                  }
                  // When split is closed and primary has 2+ tabs, dragging onto right 35% opens Split View
                  if (!isSplitOpen && draggingTab.fromGroup === 'primary' && openTabs.length > 1) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const inRightZone = e.clientX - rect.left >= rect.width * 0.65;
                    if (inRightZone) {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'move';
                      if (paneDropZone !== 'split-create') setPaneDropZone('split-create');
                    } else if (paneDropZone === 'split-create') {
                      setPaneDropZone(null);
                    }
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (paneDropZone === 'primary' || paneDropZone === 'split-create') {
                      setPaneDropZone(null);
                    }
                  }
                }}
                onDropCapture={(e) => {
                  const payload = readTabDragPayload(e, draggingTab);
                  if (!payload) return;
                  if (payload.fromGroup === 'split') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleMoveTab(payload, 'primary');
                    handleDragTabEnd();
                  } else if (
                    !isSplitOpen &&
                    payload.fromGroup === 'primary' &&
                    openTabs.length > 1 &&
                    paneDropZone === 'split-create'
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleMoveTab(payload, 'split');
                    handleDragTabEnd();
                  }
                }}
              >
                <div
                  key={activeTabId || 'empty'}
                  className="flex-1 flex min-w-0 min-h-0 overflow-hidden kalem-page-transition"
                >
                <ErrorBoundary
                  compact
                  resetKey={activeTab?.id ?? null}
                  fallbackTitle={t('error.viewTitle')}
                  fallbackPreview={
                    activeTab?.kind === 'note' && activeNote
                      ? {
                          kind: 'note',
                          title: activeNote.title,
                          subtitle: activeNote.folder,
                          rawText: activeNote.raw || activeNote.content,
                        }
                      : activeTab?.kind === 'database' && activeDatabase
                        ? {
                            kind: 'database',
                            title: activeDatabase.name,
                            subtitle: activeDatabase.sourceFolder,
                            rawText: JSON.stringify(activeDatabase, null, 2),
                          }
                        : activeTab?.kind === 'canvas' && activeCanvas
                          ? {
                              kind: 'canvas',
                              title: activeCanvas.name,
                              subtitle: activeCanvas.folder,
                              rawText: activeCanvas.data.nodes
                                .map((n) => n.text)
                                .filter(Boolean)
                                .join('\n\n'),
                            }
                          : activeTab
                            ? { kind: 'other', title: activeTab.title }
                            : null
                  }
                >
                {activeTab?.kind === 'note' && activeNote && (
                  <NoteEditor
                    note={activeNote}
                    allNotes={vault.notes}
                    mode={editorMode}
                    inkActive={primaryInkActive}
                    onSetInkActive={setPrimaryInkActive}
                    onSave={handleSaveNote}
                    onSaveRaw={handleSaveNoteRaw}
                    onRename={handleRenameNote}
                    onDelete={handleDeleteNote}
                    onNavigateWikilink={(target, opts) =>
                      handleNavigateWikilink(target, activeNote.folder, opts)
                    }
                    onSelectTag={() => {
                      setActivePanel('tags');
                      setSidebarOpen(true);
                    }}
                  />
                )}

                {activeTab?.kind === 'database' && activeDatabase && (
                  <BaseView
                    base={activeDatabase}
                    allBases={vault.bases}
                    allNotes={vault.notes}
                    mode={editorMode}
                    inkActive={primaryInkActive}
                    onSetInkActive={setPrimaryInkActive}
                    onOpenNote={openPeekNote}
                    onRenameNote={handleRenameNote}
                    onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
                    onCreateRecord={handleCreateDatabaseRecord}
                    onUpdateBaseConfig={handleUpdateDatabaseConfig}
                  />
                )}

                {activeTab?.kind === 'canvas' && activeCanvas && (
                  <CanvasView
                    canvas={activeCanvas}
                    allNotes={vault.notes}
                    allBases={vault.bases}
                    mode={editorMode}
                    inkActive={primaryInkActive}
                    onSetInkActive={setPrimaryInkActive}
                    onSave={handleSaveCanvas}
                    onRename={handleRenameCanvas}
                    onOpenNote={openNote}
                    onOpenBase={openDatabase}
                    onTurnIntoPage={(target) =>
                      handleNavigateWikilink(target, activeCanvas.folder)
                    }
                    onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
                    onCreateDatabaseRecord={handleCreateDatabaseRecord}
                    onUpdateBaseConfig={handleUpdateDatabaseConfig}
                  />
                )}

                {activeTab?.kind === 'file' && (() => {
                  const filePath = activeTab.id.replace(/^file:/, '');
                  const findFileNode = (nodes: typeof vault.tree): (typeof vault.tree)[number] | undefined => {
                    for (const n of nodes) {
                      if (n.type === 'file' && n.path === filePath) return n;
                      if (n.children) {
                        const found = findFileNode(n.children);
                        if (found) return found;
                      }
                    }
                    return undefined;
                  };
                  const fileNode = findFileNode(vault.tree);
                  return (
                    <FileViewer
                      filePath={filePath}
                      fileName={fileNode?.name || activeTab.title}
                      fileKind={fileNode?.fileKind}
                      fileSize={fileNode?.fileSize}
                      platform={client.platform}
                      readOnly={!vaultIdentity.canEditContent}
                      resolveAssetUrl={(rel) => client.resolveAssetUrl(rel)}
                      readTextFile={client.readTextFile}
                      writeTextFile={client.writeTextFile}
                      onRevealInFileManager={(rel) => client.revealInFileManager(rel)}
                      onOpenExternal={client.openAsset}
                    />
                  );
                })()}

                {activeTab?.kind === 'graph' && (
                  <GraphView
                    notes={vault.notes}
                    activeNoteId={activeNoteId}
                    initialLocalMode={graphLocalMode}
                    theme={theme}
                    inkActive={primaryInkActive}
                    onSetInkActive={setPrimaryInkActive}
                    onOpenNote={openNote}
                    onSelectTagFilter={() => {
                      setActivePanel('tags');
                      setSidebarOpen(true);
                    }}
                  />
                )}

                {activeTab?.kind === 'members' && (
                  <MembersView
                    vaultName={vault.vaultName}
                    teamConfig={vault.teamConfig}
                    membersBase={vault.membersBase}
                    allBases={vault.bases}
                    userProfile={userProfile}
                    authState={authState}
                    vaultIdentity={vaultIdentity}
                    members={vault.members}
                    mentions={vault.mentions}
                    notes={vault.notes}
                    currentUserHandle={effectiveAuthorHandle}
                    highlightedMemberId={highlightedMemberId}
                    onSelectCurrentUser={handleSelectCurrentUser}
                    onInviteMember={handleInviteMember}
                    onUpdateMember={handleUpdateMember}
                    onDeleteMember={handleDeleteMember}
                    onSaveMembersBase={handleSaveMembersBase}
                    onSaveTeamConfig={handleSaveTeamConfig}
                    onPublishTeamspace={handlePublishTeamspace}
                    onCreateTeamspaceInvite={handleCreateTeamspaceInvite}
                    onListTeamspaceInvites={handleListTeamspaceInvites}
                    onRevokeTeamspaceInvite={handleRevokeTeamspaceInvite}
                    onAddTeamspaceMemberById={handleAddTeamspaceMemberById}
                    onOpenExternalUrl={(url) => client.openExternalUrl?.(url)}
                    onOpenNote={openNote}
                  />
                )}

                {activeTab?.kind === 'settings' && (
                  <SettingsView
                    initialCategory={settingsCategory}
                    theme={theme}
                    appearanceMode={appearanceMode}
                    themeStyle={themeStyle}
                    accentPreset={accentPreset}
                    customAccentHex={customAccentHex}
                    systemAccentHex={systemAccentHex}
                    syncOsAppIcon={syncOsAppIcon}
                    onToggleSyncOsAppIcon={() => setSyncOsAppIcon((v) => !v)}
                    onResetOsAppIcon={() => {
                      setSyncOsAppIcon(false);
                      void client.resetOsAppIcon?.();
                    }}
                    vaultName={vault.vaultName}
                    vaultPath={vault.vaultPath}
                    vaultKind={vaultKind}
                    notes={vault.notes}
                    favoriteNoteIds={favoriteNoteIds}
                    onToggleFavoriteNote={handleToggleFavoriteNote}
                    showStatusBar={showStatusBar}
                    showHiddenFolders={showHiddenFolders}
                    onToggleShowHiddenFolders={() => void handleToggleShowHiddenFolders()}
                    bottomPanelOpen={bottomPanelOpen}
                    sidebarOpen={sidebarOpen}
                    interfacePrefs={interfacePrefs}
                    templateSettings={templateSettings}
                    vaultProfiles={vaultProfiles}
                    secretStorageAvailable={secretStorageAvailable}
                    userDataPath={userDataPath}
                    onOpenUserDataFolder={() => client.openUserDataFolder?.()}
                    onSelectAppearanceMode={setAppearanceMode}
                    onSelectThemeStyle={setThemeStyle}
                    onSelectAccentPreset={setAccentPreset}
                    onChangeCustomAccent={setCustomAccentHex}
                    onToggleStatusBar={() => setShowStatusBar((v) => !v)}
                    onToggleBottomPanel={
          BOTTOM_PANEL_ENABLED ? () => setBottomPanelOpen((v) => !v) : undefined
        }
                    onToggleSidebar={() => setSidebarOpen((v) => !v)}
                    onChangeInterfacePrefs={handleChangeInterfacePrefs}
                    onResetInterfacePrefs={handleResetInterfacePrefs}
                    onChangeTemplateSettings={handleChangeTemplateSettings}
                    onResetTemplateSettings={handleResetTemplateSettings}
                    onCreateNoteFromTemplate={(tplId) =>
                      void handleCreateNoteFromTemplate(tplId, { group: 'primary' })
                    }
                    onSwitchVault={handleSwitchVault}
                    onRefreshVaultProfiles={handleRefreshVaultProfiles}
                    onOpenVaultProfile={handleOpenVaultProfile}
                    onUpdateVaultProfile={handleUpdateVaultProfile}
                    onRemoveVaultProfile={handleRemoveVaultProfile}
                    onPickFolderPath={() =>
                      client.pickFolderPath?.() ?? Promise.resolve(null)
                    }
                    buildInfo={buildInfo}
                    updateChannel={updateChannel}
                    updateCheck={updateCheck}
                    checkingUpdates={checkingUpdates}
                    applyingUpdate={applyingUpdate}
                    updateProgress={updateProgress}
                    updateLogs={updateLogs}
                    lastApplyResult={lastApplyResult}
                    autoCheckUpdates={autoCheckUpdates}
                    onChangeUpdateChannel={handleChangeUpdateChannel}
                    onToggleAutoCheckUpdates={handleToggleAutoCheckUpdates}
                    onCheckForUpdates={handleCheckForUpdates}
                    onApplyUpdate={handleApplyUpdate}
                    onRelaunchApp={handleRelaunchApp}
                    onOpenExternalUrl={handleOpenExternalUrl}
                    userProfile={userProfile}
                    deviceIdentity={deviceIdentity}
                    authState={authState}
                    vaultIdentity={vaultIdentity}
                    resolveAssetUrl={(rel) => client.resolveAssetUrl(rel)}
                    onSaveUserProfile={handleSaveUserProfile}
                    onPickUserAvatar={handlePickUserAvatar}
                    onExportRecoveryKey={handleExportRecoveryKey}
                    onImportRecoveryKey={handleImportRecoveryKey}
                    onSetDefaultHomeserver={handleSetDefaultHomeserver}
                    onJoinTeamspaceById={handleJoinTeamspaceById}
                    onSetAuthApiUrl={handleSetAuthApiUrl}
                    onRequestAuthOtp={handleRequestAuthOtp}
                    onVerifyAuthOtp={handleVerifyAuthOtp}
                    onUpdateAuthProfile={handleUpdateAuthProfile}
                    onCheckAuthUsername={handleCheckAuthUsername}
                    onLogoutAuth={handleLogoutAuth}
                    onAcceptCloudInvite={handleAcceptCloudInvite}
                    onRefreshAuthState={handleRefreshAuthState}
                    teamConfig={vault.teamConfig}
                    members={vault.members}
                    currentUserHandle={effectiveAuthorHandle}
                    rolePreview={rolePreview}
                    onChangeRolePreview={setRolePreview}
                    onSelectCurrentUser={handleSelectCurrentUser}
                    onSaveTeamConfig={handleSaveTeamConfig}
                    onPublishTeamspace={handlePublishTeamspace}
                    onSyncTeamspaceNow={handleSyncTeamspaceNow}
                    onLeaveTeamspace={handleLeaveTeamspace}
                    onDeleteTeamspace={handleDeleteTeamspace}
                    onOpenMembers={(id) => openMembersTab(id, 'primary')}
                    onOpenInviteMembers={() =>
                      openMembersTab(`__invite__:${Date.now()}`, 'primary')
                    }
                  />
                )}

                {/* Redesigned Start Page / New Tab Hub */}
                {(!activeTab || activeTab.kind === 'home') && (
                  <StartPageView
                    notes={vault.notes}
                    quickTemplates={templateSettings.templates.filter(
                      (tpl) => tpl.showInQuickMenu
                    )}
                    cmdNAction={interfacePrefs.cmdNAction}
                    compact={isSplitOpen}
                    shortcutsEnabled={
                      !searchOpen && !modal && !peekNote && (!isSplitOpen || focusedGroup === 'primary')
                    }
                    onNewNote={() =>
                      void handleCreateNote('', t('empty.untitled'), undefined, 'primary')
                    }
                    onNewBase={() => {
                      setFocusedGroup('primary');
                      setModal({ type: 'database', parentFolder: '' });
                      setModalInput('');
                      setModalIcon('ms:database');
                    }}
                    onNewCanvas={() => void handleCreateCanvas('', undefined, 'primary')}
                    onOpenGraph={() => openGraphTab(false, 'primary')}
                    onQuickOpen={openQuickOpen}
                    onOpenFile={() => void handleOpenFileDialog()}
                    onOpenNote={(noteId) => void openNote(noteId, 'primary')}
                    onCreateFromTemplate={(tplId) =>
                      void handleCreateNoteFromTemplate(tplId, { group: 'primary' })
                    }
                    onOpenSettings={(section) =>
                      openSettingsTab(section ?? 'workbench', 'primary')
                    }
                  />
                )}
                </ErrorBoundary>
                </div>

                {/* Primary Pane / Drag-to-Split Drop Overlays */}
                {paneDropZone === 'primary' && (
                  <div className="absolute inset-2 z-40 rounded-lg border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/45 pointer-events-none flex items-center justify-center">
                    <span className="px-3 py-1.5 rounded-lg bg-[var(--vsc-elevated)] border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-md">
                      {locale === 'en' ? 'Move tab here' : 'Sekmeyi buraya taşı'}
                    </span>
                  </div>
                )}
                {paneDropZone === 'split-create' && (
                  <div className="absolute top-2 bottom-2 right-2 left-1/2 z-40 rounded-lg border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/45 pointer-events-none flex items-center justify-center">
                    <span className="px-3 py-1.5 rounded-lg bg-[var(--vsc-elevated)] border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-md">
                      {locale === 'en' ? 'Split right' : 'Sağa böl'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Secondary Split Editor Group (⌘\) — Independent VS Code TabBar */}
            {isSplitOpen && splitTab && (
              <>
                <div
                  onMouseDown={handleStartSplitResize}
                  className="w-[4px] shrink-0 cursor-col-resize bg-[var(--vsc-border)] hover:bg-[var(--accent)]/50 transition-colors"
                  title={t('split.resize')}
                />
                <div
                  onMouseDown={() => setFocusedGroup('split')}
                  className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--vsc-editor-bg)]"
                >
                  <TabBar
                    groupId="split"
                    tabs={splitTabs}
                    activeTabId={splitTab.id}
                    editorMode={splitEditorMode}
                    isNoteActive={splitTab.kind === 'note'}
                    activeTabKind={splitTab.kind}
                    canDraw={
                      vaultIdentity.canDrawInk && isDrawableTab(splitTab, splitEditorMode)
                    }
                    isDrawActive={
                      vaultIdentity.canDrawInk &&
                      splitInkActive &&
                      isDrawableTab(splitTab, splitEditorMode)
                    }
                    hasInkStrokes={tabHasInkStrokes(splitTab)}
                    isGroupFocused={focusedGroup === 'split'}
                    showNewPageButton={interfacePrefs.newPageSlots.includes('tabBar')}
                    showNewCanvasButton={interfacePrefs.newCanvasSlots.includes('tabBar')}
                    showNewBaseButton={interfacePrefs.newBaseSlots.includes('tabBar')}
                    showNewFolderButton={interfacePrefs.newFolderSlots.includes('tabBar')}
                    newButtonStyle={interfacePrefs.tabBarNewStyle}
                    actionsVisibility={interfacePrefs.tabBarActions}
                    compactDensity={interfacePrefs.density === 'compact'}
                    draggingTab={draggingTab}
                    onDragTabStart={setDraggingTab}
                    onDragTabEnd={handleDragTabEnd}
                    onDropTab={handleMoveTab}
                    onSelectTab={(id) => {
                      setFocusedGroup('split');
                      setSplitActiveTabId(id);
                    }}
                    onCloseTab={closeSplitTab}
                    onTogglePinTab={(id) => handleTogglePinTab(id, 'split')}
                    onCloseOtherTabs={(id) => handleCloseOtherTabs(id, 'split')}
                    onCloseTabsToRight={(id) => handleCloseTabsToRight(id, 'split')}
                    onRevealInSidebar={handleRevealTabInSidebar}
                    onRevealInFileManager={handleRevealTabInFileManager}
                    platform={client.platform}
                    onToggleDraw={() => setSplitInkActive((v) => !v)}
                    onCloseGroup={closeSplitGroup}
                    onNewNote={(anchorEl) => handleNewPageButtonAction(anchorEl, 'split')}
                    onNewCanvas={() => void handleCreateCanvas('')}
                    onNewBase={() => {
                      setModal({ type: 'database', parentFolder: '' });
                      setModalInput('');
                      setModalIcon('ms:database');
                    }}
                    onNewFolder={() => {
                      setModal({ type: 'folder', parentFolder: '' });
                      setModalInput('');
                    }}
                    onToggleEditorMode={() => {
                      setSplitEditorMode((m) => {
                        const next = m === 'rich' ? 'source' : 'rich';
                        if (next === 'source') setSplitInkActive(false);
                        return next;
                      });
                    }}
                  />

                  <div
                    className="flex-1 flex min-h-0 overflow-hidden relative"
                    onDragOverCapture={(e) => {
                      if (!draggingTab || draggingTab.fromGroup !== 'primary') return;
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'move';
                      if (paneDropZone !== 'split') setPaneDropZone('split');
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (paneDropZone === 'split') setPaneDropZone(null);
                      }
                    }}
                    onDropCapture={(e) => {
                      const payload = readTabDragPayload(e, draggingTab);
                      if (!payload || payload.fromGroup !== 'primary') return;
                      e.preventDefault();
                      e.stopPropagation();
                      handleMoveTab(payload, 'split');
                      handleDragTabEnd();
                    }}
                  >
                    <div
                      key={`split:${splitTab.id}`}
                      className="flex-1 flex min-w-0 min-h-0 overflow-hidden kalem-page-transition"
                    >
                    <ErrorBoundary
                      compact
                      resetKey={splitTab.id}
                      fallbackTitle={t('error.splitTitle')}
                      fallbackPreview={
                        splitTab.kind === 'note' && splitNote
                          ? {
                              kind: 'note',
                              title: splitNote.title,
                              subtitle: splitNote.folder,
                              rawText: splitNote.raw || splitNote.content,
                            }
                          : splitTab.kind === 'database' && splitDatabase
                            ? {
                                kind: 'database',
                                title: splitDatabase.name,
                                subtitle: splitDatabase.sourceFolder,
                                rawText: JSON.stringify(splitDatabase, null, 2),
                              }
                            : splitTab.kind === 'canvas' && splitCanvas
                              ? {
                                  kind: 'canvas',
                                  title: splitCanvas.name,
                                  subtitle: splitCanvas.folder,
                                  rawText: splitCanvas.data.nodes
                                    .map((n) => n.text)
                                    .filter(Boolean)
                                    .join('\n\n'),
                                }
                              : { kind: 'other', title: splitTab.title }
                      }
                    >
                      {splitTab.kind === 'note' && splitNote && (
                        <NoteEditor
                          note={splitNote}
                          allNotes={vault.notes}
                          mode={splitEditorMode}
                          inkActive={splitInkActive}
                          onSetInkActive={setSplitInkActive}
                          onSave={handleSaveNote}
                          onSaveRaw={handleSaveNoteRaw}
                          onRename={handleRenameNote}
                          onDelete={handleDeleteNote}
                          onNavigateWikilink={(target, opts) =>
                            handleNavigateWikilink(target, splitNote.folder, opts)
                          }
                          onSelectTag={() => {
                            setActivePanel('tags');
                            setSidebarOpen(true);
                          }}
                        />
                      )}
                      {splitTab.kind === 'database' && splitDatabase && (
                        <BaseView
                          base={splitDatabase}
                          allBases={vault.bases}
                          allNotes={vault.notes}
                          mode={splitEditorMode}
                          inkActive={splitInkActive}
                          onSetInkActive={setSplitInkActive}
                          onOpenNote={openPeekNote}
                          onRenameNote={handleRenameNote}
                          onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
                          onCreateRecord={handleCreateDatabaseRecord}
                          onUpdateBaseConfig={handleUpdateDatabaseConfig}
                        />
                      )}
                      {splitTab.kind === 'canvas' && splitCanvas && (
                        <CanvasView
                          canvas={splitCanvas}
                          allNotes={vault.notes}
                          allBases={vault.bases}
                          mode={splitEditorMode}
                          inkActive={splitInkActive}
                          onSetInkActive={setSplitInkActive}
                          onSave={handleSaveCanvas}
                          onRename={handleRenameCanvas}
                          onOpenNote={openNote}
                          onOpenBase={openDatabase}
                          onTurnIntoPage={(target) =>
                            handleNavigateWikilink(target, splitCanvas.folder)
                          }
                          onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
                          onCreateDatabaseRecord={handleCreateDatabaseRecord}
                          onUpdateBaseConfig={handleUpdateDatabaseConfig}
                        />
                      )}
                      {splitTab.kind === 'file' && (() => {
                        const filePath = splitTab.id.replace(/^file:/, '');
                        const findFileNode = (nodes: typeof vault.tree): (typeof vault.tree)[number] | undefined => {
                          for (const n of nodes) {
                            if (n.type === 'file' && n.path === filePath) return n;
                            if (n.children) {
                              const found = findFileNode(n.children);
                              if (found) return found;
                            }
                          }
                          return undefined;
                        };
                        const fileNode = findFileNode(vault.tree);
                        return (
                          <FileViewer
                            filePath={filePath}
                            fileName={fileNode?.name || splitTab.title}
                            fileKind={fileNode?.fileKind}
                            fileSize={fileNode?.fileSize}
                            platform={client.platform}
                            readOnly={!vaultIdentity.canEditContent}
                            resolveAssetUrl={(rel) => client.resolveAssetUrl(rel)}
                            readTextFile={client.readTextFile}
                            writeTextFile={client.writeTextFile}
                            onRevealInFileManager={(rel) => client.revealInFileManager(rel)}
                            onOpenExternal={client.openAsset}
                          />
                        );
                      })()}
                      {splitTab.kind === 'graph' && (
                        <GraphView
                          notes={vault.notes}
                          activeNoteId={splitNoteId || activeNoteId}
                          initialLocalMode={graphLocalMode}
                          theme={theme}
                          inkActive={splitInkActive}
                          onSetInkActive={setSplitInkActive}
                          onOpenNote={(id) => openNote(id, 'split')}
                          onSelectTagFilter={() => {
                            setActivePanel('tags');
                            setSidebarOpen(true);
                          }}
                        />
                      )}
                      {splitTab.kind === 'members' && (
                        <MembersView
                          vaultName={vault.vaultName}
                          teamConfig={vault.teamConfig}
                          membersBase={vault.membersBase}
                          allBases={vault.bases}
                          userProfile={userProfile}
                          authState={authState}
                          vaultIdentity={vaultIdentity}
                          members={vault.members}
                          mentions={vault.mentions}
                          notes={vault.notes}
                          currentUserHandle={effectiveAuthorHandle}
                          highlightedMemberId={highlightedMemberId}
                          onSelectCurrentUser={handleSelectCurrentUser}
                          onInviteMember={handleInviteMember}
                          onUpdateMember={handleUpdateMember}
                          onDeleteMember={handleDeleteMember}
                          onSaveMembersBase={handleSaveMembersBase}
                          onSaveTeamConfig={handleSaveTeamConfig}
                          onPublishTeamspace={handlePublishTeamspace}
                          onCreateTeamspaceInvite={handleCreateTeamspaceInvite}
                          onListTeamspaceInvites={handleListTeamspaceInvites}
                          onRevokeTeamspaceInvite={handleRevokeTeamspaceInvite}
                          onAddTeamspaceMemberById={handleAddTeamspaceMemberById}
                          onOpenExternalUrl={(url) => client.openExternalUrl?.(url)}
                          onOpenNote={(id) => openNote(id, 'split')}
                        />
                      )}
                      {splitTab.kind === 'settings' && (
                        <SettingsView
                          initialCategory={settingsCategory}
                          theme={theme}
                          appearanceMode={appearanceMode}
                          themeStyle={themeStyle}
                          accentPreset={accentPreset}
                          customAccentHex={customAccentHex}
                          systemAccentHex={systemAccentHex}
                          syncOsAppIcon={syncOsAppIcon}
                          onToggleSyncOsAppIcon={() => setSyncOsAppIcon((v) => !v)}
                          onResetOsAppIcon={() => {
                            setSyncOsAppIcon(false);
                            void client.resetOsAppIcon?.();
                          }}
                          vaultName={vault.vaultName}
                          vaultPath={vault.vaultPath}
                          vaultKind={vaultKind}
                          notes={vault.notes}
                          favoriteNoteIds={favoriteNoteIds}
                          onToggleFavoriteNote={handleToggleFavoriteNote}
                          showStatusBar={showStatusBar}
                          showHiddenFolders={showHiddenFolders}
                          onToggleShowHiddenFolders={() => void handleToggleShowHiddenFolders()}
                          bottomPanelOpen={bottomPanelOpen}
                          sidebarOpen={sidebarOpen}
                          interfacePrefs={interfacePrefs}
                          templateSettings={templateSettings}
                          vaultProfiles={vaultProfiles}
                          secretStorageAvailable={secretStorageAvailable}
                          userDataPath={userDataPath}
                          onOpenUserDataFolder={() => client.openUserDataFolder?.()}
                          onSelectAppearanceMode={setAppearanceMode}
                          onSelectThemeStyle={setThemeStyle}
                          onSelectAccentPreset={setAccentPreset}
                          onChangeCustomAccent={setCustomAccentHex}
                          onToggleStatusBar={() => setShowStatusBar((v) => !v)}
                          onToggleBottomPanel={
          BOTTOM_PANEL_ENABLED ? () => setBottomPanelOpen((v) => !v) : undefined
        }
                          onToggleSidebar={() => setSidebarOpen((v) => !v)}
                          onChangeInterfacePrefs={handleChangeInterfacePrefs}
                          onResetInterfacePrefs={handleResetInterfacePrefs}
                          onChangeTemplateSettings={handleChangeTemplateSettings}
                          onResetTemplateSettings={handleResetTemplateSettings}
                          onCreateNoteFromTemplate={(tplId) =>
                            void handleCreateNoteFromTemplate(tplId, { group: 'split' })
                          }
                          onSwitchVault={handleSwitchVault}
                          onRefreshVaultProfiles={handleRefreshVaultProfiles}
                          onOpenVaultProfile={handleOpenVaultProfile}
                          onUpdateVaultProfile={handleUpdateVaultProfile}
                          onRemoveVaultProfile={handleRemoveVaultProfile}
                          onPickFolderPath={() =>
                            client.pickFolderPath?.() ?? Promise.resolve(null)
                          }
                          buildInfo={buildInfo}
                          updateChannel={updateChannel}
                          updateCheck={updateCheck}
                          checkingUpdates={checkingUpdates}
                          applyingUpdate={applyingUpdate}
                          updateProgress={updateProgress}
                          updateLogs={updateLogs}
                          lastApplyResult={lastApplyResult}
                          autoCheckUpdates={autoCheckUpdates}
                          onChangeUpdateChannel={handleChangeUpdateChannel}
                          onToggleAutoCheckUpdates={handleToggleAutoCheckUpdates}
                          onCheckForUpdates={handleCheckForUpdates}
                          onApplyUpdate={handleApplyUpdate}
                          onRelaunchApp={handleRelaunchApp}
                          onOpenExternalUrl={handleOpenExternalUrl}
                          userProfile={userProfile}
                          deviceIdentity={deviceIdentity}
                          authState={authState}
                          vaultIdentity={vaultIdentity}
                          resolveAssetUrl={(rel) => client.resolveAssetUrl(rel)}
                          onSaveUserProfile={handleSaveUserProfile}
                          onPickUserAvatar={handlePickUserAvatar}
                          onExportRecoveryKey={handleExportRecoveryKey}
                          onImportRecoveryKey={handleImportRecoveryKey}
                          onSetDefaultHomeserver={handleSetDefaultHomeserver}
                          onJoinTeamspaceById={handleJoinTeamspaceById}
                          onSetAuthApiUrl={handleSetAuthApiUrl}
                          onRequestAuthOtp={handleRequestAuthOtp}
                          onVerifyAuthOtp={handleVerifyAuthOtp}
                          onUpdateAuthProfile={handleUpdateAuthProfile}
                          onCheckAuthUsername={handleCheckAuthUsername}
                          onLogoutAuth={handleLogoutAuth}
                          onAcceptCloudInvite={handleAcceptCloudInvite}
                          onRefreshAuthState={handleRefreshAuthState}
                          teamConfig={vault.teamConfig}
                          members={vault.members}
                          currentUserHandle={effectiveAuthorHandle}
                          rolePreview={rolePreview}
                          onChangeRolePreview={setRolePreview}
                          onSelectCurrentUser={handleSelectCurrentUser}
                          onSaveTeamConfig={handleSaveTeamConfig}
                          onPublishTeamspace={handlePublishTeamspace}
                          onSyncTeamspaceNow={handleSyncTeamspaceNow}
                          onLeaveTeamspace={handleLeaveTeamspace}
                          onDeleteTeamspace={handleDeleteTeamspace}
                          onOpenMembers={(id) => openMembersTab(id, 'split')}
                          onOpenInviteMembers={() =>
                            openMembersTab(`__invite__:${Date.now()}`, 'split')
                          }
                        />
                      )}
                      {splitTab.kind === 'home' && (
                        <StartPageView
                          notes={vault.notes}
                          quickTemplates={templateSettings.templates.filter(
                            (tpl) => tpl.showInQuickMenu
                          )}
                          cmdNAction={interfacePrefs.cmdNAction}
                          compact
                          shortcutsEnabled={
                            !searchOpen && !modal && !peekNote && focusedGroup === 'split'
                          }
                          onNewNote={() =>
                            void handleCreateNote('', t('empty.untitled'), undefined, 'split')
                          }
                          onNewBase={() => {
                            setFocusedGroup('split');
                            setModal({ type: 'database', parentFolder: '' });
                            setModalInput('');
                            setModalIcon('ms:database');
                          }}
                          onNewCanvas={() => void handleCreateCanvas('', undefined, 'split')}
                          onOpenGraph={() => openGraphTab(false, 'split')}
                          onQuickOpen={openQuickOpen}
                          onOpenFile={() => void handleOpenFileDialog()}
                          onOpenNote={(noteId) => void openNote(noteId, 'split')}
                          onCreateFromTemplate={(tplId) =>
                            void handleCreateNoteFromTemplate(tplId, { group: 'split' })
                          }
                          onOpenSettings={(section) =>
                            openSettingsTab(section ?? 'workbench', 'split')
                          }
                        />
                      )}
                    </ErrorBoundary>
                    </div>

                    {/* Split Pane Drop Overlay */}
                    {paneDropZone === 'split' && (
                      <div className="absolute inset-2 z-40 rounded-lg border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/45 pointer-events-none flex items-center justify-center">
                        <span className="px-3 py-1.5 rounded-lg bg-[var(--vsc-elevated)] border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-md">
                          {locale === 'en' ? 'Move tab here' : 'Sekmeyi buraya taşı'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Optional Floating Bottom-Right Quick-Create Dock (Page / Canvas / Base / Folder) */}
          {(() => {
            const floatItems: {
              id: string;
              label: string;
              primary?: boolean;
              Icon: React.ComponentType<{ size?: number }>;
              onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
            }[] = [];

            if (interfacePrefs.newPageSlots.includes('floating')) {
              floatItems.push({
                id: 'page',
                label: locale === 'en' ? 'New Page' : 'Yeni Sayfa',
                primary: true,
                Icon: FilePlus,
                onClick: (e) => handleNewPageButtonAction(e.currentTarget, focusedGroup),
              });
            }
            if (interfacePrefs.newCanvasSlots.includes('floating')) {
              floatItems.push({
                id: 'canvas',
                label: locale === 'en' ? 'New Canvas' : 'Yeni Canvas',
                Icon: LayoutDashboard,
                onClick: () => void handleCreateCanvas(''),
              });
            }
            if (interfacePrefs.newBaseSlots.includes('floating')) {
              floatItems.push({
                id: 'base',
                label: locale === 'en' ? 'New Base' : 'Yeni Base',
                Icon: Database,
                onClick: () => {
                  setModal({ type: 'database', parentFolder: '' });
                  setModalInput('');
                  setModalIcon('ms:database');
                },
              });
            }
            if (interfacePrefs.newFolderSlots.includes('floating')) {
              floatItems.push({
                id: 'folder',
                label: locale === 'en' ? 'New Folder' : 'Yeni Klasör',
                Icon: FolderPlus,
                onClick: () => {
                  setModal({ type: 'folder', parentFolder: '' });
                  setModalInput('');
                },
              });
            }

            if (floatItems.length === 0) return null;

            if (floatItems.length === 1) {
              const single = floatItems[0];
              const SingleIcon = single.Icon;
              return (
                <button
                  type="button"
                  onClick={single.onClick}
                  style={{
                    bottom: bottomPanelOpen ? bottomPanelHeight + 16 : 20,
                    boxShadow: 'var(--shadow-lg)',
                  }}
                  className="absolute right-5 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer outline-none"
                  title={single.label}
                >
                  <SingleIcon size={14} />
                  <span>{single.label}</span>
                </button>
              );
            }

            return (
              <div
                style={{
                  bottom: bottomPanelOpen ? bottomPanelHeight + 16 : 20,
                  boxShadow: 'var(--shadow-lg)',
                }}
                className="absolute right-5 z-30 flex items-center gap-1 p-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
              >
                {floatItems.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      title={item.label}
                      className={`w-7 h-7 rounded-[4px] flex items-center justify-center transition cursor-pointer outline-none ${
                        item.primary
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-95'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <Icon size={14} />
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* Collapsible PKM Bottom Panel (Tasks, Scratchpad, Vault Health, Activity — ⌘J) */}
          {BOTTOM_PANEL_ENABLED && bottomPanelOpen && (
            <BottomPanel
              height={bottomPanelHeight}
              activeTab={bottomPanelTab}
              tasks={vault.tasks || []}
              scratchpadText={scratchpadText}
              problems={vaultProblems}
              logs={outputLogs}
              recentNotes={recentNotes}
              vaultKind={vaultKind}
              teamspaceStatus={teamspaceStatus}
              canEdit={vaultIdentity.canEditContent}
              onChangeTab={setBottomPanelTab}
              onResize={setBottomPanelHeight}
              onClose={() => setBottomPanelOpen(false)}
              onToggleTask={(task) => void handleToggleVaultTask(task)}
              onChangeScratchpad={handleChangeScratchpad}
              onPromoteScratchpadToNote={() => void handlePromoteScratchpadToNote()}
              onOpenNote={openNote}
              onOpenBase={(baseId) => openDatabase(baseId)}
              onCreateMissingNote={(title) => handleNavigateWikilink(title)}
              onSyncTeamspaceNow={() => void handleSyncTeamspaceNow()}
              onClearLogs={() => setOutputLogs([])}
            />
          )}
        </main>

        {/* Kalem Side Peek Panel (opens Base records right alongside your page/Base) */}
        {renderedPeekNote && (
          <SidePeekPanel
            note={renderedPeekNote}
            allNotes={vault.notes}
            isClosing={isPeekClosing}
            onClose={() => setPeekNoteId(null)}
            onExpandFull={(id) => {
              setPeekNoteId(null);
              openNote(id);
            }}
            onSave={handleSaveNote}
            onSaveRaw={handleSaveNoteRaw}
            onRename={handleRenameNote}
            onDelete={handleDeleteNote}
            onNavigateWikilink={(target, opts) =>
              handleNavigateWikilink(target, renderedPeekNote.folder, opts)
            }
            onSelectTag={() => {
              setActivePanel('tags');
              setSidebarOpen(true);
            }}
          />
        )}

        {/* Context-Aware Right Inspector Panel (Note, Canvas, Base, Graph & Workspace Overview) */}
        {!peekNote && inspectorOpen && (() => {
          const focusedTab =
            isSplitOpen && focusedGroup === 'split' ? splitTab : activeTab;
          const focusedNote =
            isSplitOpen && focusedGroup === 'split' ? splitNote : activeNote;
          const focusedCanvas =
            isSplitOpen && focusedGroup === 'split' ? splitCanvas : activeCanvas;
          const focusedBase =
            isSplitOpen && focusedGroup === 'split' ? splitDatabase : activeDatabase;

          let context: InspectorContext = { kind: 'overview' };
          if (focusedTab?.kind === 'note' && focusedNote) {
            context = { kind: 'note', note: focusedNote };
          } else if (focusedTab?.kind === 'canvas' && focusedCanvas) {
            context = { kind: 'canvas', canvas: focusedCanvas };
          } else if (focusedTab?.kind === 'database' && focusedBase) {
            context = { kind: 'database', base: focusedBase };
          } else if (focusedTab?.kind === 'graph') {
            context = { kind: 'graph' };
          }

          const noteUnlinked =
            context.kind === 'note'
              ? vault.unlinkedMentions?.[context.note.id] || []
              : [];

          return (
            <InspectorPanel
              width={inspectorWidth}
              context={context}
              allNotes={vault.notes}
              allBases={vault.bases}
              allTags={vault.allTags}
              allBacklinks={vault.backlinks}
              allTasks={vault.tasks || []}
              unlinkedMentions={noteUnlinked}
              canvasCount={(vault.canvases || []).length}
              canEdit={vaultIdentity.canEditContent}
              resolveAssetUrl={client.resolveAssetUrl}
              onResize={setInspectorWidth}
              onClose={() => setInspectorOpen(false)}
              onOpenNote={openNote}
              onNavigateWikilink={(target) =>
                handleNavigateWikilink(
                  target,
                  context.kind === 'note'
                    ? context.note.folder
                    : context.kind === 'canvas'
                      ? context.canvas.folder
                      : ''
                )
              }
              onOpenLocalGraph={() => openGraphTab(true)}
              onScrollToHeading={handleScrollToHeading}
              onLinkUnlinkedMention={(srcId, title, targetPath) =>
                void handleLinkUnlinkedMention(srcId, title, targetPath)
              }
              onToggleTask={(task) => void handleToggleVaultTask(task)}
              onSelectTag={() => {
                setActivePanel('tags');
                setSidebarOpen(true);
              }}
              onOpenAsset={(rel) => void client.openAsset(rel)}
              onFocusCanvasNode={handleFocusCanvasNode}
              onUpdateCanvasNodeColor={(canvasId, nodeId, color) =>
                void handleUpdateCanvasNodeColor(canvasId, nodeId, color)
              }
              onUpdateCanvasNodes={(canvasId, updater) =>
                void handleUpdateCanvasNodes(canvasId, updater)
              }
              onUpdateBaseConfig={(cfg) => void handleUpdateDatabaseConfig(cfg)}
              onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
              onCreateBaseRecord={async (targetBase, overrides, customTitle) => {
                const folder = targetBase.sourceFolder || '';
                await handleCreateDatabaseRecord(
                  folder,
                  customTitle || (locale === 'en' ? 'Untitled' : 'Adsız'),
                  overrides || {},
                  { openPeek: false }
                );
              }}
              onOpenBottomTab={(tab) => {
                setBottomPanelTab(tab);
                setBottomPanelOpen(true);
              }}
            />
          );
        })()}
      </div>

      {/* Quick Type Picker Menu when New Page Button Default Action is 'picker' */}
      {newPageMenu && (
        <NewPageQuickMenu
          anchorEl={newPageMenu.anchorEl}
          templates={templateSettings.templates}
          onClose={() => setNewPageMenu(null)}
          onNewNote={() => {
            void handleCreateNote('', undefined, undefined, newPageMenu.group);
          }}
          onNewNoteFromTemplate={(templateId) => {
            void handleCreateNoteFromTemplate(templateId, {
              group: newPageMenu.group,
            });
          }}
          onManageTemplates={() => openSettingsTab('templates')}
          onNewCanvas={() => {
            void handleCreateCanvas('');
          }}
          onNewBase={() => {
            setModal({ type: 'database', parentFolder: '' });
            setModalInput('');
            setModalIcon('ms:database');
          }}
          onNewFolder={() => {
            setModal({ type: 'folder', parentFolder: '' });
            setModalInput('');
          }}
        />
      )}

      {/* Optional VS Code Status Bar (⌘⇧B or Command Palette) */}
      {showStatusBar && (
        <StatusBar
          vaultName={vault.vaultName}
          vaultKind={vaultKind}
          teamspaceStatus={teamspaceStatus}
          noteCount={vault.notes.length}
          baseCount={vault.bases.length}
          brokenLinkCount={brokenLinkCount}
          breadcrumbSegments={
            isSplitOpen && focusedGroup === 'split'
              ? splitBreadcrumbSegments
              : breadcrumbSegments
          }
          showBreadcrumbs={interfacePrefs.breadcrumbs === 'show'}
          visibleItems={interfacePrefs.statusBarItems}
          onToggleItem={(item: StatusBarItemKey) => {
            setInterfacePrefs((prev) => {
              const exists = prev.statusBarItems.includes(item);
              const nextItems = exists
                ? prev.statusBarItems.filter((k) => k !== item)
                : [...prev.statusBarItems, item];
              return {
                ...prev,
                statusBarItems: nextItems,
                ...(item === 'breadcrumbs'
                  ? { breadcrumbs: exists ? 'hide' : 'show' }
                  : {}),
              };
            });
          }}
          onResetItems={() => {
            setInterfacePrefs((prev) => ({
              ...prev,
              breadcrumbs: 'show',
              statusBarItems: [...ALL_STATUS_BAR_ITEMS],
            }));
          }}
          activeWordCount={activeTab?.kind === 'note' ? activeNote?.wordCount : undefined}
          activeViewLabel={
            activeTab?.kind === 'note'
              ? editorMode === 'rich'
                ? 'Rich Markdown'
                : 'Raw YAML/MD'
              : activeTab?.kind === 'database'
                ? editorMode === 'source'
                  ? 'Base JSON'
                  : 'Base'
                : activeTab?.kind === 'canvas'
                  ? editorMode === 'source'
                    ? 'Canvas JSON'
                    : 'Canvas'
                  : activeTab?.kind === 'file'
                    ? 'File'
                  : activeTab?.kind === 'graph'
                  ? 'Graph View'
                  : activeTab?.kind === 'settings'
                    ? t('settings.title')
                    : activeTab?.kind === 'home'
                      ? t('empty.newTab')
                      : undefined
          }
          onSwitchVault={handleSwitchVault}
          onSyncTeamspaceNow={() => void handleSyncTeamspaceNow()}
          onOpenProblems={() => {
            setBottomPanelTab('health');
            setBottomPanelOpen(true);
          }}
          onHide={() => setShowStatusBar(false)}
        />
      )}

      {/* VS Code Quick Open / Command Palette (⌘K / ⌘P / ⌘⇧P) */}
      <CommandPalette
        open={searchOpen}
        initialMode={paletteMode}
        notes={vault.notes}
        favoriteNoteIds={favoriteNoteIds}
        canvases={vault.canvases}
        databases={vault.databases}
        templates={templateSettings.templates}
        actionButtons={buttonsEnabled ? actionButtons : []}
        onRunActionButton={buttonsEnabled ? handleTriggerActionButton : undefined}
        onOpenButtonsPanel={
          buttonsEnabled
            ? () => {
                setActivePanel('buttons');
                setSidebarOpen(true);
              }
            : undefined
        }
        theme={theme}
        appearanceMode={appearanceMode}
        themeStyle={themeStyle}
        accentPreset={accentPreset}
        showStatusBar={showStatusBar}
        bottomPanelOpen={bottomPanelOpen}
        isDrawActive={
          isSplitOpen && focusedGroup === 'split'
            ? splitInkActive
            : primaryInkActive
        }
        onClose={() => setSearchOpen(false)}
        onSelectNote={openNote}
        onSelectCanvas={(canvasId) => openCanvas(canvasId)}
        onSelectDatabase={(dbId) => openDatabase(dbId)}
        onCreateNoteWithTitle={(title) => handleCreateNote('', title)}
        onCreateNoteFromTemplate={(templateId) =>
          void handleCreateNoteFromTemplate(templateId)
        }
        onOpenTemplateSettings={() => openSettingsTab('templates')}
        onCreateCanvas={() => handleCreateCanvas('')}
        onCreateDatabase={() => {
          setModal({ type: 'database', parentFolder: '' });
          setModalInput('');
          setModalIcon('database');
        }}
        onOpenGraph={() => openGraphTab(false)}
        onOpenSettings={openSettingsTab}
        onToggleSplit={handleToggleSplit}
        onToggleTheme={handleToggleDarkLight}
        onSelectAppearanceMode={setAppearanceMode}
        onSelectThemeStyle={setThemeStyle}
        onSelectAccentPreset={setAccentPreset}
        onToggleStatusBar={() => setShowStatusBar((v) => !v)}
        onToggleBottomPanel={
          BOTTOM_PANEL_ENABLED ? () => setBottomPanelOpen((v) => !v) : undefined
        }
        onToggleDraw={toggleFocusedInkMode}
        onSwitchVault={handleSwitchVault}
      />

      {/* File-based Import Modal (CSV, PDF, Text & Markdown, HTML, Word) */}
      {buttonEditorModal && (
        <ButtonEditorModal
          initialButton={buttonEditorModal.editing}
          presetActionType={buttonEditorModal.presetActionType}
          bases={vault.databases}
          notes={vault.notes}
          canvases={vault.canvases || []}
          folders={vaultFolderPaths}
          templates={templateSettings.templates}
          members={vault.members}
          locale={locale}
          onSave={handleSaveActionButton}
          onClose={() => setButtonEditorModal(null)}
        />
      )}

      {buttonRunModal && (
        <ButtonRunModal
          button={buttonRunModal}
          bases={vault.databases}
          notes={vault.notes}
          templates={templateSettings.templates}
          locale={locale}
          onConfirm={(overrides) => {
            const target = buttonRunModal;
            setButtonRunModal(null);
            void executeActionButton(target, overrides);
          }}
          onCancel={() => setButtonRunModal(null)}
        />
      )}

      {importModalOpen && (
        <ImportModal
          onClose={() => setImportModalOpen(false)}
          onImport={async (kind: ImportFileKind) => {
            if (!client.importDocuments) {
              return {
                canceled: true,
                createdNoteIds: [],
                createdBaseIds: [],
                errors: ['Importer unavailable'],
              };
            }
            const res = await client.importDocuments(kind);
            if (!res.canceled && (res.createdBaseIds.length > 0 || res.createdNoteIds.length > 0)) {
              const index = await client.scanVault();
              setVault(index);
              if (res.createdBaseIds.length > 0) {
                void openDatabase(res.createdBaseIds[0]);
              } else if (res.createdNoteIds.length > 0) {
                void openNote(res.createdNoteIds[0]);
              }
            }
            return res;
          }}
        />
      )}

      {/* Create Folder / Database Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4"
          onMouseDown={() => setModal(null)}
        >
          <form
            onSubmit={handleModalSubmit}
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-5"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {modal.type === 'folder' ? t('modal.newFolder') : t('modal.newBase')}
                </h3>
                {modal.parentFolder && (
                  <p className="text-[11px] font-mono-code text-[var(--text-muted)] mt-0.5 truncate max-w-[340px]">
                    {modal.parentFolder}/
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {modal.type === 'database' && (
              <div className="mb-3 relative">
                <label className="block text-xs text-[var(--text-muted)] mb-1.5">
                  {t('modal.pickIcon')}
                </label>
                <div className="flex gap-1.5 flex-wrap items-center">
                  {MODAL_BASE_ICON_PRESETS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => {
                        setModalIcon(ic);
                        setModalIconPickerOpen(false);
                      }}
                      className={`w-8 h-8 rounded border flex items-center justify-center cursor-pointer transition ${
                        modalIcon === ic
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <AppIcon icon={ic} size={15} />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setModalIconPickerOpen((v) => !v)}
                    className={`h-8 px-2.5 rounded border text-xs inline-flex items-center gap-1.5 cursor-pointer transition ${
                      modalIconPickerOpen || !MODAL_BASE_ICON_PRESETS.includes(modalIcon)
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                    }`}
                    title={
                      locale === 'en'
                        ? 'Material Icon, Emoji, or Upload Image'
                        : 'Material İkon, Emoji veya Görsel Yükle'
                    }
                  >
                    {!MODAL_BASE_ICON_PRESETS.includes(modalIcon) && (
                      <AppIcon icon={modalIcon} size={14} />
                    )}
                    <span>{locale === 'en' ? 'More...' : 'Tümü...'}</span>
                  </button>
                </div>
                {modalIconPickerOpen && (
                  <div className="absolute left-0 top-full mt-2 z-50">
                    <IconPickerPopover
                      currentIcon={modalIcon}
                      onSelect={(iconValue) => {
                        setModalIcon(iconValue);
                        setModalIconPickerOpen(false);
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            <label className="block text-xs text-[var(--text-muted)] mb-1.5">
              {modal.type === 'folder' ? t('modal.folderName') : t('modal.baseName')}
            </label>
            <input
              autoFocus
              type="text"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              placeholder={
                modal.type === 'folder'
                  ? t('modal.folderPlaceholder')
                  : t('modal.basePlaceholder')
              }
              className="w-full px-3 py-2 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] mb-4"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3 py-1.5 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold cursor-pointer"
              >
                {t('common.create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {windowExternalDropActive && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 pointer-events-none transition-opacity duration-150"
          style={{
            background: [
              'linear-gradient(to bottom, color-mix(in srgb, var(--accent) 28%, transparent) 0%, transparent 14%)',
              'linear-gradient(to top, color-mix(in srgb, var(--accent) 28%, transparent) 0%, transparent 14%)',
              'linear-gradient(to right, color-mix(in srgb, var(--accent) 24%, transparent) 0%, transparent 10%)',
              'linear-gradient(to left, color-mix(in srgb, var(--accent) 24%, transparent) 0%, transparent 10%)',
            ].join(', '),
            boxShadow: 'inset 0 0 42px 2px color-mix(in srgb, var(--accent) 22%, transparent)',
          }}
        />
      )}

      {shortcutToast && (
        <div
          style={{ boxShadow: 'var(--shadow-lg)' }}
          className="fixed bottom-9 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs text-[var(--text-primary)] pointer-events-none select-none"
        >
          {shortcutToast}
        </div>
      )}

      <JoinTeamspaceModal
        open={Boolean(deepLinkJoinPrompt)}
        locale={locale}
        initialSpaceInput={deepLinkJoinPrompt?.spaceInput}
        initialInviteCode={deepLinkJoinPrompt?.inviteCode}
        onClose={() => setDeepLinkJoinPrompt(null)}
        onJoinTeamspaceById={handleJoinTeamspaceById}
      />
    </div>
    </ContextMenuProvider>
    </WorkspaceProvider>
    </I18nProvider>
  );
};
