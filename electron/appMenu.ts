import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from 'electron';

export type NativeMenuAction =
  | 'new-note'
  | 'new-base'
  | 'new-folder'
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
  | 'go-bases';

export function buildApplicationMenu(options: {
  getMainWindow: () => BrowserWindow | null;
  getActiveVaultPath: () => string;
}): Menu {
  const isMac = process.platform === 'darwin';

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
            label: 'Terracota',
            submenu: [
              { role: 'about' as const, label: 'Terracota Hakkında' },
              { type: 'separator' as const },
              {
                label: 'Ayarlar…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
              { type: 'separator' as const },
              { role: 'services' as const, label: 'Hizmetler' },
              { type: 'separator' as const },
              { role: 'hide' as const, label: "Terracota'yı Gizle" },
              { role: 'hideOthers' as const, label: 'Diğerlerini Gizle' },
              { role: 'unhide' as const, label: 'Tümünü Göster' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: "Terracota'dan Çık" },
            ],
          },
        ]
      : []),

    {
      label: 'Dosya',
      submenu: [
        {
          label: 'Yeni Not',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendAction('new-note'),
        },
        {
          label: 'Yeni Base',
          click: () => sendAction('new-base'),
        },
        {
          label: 'Yeni Klasör',
          click: () => sendAction('new-folder'),
        },
        { type: 'separator' },
        {
          label: 'Vault Klasörü Aç…',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendAction('switch-vault'),
        },
        {
          label: isMac ? "Vault'u Finder'da Göster" : "Vault'u Dosya Yöneticisinde Göster",
          click: () => {
            const vp = options.getActiveVaultPath();
            if (vp) shell.showItemInFolder(vp);
          },
        },
        { type: 'separator' },
        {
          label: 'Sekmeyi Kapat',
          accelerator: 'CmdOrCtrl+W',
          click: () => sendAction('close-tab'),
        },
        ...(isMac
          ? [{ role: 'close' as const, label: 'Pencereyi Kapat', accelerator: 'CmdOrCtrl+Shift+W' }]
          : [
              { type: 'separator' as const },
              {
                label: 'Ayarlar…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendAction('open-settings'),
              },
              { role: 'quit' as const, label: 'Çıkış' },
            ]),
      ],
    },

    {
      label: 'Düzenle',
      submenu: [
        { role: 'undo', label: 'Geri Al' },
        { role: 'redo', label: 'Yinele' },
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
        { role: 'pasteAndMatchStyle', label: 'Biçimlendirmeden Yapıştır' },
        { role: 'delete', label: 'Sil' },
        { role: 'selectAll', label: 'Tümünü Seç' },
        { type: 'separator' },
        {
          label: 'Vault İçi Ara',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendAction('find-in-vault'),
        },
      ],
    },

    {
      label: 'Görünüm',
      submenu: [
        {
          label: 'Komut Paleti…',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => sendAction('command-palette'),
        },
        {
          label: 'Hızlı Aç…',
          accelerator: 'CmdOrCtrl+P',
          click: () => sendAction('quick-open'),
        },
        { type: 'separator' },
        {
          label: 'Sol Gezgin Paneli',
          accelerator: 'CmdOrCtrl+B',
          click: () => sendAction('toggle-sidebar'),
        },
        {
          label: 'Alt Panel (Problems & Output)',
          accelerator: 'CmdOrCtrl+J',
          click: () => sendAction('toggle-bottom-panel'),
        },
        {
          label: 'Sağ Yardımcı Panel',
          click: () => sendAction('toggle-inspector'),
        },
        {
          label: 'Status Bar Göster / Gizle',
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => sendAction('toggle-status-bar'),
        },
        { type: 'separator' },
        {
          label: 'Editörü Sağda Böl (Split View)',
          accelerator: 'CmdOrCtrl+\\',
          click: () => sendAction('toggle-split'),
        },
        {
          label: 'Graph View',
          accelerator: 'CmdOrCtrl+G',
          click: () => sendAction('open-graph'),
        },
        { type: 'separator' },
        {
          label: 'Koyu / Açık Tema Değiştir',
          click: () => sendAction('toggle-theme'),
        },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Gerçek Boyut' },
        { role: 'zoomIn', label: 'Yakınlaştır' },
        { role: 'zoomOut', label: 'Uzaklaştır' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tam Ekran' },
        ...(!app.isPackaged
          ? [
              { type: 'separator' as const },
              { role: 'reload' as const, label: 'Yeniden Yükle' },
              { role: 'toggleDevTools' as const, label: 'Geliştirici Araçları' },
            ]
          : []),
      ],
    },

    {
      label: 'Git',
      submenu: [
        { label: 'Gezgin (Explorer)', click: () => sendAction('go-explorer') },
        { label: 'Vault İçi Arama', click: () => sendAction('go-search') },
        { label: '@Mention & Inbox', click: () => sendAction('go-inbox') },
        { label: 'Etiketler (#tags)', click: () => sendAction('go-tags') },
        { label: 'Bases (Tabanlar)', click: () => sendAction('go-bases') },
        { type: 'separator' },
        { label: 'Graph View', click: () => sendAction('open-graph') },
        { label: 'Ayarlar', click: () => sendAction('open-settings') },
      ],
    },

    {
      label: 'Pencere',
      submenu: [
        { role: 'minimize', label: 'Simge Durumuna Küçült' },
        { role: 'zoom', label: 'Büyüt' },
        ...(isMac
          ? [{ type: 'separator' as const }, { role: 'front' as const, label: 'Tümünü Öne Getir' }]
          : [{ role: 'close' as const, label: 'Kapat' }]),
      ],
    },

    {
      label: 'Yardım',
      submenu: [
        {
          label: 'Klavye Kısayolları',
          click: () => sendAction('open-shortcuts'),
        },
        {
          label: isMac ? "Vault Klasörünü Finder'da Göster" : 'Vault Klasörünü Aç',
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
