<p align="center">
  <img src="public/kalem-icon.svg" alt="Kalemlique Logo" width="72" height="72" />
</p>

<h1 align="center">Kalemlique</h1>

<p align="center">
  <strong>Local-First Collaborative Workspace</strong>
</p>

<p align="center">
  Veri egemenliğini merkeze alan, yerel disk tabanlı ekip bilgi ve iş birliği platformu. Standart <code>.md</code> notlar, yapılandırılmış <code>.base</code> veritabanları, sonsuz <code>.canvas</code> çalışma tahtaları ve gerçek zamanlı <strong>Yjs CRDT Teamspace</strong> senkronizasyonu tek masaüstü çalışma alanında birleşir.
</p>

---

## Local-First İş Birliği & Veri Egemenliği

Kalemlique, modern ekiplerin bulut bağımlılığı ve satıcı kilidi (vendor lock-in) olmadan gerçek zamanlı birlikte çalışabilmesi için tasarlanmıştır:

- **Yerel Disk Öncelikli Mimari (Zero Lock-In):** Tüm belgeler standart `.md` (YAML 1.2 frontmatter), `.base` (YAML şemalı veritabanı) ve `.canvas` (JSON Canvas 1.0) dosyaları olarak doğrudan kendi diskinizde saklanır. İnternet kesildiğinde dahi tam okuma/yazma ve arama performansı korunur; atomik dosya yazımı ve canlı `chokidar` izleyici veri bütünlüğünü güvence altına alır.
- **Gerçek Zamanlı Teamspaces (Yjs CRDT):** Ekip çalışma alanlarında notlar Yjs CRDT motoruyla eşzamanlı düzenlenir; sonsuz Canvas tahtalarında canlı çoklu kullanıcı imleçleri ve kart seçim varlığı (presence) desteklenir. Değişiklikler arka planda yerel diske güvenle işlenir ve çakışma korumasıyla senkronize edilir.
- **E-postasız Kriptografik Kimlik (Ed25519) & RBAC:** Bulut hesabı veya parola zorunluluğu olmadan cihazınızda üretilen Ed25519 anahtar çiftiyle kimlik doğrulama yapılır. Anahtarlar işletim sistemi anahtar deposunda (`safeStorage` — macOS Keychain / Windows DPAPI) şifrelenir, taşınabilir Kurtarma Anahtarı ile başka cihazlara aktarılabilir. Teamspace içi erişim `Owner`, `Admin`, `Editor` ve `Viewer` rolleri ile katılım politikaları (`Invite Only`, `Request Approval`, `Open`) üzerinden yönetilir.
- **Kendi Sunucunuzda Barındırılabilir (Self-Hostable) Homeserver:** Federasyon uyumlu `!spc_<id>:<host>` adreslemesi sayesinde kurumlar varsayılan sunucuyu kullanabileceği gibi `workers/auth-api` paketini kendi Cloudflare Workers + D1 + Durable Objects altyapılarında dakikalar içinde devreye alabilir.

---

## Çalışma Alanı Yetenekleri

