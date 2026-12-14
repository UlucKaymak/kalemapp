import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { ResolvedLocale } from '../shared/types';

export type NativeMenuAction =
  | 'new-note'
  | 'new-tab'
  | 'reopen-closed-tab'
  | 'copy-page-link'
  | 'nav-back'
  | 'nav-forward'
  | 'go-up-level'
  | 'new-base'
  | 'new-folder'
  | 'open-file'
  | 'switch-vault'
  | 'close-tab'
  | 'find-in-vault'
  | 'command-palette'
  | 'quick-open'
  | 'toggle-sidebar'
  | 'toggle-bottom-panel'
  | 'toggle-inspector'
  | 'toggle-status-bar'
  | 'toggle-split'
  | 'open-graph'
  | 'toggle-theme'
  | 'open-settings'
  | 'open-shortcuts'
  | 'go-explorer'
  | 'go-search'
  | 'go-inbox'
  | 'go-tags'
  | 'go-bases'
  | 'edit-undo'
  | 'edit-redo';

const MENU_TEXT: Record<
  ResolvedLocale,
  {
    about: string;
    settings: string;
    services: string;
    hide: string;
    hideOthers: string;
    unhide: string;
    quit: string;
    file: string;
    newNote: string;
    newTab: string;
    reopenClosedTab: string;
    copyPageLink: string;
    newBase: string;
    newFolder: string;
    openFile: string;
    openVault: string;
    revealVaultMac: string;
    revealVaultOther: string;
    closeTab: string;
    closeWindow: string;
    exit: string;
    edit: string;
    undo: string;
    redo: string;
    cut: string;
    copy: string;
    paste: string;
    pastePlain: string;
    delete: string;
    selectAll: string;
    findInVault: string;
    view: string;
    commandPalette: string;
    quickOpen: string;
    toggleSidebar: string;
    toggleBottomPanel: string;
    toggleInspector: string;
    toggleStatusBar: string;
    toggleSplit: string;
    graphView: string;
    toggleTheme: string;
    resetZoom: string;
    zoomIn: string;
    zoomOut: string;
    fullScreen: string;
    reload: string;
    devTools: string;
    go: string;
    back: string;
    forward: string;
    upOneLevel: string;
    explorer: string;
    search: string;
    inbox: string;
    tags: string;
    bases: string;
    window: string;
    minimize: string;
    zoom: string;
    front: string;
    close: string;
    help: string;
    shortcuts: string;
    openVaultFolder: string;
  }
