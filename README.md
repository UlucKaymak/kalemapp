<p align="center">
  <img src="public/kalem-icon.svg" alt="Kalemlique Logo" width="72" height="72" />
</p>

<h1 align="center">Kalemlique</h1>

<p align="center">
  <strong>Local-first Markdown bilgi çalışma alanı</strong> — Obsidian'ın yerel Vault + <code>[[Wikilink]]</code> + Graph View felsefesini, Notion'ın blok editörü + Bases (Veritabanları) gücünü, Miro tarzı sonsuz <code>.canvas</code> tahtasını ve her görünümde çalışan serbest çizim (Kalem) katmanını tek diskte birleştirir.
</p>

---

## Temel Özellikler

- **Local-First Markdown Vault:** Tüm notlar standart `.md` + **YAML 1.2** frontmatter dosyaları olarak doğrudan yerel diskinizde (`~/Documents/Kalemlique Vault` veya seçtiğiniz herhangi bir klasör) saklanır. Atomik dosya yazımı, artımlı önbellek ve canlı `chokidar` dosya izleyici ile çalışır.
- **Zengin Blok Editör (TipTap / ProseMirror):**
  - `/` Slash komut menüsü, `[[Wikilink]]` çift yönlü bağlantılar (yeniden adlandırmada otomatik bağlantı güncelleme), `@` kişi/tarih/Base bahsetme ve satır içi italik `#tag` tamamlama.
  - Callout blokları (`> [!note|tip|info|warning]`), katlanabilir Toggle (`<details>`), görev listeleri, çoklu sütun düzeni, metin/blok renkleri, gömülü Base (` ```kalem-base `), tahribatsız görsel kırpma + alt metin ve 35+ dilde canlı sözdizimi renklendirmeli kod blokları (`lowlight` / `highlight.js`).
  - **The Met Museum Top 100** kapak galerisi, dikey odak konumlandırma (`coverPosition`), yerel **Material Symbols Rounded** ikon seçici ve yerel OS Emoji seçici.
  - Tek tıkla **Ham Markdown + YAML Kaynak Modu** geçişi.
- **Bases (Yerel Veritabanları):** Bir klasördeki `.md` notlarını `.kalem-base.json` şemasıyla **Tablo, Kanban, Galeri, Liste ve Takvim** görünümlerinde yönetin. 22 özellik tipi, 19 sütun hesaplaması, `eval()` kullanmayan güvenli AST formül motoru, çoklu ilişki (`Relation`), Rollup, sütun sabitleme (Freeze) ve satır içi gömme desteği.
- **Sonsuz Canvas (`.canvas` — Obsidian JSON Canvas 1.0 uyumlu):** Metin kartları, gerçekçi yapışkan notlar, diyagram şekilleri, çerçeveler/gruplar, gömülü Vault notları, web bağlantıları, kübik Bézier oklar, `⌘V` görsel yapıştırma, mini-map ve kart içi tam zengin metin editörü.
- **Her Yerde Kalem (Document Ink Overlay):** Notlar, Side Peek, Bases, Graph View ve Canvas üzerinde ortak `perfect-freehand` motoruyla kaligrafik kalem, fosforlu kalem, nesne silgisi ve Apple Pencil / Wacom basınç desteği (`⇧⌘D`). Çizimler `.md` dosyalarını kirletmeden `.kalem/ink/<hash>.json` sidecar dosyalarında saklanır.
- **Etkileşimli Graph View:** `d3-force` Barnes-Hut ($O(N \log N)$) fizik motoru, Global / Yerel (Local) kapsam, etiket & bekleyen bağlantı filtreleri, yön okları ve canlı tema/vurgu rengi uyumu.
- **Hızlı Bulanık Arama:** Türkçe karakter uyumlu (`gorev` ↔ `Görev`), yazım hatası toleranslı (fuzzy) ve başlık/etiket öncelikli `MiniSearch` motoru (`⌘K` / `⌘P` ve Sol Arama paneli).
- **VS Code Tarzı Çalışma Alanı:** Çoklu sekme, **Split View** (sekmeleri paneller arası sürükle-bırak taşıma), Side Peek, Sağ Inspector (Backlinks, Giden Bağlantılar, Outline), Alt Panel (Problems & Output), Açık/Koyu/Sistem + Monochrome/Contrast/Catppuccin temaları ve Türkçe/İngilizce arayüz.

---

## Mimari & Disk Yapısı

```text
Kalemlique/
├── electron/          # Electron Main süreci, IPC, atomik Vault motoru, yerel menüler
├── shared/            # Paylaşılan tipler, YAML 1.2 frontmatter, AST Base formül/filtre motoru
├── src/
│   ├── components/
│   │   ├── editor/    # TipTap blok editör, uzantılar, kapak seçici, Side Peek
│   │   ├── database/  # Bases (Tablo, Kanban, Galeri, Liste, Takvim, özellik hücreleri)
│   │   ├── canvas/    # JSON Canvas 1.0 tahta & kart içi zengin metin editörü
│   │   ├── graph/     # d3-force + Canvas 2D bilgi ağı görünümü
│   │   ├── common/    # InkLayer, InkToolbar, AppIcon, IconPicker, KalemLogo, ImageCropModal
│   │   ├── search/    # Komut Paleti & Hızlı Açıcı (MiniSearch)
│   │   └── vscode/    # TitleBar, ActivityBar, SideBar, TabBar, SettingsView, BottomPanel
│   ├── lib/           # inkEngine (perfect-freehand), searchEngine (MiniSearch), markdown, i18n, themeEngine, vaultClient
│   └── styles/        # Tema ve sözdizimi renklendirme stilleri
├── public/ & build/   # Kalemlique "Clay Tablet" SVG, PNG ve macOS .icns uygulama ikonları
└── tests/             # Vitest birim ve entegrasyon testleri
```

**Vault İçinde Saklanan Dosyalar:**
- `*.md` — Standart Markdown notları (Obsidian ile tam uyumlu).
- `*.canvas` — Obsidian JSON Canvas 1.0 uyumlu beyaz tahta dosyaları.
- `.kalem-base.json` — Klasör bazlı Base görünüm/şema ayarları (eski `.terracota-base.json` / `.terracota-db.json` ile geriye uyumlu).
- `.kalem/ink/<hash>.json` — Gizli çizim sidecar dosyaları (`.md` içeriğine dokunmaz; not yeniden adlandırıldığında/taşındığında/silindiğinde otomatik güncellenir).
- `_assets/` — Yapıştırılan veya yüklenen yerel görseller ve ekler.

---

## Kurulum ve Geliştirme

**Gereksinimler:** Node.js 20+ ve npm.

```bash
# Bağımlılıkları kur
npm install

# Masaüstü uygulamasını geliştirme modunda başlat (Vite + Electron)
npm run dev

# Yalnızca tarayıcı önizleme modunda çalıştır
npm run dev:renderer

# TypeScript tip kontrolü
npm run typecheck

# Testleri çalıştır (Vitest)
npm test

# Üretim derlemesi (Electron main/preload + Renderer)
npm run build

# Masaüstü uygulamasını paketle (electron-builder)
npm run package
```

---

## Temel Klavye Kısayolları

| Kısayol (macOS / Win-Linux) | İşlev |
|---|---|
| `⌘P` / `⌘K` (`Ctrl+P` / `Ctrl+K`) | Hızlı Açıcı & Bulanık Not Arama |
| `⇧⌘P` (`Ctrl+Shift+P`) | Komut Paleti |
| `⌘N` (`Ctrl+N`) | Yeni Not |
| `⌘\` (`Ctrl+\`) | Editörü Sağda Böl (Split View) |
| `⇧⌘D` (`Ctrl+Shift+D`) | Kalem Modunu Aç / Kapat (Her Yerde Çiz) |
| `P` / `H` / `E` / `Esc` *(Kalem Modunda)* | Kalem / Fosforlu / Nesne Silgisi / Çıkış |
| `⌘B` (`Ctrl+B`) | Sol Gezgin Panelini Aç / Kapat |
| `⌘J` (`Ctrl+J`) | Alt Paneli (Problems & Output) Aç / Kapat |
| `⌘,` (`Ctrl+,`) | Ayarlar |

---

## Açık Kaynak Lisansları ve Bildirimler

Kalemlique yalnızca **izin verici (permissive)** açık kaynak lisanslarına (MIT, ISC, Apache-2.0, BSD-3-Clause) sahip kütüphaneler kullanır; hiçbir GPL/AGPL veya ticari kısıtlı bağımlılık içermez.

### Kullanılan Başlıca Açık Kaynak Kütüphaneler

| Paket | Kullanım Alanı | Lisans | Telif / Yazar |
|---|---|---|---|
| **Electron** | Masaüstü çalışma zamanı (Chromium + Node.js) | `MIT` | Electron Community / OpenJS Foundation |
| **React & React DOM** | Arayüz kütüphanesi | `MIT` | Meta Platforms, Inc. |
| **TipTap & ProseMirror** (`@tiptap/*`, `prosemirror-*`) | Blok tabanlı zengin metin editörü | `MIT` | Überdosis / Marijn Haverbeke & contributors |
| **perfect-freehand** | Basınç ve hız duyarlı kaligrafik çizim motoru | `MIT` | Steve Ruiz |
| **d3-force** | Barnes-Hut ($O(N \log N)$) Graph View fizik motoru | `ISC` | Mike Bostock |
| **MiniSearch** | Bulanık (fuzzy) ve ağırlıklı tam metin arama | `MIT` | Luca Ongaro |
| **yaml** | YAML 1.2 frontmatter ayrıştırıcı & serileştirici | `ISC` | Eemeli Aro |
| **lowlight** | Sanal AST sözdizimi renklendirici | `MIT` | Titus Wormer |
| **highlight.js** *(lowlight üzerinden paket içi)* | 35+ dilde kod bloğu renklendirme gramerleri | `BSD-3-Clause` | Copyright (c) 2006, Ivan Sagalaev & contributors |
| **marked** | Markdown → HTML ayrıştırıcı | `MIT` | Christopher Jeffrey |
| **chokidar** | Canlı yerel dosya sistemi izleyici | `MIT` | Paul Miller |
| **lucide-react** | Arayüz ikon seti | `ISC` | Lucide Contributors / Eric Fennis |
| **material-symbols** | Yerel WOFF2 Google Material Symbols Rounded fontu | `Apache-2.0` | Google LLC / Marella |
| **Tailwind CSS, Vite, esbuild, Vitest** | Geliştirme, stil ve derleme araçları | `MIT` | İlgili açık kaynak yazarları |
| **TypeScript** *(geliştirme)* | Statik tip denetimi | `Apache-2.0` | Microsoft Corporation |

### Dağıtım Sırasında Belirtilmesi Gereken Lisans Yükümlülükleri

Uygulama paketlenip dağıtılırken aşağıdaki lisans koşulları korunmalıdır:

1. **Apache License 2.0 — Google Material Symbols (`material-symbols`):**
   - `material-symbols-rounded.woff2` yazı tipi üretim derlemesine gömülü olarak dağıtılır. Apache-2.0 lisansı gereği lisans metni ve Google Material Symbols atfı dağıtım paketinde/belgelerde korunur (`http://www.apache.org/licenses/LICENSE-2.0`).
2. **BSD 3-Clause License — `highlight.js`:**
   - `lowlight` aracılığıyla renderer paketine dahildir. BSD-3-Clause gereği aşağıdaki telif ve feragat bildirimi ikili dağıtımlarda korunur:
     > Copyright (c) 2006, Ivan Sagalaev. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted provided that the copyright notice, list of conditions, and disclaimer are retained, and neither the name of highlight.js nor the names of its contributors may be used to endorse or promote derived products without prior written permission.
3. **MIT & ISC Lisansları (Electron, React, TipTap, ProseMirror, perfect-freehand, MiniSearch, d3-force, yaml, marked, chokidar, lucide-react vb.):**
   - Tüm MIT/ISC paketlerinin telif ve izin bildirimleri korunur. Electron ayrıca Chromium ve gömülü üçüncü parti bileşenlerin tam lisans bildirimlerini paketlenmiş uygulama içinde `LICENSES.chromium.html` olarak otomatik içerir.
4. **Kamu Malı Sanat Eserleri (CC0 1.0) — The Metropolitan Museum of Art Open Access:**
   - Sayfa kapak galerisindeki 100 sanat eseri [The Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access) koleksiyonundan **CC0 1.0 Universal (Public Domain)** kapsamında sağlanır; kapak üzerinde eser adı, sanatçı, yıl ve *The Met* künyesi bilgilendirme amaçlı gösterilir.
5. **Açık Dosya Formatı Uyumu:**
   - `.canvas` dosyaları açık [JSON Canvas Spec 1.0](https://jsoncanvas.org/) standardına uygundur.
