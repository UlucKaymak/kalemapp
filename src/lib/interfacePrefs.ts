export type NewPageButtonSlot =
  | 'titlebar'
  | 'activityBar'
  | 'sidebarHeader'
  | 'tabBar'
  | 'floating';

export type NewPageDefaultAction = 'note' | 'canvas' | 'picker';
export type TabBarNewButtonStyle = 'rightActions' | 'afterTabs' | 'both';
export type TitleBarSearchStyle = 'full' | 'compact' | 'hidden';
export type VisibilityOption = 'show' | 'hide';
export type TabBarActionsVisibility = 'all' | 'essential' | 'minimal';
export type ActivityBarPosition = 'left' | 'hidden';
export type UiDensity = 'comfortable' | 'compact';

export interface InterfacePrefs {
  newPageSlots: NewPageButtonSlot[];
  newPageAction: NewPageDefaultAction;
  tabBarNewStyle: TabBarNewButtonStyle;
  titleBarSearch: TitleBarSearchStyle;
  showOpenEditors: VisibilityOption;
  breadcrumbs: VisibilityOption;
  tabBarActions: TabBarActionsVisibility;
  activityBar: ActivityBarPosition;
  density: UiDensity;
}

export const ALL_NEW_PAGE_SLOTS: NewPageButtonSlot[] = [
  'titlebar',
  'activityBar',
  'sidebarHeader',
  'tabBar',
  'floating',
];

export const DEFAULT_INTERFACE_PREFS: InterfacePrefs = {
  newPageSlots: ['sidebarHeader', 'tabBar'],
  newPageAction: 'note',
  tabBarNewStyle: 'rightActions',
  titleBarSearch: 'full',
  showOpenEditors: 'show',
  breadcrumbs: 'show',
  tabBarActions: 'all',
  activityBar: 'left',
  density: 'comfortable',
};

const STORAGE_KEY = 'kalem_ui_layout_prefs';
const VALID_SLOTS = new Set<NewPageButtonSlot>(ALL_NEW_PAGE_SLOTS);

export function sanitizeInterfacePrefs(raw: unknown): InterfacePrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_INTERFACE_PREFS };
  const obj = raw as Record<string, unknown>;

  const newPageSlots = Array.isArray(obj.newPageSlots)
    ? Array.from(
        new Set(
          obj.newPageSlots.filter(
            (s): s is NewPageButtonSlot =>
              typeof s === 'string' && VALID_SLOTS.has(s as NewPageButtonSlot)
          )
        )
      )
    : [...DEFAULT_INTERFACE_PREFS.newPageSlots];

  const newPageAction: NewPageDefaultAction =
    obj.newPageAction === 'note' ||
    obj.newPageAction === 'canvas' ||
    obj.newPageAction === 'picker'
      ? obj.newPageAction
      : DEFAULT_INTERFACE_PREFS.newPageAction;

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

  return {
    newPageSlots,
    newPageAction,
    tabBarNewStyle,
    titleBarSearch,
    showOpenEditors,
    breadcrumbs,
    tabBarActions,
    activityBar,
    density,
  };
}

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return { ...DEFAULT_INTERFACE_PREFS };
    return sanitizeInterfacePrefs(JSON.parse(saved));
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