> = {
  tr: {
    about: 'Kalemlique Hakkında',
    settings: 'Ayarlar…',
    services: 'Hizmetler',
    hide: "Kalemlique'i Gizle",
    hideOthers: 'Diğerlerini Gizle',
    unhide: 'Tümünü Göster',
    quit: "Kalemlique'ten Çık",
    file: 'Dosya',
    newNote: 'Yeni Sayfa',
    newTab: 'Yeni Sekme',
    reopenClosedTab: 'Kapatılan Sekmeyi Yeniden Aç',
    copyPageLink: 'Sayfa Bağlantısını Kopyala',
    newBase: 'Yeni Base',
    newFolder: 'Yeni Klasör',
    openFile: 'Dosya Aç…',
    openVault: 'Vault Klasörü Aç…',
    revealVaultMac: "Vault'u Finder'da Göster",
    revealVaultOther: "Vault'u Dosya Yöneticisinde Göster",
    closeTab: 'Sekmeyi Kapat',
    closeWindow: 'Pencereyi Kapat',
    exit: 'Çıkış',
    edit: 'Düzenle',
    undo: 'Geri Al',
    redo: 'Yinele',
    cut: 'Kes',
    copy: 'Kopyala',
    paste: 'Yapıştır',
    pastePlain: 'Biçimlendirmeden Yapıştır',
    delete: 'Sil',
    selectAll: 'Tümünü Seç',
    findInVault: 'Vault İçi Ara',
    view: 'Görünüm',
    commandPalette: 'Komut Paleti…',
    quickOpen: 'Hızlı Aç…',
    toggleSidebar: 'Sol Gezgin Paneli',
    toggleBottomPanel: 'Alt Panel (Problems & Output)',
    toggleInspector: 'Sağ Yardımcı Panel',
    toggleStatusBar: 'Status Bar Göster / Gizle',
    toggleSplit: 'Editörü Sağda Böl (Split View)',
    graphView: 'Graph View',
    toggleTheme: 'Koyu / Açık Tema Değiştir',
    resetZoom: 'Gerçek Boyut',
    zoomIn: 'Yakınlaştır',
    zoomOut: 'Uzaklaştır',
    fullScreen: 'Tam Ekran',
    reload: 'Yeniden Yükle',
    devTools: 'Geliştirici Araçları',
    go: 'Git',
    back: 'Geri Git',
    forward: 'İleri Git',
    upOneLevel: 'Üst Düzeye Çık',
    explorer: 'Gezgin (Explorer)',
    search: 'Vault İçi Arama',
    inbox: '@Mention & Inbox',
    tags: 'Etiketler (#tags)',
    bases: 'Bases (Tabanlar)',
    window: 'Pencere',
    minimize: 'Simge Durumuna Küçült',
    zoom: 'Büyüt',
    front: 'Tümünü Öne Getir',
    close: 'Kapat',
    help: 'Yardım',
    shortcuts: 'Klavye Kısayolları',
    openVaultFolder: "Vault Klasörünü Finder'da Göster",
  },
  en: {
    about: 'About Kalemlique',
    settings: 'Settings…',
    services: 'Services',
    hide: 'Hide Kalemlique',
    hideOthers: 'Hide Others',
    unhide: 'Show All',
    quit: 'Quit Kalemlique',
    file: 'File',
    newNote: 'New Page',
    newTab: 'New Tab',
    reopenClosedTab: 'Reopen Closed Tab',
    copyPageLink: 'Copy Page Link',
    newBase: 'New Base',
    newFolder: 'New Folder',
    openFile: 'Open File…',
    openVault: 'Open Vault Folder…',
    revealVaultMac: 'Reveal Vault in Finder',
    revealVaultOther: 'Reveal Vault in File Manager',
    closeTab: 'Close Tab',
    closeWindow: 'Close Window',
    exit: 'Exit',
    edit: 'Edit',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    pastePlain: 'Paste and Match Style',
    delete: 'Delete',
    selectAll: 'Select All',
    findInVault: 'Find in Vault',
    view: 'View',
    commandPalette: 'Command Palette…',
    quickOpen: 'Quick Open…',
    toggleSidebar: 'Primary Side Bar',
    toggleBottomPanel: 'Bottom Panel (Problems & Output)',
    toggleInspector: 'Right Auxiliary Panel',
    toggleStatusBar: 'Toggle Status Bar',
    toggleSplit: 'Split Editor Right',
    graphView: 'Graph View',
    toggleTheme: 'Toggle Dark / Light Theme',
    resetZoom: 'Actual Size',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    fullScreen: 'Toggle Full Screen',
    reload: 'Reload',
    devTools: 'Toggle Developer Tools',
    go: 'Go',
    back: 'Back',
    forward: 'Forward',
    upOneLevel: 'Go Up One Level',
    explorer: 'Explorer',
    search: 'Search in Vault',
    inbox: '@Mentions & Inbox',
    tags: 'Tags (#tags)',
    bases: 'Bases',
    window: 'Window',
    minimize: 'Minimize',
    zoom: 'Zoom',
    front: 'Bring All to Front',
    close: 'Close',
    help: 'Help',
    shortcuts: 'Keyboard Shortcuts',
    openVaultFolder: 'Open Vault Folder',
  },
};

