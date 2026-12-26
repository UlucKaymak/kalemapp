export type QuickCreateSlot =
  | 'titlebar'
  | 'activityBar'
  | 'sidebarHeader'
  | 'tabBar'
  | 'floating';

/** @deprecated Use QuickCreateSlot */
export type NewPageButtonSlot = QuickCreateSlot;

export type NewPageDefaultAction = 'note' | 'canvas' | 'home' | 'picker';
export type CmdNAction = 'home' | 'note' | 'canvas';
export type TabBarNewButtonStyle = 'rightActions' | 'afterTabs' | 'both';
export type TitleBarSearchStyle = 'full' | 'compact' | 'hidden';
export type VisibilityOption = 'show' | 'hide';
export type TabBarActionsVisibility = 'all' | 'essential' | 'minimal';
export type ActivityBarPosition = 'left' | 'hidden';
export type UiDensity = 'comfortable' | 'compact';
export type StatusBarItemKey =
  | 'vault'
  | 'sync'
  | 'counts'
  | 'brokenLinks'
  | 'breadcrumbs'
  | 'wordCount'
  | 'viewLabel'
  | 'encoding';

export const ALL_STATUS_BAR_ITEMS: StatusBarItemKey[] = [
  'vault',
  'sync',
  'counts',
  'brokenLinks',
  'breadcrumbs',
  'wordCount',
  'viewLabel',
  'encoding',
];
export type FontStyleChoice = 'sans' | 'serif';

export interface FontStyleOptionDef {
  id: FontStyleChoice;
  label: string;
  labelTr: string;
  fontName: string;
  fontFamily: string;
}

export const FONT_STYLE_OPTIONS: readonly FontStyleOptionDef[] = [
  {
    id: 'sans',
    label: 'Sans-Serif',
    labelTr: 'Sans-Serif',
    fontName: 'Google Sans Flex',
    fontFamily: "'Google Sans Flex', var(--font-kalem-sans)",
  },
  {
    id: 'serif',
    label: 'Serif',
    labelTr: 'Serif',
    fontName: 'Source Serif 4',
    fontFamily: "'Source Serif 4', Georgia, serif",
  },
] as const;

export interface InterfacePrefs {
  newPageSlots: QuickCreateSlot[];
  newCanvasSlots: QuickCreateSlot[];
  newBaseSlots: QuickCreateSlot[];
  newFolderSlots: QuickCreateSlot[];
  newPageAction: NewPageDefaultAction;
  cmdNAction: CmdNAction;
  tabBarNewStyle: TabBarNewButtonStyle;
  titleBarSearch: TitleBarSearchStyle;
  showOpenEditors: VisibilityOption;
  breadcrumbs: VisibilityOption;
  statusBarItems: StatusBarItemKey[];
  tabBarActions: TabBarActionsVisibility;
  activityBar: ActivityBarPosition;
  density: UiDensity;
  reduceMotion: boolean;
  headingFont: FontStyleChoice;
  bodyFont: FontStyleChoice;
}

export const ALL_QUICK_CREATE_SLOTS: QuickCreateSlot[] = [
  'titlebar',
  'activityBar',
  'sidebarHeader',
  'tabBar',
  'floating',
];

/** @deprecated Use ALL_QUICK_CREATE_SLOTS */
export const ALL_NEW_PAGE_SLOTS = ALL_QUICK_CREATE_SLOTS;

export const DEFAULT_INTERFACE_PREFS: InterfacePrefs = {
  newPageSlots: ['sidebarHeader', 'tabBar'],
  newCanvasSlots: ['sidebarHeader'],
  newBaseSlots: ['sidebarHeader'],
  newFolderSlots: ['sidebarHeader'],
  newPageAction: 'note',
  cmdNAction: 'note',
  tabBarNewStyle: 'rightActions',
  titleBarSearch: 'hidden',
  showOpenEditors: 'show',
  breadcrumbs: 'show',
  statusBarItems: [...ALL_STATUS_BAR_ITEMS],
  tabBarActions: 'all',
  activityBar: 'left',
  density: 'comfortable',
  reduceMotion: false,
  headingFont: 'sans',
  bodyFont: 'serif',
};

const STORAGE_KEY = 'kalem_ui_layout_prefs';
const TITLEBAR_SEARCH_OPTIN_MIGRATION_KEY = 'kalem_titlebar_search_optin_v1';
const VALID_SLOTS = new Set<QuickCreateSlot>(ALL_QUICK_CREATE_SLOTS);

function sanitizeSlotList(
  value: unknown,
  fallback: QuickCreateSlot[]
): QuickCreateSlot[] {
  if (!Array.isArray(value)) return [...fallback];
  return Array.from(
    new Set(
      value.filter(
        (s): s is QuickCreateSlot =>
          typeof s === 'string' && VALID_SLOTS.has(s as QuickCreateSlot)
      )
    )
  );
}