- **Zengin Blok Editör & Bilgi Ağı:**
  - `/` komut menüsü, çift yönlü `[[Wikilink]]` bağlantıları (dosya yeniden adlandırmada otomatik güncelleme), `@` üye/tarih/Base bahsetmeleri ve satır içi `#etiket` tamamlama.
  - Bağımsız sürüklenebilir bloklar ve liste öğeleri, Callout blokları (`> [!note|tip|info|warning]`), katlanabilir Toggle (`<details>`), çoklu sütun düzeni, gömülü Base (` ```kalem-base `), tahribatsız görsel kırpma ve 35+ dilde sözdizimi renklendirmeli kod blokları.
  - Tek tıkla **Ham Markdown + YAML Kaynak Modu** geçişi ve **The Met Open Access** kapak galerisi.
- **Bases (Yapılandırılmış Yerel Veritabanları):** `.base` dosyalarıyla klasör veya Vault genelindeki `.md` kayıtlarını **Tablo, Kanban Pano, Galeri, Liste ve Takvim** görünümlerinde yönetin. 22 özellik tipi, 19 sütun hesaplaması, `eval()` kullanmayan CSP-güvenli AST formül motoru, `Relation`, `Rollup` ve sütun sabitleme (Freeze) desteği.
- **Sonsuz Canvas (`.canvas` — JSON Canvas 1.0):** Kartlar, yapışkan notlar, diyagram şekilleri, çerçeveler, gömülü Vault notları, kübik Bézier bağlantılar, hizalama/dağıtma (Align / Distribute / Tidy Up / Array) araçları, mini-map ve Teamspace modunda canlı çoklu kullanıcı imleçleri.
- **Her Yerde Kalem (Document Ink Overlay):** Notlar, Side Peek, Bases, Graph View ve Canvas üzerinde `perfect-freehand` motoruyla basınç duyarlı çizim ve işaretleme (`⇧⌘D`). Çizimler `.md` dosyalarını kirletmeden `.kalem/ink/<hash>.json` sidecar dosyalarında saklanır.
- **Etkileşimli Graph View & Hızlı Arama:** `d3-force` Barnes-Hut ($O(N \log N)$) fizik motorlu Global/Yerel bilgi ağı ve Türkçe karakter uyumlu, yazım hatası toleranslı `MiniSearch` tam metin arama (`⌘K` / `⌘P`).
- **Profesyonel Masaüstü Çalışma Alanı:** Çoklu sekme, **Split View** (sekmeleri paneller arası sürükle-bırak), Side Peek, Sağ Denetçi (Backlinks, Giden Bağlantılar, Outline), Alt Panel (Görevler, Karalama, Vault Sağlığı), Açık/Koyu/Sistem temaları, kurulumsuz yerinde `app.asar.gz` güncelleyici ve tam Türkçe/İngilizce arayüz.

---

## Mimari & Disk Yapısı

```text
Kalemlique/
├── electron/          # Electron Main süreci, IPC, atomik Vault & Teamspace senkron motoru, yerinde güncelleyici
├── shared/            # Paylaşılan tipler, YAML 1.2 frontmatter, AST Base motoru, RBAC yetki ve Teamspace adresleme
├── workers/auth-api/  # Self-hostable Cloudflare Workers + D1 + Durable Objects (TeamspaceRoom) Homeserver
├── src/
│   ├── components/
│   │   ├── editor/    # TipTap blok editör, bağımsız liste/kısayol uzantıları, Side Peek
│   │   ├── database/  # Bases (Tablo, Pano, Galeri, Liste, Takvim, özellik hücreleri)
│   │   ├── canvas/    # JSON Canvas 1.0 tahta, yerleşim araçları ve canlı çoklu kullanıcı imleçleri
│   │   ├── graph/     # d3-force + Canvas 2D bilgi ağı görünümü
│   │   ├── team/      # Teamspace üyeleri, davet kodları ve RBAC yönetimi
│   │   ├── common/    # InkLayer, AppIcon, KalemLogo, JoinTeamspaceModal, VaultKindConfirmModal
│   │   ├── search/    # Komut Paleti & Hızlı Açıcı (MiniSearch)
│   │   └── vscode/    # TitleBar, ActivityBar, SideBar, TabBar, StartPageView, SettingsView, BottomPanel
│   ├── lib/           # yjsCollabProvider, canvasPresenceProvider, inkEngine, searchEngine, markdown, i18n, themeEngine
│   └── styles/        # Tema ve sözdizimi renklendirme stilleri
├── public/ & build/   # Kalemlique "Clay Tablet" SVG, PNG ve macOS .icns uygulama ikonları
└── tests/             # Vitest birim ve entegrasyon testleri
```

**Vault İçinde Saklanan Dosyalar:**
- `*.md` — Standart Markdown notları ve YAML 1.2 frontmatter.
- `*.base` — Yapılandırılmış yerel veritabanı tanımları (eski `.kalem-base.json` / `.terracota-base.json` ile geriye uyumlu).
- `*.canvas` — Açık [JSON Canvas 1.0](https://jsoncanvas.org/) standardına uyumlu görsel çalışma tahtaları.
- `.kalem/members.json` & `.kalem/team.json` — Ekip çalışma alanları için üye listesi, rol tanımları ve Teamspace yapılandırması.
- `.kalem/ink/<hash>.json` — Not içeriğine dokunmayan gizli serbest çizim sidecar dosyaları.
- `_assets/` — Yerel görseller ve ekler.

---

## Kurulum, Geliştirme & Self-Hosting

**Gereksinimler:** Node.js 20+ ve npm.

```bash
# Bağımlılıkları kurun
npm install

# Masaüstü uygulamasını geliştirme modunda başlatın (Vite + Electron)
npm run dev

# Yalnızca tarayıcı önizleme modunda çalıştırın
npm run dev:renderer

# TypeScript tip kontrolü
npm run typecheck

# Testleri çalıştırın (Vitest)
npm test

# Üretim derlemesi (Electron main/preload + Renderer)
npm run build

# Masaüstü uygulamasını paketleyin (electron-builder)
npm run package
```

**Kendi Teamspace Homeserver'ınızı Barındırma:**
Kurum içi Cloudflare Workers + D1 + Durable Objects kurulum adımları için [workers/auth-api/README.md](workers/auth-api/README.md) belgesine bakın. Sunucunuzu devreye aldıktan sonra **Ayarlar → Profilim → Kimlik ve Kurtarma → Homeserver** üzerinden sunucu adresinizi tanımlayabilirsiniz.

---

## Temel Klavye Kısayolları

| Kısayol (macOS / Win-Linux) | İşlev |
|---|---|
| `⌘P` / `⌘K` (`Ctrl+P` / `Ctrl+K`) | Hızlı Açıcı & Bulanık Arama |
| `⇧⌘P` (`Ctrl+Shift+P`) | Komut Paleti |
| `⌘N` (`Ctrl+N`) | Yeni Sekme / Not |
| `1` / `2` / `3` *(Başlangıç Ekranında)* | Yeni Sayfa / Yeni Canvas / Yeni Base |
| `⌘\` (`Ctrl+\`) | Editörü Sağda Böl (Split View) |
| `⇧⌘D` (`Ctrl+Shift+D`) | Kalem Modunu Aç / Kapat (Her Yerde Çiz) |
| `P` / `H` / `E` / `Esc` *(Kalem Modunda)* | Kalem / Fosforlu / Nesne Silgisi / Çıkış |
| `⌘B` (`Ctrl+B`) | Editör içinde Kalın · Editör dışında Sol Gezgin |
| `⌘J` (`Ctrl+J`) | Alt Panel (Görevler, Karalama & Vault Sağlığı) |
| `⌘,` (`Ctrl+,`) | Ayarlar |

---

## Açık Kaynak Lisansları ve Bildirimler

Kalemlique yalnızca **izin verici (permissive)** açık kaynak lisanslarına (MIT, ISC, Apache-2.0, BSD-3-Clause) sahip kütüphaneler kullanır; hiçbir GPL/AGPL veya ticari kısıtlı bağımlılık içermez.

### Kullanılan Başlıca Açık Kaynak Kütüphaneler

| Paket | Kullanım Alanı | Lisans | Telif / Yazar |
|---|---|---|---|
| **Electron** | Masaüstü çalışma zamanı (Chromium + Node.js) | `MIT` | Electron Community / OpenJS Foundation |
| **React & React DOM** | Arayüz kütüphanesi | `MIT` | Meta Platforms, Inc. |
| **Yjs, y-prosemirror, y-protocols, lib0** | Gerçek zamanlı CRDT iş birliği ve farkındalık (awareness) motoru | `MIT` | Kevin Jahns & contributors |
| **ws** | Masaüstü WebSocket istemcisi | `MIT` | Einar Otto Stangvik & contributors |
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
3. **MIT & ISC Lisansları (Electron, React, Yjs, TipTap, ProseMirror, perfect-freehand, MiniSearch, d3-force, yaml, marked, chokidar, lucide-react, ws vb.):**
   - Tüm MIT/ISC paketlerinin telif ve izin bildirimleri korunur. Electron ayrıca Chromium ve gömülü üçüncü parti bileşenlerin tam lisans bildirimlerini paketlenmiş uygulama içinde `LICENSES.chromium.html` olarak otomatik içerir.
4. **Kamu Malı Sanat Eserleri (CC0 1.0) — The Metropolitan Museum of Art Open Access:**
   - Sayfa kapak galerisindeki 100 sanat eseri [The Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access) koleksiyonundan **CC0 1.0 Universal (Public Domain)** kapsamında sağlanır; kapak üzerinde eser adı, sanatçı, yıl ve *The Met* künyesi bilgilendirme amaçlı gösterilir.
5. **Açık Dosya Formatı Uyumu:**
   - `.canvas` dosyaları açık [JSON Canvas Spec 1.0](https://jsoncanvas.org/) standardına uygundur.
