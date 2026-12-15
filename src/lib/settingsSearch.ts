export type SearchableSettingsCategory =
  | 'workbench'
  | 'profile'
  | 'vaults'
  | 'interface'
  | 'templates'
  | 'integrations'
  | 'shortcuts'
  | 'updates';

export interface SettingsSearchEntry {
  id: string;
  category: SearchableSettingsCategory;
  title: string;
  description: string;
  keywords: string;
}

export interface SettingsSearchResult {
  matchedIds: Set<string>;
  countsByCategory: Record<SearchableSettingsCategory, number>;
  rankedEntries: SettingsSearchEntry[];
  topCategory: SearchableSettingsCategory | null;
}

const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
};

/**
 * Normalizes text for case-insensitive, Turkish-diacritic-insensitive matching.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .replace(/[çğıöşü]/g, (ch) => TURKISH_CHAR_MAP[ch] ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSettingsSearchEntries(options: {
  locale: 'tr' | 'en';
  vaultKind?: 'personal' | 'team';
}): SettingsSearchEntry[] {
  const isEn = options.locale === 'en';
  const entries: SettingsSearchEntry[] = [
    // Workbench
    {
      id: 'wb.language',
      category: 'workbench',
      title: isEn ? 'Language' : 'Dil',
      description: isEn
        ? 'Choose application display language (Auto, Turkish, English).'
        : 'Uygulama arayüz dilini seçin (Otomatik, Türkçe, İngilizce).',
      keywords: 'language dil turkce english auto locale ceviri',
    },
    {
      id: 'wb.useTabsForPages',
      category: 'workbench',
      title: isEn ? 'Use tabs for pages' : 'Sayfalar için sekme kullan',
      description: isEn
        ? 'Render each H1 heading in a Markdown page as a Settings-style tab.'
        : 'Markdown sayfasındaki her H1 başlığını Ayarlar tarzı bir sekme olarak gösterir.',
      keywords: 'tabs h1 heading pages markdown sekme baslik sayfa',
    },
    {
      id: 'wb.appearance',
      category: 'workbench',
      title: isEn ? 'Appearance Mode' : 'Görünüm Modu',
      description: isEn
        ? 'Switch between Dark, Light, or System appearance.'
        : 'Koyu, Açık veya Sistem görünümü arasında geçiş yapın.',
      keywords: 'appearance gorunum dark light system koyu acik sistem mode isik gece gunduz tema theme reduce motion azaltilmis hareket animasyon',
    },
    {
      id: 'wb.themes',
      category: 'workbench',
      title: isEn ? 'Theme Style & Accent Color' : 'Tema Stili ve Vurgu Rengi',
      description: isEn
        ? 'Customize theme preset, monochrome/system/custom accent color, and OS app icon sync.'
        : 'Tema stilini, vurgu rengini (monochrome, sistem, özel) ve OS uygulama ikonu eşitlemesini ayarlayın.',
      keywords:
        'theme tema color renk accent vurgu dim los monochrome catppuccin mocha latte custom ozel icon ikon dock finder taskbar',
    },
    {
      id: 'wb.panel.titleBarSearch',
      category: 'workbench',
      title: isEn ? 'Title Bar Search' : 'Başlık Çubuğu Arama Alanı',
      description: isEn
        ? 'Show or hide the search/command bar in the top title bar.'
        : 'Üst başlık çubuğundaki arama ve komut alanını gösterin veya gizleyin.',
      keywords: 'title bar search baslik cubugu arama command komut',
    },
    {
      id: 'wb.panel.statusBar',
      category: 'workbench',
      title: isEn ? 'Status Bar' : 'Durum Çubuğu (Status Bar)',
      description: isEn
        ? 'Toggle the bottom status bar.'
        : 'Alt durum çubuğunu açıp kapatın.',
      keywords: 'status bar durum cubugu alt panel footer',
    },
    {
      id: 'wb.panel.bottomPanel',
      category: 'workbench',
      title: isEn ? 'Bottom Panel' : 'Alt Panel',
      description: isEn
        ? 'Toggle the bottom panel (Tasks, Scratchpad & Health).'
        : 'Alt paneli (Görevler, Karalama & Sağlık) açıp kapatın.',
      keywords: 'bottom panel alt panel tasks gorevler scratchpad karalama health saglik',
    },
    {
      id: 'wb.panel.sidebar',
      category: 'workbench',
      title: isEn ? 'Left Sidebar' : 'Sol Kenar Çubuğu',
      description: isEn
        ? 'Show or hide the left explorer sidebar.'
        : 'Sol dosya gezgini kenar çubuğunu gösterin veya gizleyin.',
      keywords: 'sidebar kenar cubugu explorer gezgin panel',
    },
    {
      id: 'wb.panel.openEditors',
      category: 'workbench',
      title: isEn ? 'Open Editors Menu' : 'Open Editors (Açık Sekmeler) Menüsü',
      description: isEn
        ? 'Show or hide the Open Editors list above the Explorer tree.'
        : 'Sol Gezginde Vault ağacının üstündeki Open Editors (Açık Sekmeler) menüsünü açıp kapatın.',
      keywords: 'open editors acik sekmeler explorer gezgin menu',
    },

    // Interface Layout
    {
      id: 'if.newPageSlots',
      category: 'interface',
      title: isEn ? 'New Page Button Locations' : 'Yeni Sayfa Butonu Konumları',
      description: isEn
        ? 'Choose which workbench regions display a New Page button.'
        : 'Yeni Sayfa butonunun arayüzde hangi alanlarda görüneceğini seçin.',
      keywords: 'interface arayuz new page yeni sayfa button buton floating yuzer titlebar activity tab',
    },
    {
      id: 'if.newCanvasSlots',
      category: 'interface',
      title: isEn ? 'New Canvas Button Locations' : 'Yeni Canvas Butonu Konumları',
      description: isEn
        ? 'Choose which workbench regions display a New Canvas button.'
        : 'Yeni Canvas butonunun arayüzde hangi alanlarda görüneceğini seçin.',
      keywords: 'interface arayuz new canvas yeni canvas button buton floating titlebar activity tab',
    },
    {
      id: 'if.newBaseSlots',
      category: 'interface',
      title: isEn ? 'New Base Button Locations' : 'Yeni Base Butonu Konumları',
      description: isEn
        ? 'Choose which workbench regions display a New Base button.'
        : 'Yeni Base (Veritabanı) butonunun arayüzde hangi alanlarda görüneceğini seçin.',
      keywords: 'interface arayuz new base yeni base veritabani database button buton',
    },
    {
      id: 'if.newFolderSlots',
      category: 'interface',
      title: isEn ? 'New Folder Button Locations' : 'Yeni Klasör Butonu Konumları',
      description: isEn
        ? 'Choose which workbench regions display a New Folder button.'
        : 'Yeni Klasör butonunun arayüzde hangi alanlarda görüneceğini seçin.',
      keywords: 'interface arayuz new folder yeni klasor button buton',
    },
    {
      id: 'if.cmdNAction',
      category: 'interface',
      title: isEn ? '⌘N Shortcut Behavior' : '⌘N Kısayol Davranışı',
      description: isEn
        ? 'Choose what pressing ⌘N / Ctrl+N creates or opens.'
        : '⌘N / Ctrl+N kısayoluna basıldığında ne açılacağını seçin.',
      keywords: 'cmd+n ctrl+n shortcut kisayol new tab note canvas home start screen baslangic',
    },
    {
      id: 'if.newPageDefaultAction',
      category: 'interface',
      title: isEn ? 'New Page Default Action' : 'Yeni Sayfa Butonu Varsayılan Eylemi',
      description: isEn
        ? 'Choose whether the New Page button creates a blank note or opens template picker.'
        : 'Yeni Sayfa butonunun boş not mu oluşturacağını yoksa şablon seçiciyi mi açacağını belirleyin.',
      keywords: 'new page default action varsayilan eylem template sablon blank note',
    },
    {
      id: 'if.tabNewPosition',
      category: 'interface',
      title: isEn ? 'Tab Bar (+) Button Position' : 'Sekme Çubuğu (+) Buton Konumu',
      description: isEn
        ? 'Position of the new tab (+) button in the editor tab bar.'
        : 'Editör sekme çubuğundaki yeni sekme (+) butonunun konumu.',
      keywords: 'tab bar sekme cubugu plus button konum position',
    },
    {
      id: 'if.titleBarSearch',
      category: 'interface',
      title: isEn
        ? 'Title Bar Search (Search or Run Command)'
        : 'Üst Başlık Çubuğu Arama Alanı (Ara veya Komut Çalıştır)',
      description: isEn
        ? 'Hidden by default for a clean title bar. Enable Full or Compact style if desired.'
        : 'Sade bir üst çubuk için varsayılan olarak gizlidir. İsterseniz Tam veya Kompakt görünümü açabilirsiniz.',
      keywords: 'title bar search baslik cubugu arama full compact vault name',
    },
    {
      id: 'if.tabBarActions',
      category: 'interface',
      title: isEn ? 'Tab Bar Action Controls' : 'Sekme Çubuğu Aksiyonları',
      description: isEn
        ? 'Choose which action buttons appear on the right side of each tab bar.'
        : 'Sekme çubuğunun sağındaki araç düğmelerini (Markdown, Kalem, Split) belirleyin.',
      keywords: 'tab bar actions sekme cubugu aksiyonlar markdown pen kalem split minimal essential',
    },
    {
      id: 'if.breadcrumbs',
      category: 'interface',
      title: isEn ? 'Footer Breadcrumbs Path' : 'Alt Çubuk Yol Göstergesi (Breadcrumbs)',
      description: isEn
        ? 'Display folder and document path inside the bottom Status Bar.'
        : 'Alt durum çubuğunda (Status Bar) klasör ve sayfa yolunu gösterin veya gizleyin.',
      keywords: 'breadcrumbs yol gostergesi status bar footer path',
    },
    {
      id: 'if.openEditors',
      category: 'interface',
      title: isEn
        ? 'Explorer "Open Editors" Menu'
        : 'Gezgin "Open Editors" (Açık Sekmeler) Menüsü',
      description: isEn
        ? 'Show or hide the Open Editors accordion above the Vault tree.'
        : 'Sol Gezginde Vault ağacının üstündeki Open Editors (Açık Sekmeler) menüsünü açıp kapatın.',
      keywords: 'open editors acik sekmeler explorer gezgin',
    },
    {
      id: 'if.activityBar',
      category: 'interface',
      title: isEn ? 'Left Activity Bar' : 'Sol Aktivite Çubuğu',
      description: isEn
        ? 'Keep the far-left icon rail visible or hide it for focus mode.'
        : 'En soldaki ikon çubuğunu görünür tutun veya odak modu için gizleyin.',
      keywords: 'activity bar aktivite cubugu focus mode odak modu left rail',
    },
    {
      id: 'if.density',
      category: 'interface',
      title: isEn ? 'Interface Density' : 'Arayüz Yoğunluğu',
      description: isEn
        ? 'Adjust vertical spacing of tabs and file tree rows.'
        : 'Sekme çubuğu ve dosya ağacı satırlarının dikey sıkılığını ayarlayın.',
      keywords: 'density yogunluk comfortable compact rahat kompakt spacing',
    },

    // Profile
    {
      id: 'profile.identity',
      category: 'profile',
      title: isEn ? 'My Profile & Account Identity' : 'Profilim ve Hesap Kimliği',
      description: isEn
        ? 'Manage display name, username handle, avatar, cursor color, and device identity.'
        : 'Görünen ad, kullanıcı adı, avatar, imleç rengi ve cihaz kimliğini yönetin.',
      keywords:
        'profile profil profilim account hesap userid username kullanici adi avatar fotograf cursor imlec identity kimlik',
    },
    {
      id: 'profile.security',
      category: 'profile',
      title: isEn ? 'Recovery Key, Homeserver & AppData' : 'Kurtarma Anahtarı, Sunucu ve AppData',
      description: isEn
        ? 'Export or import recovery key, configure default homeserver, or open user data folder.'
        : 'Kurtarma anahtarını dışa/içe aktarın, varsayılan sunucuyu ayarlayın veya kullanıcı veri klasörünü açın.',
      keywords:
        'recovery key kurtarma anahtari homeserver sunucu appdata user data yapilandirma config folder klasor',
    },

    // Vaults
    {
      id: 'vaults.manage',
      category: 'vaults',
      title: isEn ? 'Vaults & Teamspaces' : 'Vaultlar ve Ekip Alanları (Teamspace)',
      description: isEn
        ? 'Switch, create, edit, or remove local Vaults and configure Teamspace sync, members, and invites.'
        : 'Yerel Vaultları yönetin, değiştirin, kaldırın veya Teamspace senkronizasyon, üye ve davetlerini yapılandırın.',
      keywords:
        options.vaultKind === 'team'
          ? 'vault vaults klasor folder personal kisisel team ekip teamspace uye member handle mention author created_by last_edited_by spaceid sync senkron preview rol davet invite join'
          : 'vault vaults klasor folder personal kisisel teamspace join katil',
    },

    // Templates
    {
      id: 'templates.manage',
      category: 'templates',
      title: isEn ? 'Note Templates & Triggers' : 'Not Şablonları ve Tetikleyiciler',
      description: isEn
        ? 'Create, edit, and schedule automatic daily, hourly, weekly, meeting, or quick note templates.'
        : 'Günlük, saatlik, haftalık, toplantı veya hızlı not şablonlarını oluşturun, düzenleyin ve zamanlayın.',
      keywords:
        'template templates sablon sablonlar toplanti meeting anlik quick reminder hatirlatma gunluk daily saatlik hourly haftalik weekly created etiket tag trigger',
    },

    // Connections
    {
      id: 'connections.googleCalendar',
      category: 'integrations',
      title: 'Connections · Google Calendar',
      description: isEn
        ? 'Connect your Google account and configure free OAuth Client ID for two-way Base Calendar sync.'
        : 'İki yönlü Base Takvim senkronizasyonu için Google hesabınızı bağlayın ve ücretsiz OAuth Client ID ayarlayın.',
      keywords:
        'connections baglantilar integration integrations entegrasyon google calendar takvim sync senkronizasyon oauth client id',
    },

    // Updates
    {
      id: 'updates.manage',
      category: 'updates',
      title: isEn ? 'App Updates & Release Channel' : 'Uygulama Güncellemeleri ve Sürüm Kanalı',
      description: isEn
        ? 'Check for GitHub updates, switch between Stable and Beta channels, and view build version/commit.'
        : 'GitHub güncellemelerini denetleyin, Stable ve Beta kanalları arasında geçiş yapın ve sürüm/commit bilgilerini görün.',
      keywords:
        'update updates guncelle guncelleme github commit sha surum version branch dal release beta stable kanal channel auto check',
    },
  ];

  return entries;
}

export function runSettingsSearch(
  rawQuery: string,
  entries: SettingsSearchEntry[],
  shortcutMatchesCount: number
): SettingsSearchResult {
  const normQuery = normalizeSearchText(rawQuery);
  const countsByCategory: Record<SearchableSettingsCategory, number> = {
    workbench: 0,
    profile: 0,
    vaults: 0,
    interface: 0,
    templates: 0,
    integrations: 0,
    shortcuts: 0,
    updates: 0,
  };

  if (!normQuery) {
    return {
      matchedIds: new Set(entries.map((e) => e.id)),
      countsByCategory,
      rankedEntries: entries,
      topCategory: null,
    };
  }

  const tokens = normQuery.split(' ').filter(Boolean);
  const scored: { entry: SettingsSearchEntry; score: number }[] = [];

  for (const entry of entries) {
    const titleNorm = normalizeSearchText(entry.title);
    const descNorm = normalizeSearchText(entry.description);
    const keywordsNorm = normalizeSearchText(entry.keywords);
    const combined = `${titleNorm} ${descNorm} ${keywordsNorm}`;

    const allMatch = tokens.every((tok) => combined.includes(tok));
    if (!allMatch) continue;

    let score = 0;
    if (titleNorm === normQuery) score += 100;
    else if (titleNorm.startsWith(normQuery)) score += 60;
    else if (titleNorm.includes(normQuery)) score += 35;

    for (const tok of tokens) {
      if (titleNorm.includes(tok)) score += 20;
      if (descNorm.includes(tok)) score += 10;
      if (keywordsNorm.includes(tok)) score += 5;
    }

    scored.push({ entry, score });
    countsByCategory[entry.category] += 1;
  }

  scored.sort((a, b) => b.score - a.score);
  countsByCategory.shortcuts = shortcutMatchesCount;

  const rankedEntries = scored.map((s) => s.entry);
  let topCategory: SearchableSettingsCategory | null =
    rankedEntries.length > 0 ? rankedEntries[0].category : null;

  if (!topCategory && shortcutMatchesCount > 0) {
    topCategory = 'shortcuts';
  }

  return {
    matchedIds: new Set(rankedEntries.map((e) => e.id)),
    countsByCategory,
    rankedEntries,
    topCategory,
  };
}