export function sanitizeInterfacePrefs(raw: unknown): InterfacePrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_INTERFACE_PREFS };
  const obj = raw as Record<string, unknown>;

  const newPageSlots = sanitizeSlotList(
    obj.newPageSlots,
    DEFAULT_INTERFACE_PREFS.newPageSlots
  );
  const newCanvasSlots = sanitizeSlotList(
    obj.newCanvasSlots,
    DEFAULT_INTERFACE_PREFS.newCanvasSlots
  );
  const newBaseSlots = sanitizeSlotList(
    obj.newBaseSlots,
    DEFAULT_INTERFACE_PREFS.newBaseSlots
  );
  const newFolderSlots = sanitizeSlotList(
    obj.newFolderSlots,
    DEFAULT_INTERFACE_PREFS.newFolderSlots
  );

  const newPageAction: NewPageDefaultAction =
    obj.newPageAction === 'note' ||
    obj.newPageAction === 'canvas' ||
    obj.newPageAction === 'home' ||
    obj.newPageAction === 'picker'
      ? obj.newPageAction
      : DEFAULT_INTERFACE_PREFS.newPageAction;

  const cmdNAction: CmdNAction =
    obj.cmdNAction === 'home' ||
    obj.cmdNAction === 'note' ||
    obj.cmdNAction === 'canvas'
      ? obj.cmdNAction
      : DEFAULT_INTERFACE_PREFS.cmdNAction;

  const tabBarNewStyle: TabBarNewButtonStyle =
    obj.tabBarNewStyle === 'rightActions' ||
    obj.tabBarNewStyle === 'afterTabs' ||
    obj.tabBarNewStyle === 'both'
      ? obj.tabBarNewStyle
      : DEFAULT_INTERFACE_PREFS.tabBarNewStyle;

  const titleBarSearch: TitleBarSearchStyle =
    obj.titleBarSearch === 'full' ||
    obj.titleBarSearch === 'compact' ||
    obj.titleBarSearch === 'hidden'
      ? obj.titleBarSearch
      : DEFAULT_INTERFACE_PREFS.titleBarSearch;

  const showOpenEditors: VisibilityOption =
    obj.showOpenEditors === 'show' || obj.showOpenEditors === 'hide'
      ? obj.showOpenEditors
      : DEFAULT_INTERFACE_PREFS.showOpenEditors;

  const breadcrumbs: VisibilityOption =
    obj.breadcrumbs === 'show' || obj.breadcrumbs === 'hide'
      ? obj.breadcrumbs
      : DEFAULT_INTERFACE_PREFS.breadcrumbs;

  const validStatusItems = new Set<StatusBarItemKey>(ALL_STATUS_BAR_ITEMS);
  const statusBarItems: StatusBarItemKey[] = Array.isArray(obj.statusBarItems)
    ? Array.from(
        new Set(
          obj.statusBarItems.filter(
            (v): v is StatusBarItemKey =>
              typeof v === 'string' && validStatusItems.has(v as StatusBarItemKey)
          )
        )
      )
    : breadcrumbs === 'hide'
      ? ALL_STATUS_BAR_ITEMS.filter((k) => k !== 'breadcrumbs')
      : [...ALL_STATUS_BAR_ITEMS];

  const tabBarActions: TabBarActionsVisibility =
    obj.tabBarActions === 'all' ||
    obj.tabBarActions === 'essential' ||
    obj.tabBarActions === 'minimal'
      ? obj.tabBarActions
      : DEFAULT_INTERFACE_PREFS.tabBarActions;

  const activityBar: ActivityBarPosition =
    obj.activityBar === 'left' || obj.activityBar === 'hidden'
      ? obj.activityBar
      : DEFAULT_INTERFACE_PREFS.activityBar;

  const density: UiDensity =
    obj.density === 'comfortable' || obj.density === 'compact'
      ? obj.density
      : DEFAULT_INTERFACE_PREFS.density;

  const reduceMotion =
    typeof obj.reduceMotion === 'boolean'
      ? obj.reduceMotion
      : DEFAULT_INTERFACE_PREFS.reduceMotion;

  const headingFont: FontStyleChoice =
    obj.headingFont === 'sans' || obj.headingFont === 'serif'
      ? obj.headingFont
      : obj.appFont === 'serif' || obj.appFont === 'literary'
        ? 'serif'
        : DEFAULT_INTERFACE_PREFS.headingFont;

  const bodyFont: FontStyleChoice =
    obj.bodyFont === 'sans' || obj.bodyFont === 'serif'
      ? obj.bodyFont
      : obj.appFont === 'sans' || obj.appFont === 'minimal'
        ? 'sans'
        : obj.appFont === 'serif' || obj.appFont === 'literary' || obj.appFont === 'editorial'
          ? 'serif'
          : DEFAULT_INTERFACE_PREFS.bodyFont;

  return {
    newPageSlots,
    newCanvasSlots,
    newBaseSlots,
    newFolderSlots,
    newPageAction,
    cmdNAction,
    tabBarNewStyle,
    titleBarSearch,
    showOpenEditors,
    breadcrumbs,
    statusBarItems,
    tabBarActions,
    activityBar,
    density,
    reduceMotion,
    headingFont,
    bodyFont,
  };
}

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      localStorage.setItem(TITLEBAR_SEARCH_OPTIN_MIGRATION_KEY, '1');
      return { ...DEFAULT_INTERFACE_PREFS };
    }
    const prefs = sanitizeInterfacePrefs(JSON.parse(saved));
    // One-time migration: Title Bar "Search or Run Command" is now opt-in (hidden by default)
    if (!localStorage.getItem(TITLEBAR_SEARCH_OPTIN_MIGRATION_KEY)) {
      localStorage.setItem(TITLEBAR_SEARCH_OPTIN_MIGRATION_KEY, '1');
      if (prefs.titleBarSearch === 'full') {
        const migrated: InterfacePrefs = { ...prefs, titleBarSearch: 'hidden' };
        saveInterfacePrefs(migrated);
        return migrated;
      }
    }
    return prefs;
  } catch {
    return { ...DEFAULT_INTERFACE_PREFS };
  }
}

export function saveInterfacePrefs(prefs: InterfacePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}
