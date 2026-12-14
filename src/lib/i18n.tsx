import React, { createContext, useContext } from 'react';
import type { LocaleSetting, ResolvedLocale } from '@shared/types';

export const TR_STRINGS = {
  // General
  'app.loading': 'Kalemlique Vault açılıyor…',
  'common.cancel': 'İptal',
  'common.create': 'Oluştur',
  'common.open': 'Aç',
  'common.close': 'Kapat',
  'common.delete': 'Sil',
  'common.rename': 'Yeniden Adlandır',
  'common.duplicate': 'Çoğalt',
  'common.active': 'Aktif',
  'common.dark': 'Koyu',
  'common.light': 'Açık',
  'common.system': 'Sistem',
  'common.personal': 'Kişisel',
  'common.team': 'Ekip',

  // TitleBar
  'titlebar.searchPlaceholder': 'Ara veya Komut Çalıştır',
  'titlebar.toggleSidebar': 'Sol Gezgin Panelini Aç/Kapat (⌘\\)',
  'titlebar.toggleBottomPanel': 'Alt Paneli Aç/Kapat — Görevler, Karalama & Vault Sağlığı (⌘J)',
  'titlebar.toggleInspector': 'Sağ Denetçi Panelini Aç/Kapat',

  // ActivityBar & Manage Menu
  'activity.explorer': 'Gezgin (Explorer)',
  'activity.search': 'Vault İçi Arama (⌘⇧F)',
  'activity.inbox': '@Mention & Görevlerim (Inbox)',
  'activity.tags': 'Etiketler (#tags)',
  'activity.bases': 'Bases (Tabanlar)',
  'activity.graph': 'Graph View (⌘G)',
  'activity.switchLight': 'Açık Temaya Geç',
  'activity.switchDark': 'Koyu Temaya Geç',
  'activity.manage': 'Yönet & Ayarlar (⌘,)',
  'menu.commandPalette': 'Komut Paleti…',
  'menu.settings': 'Ayarlar',
  'menu.themeAndAccent': 'Renk Teması & Vurgu Rengi',
  'menu.language': 'Dil / Language',
  'menu.shortcuts': 'Klavye Kısayolları',
  'menu.showStatusBar': 'Status Bar Göster',
  'menu.hideStatusBar': 'Status Bar Gizle',
  'menu.showBottomPanel': 'Alt Paneli Aç',
  'menu.hideBottomPanel': 'Alt Paneli Gizle',
  'menu.switchVault': 'Vault Klasörü Değiştir…',

  // TabBar & Empty State & Split View
  'tab.markdown': 'Markdown',
  'tab.preview': 'Önizleme',
  'tab.toSource': 'Ham Markdown Kaynağına Geç',
  'tab.toRich': 'Sayfa Görünümüne Geç',
  'tab.penMode': 'Kalem Modu (⇧⌘D)',
  'tab.penModeExit': 'Kalem Modundan Çık (Esc / ⇧⌘D)',
  'tab.splitEditor': 'Editörü Sağda Böl (⌘⌥\\)',
  'tab.newPage': 'Yeni Sayfa (⌘N)',
  'tab.close': 'Kapat (⌘W)',
  'split.label': 'Bölünmüş',
  'split.close': 'Bölünmüş Görünümü Kapat (⌘⌥\\)',
  'split.resize': 'Bölünmüş ekranı yeniden boyutlandır',
  'empty.newTab': 'Yeni Sekme',
  'empty.newNote': 'Yeni not',
  'empty.newBase': 'Yeni base',
  'empty.newCanvas': 'Yeni canvas',
  'empty.graphView': 'Graph view',
  'empty.goToFile': 'Dosyaya git',
  'empty.untitled': 'Adsız',

  // StatusBar
  'status.teamVaultTooltip': 'Ekip Vault (Gerçek Zamanlı) — Vault değiştir',
  'status.personalVaultTooltip': 'Kişisel Vault (Yerel) — Vault değiştir',
  'status.totalNotes': 'Toplam not sayısı',
  'status.totalBases': 'Toplam Base sayısı',
  'status.brokenLinks': '{count} Vault sağlığı uyarısı — Vault Sağlığı panelini aç',
  'status.noBrokenLinks': 'Vault sağlıklı — Vault Sağlığı panelini aç',
  'status.wordCount': '{words} kelime · ~{min} dk',
  'status.wordCountTooltip': 'Aktif not kelime sayısı ve tahmini okuma süresi',
  'status.hide': "Status Bar'ı Gizle (⌘⇧B)",

  // BottomPanel
  'bottom.resize': 'Alt paneli boyutlandır',
  'bottom.problems': 'Problems',
  'bottom.output': 'Output',
  'bottom.clearLogs': 'Çıktı günlüğünü temizle',
  'bottom.close': 'Alt Paneli Kapat (⌘J)',
  'bottom.noProblems': 'Vault içinde çözümlenmemiş [[Wikilink]] veya formül sorunu bulunamadı.',
  'bottom.noLogs': 'Henüz çalışma alanı aktivite kaydı yok.',
  'bottom.createMissing': '"{title}" notunu oluştur',
  'problem.unresolvedLink': 'Çözümlenmemiş bağlantı: [[{target}]]',

  // SettingsView
  'settings.title': 'Ayarlar',
  'settings.searchPlaceholder': 'Ayarlarda ara (örn: dil, status bar, tema, vault, kısayol)...',
  'settings.cat.workbench': 'Çalışma Alanı & Görünüm',
  'settings.cat.vaults': 'Vault & Teamspace',
  'settings.cat.security': 'Güvenlik & Veri Motoru',
  'settings.cat.shortcuts': 'Klavye Kısayolları',
  'settings.cat.updates': 'Güncellemeler',
  'settings.lang.title': 'Dil (Language)',
  'settings.lang.desc': 'Arayüz, ayarlar ve uygulama menüsü dilini seçin.',
  'settings.lang.auto': 'Sistem Dili (Otomatik)',
  'settings.lang.tr': 'Türkçe',
  'settings.lang.en': 'English',
  'settings.accent.title': 'Vurgu Rengi (Accent Color)',
  'settings.accent.systemTitle': 'Cihaz Vurgu Rengini Kullan (Otomatik)',
  'settings.accent.detected': 'Algılanan sistem rengi: {hex}',
  'settings.accent.watching': 'macOS / Windows sistem rengi otomatik izlenir',
  'settings.accent.manual': 'Manuel Renk Seçimi',
  'settings.accent.customTooltip': 'Özel renk seç',
  'settings.themes.title': 'Tema Tipi',
  'settings.appearance.title': 'Işık Modu',
  'settings.appearance.desc': 'Koyu, açık veya cihazın sistem ışık ayarını takip eden otomatik mod seçin.',
  'settings.panels.title': 'Çalışma Alanı Panelleri',
  'settings.panels.statusBarTitle': 'Alt Status Bar (Opsiyonel)',
  'settings.panels.statusBarDesc': 'Aktif Vault tipi, dosya yolu (breadcrumbs), kırık [[Wikilink]] sayacı ve kelime sayısını gösteren alt durum çubuğu (⌘⇧B).',
  'settings.panels.bottomPanelTitle': 'Alt Panel — Görevler, Karalama & Vault Sağlığı',
  'settings.panels.bottomPanelDesc': 'Vault genelindeki görevler, hızlı karalama, Vault sağlığı denetimleri ve aktivite akışını gösteren alt panel (⌘J).',
  'settings.panels.sidebarTitle': 'Sol Gezgin Paneli (Primary Side Bar)',
  'settings.panels.sidebarDesc': 'Açık sekmeler ve Vault dosya ağacı panelini göster/gizle (⌘\\).',
  'settings.panels.titleBarSearchTitle': 'Üst Arama Çubuğu — Ara veya Komut Çalıştır (Opsiyonel)',
  'settings.panels.titleBarSearchDesc': 'Üst pencere başlığındaki "Ara veya Komut Çalıştır" (⌘P) arama alanını göster/gizle.',
  'settings.vaults.title': 'Kayıtlı Vaultlar',
  'settings.vaults.personalBadge': 'Kişisel Vault · Yerel Disk',
  'settings.vaults.teamBadge': 'Ekip Vault · Gerçek Zamanlı',
  'settings.vaults.chooseFolder': 'Klasör Seç',
  'settings.vaults.recentTitle': 'Kayıtlı Vaultlar',
  'settings.vaults.noRecent': 'Kayıtlı Vault bulunmuyor.',
  'settings.vaults.nameLabel': 'Vault Adı',
  'settings.vaults.pathLabel': 'Klasör Yolu (Path)',
  'settings.vaults.save': 'Kaydet',
  'settings.userData.title': 'Kullanıcı Ayarları Klasörü',
  'settings.userData.desc': 'Uygulama yapılandırması, Vault profilleri ve yerel tercihler bu klasörde saklanır.',
  'settings.userData.openButton': 'Klasörü Aç',
  'settings.userData.browserUnavailable': 'Yalnızca masaüstü uygulamasında kullanılabilir',
  'settings.vaults.teamTitle': 'Gerçek Zamanlı Teamspace (Yjs CRDT)',
  'settings.vaults.teamPlanned': 'Aktif · Yjs CRDT',
  'settings.vaults.teamDesc': "Kişisel Vault'larınız her zaman %100 yerel ve sunucusuz kalır. Ekip Vault (Teamspace) modunda tüm belgeler yine kendi diskinizde tutulur; Ed25519 kriptografik kimlik, Yjs CRDT canlı düzenleme, Canvas çoklu imleçleri ve rol bazlı yetkilendirme (RBAC) ile ekibinizle eşzamanlı çalışırsınız.",
  'settings.security.title': 'Güvenlik & Yerel Veri Egemenliği',
  'settings.security.safeStorageTitle': 'İşletim Sistemi Şifreli Anahtar Deposu (safeStorage)',
  'settings.security.safeStorageActive': 'Aktif — Ed25519 kimlik anahtarları ve oturum belirteçleri macOS Keychain / Windows DPAPI ile şifrelenir.',
  'settings.security.safeStorageBrowser': 'Tarayıcı önizleme modunda devre dışı (Electron masaüstünde otomatik aktiftir).',
  'settings.security.atomicTitle': 'Atomik Dosya Yazımı & Artımlı Vault Önbelleği',
  'settings.security.atomicDesc': 'Tüm .md, .base ve .canvas kayıtları geçici dosya + atomik yeniden adlandırma ile yazılır; değişmeyen dosyalar tekrar parse edilmez.',
  'settings.security.cspTitle': 'CSP-Uyumlu AST Formül Motoru & Sandbox',
  'settings.security.cspDesc': 'Base formülleri eval()/Function() kullanmadan güvenli aritmetik parser ile çalışır; Renderer süreci sandbox + contextIsolation altındadır.',
  'settings.shortcuts.title': 'Klavye Kısayolları',

  // CommandPalette
  'palette.placeholder': 'Not, Base veya komut ara…',
  'palette.noResults': 'Eşleşen sonuç bulunamadı.',
  'palette.createNoteTitle': '"{query}" adında yeni not oluştur',
  'palette.createNoteSub': 'Vault kök klasöründe .md dosyası oluşturur',
  'palette.openGraph': 'Graph View Aç',
  'palette.openGraphSub': 'Tüm notlar ve bağlantılar bilgi ağı haritası',
  'palette.newBase': 'Yeni Base Oluştur',
  'palette.newBaseSub': 'Tablo, Pano, Galeri, Liste ve Takvim görünümlü yerel veritabanı (.base)',
  'palette.switchLight': 'Açık Temaya Geç',
  'palette.switchDark': 'Koyu Temaya Geç',
  'palette.switchThemeSub': 'Açık / koyu tema modunu değiştir (⌘⇧L)',
  'palette.switchVault': 'Yerel Vault Klasörü Değiştir',
  'palette.switchVaultSub': 'Diskte başka bir Markdown klasörü aç',
  'palette.statusBarSub': 'Alt durum çubuğunu aç/kapat (⌘⇧B)',
  'palette.bottomPanelSub': 'Görevler, Karalama, Vault Sağlığı ve Aktivite alt panelini aç/kapat (⌘J)',
  'palette.splitTitle': 'Editörü Sağda Böl (Split View)',
  'palette.splitSub': 'İki notu veya Base + Notu yan yana görüntüle (⌘⌥\\)',
  'palette.settingsTitle': 'Ayarlar Sekmesini Aç',
  'palette.settingsSub': 'Dil, Tema, Accent Color, Vault profilleri ve Kısayollar (⌘,)',
  'palette.accentSystemTitle': 'Vurgu Rengi: Cihaz Rengini Kullan (Otomatik)',
  'palette.accentSystemSub': 'macOS / Windows sistem accent color algılamasını etkinleştir',
  'palette.switchLangToEn': 'Dil: English (İngilizceye Geç)',
  'palette.switchLangToTr': 'Language: Türkçe (Switch to Turkish)',
  'palette.switchLangSub': 'Arayüz ve menü dilini anında değiştir',
  'palette.rootVault': 'Kök Vault',
  'palette.baseViews': 'Base · {count} görünüm',

  // Modals & SideBar Context
  'modal.newFolder': 'Yeni Klasör Oluştur',
  'modal.newBase': 'Yeni Base Oluştur',
  'modal.pickIcon': 'İkon Seç',
  'modal.folderName': 'Klasör Adı',
  'modal.baseName': 'Base Adı',
  'modal.folderPlaceholder': 'Örn: Araştırmalar',
  'modal.basePlaceholder': 'Örn: Okuma Listesi',
  'sidebar.newNote': 'Yeni Not',
  'sidebar.revealMac': "Finder'da Göster",
  'sidebar.revealWin': "Explorer'da Göster",
  'sidebar.revealLinux': 'Dosya Yöneticisinde Göster',
  'vaultSwitcher.openFolder': 'Vault Klasörü Aç…',
  'vaultSwitcher.manageProfiles': 'Vault Profillerini Yönet…',
  'vaultSwitcher.edit': 'Düzenle',
  'vaultSwitcher.helpTooltip': 'Klavye Kısayolları & Yardım',
  'vaultSwitcher.settingsTooltip': 'Ayarlar (⌘,)',
  'vaultSwitcher.switchTooltip': 'Vault Değiştir',
  'vaultSwitcher.addProfile': 'Vault Ekle',
  'vaultSwitcher.removeFromList': 'Listeden Kaldır',
  'vaultSwitcher.renamePlaceholder': 'Profil adı…',

  // ErrorBoundary
  'error.defaultTitle': 'Beklenmeyen bir arayüz hatası oluştu',
  'error.appTitle': 'Kalemlique çalışma alanında bir hata oluştu',
  'error.viewTitle': 'Aktif görünüm yüklenirken hata oluştu',
  'error.splitTitle': 'Bölünmüş görünüm yüklenirken hata oluştu',
  'error.safeNote': 'Yerel Vault dosyalarınız güvendedir. Aşağıdaki seçeneklerle görünümü kurtarabilirsiniz.',
  'error.recover': 'Görünümü Kurtar',
  'error.reload': 'Uygulamayı Yenile',
} as const;