export function buildApplicationMenu(options: {
  getMainWindow: () => BrowserWindow | null;
  getActiveVaultPath: () => string;
  locale?: ResolvedLocale;
}): Menu {
  const isMac = process.platform === 'darwin';
  const m = MENU_TEXT[options.locale === 'tr' ? 'tr' : 'en'];

  const sendAction = (action: NativeMenuAction) => {
    const win = options.getMainWindow();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('menu:action', action);
  };

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Kalemlique',
            submenu: [
              { role: 'about' as const, label: m.about },
              { type: 'separator' as const },
              {
                label: m.settings,
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
              { type: 'separator' as const },
              { role: 'services' as const, label: m.services },
              { type: 'separator' as const },
              { role: 'hide' as const, label: m.hide },
              { role: 'hideOthers' as const, label: m.hideOthers },
              { role: 'unhide' as const, label: m.unhide },
              { type: 'separator' as const },
              { role: 'quit' as const, label: m.quit },
            ],
          },
        ]
      : []),

    {
      label: m.file,
      submenu: [
        {
          label: m.newNote,
          accelerator: 'CmdOrCtrl+N',
          click: () => sendAction('new-note'),
        },
        {
          label: m.newTab,
          accelerator: 'CmdOrCtrl+T',
          click: () => sendAction('new-tab'),
        },
        {
          label: m.reopenClosedTab,
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => sendAction('reopen-closed-tab'),
        },
        {
          label: m.copyPageLink,
          accelerator: 'CmdOrCtrl+L',
          click: () => sendAction('copy-page-link'),
        },
        { type: 'separator' },
        {
          label: m.newBase,
          click: () => sendAction('new-base'),
        },
        {
          label: m.newFolder,
          click: () => sendAction('new-folder'),
        },
        { type: 'separator' },
        {
          label: m.openFile,
          accelerator: 'CmdOrCtrl+O',
          click: () => sendAction('open-file'),
        },
        {
          label: m.openVault,
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendAction('switch-vault'),
        },
        {
          label: isMac ? m.revealVaultMac : m.revealVaultOther,
          click: () => {
            const vp = options.getActiveVaultPath();
            if (vp) shell.showItemInFolder(vp);
          },
        },
        { type: 'separator' },
        {
          label: m.closeTab,
          accelerator: 'CmdOrCtrl+W',
          click: () => sendAction('close-tab'),
        },
        ...(isMac
          ? [{ role: 'close' as const, label: m.closeWindow, accelerator: 'CmdOrCtrl+Shift+W' }]
          : [
              { type: 'separator' as const },
              {
                label: m.settings,
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
              { role: 'quit' as const, label: m.exit },
            ]),
      ],
    },

    {
      label: m.edit,
      submenu: [
        {
          label: m.undo,
          accelerator: 'CmdOrCtrl+Z',
          click: () => sendAction('edit-undo'),
        },
        {
          label: m.redo,
          accelerator: isMac ? 'CmdOrCtrl+Shift+Z' : 'CmdOrCtrl+Y',
          click: () => sendAction('edit-redo'),
        },
        { type: 'separator' },
        { role: 'cut', label: m.cut },
        { role: 'copy', label: m.copy },
        { role: 'paste', label: m.paste },
        { role: 'pasteAndMatchStyle', label: m.pastePlain },
        { role: 'delete', label: m.delete },
        { role: 'selectAll', label: m.selectAll },
        { type: 'separator' },
        {
          label: m.findInVault,
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendAction('find-in-vault'),
        },
      ],
    },

    {
      label: m.view,
      submenu: [
        {
          label: m.commandPalette,
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => sendAction('command-palette'),
        },
        {
          label: m.quickOpen,
          accelerator: 'CmdOrCtrl+P',
          click: () => sendAction('quick-open'),
        },
        { type: 'separator' },
        {
          label: m.toggleSidebar,
          accelerator: 'CmdOrCtrl+\\',
          click: () => sendAction('toggle-sidebar'),
        },
        {
          label: m.toggleBottomPanel,
          accelerator: 'CmdOrCtrl+J',
          click: () => sendAction('toggle-bottom-panel'),
        },
        {
          label: m.toggleInspector,
          click: () => sendAction('toggle-inspector'),
        },
        {
          label: m.toggleStatusBar,
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => sendAction('toggle-status-bar'),
        },
        { type: 'separator' },
        {
          label: m.toggleSplit,
          accelerator: 'CmdOrCtrl+Alt+\\',
          click: () => sendAction('toggle-split'),
        },
        {
          label: m.graphView,
          accelerator: 'CmdOrCtrl+G',
          click: () => sendAction('open-graph'),
        },
        { type: 'separator' },
        {
          label: m.toggleTheme,
          accelerator: 'CmdOrCtrl+Shift+L',
          click: () => sendAction('toggle-theme'),
        },
        { type: 'separator' },
        { role: 'resetZoom', label: m.resetZoom },
        { role: 'zoomIn', label: m.zoomIn },
        { role: 'zoomOut', label: m.zoomOut },
        { type: 'separator' },
        { role: 'togglefullscreen', label: m.fullScreen },
        ...(!app.isPackaged
          ? [
              { type: 'separator' as const },
              { role: 'reload' as const, label: m.reload },
              { role: 'toggleDevTools' as const, label: m.devTools },
            ]
          : []),
      ],
    },

    {
      label: m.go,
      submenu: [
        {
          label: m.back,
          accelerator: 'CmdOrCtrl+[',
          click: () => sendAction('nav-back'),
        },
        {
          label: m.forward,
          accelerator: 'CmdOrCtrl+]',
          click: () => sendAction('nav-forward'),
        },
        {
          label: m.upOneLevel,
          accelerator: 'CmdOrCtrl+Shift+U',
          click: () => sendAction('go-up-level'),
        },
        { type: 'separator' },
        { label: m.explorer, click: () => sendAction('go-explorer') },
        { label: m.search, click: () => sendAction('go-search') },
        { label: m.inbox, click: () => sendAction('go-inbox') },
        { label: m.tags, click: () => sendAction('go-tags') },
        { label: m.bases, click: () => sendAction('go-bases') },
        { type: 'separator' },
        { label: m.graphView, click: () => sendAction('open-graph') },
        { label: m.settings, click: () => sendAction('open-settings') },
      ],
    },

    {
      label: m.window,
      submenu: [
        { role: 'minimize', label: m.minimize },
        { role: 'zoom', label: m.zoom },
        ...(isMac
          ? [{ type: 'separator' as const }, { role: 'front' as const, label: m.front }]
          : [{ role: 'close' as const, label: m.close }]),
      ],
    },

    {
      label: m.help,
      submenu: [
        {
          label: m.shortcuts,
          click: () => sendAction('open-shortcuts'),
        },
        {
          label: isMac ? m.revealVaultMac : m.openVaultFolder,
          click: () => {
            const vp = options.getActiveVaultPath();
            if (vp) shell.showItemInFolder(vp);
          },
        },
      ],
    },
  ];

  return Menu.buildFromTemplate(template);
}