export type TranslationKey = keyof typeof TR_STRINGS;

export const EN_STRINGS: Record<TranslationKey, string> = {
  // General
  'app.loading': 'Opening Kalemlique Vault…',
  'common.cancel': 'Cancel',
  'common.create': 'Create',
  'common.open': 'Open',
  'common.close': 'Close',
  'common.delete': 'Delete',
  'common.rename': 'Rename',
  'common.duplicate': 'Duplicate',
  'common.active': 'Active',
  'common.dark': 'Dark',
  'common.light': 'Light',
  'common.system': 'System',
  'common.personal': 'Personal',
  'common.team': 'Team',

  // TitleBar
  'titlebar.searchPlaceholder': 'Search or Run Command',
  'titlebar.toggleSidebar': 'Toggle Primary Side Bar (⌘\\)',
  'titlebar.toggleBottomPanel': 'Toggle Bottom Panel — Tasks, Scratchpad & Vault Health (⌘J)',
  'titlebar.toggleInspector': 'Toggle Right Inspector Panel',

  // ActivityBar & Manage Menu
  'activity.explorer': 'Explorer',
  'activity.search': 'Search in Vault (⌘⇧F)',
  'activity.inbox': '@Mentions & My Tasks (Inbox)',
  'activity.tags': 'Tags (#tags)',
  'activity.bases': 'Bases',
  'activity.graph': 'Graph View (⌘G)',
  'activity.switchLight': 'Switch to Light Theme',
  'activity.switchDark': 'Switch to Dark Theme',
  'activity.manage': 'Manage & Settings (⌘,)',
  'menu.commandPalette': 'Command Palette…',
  'menu.settings': 'Settings',
  'menu.themeAndAccent': 'Color Theme & Accent Color',
  'menu.language': 'Language / Dil',
  'menu.shortcuts': 'Keyboard Shortcuts',
  'menu.showStatusBar': 'Show Status Bar',
  'menu.hideStatusBar': 'Hide Status Bar',
  'menu.showBottomPanel': 'Show Bottom Panel',
  'menu.hideBottomPanel': 'Hide Bottom Panel',
  'menu.switchVault': 'Switch Vault Folder…',

  // TabBar & Empty State & Split View
  'tab.markdown': 'Markdown',
  'tab.preview': 'Preview',
  'tab.toSource': 'Switch to Raw Markdown Source',
  'tab.toRich': 'Switch to Rich Page View',
  'tab.penMode': 'Pen Mode (⇧⌘D)',
  'tab.penModeExit': 'Exit Pen Mode (Esc / ⇧⌘D)',
  'tab.splitEditor': 'Split Editor Right (⌘⌥\\)',
  'tab.newPage': 'New Page (⌘N)',
  'tab.close': 'Close (⌘W)',
  'split.label': 'Split',
  'split.close': 'Close Split View (⌘⌥\\)',
  'split.resize': 'Resize split view',
  'empty.newTab': 'New Tab',
  'empty.newNote': 'New note',
  'empty.newBase': 'New base',
  'empty.newCanvas': 'New canvas',
  'empty.graphView': 'Graph view',
  'empty.goToFile': 'Go to file',
  'empty.untitled': 'Untitled',

  // StatusBar
  'status.teamVaultTooltip': 'Team Vault (Real-Time) — Switch vault',
  'status.personalVaultTooltip': 'Personal Vault (Local) — Switch vault',
  'status.totalNotes': 'Total notes',
  'status.totalBases': 'Total Bases',
  'status.brokenLinks': '{count} Vault health issue(s) — Open Vault Health panel',
  'status.noBrokenLinks': 'Vault healthy — Open Vault Health panel',
  'status.wordCount': '{words} words · ~{min} min',
  'status.wordCountTooltip': 'Active note word count and estimated reading time',
  'status.hide': 'Hide Status Bar (⌘⇧B)',

  // BottomPanel
  'bottom.resize': 'Resize bottom panel',
  'bottom.problems': 'Problems',
  'bottom.output': 'Output',
  'bottom.clearLogs': 'Clear output log',
  'bottom.close': 'Close Bottom Panel (⌘J)',
  'bottom.noProblems': 'No unresolved [[Wikilink]] or formula issues found in Vault.',
  'bottom.noLogs': 'No workspace activity logs yet.',
  'bottom.createMissing': 'Create note "{title}"',
  'problem.unresolvedLink': 'Unresolved link: [[{target}]]',

  // SettingsView
  'settings.title': 'Settings',
  'settings.searchPlaceholder': 'Search settings (e.g. language, status bar, theme, vault, shortcut)...',
  'settings.cat.workbench': 'Workspace & Appearance',
  'settings.cat.vaults': 'Vaults & Teamspaces',
  'settings.cat.security': 'Security & Data Engine',
  'settings.cat.shortcuts': 'Keyboard Shortcuts',
  'settings.cat.updates': 'Updates',
  'settings.lang.title': 'Language',
  'settings.lang.desc': 'Choose the display language for the workbench UI and native menus.',
  'settings.lang.auto': 'System Language (Auto)',
  'settings.lang.tr': 'Türkçe',
  'settings.lang.en': 'English',
  'settings.accent.title': 'Accent Color',
  'settings.accent.systemTitle': 'Use Device Accent Color (Auto)',
  'settings.accent.detected': 'Detected system color: {hex}',
  'settings.accent.watching': 'Automatically follows macOS / Windows accent color',
  'settings.accent.manual': 'Manual Color Selection',
  'settings.accent.customTooltip': 'Pick custom color',
  'settings.themes.title': 'Theme Style',
  'settings.appearance.title': 'Appearance',
  'settings.appearance.desc': 'Choose Dark, Light, or follow your device system appearance automatically.',
  'settings.panels.title': 'Workspace Panels',
  'settings.panels.statusBarTitle': 'Status Bar (Optional)',
  'settings.panels.statusBarDesc': 'Compact bottom status bar showing Vault type, file path breadcrumbs, broken [[Wikilink]] count, and word count (⌘⇧B).',
  'settings.panels.bottomPanelTitle': 'Bottom Panel — Tasks, Scratchpad & Vault Health',
  'settings.panels.bottomPanelDesc': 'Collapsible bottom drawer with vault-wide Tasks, quick Scratchpad, Vault Health checks, and Activity feed (⌘J).',
  'settings.panels.sidebarTitle': 'Primary Side Bar',
  'settings.panels.sidebarDesc': 'Show or hide Open Editors and Vault file tree (⌘\\).',
  'settings.panels.titleBarSearchTitle': 'Title Bar Search — Search or Run Command (Optional)',
  'settings.panels.titleBarSearchDesc': 'Show or hide the "Search or Run Command" (⌘P) bar in the top title bar.',
  'settings.vaults.title': 'Saved Vaults',
  'settings.vaults.personalBadge': 'Personal Vault · Local Disk',
  'settings.vaults.teamBadge': 'Team Vault · Real-Time',
  'settings.vaults.chooseFolder': 'Choose Folder',
  'settings.vaults.recentTitle': 'Saved Vaults',
  'settings.vaults.noRecent': 'No saved vaults yet.',
  'settings.vaults.nameLabel': 'Vault Name',
  'settings.vaults.pathLabel': 'Folder Path',
  'settings.vaults.save': 'Save',
  'settings.userData.title': 'User Settings Folder',
  'settings.userData.desc': 'Application configuration, Vault profiles, and local preferences are stored here.',
  'settings.userData.openButton': 'Open Folder',
  'settings.userData.browserUnavailable': 'Available in the desktop app only',
  'settings.vaults.teamTitle': 'Real-Time Teamspace (Yjs CRDT)',
  'settings.vaults.teamPlanned': 'Active · Yjs CRDT',
  'settings.vaults.teamDesc': 'Personal Vaults remain 100% local and serverless. In Team Vault (Teamspace) mode, every document still lives on your local disk while enabling real-time Yjs CRDT editing, live Canvas cursors, Ed25519 identity, and role-based access control (RBAC).',
  'settings.security.title': 'Security & Local Data Sovereignty',
  'settings.security.safeStorageTitle': 'OS Encrypted Keychain (safeStorage)',
  'settings.security.safeStorageActive': 'Active — Ed25519 device keys and session credentials are encrypted via macOS Keychain / Windows DPAPI.',
  'settings.security.safeStorageBrowser': 'Disabled in browser preview mode (automatically active in Electron desktop app).',
  'settings.security.atomicTitle': 'Atomic File Writes & Incremental Vault Cache',
  'settings.security.atomicDesc': 'All .md, .base, and .canvas writes use temp file + atomic rename; unchanged files are never re-parsed.',
  'settings.security.cspTitle': 'CSP-Safe AST Formula Engine & Sandbox',
  'settings.security.cspDesc': 'Base formulas run via a safe arithmetic parser without eval()/Function(); Renderer runs under sandbox + contextIsolation.',
  'settings.shortcuts.title': 'Keyboard Shortcuts',

  // CommandPalette
  'palette.placeholder': 'Search notes, Bases, or commands…',
  'palette.noResults': 'No matching results found.',
  'palette.createNoteTitle': 'Create new note "{query}"',
  'palette.createNoteSub': 'Creates a .md file in the Vault root folder',
  'palette.openGraph': 'Open Graph View',
  'palette.openGraphSub': 'Interactive knowledge graph of all notes and links',
  'palette.newBase': 'Create New Base',
  'palette.newBaseSub': 'Structured local database (.base) with Table, Board, Gallery, List, and Calendar views',
  'palette.switchLight': 'Switch to Light Theme',
  'palette.switchDark': 'Switch to Dark Theme',
  'palette.switchThemeSub': 'Toggle between light and dark theme modes (⌘⇧L)',
  'palette.switchVault': 'Switch Local Vault Folder',
  'palette.switchVaultSub': 'Open another Markdown folder on disk',
  'palette.statusBarSub': 'Toggle bottom status bar (⌘⇧B)',
  'palette.bottomPanelSub': 'Toggle Tasks, Scratchpad, Vault Health & Activity drawer (⌘J)',
  'palette.splitTitle': 'Split Editor Right (Split View)',
  'palette.splitSub': 'View two notes or a Base and a Note side by side (⌘⌥\\)',
  'palette.settingsTitle': 'Open Settings Tab',
  'palette.settingsSub': 'Language, Theme, Accent Color, Vault profiles, and Shortcuts (⌘,)',
  'palette.accentSystemTitle': 'Accent Color: Use Device Color (Auto)',
  'palette.accentSystemSub': 'Enable live macOS / Windows system accent detection',
  'palette.switchLangToEn': 'Language: Switch to English',
  'palette.switchLangToTr': 'Dil: Türkçeye Geç (Switch to Turkish)',
  'palette.switchLangSub': 'Immediately switch UI and menu language',
  'palette.rootVault': 'Root Vault',
  'palette.baseViews': 'Base · {count} views',

  // Modals & SideBar Context
  'modal.newFolder': 'Create New Folder',
  'modal.newBase': 'Create New Base',
  'modal.pickIcon': 'Choose Icon',
  'modal.folderName': 'Folder Name',
  'modal.baseName': 'Base Name',
  'modal.folderPlaceholder': 'e.g. Research',
  'modal.basePlaceholder': 'e.g. Reading List',
  'sidebar.newNote': 'New Note',
  'sidebar.revealMac': 'Reveal in Finder',
  'sidebar.revealWin': 'Reveal in Explorer',
  'sidebar.revealLinux': 'Show in File Manager',
  'vaultSwitcher.openFolder': 'Open Vault Folder…',
  'vaultSwitcher.manageProfiles': 'Manage Vault Profiles…',
  'vaultSwitcher.edit': 'Edit',
  'vaultSwitcher.helpTooltip': 'Keyboard Shortcuts & Help',
  'vaultSwitcher.settingsTooltip': 'Settings (⌘,)',
  'vaultSwitcher.switchTooltip': 'Switch Vault',
  'vaultSwitcher.addProfile': 'Add Vault',
  'vaultSwitcher.removeFromList': 'Remove from List',
  'vaultSwitcher.renamePlaceholder': 'Profile name…',

  // ErrorBoundary
  'error.defaultTitle': 'An unexpected UI error occurred',
  'error.appTitle': 'An error occurred in Kalemlique workspace',
  'error.viewTitle': 'Failed to render the active view',
  'error.splitTitle': 'Failed to render the split view',
  'error.safeNote': 'Your local Vault files are safe. Use the options below to recover the view.',
  'error.recover': 'Recover View',
  'error.reload': 'Reload App',
};

export function resolveLocale(
  setting: LocaleSetting,
  navigatorLang?: string
): ResolvedLocale {
  if (setting === 'tr' || setting === 'en') return setting;
  const lang = (
    navigatorLang ??
    (typeof navigator !== 'undefined' ? navigator.language : 'en')
  ).toLowerCase();
  return lang.startsWith('tr') ? 'tr' : 'en';
}

export function translate(
  locale: ResolvedLocale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = locale === 'en' ? EN_STRINGS : TR_STRINGS;
  let text: string = dict[key] ?? TR_STRINGS[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}

export interface I18nContextValue {
  localeSetting: LocaleSetting;
  locale: ResolvedLocale;
  setLocaleSetting: (setting: LocaleSetting) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  localeSetting: 'auto',
  locale: 'en',
  setLocaleSetting: () => {},
  t: (key, params) => translate('en', key, params),
});

export const I18nProvider: React.FC<{
  value: I18nContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
);

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
