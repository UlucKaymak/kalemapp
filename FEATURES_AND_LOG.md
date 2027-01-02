# Kalemlique — Özellikler ve Geliştirme Günlüğü (Features & Log)

**Kalemlique**, veri egemenliğini merkeze alan **Local-First Collaborative Workspace** (yerel öncelikli iş birliği çalışma alanı) masaüstü uygulamasıdır. Standart yerel Markdown (`.md`), yapılandırılmış veritabanları (`.base`), sonsuz görsel panolar (`.canvas`), her görünümde serbest çizim (Kalem) ve gerçek zamanlı **Yjs CRDT + Ed25519 Teamspace** senkronizasyonunu tek çalışma alanında birleştirir.

---

## Mimari Kararlar
- **Platform:** Electron + React 19 + TypeScript + Vite + Tailwind CSS v4
- **Depolama (Local-First Vault):** Tüm notlar standart `.md` + YAML frontmatter dosyaları olarak yerel klasörde saklanır (`~/Documents/Kalemlique Vault` varsayılan, kullanıcı istediği klasörü seçebilir). Veritabanları doğrudan diskte okunabilir YAML biçiminde **`.base`** dosyaları olarak saklanır (eski klasör tabanlı `.kalem-base.json` / `.terracota-base.json` / `.terracota-db.json` yapılarıyla %100 geriye uyumludur); her satır/kart/etkinlik aynı zamanda gerçek bir `.md` notudur.
- **Editör:** TipTap (ProseMirror) tabanlı hibrit blok editör — Slash (`/`) komut menüsü, Callout blokları (`> [!note|tip|info|warning]`), katlanabilir Toggle blokları (`<details>`), görev listeleri, tablolar, `[[Wikilink]]` otomatik tamamlama/tıklanabilir çipler ve ham Markdown + YAML kaynak modu.
- **Tasarım Sistemi:** Sıcak pişmiş toprak / kil (**Terracotta**) renk paleti, Açık (Warm Parchment) ve Koyu (Kiln Charcoal) tema desteği.

---

## Özellik Durumu (MVP)
- [x] Proje iskeleti, Electron + Vite + React + TypeScript + Terracotta tema sistemi
- [x] Yerel Vault dosya sistemi motoru (IPC, YAML Frontmatter, `chokidar` canlı dosya izleyici, örnek Starter Vault)
- [x] Hibrit Blok Markdown Editörü, `/` Slash Menüsü, Callout/Toggle blokları ve `[[Wikilink]]` desteği
- [x] Klasör/Sayfa ağacı, Etiketler (`#tag`), Sağ Inspector (Backlinks, Giden Bağlantılar, Outline) ve Hızlı Arama (`Cmd+K`)
- [x] Etkileşimli Force-Directed Graph View (Global & Local, etiket düğümleri, sürükle/yakınlaştır)
- [x] Notion tarzı Veritabanları (Tablo, Kanban sürükle-bırak, Takvim görünümleri — Vault `.md` frontmatter senkronizasyonu)
- [x] Derleme doğrulaması (`tsc --noEmit`, `npm run build`) ve Vault motoru uçtan uca doğrulama testi

---

## Geliştirme Günlüğü

### 2027-01-02 — Google Calendar Tekrar Eden Etkinlikler İçin Sıradaki Tek Kopya (Next Occurrence) Senkronizasyonu
- **Tekrar Eden Etkinlik Tekilleştirme (`shared/types.ts`, `electron/googleCalendarService.ts`, `shared/googleCalendarSync.ts`, `tests/googleCalendarSync.test.ts`):**
  - Google Calendar API'den dönen `recurringEventId` alanı `GoogleCalendarEvent` tipine eklendi ve `normalizeGoogleApiEvent` içinde yakalanmaya başlandı.
  - `computeGoogleCalendarSyncPlan` artık aynı `recurringEventId` serisine ait tüm gelecek kopyaları (52+ hafta) tek seferde açmak yerine, yalnızca **bugün veya sonraki en yakın 1 aktif (iptal edilmemiş) örneği** oluşturur (`google_recurring_event_id` frontmatter alanıyla birlikte).
  - Mevcut seriye ait yaklaşan bir task zaten yerelde takip ediliyorsa yeni kopya oluşturulmaz; o tarih geçtikten sonra bir sonraki senkronizasyonda sıradaki tarih otomatik açılır.
- **Otomatik Senkronizasyon Yönü Düzeltmesi (`src/hooks/useGoogleCalendarAutoSync.ts`):**
  - `useGoogleCalendarAutoSync` kancasında `syncDirection` parametresinin `executeGoogleCalendarTwoWaySync` çağrısına üst düzey argüman olarak geçirilmemesi nedeniyle `push` modunda arka plan senkronizasyonunun `two-way` moduna düşmesi düzeltildi.

### 2026-12-31 — Vault-Relative Dosya Yolu Bazlı Sayfa Linkleme & Çoklu Aynı İsimli Dosya Desteği
- **Kanonsal Relative Yol Hedefleri (`shared/frontmatter.ts`, `shared/baseEngine.ts`):**
  - `getNoteLinkTarget` (`klasor/Sayfa`) ve `getCanvasLinkTarget` (`klasor/Pano.canvas`) yardımcıları eklendi; `getNoteRelationRef` artık tüm Base ilişkilerinde ve alt görevlerde her zaman vault-relative dosya yolunu (`note.id`) kullanır.
  - `resolveBaseByTarget` ve `resolveCanvasByTarget` (mevcut `resolveNoteByTarget` gibi) önce tam relative yol eşleşmesini çözer, eski dosya adı bazlı bağlantılarla geriye uyumluluğu korur.
- **Editör, Otomatik Tamamlama, Graph ve Inspector (`WikilinkPopup.tsx`, `MentionPopup.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `InspectorPanel.tsx`, `GraphView.tsx`, `App.tsx`):**
  - `[[Wikilink]]`, `@sayfa`, `/page`, sürükle-bırak, "Sayfa Haline Getir" ve unlinked mention dönüştürme işlemleri artık dosya adı tekil olsa bile her zaman vault-relative yolu hedefler; etiketler dinamik olarak sayfa başlığını gösterir.
  - Graph View, Backlinks ve Vault Health kontrolleri aynı isimli dosyalar arasında çakışma olmaması için tam relative yol önceliği kullanır.
- **Güvenli Yeniden Adlandırma & Taşıma Yayılımı (`electron/vaultService.ts`, `src/lib/vaultClient.ts`):**
  - `renameNote` aynı isimli başka bir dosya varsa yalnızca ilgili relative yolu günceller, diğer klasörlerdeki aynı isimli dosyaların bağlantılarını bozmaz.
  - `moveNote`, `renameFolder`, `moveFolder`, `renameCanvas`, `moveCanvas`, `renameDatabase` ve `moveDatabase` işlemleri tüm `.md`, `.canvas`, `.base` ve üye kayıtlarındaki relative yol bağlantılarını (`rewriteWikilinksByFolderPrefix` dahil) otomatik günceller.

### 2026-12-26 — AppFlowy Tarzı Table (Grid), List ve Calendar Görünümleri + Tablo Kopyala/Yapıştır
- **Tablo Pano ve Aralık Motoru (`shared/tableClipboard.ts`, `tests/tableClipboard.test.ts`):**
  - Tüm özellik türleri için temiz metin dışa aktarımı (`formatCellValueForCopy`), Excel / Google Sheets / AppFlowy uyumlu TSV ve HTML `<table>` serileştirmesi (`serializeGridToTsv`, `serializeGridToHtml`), çok satırlı tırnaklı TSV ayrıştırması (`parseTsvClipboard`), türe duyarlı yapıştırma (`parsePastedValueToPatch`) ve dikdörtgen hücre aralığı hesaplaması (`getCellRangeBounds`) eklendi.
- **AppFlowy Tarzı Table (Grid) Görünümü (`BaseTableView.tsx`, `BaseRecordContextMenu.tsx`):**
  - Hücre odaklama, `Shift+Click` / `Shift+Ok` / sürükle-seç ile dikdörtgen çoklu hücre aralığı seçimi ve canlı aralık araç çubuğu (`R × C`, Kopyala, Temizle) eklendi.
  - `Cmd/Ctrl+C` (hücre, hücre aralığı veya seçili satırlar), `Cmd/Ctrl+V` (TSV / tek değer çoklu doldurma yapıştırma), `Cmd/Ctrl+A`, `Delete/Backspace` ile hücre temizleme, hücre üstü hızlı kopyalama butonu, sağ tık menüsünde **Hücre değerini kopyala** / **Satırı kopyala** ve satır içi hızlı kayıt ekleme (`+ Yeni`) eklendi.
- **AppFlowy Tarzı List Görünümü (`BaseListView.tsx`, `BaseView.tsx`):**
  - Klavye gezinimi (`Yukarı/Aşağı`, `Enter`, `F2`, `Cmd/Ctrl+C` ile satır kopyalama), sürükle-bırak satır ve gruplar arası sıralama, hover kopyalama düğmesi ve satır içi hızlı kayıt ekleme eklendi.
- **AppFlowy Tarzı Calendar Görünümü (`BaseCalendarView.tsx`, `shared/types.ts`, `shared/baseEngine.ts`):**
  - Başlığa **Ay / Hafta / Gün** görünüm değiştirici, **Tarihsiz (Unscheduled)** yan çekmecesi (takvim günlerine sürükle-bırak veya tek tıkla "Bugün" atama), hafta başlangıcı (Pzt/Paz), hafta sonlarını göster/gizle ayar menüsü ve yoğun günlerde `+N daha` taşma kontrolü eklendi.

### 2026-12-15 — Google Drive (Ortak Drive'lar) Entegrasyonu & Connections Paneli
- **Google Drive OAuth 2.0 & Shared Drives API (`electron/googleDriveService.ts`, `electron/main.ts`, `electron/preload.ts`):**
  - Mevcut Google Desktop OAuth istemcisi üzerinden salt-okunur (`drive.readonly`) Google Drive bağlantısı, **Ortak Drive'lar (`drives`)**, klasör içi gezinme, arama ve dosya indirme/dışa aktarma eklendi.
  - Google Docs belgeleri otomatik Markdown (`.md`) notuna, Google Sheets tabloları CSV'ye, Google Slides sunumları PDF'ye, diğer dosyalar (PDF, görsel, DOCX vb.) ise doğrudan Vault eklerine (`saveAsset`) dönüştürülür.
- **Connections Paneli & Editör Entegrasyonu (`ConnectionsSettingsSection.tsx`, `GoogleDriveSettingsSection.tsx`, `GoogleDrivePickerModal.tsx`, `NoteEditor.tsx`, `SlashMenu.tsx`):**
  - Ayarlar'daki **Connections** paneline Google Drive kartı ve Ortak Drive dosya seçici modalı eklendi; herhangi bir not içinde `/drive` komutuyla da doğrudan dosya/doküman alınabilir.

### 2026-12-15 — İki Yönlü Google Calendar Senkronizasyonu (Base ↔ Google Calendar)
- **OAuth 2.0 Loopback + PKCE & REST API v3 (`electron/googleCalendarService.ts`, `electron/main.ts`, `electron/preload.ts`):**
  - Harici sunucu maliyeti olmadan ücretsiz Google OAuth 2.0 (Loopback `127.0.0.1` + PKCE) akışı eklendi; erişim ve yenileme token'ları OS Keychain (`electron.safeStorage`) içinde şifreli saklanır ve otomatik yenilenir.
  - Her kullanıcı (Teamspace üyeleri dahil) kendi Google hesabını bağlayabilir ve dilerse ücretsiz kendi Google Desktop OAuth Client ID'sini Ayarlar'dan tanımlayabilir (`KALEMLIQUE_GOOGLE_CLIENT_ID` ortam değişkeni desteğiyle birlikte).
- **İki Yönlü Eşitleme Motoru (`shared/googleCalendarSync.ts`, `shared/types.ts`, `shared/baseEngine.ts`):**
  - Seçili `.base` veritabanındaki tarih alanlarını (`dateProperty`, isteğe bağlı `endDateProperty`) ve `google_event_id` frontmatter eşlemesini kullanarak Google Calendar ↔ Base notları arasında iki yönlü oluşturma/güncelleme yapar.
  - Uzakta iptal edilen (`cancelled`) etkinlikler notu silmek yerine tarih ve `google_event_id` alanlarını temizleyerek veri kaybını önler; `lastSyncedAt` meta verisi cihaz bazlı (`gcal-sync-meta.json`) tutularak Teamspace Yjs çakışmaları engellenir.
- **Arayüz & Testler (`GoogleCalendarSettingsSection.tsx`, `GoogleCalendarSyncPopover.tsx`, `BaseCalendarView.tsx`, `SettingsView.tsx`, `tests/googleCalendarSync.test.ts`):**
  - Ayarlar'a **Google Calendar** sekmesi, `BaseCalendarView` araç çubuğuna ise takvim seçimi, otomatik eşitleme ve anlık senkronizasyon açılır menüsü eklendi; 7 yeni birim testi (`vitest`) ile doğrulandı.

### 2026-12-15 — Çözünürlükten Bağımsız Blok-Çapalı & Dünya-Uzayı Ink Mimarisi
- **Notlar için Blok-Çapalı Ink (`InkStrokeAnchor`):** `shared/types.ts` (`InkStrokeAnchor`) ve `src/lib/inkEngine.ts` (`collectHostInkAnchors`, `findBestAnchorForStroke`, `resolveStrokeAnchorOffset`) ile Not üzerindeki her çizim altındaki başlık (`note:header`), özellikler (`note:properties`) veya ProseMirror paragrafına (`pm:*` + normalize metin parmak izi) çapalanır. 4K, dizüstü, Side Peek, Split View, Standart/Tam Genişlik geçişlerinde ve üst kısma yeni paragraf eklendiğinde çizimler ilgili metinle piksel doğruluğunda birlikte hareket eder; sağ kenar notları blok sağ kenarına kilitlenir.
- **Base Kart/Satır Çapalama:** Table, Board, Gallery, List ve Calendar görünümlerindeki mevcut `data-inline-base-record-id` öğelerine otomatik bağlanan çizimler, farklı ekranlarda ızgara sütun sayısı değiştiğinde kartı takip eder; filtreyle gizlenen kartın çizimi başka kartın üstünde havada kalmak yerine temiz biçimde gizlenir.
- **Graph View Dünya-Uzayı Kamera Senkronu:** `GraphView.tsx` içindeki `InkLayer`, `cameraTransformRef` ve 60fps `rAF` kilitli `cameraSyncRef` ile sıfır React yeniden çizimi (re-render) üreterek doğrudan grafın dünya koordinatlarında (`pan/zoom` kilitli) çizilir ve silgi/tekerlek zoom'u çizim modundayken de çalışır.
- **Geriye Dönük Uyumluluk & Testler:** Eski çapalanmamış `.kalem/ink/*.json` çizimleri sorunsuz çalışmaya devam eder; `tests/ink.test.ts` blok çapalama, metin düzenleme toleransı, kenar boşluğu kilidi ve Base filtre gizleme senaryolarıyla genişletildi.

### 2026-12-15 — Settings Arama Çubuğu (Search Bar) Düzeltmesi ve Gerçek Filtreleme
- **`src/lib/settingsSearch.ts`, `src/components/vscode/SettingsView.tsx`, `tests/settingsSearch.test.ts`:**
  - Sabit metin `includes(q)` kontrolüyle yalnızca sekme değiştiren hatalı arama mantığı kaldırıldı; tüm kategorileri (`workbench`, `interface`, `profile`, `vaults`, `templates`, `shortcuts`, `updates`) kapsayan token tabanlı, Türkçe karakter duyarsız (`ç/ğ/ı/ö/ş/ü` normalizasyonlu) ve iki dilli (TR/EN) arama indeksi eklendi.
  - Sol kategori menüsüne eşleşme sayısı rozetleri (badge), eşleşmeyen kategorilere soluklaştırma, sağ panele gerçek satır/bölüm filtreleme, boş sonuç ekranı ve arama çubuğuna temizle (`X`) butonu + `Esc` ile temizleme desteği eklendi.

### 2026-12-15 — Etiketlerde (Tags) Büyük/Küçük Harf (PascalCase) Desteği
- **`shared/frontmatter.ts`, `src/lib/vaultClient.ts`, `electron/vaultService.ts`, `src/components/vscode/SideBar.tsx`, `src/components/editor/TagPopup.tsx`, `src/components/editor/PropertiesBar.tsx`, `tests/core.test.ts`:**
  - `normalizeTagToken` ve `extractTags` içindeki zorunlu `.toLowerCase()` dönüşümü kaldırıldı; etiketlerin orijinal yazımı (PascalCase/camelCase vb.) korunurken not içi ve Vault genelindeki tekilleştirme ve filtreleme büyük/küçük harf duyarsız (case-insensitive) hale getirildi.
  - `allTags` toplaması ve `TagPopup` otomatik tamamlama önerileri de orijinal büyük/küçük harf biçimini koruyacak (ve büyük harf içeren yazımı tercih edecek) şekilde güncellendi.

### 2026-12-15 — Ink Overlay & Canvas Çizim Modu UX İyileştirmeleri
- **`src/lib/inkEngine.ts`, `src/components/common/InkToolbar.tsx`, `src/components/common/InkLayer.tsx`, `src/components/canvas/CanvasView.tsx`, `src/styles/terracotta.css`, `tests/ink.test.ts`:**
  - **Dar Panel Uyumlu InkToolbar:** `flex-wrap` ve responsive kompakt buton etiketleriyle Side Peek ve Split View gibi dar panellerde taşma tamamen giderildi.
  - **2 Adımlı "Tümünü Temizle" Onayı:** Kazara tek tıkla tüm çizimleri silmeyi önlemek için `Sil?` onay adımı (3.5 sn sonra otomatik iptal) eklendi.
  - **`Shift` ile Düz Çizgi / Düz Vurgu:** Hem `InkLayer` hem `CanvasView` çizim modunda `Shift` basılı tutarken 15° aralıklarla (0°, 15°, 30°, 45°, ..., 90°) açılara kilitlenen jilet gibi düz alt çizgi ve metin vurgusu çizilebilir.
  - **Kalem & Fosforlu Kalem Ayrı Renk Hafızası + Karışım Modu:** Kalem (`penColorCode`) ve Fosforlu Kalem (`highlighterColorCode`, varsayılan Sarı) kendi renklerini bağımsız hatırlar; fosforlu çizimler açık temada `mix-blend-mode: multiply`, koyu temada `screen` ile alttaki metnin kontrastını korur.
  - **Silgi Boyutu (İnce / Orta / Geniş), `Space` ile Geçici Kaydırma, Palm Rejection & `readOnly`:** Silgi yarıçapı (`8 / 16 / 28px`) ayarlanabilir ve silinecek çizgi kırmızıyla belirginleşir; `Space` basılı tutarken alttaki sayfada kaydırma/etkileşim yapılabilir; stylus kullanıldığında parmak/avuç içi dokunuşları çizimden ayrıştırılır (palm rejection); aktif Kalem Modu ince iç çerçeve ile görünür kılındı; `MutationObserver` `requestAnimationFrame` ile throttle edilerek yazarken reflow engellendi ve `readOnly` modda çizim tamamen kilitlendi; Canvas Draw modu canlı fırça/silgi imleciyle `InkLayer` ile birebir eşitlendi.

### 2026-12-15 — Canvas Bağlantı Okları ve Etiketleri Daima En Üst Katmana Alındı
- **`src/components/canvas/CanvasView.tsx`:**
  - Bağlantı okları (`edges`), canlı çekilen ok, akıllı hizalama kılavuzları ve ok etiketleri tüm düğümlerin (Çerçeve, Şekil, Post-it, Kart) üzerine (`z-20` / `z-30`) taşındı; böylece oklar hiçbir zaman kartların arkasında kaybolmaz.

### 2026-12-15 — Frame Stack & Çerçeveye Sarma Üst Boşluğu Tüm 4 Kenarda Eşitlendi
- **`src/lib/canvasLayout.ts`, `src/components/canvas/CanvasView.tsx`, `tests/canvasLayout.test.ts`:**
  - Çerçeve başlığı zaten çerçevenin dışında üstte durduğu için iç üst boşluktaki fazladan `44px` kaldırıldı; artık üst, alt, sol ve sağ iç boşluklar (`padding`) birebir simetrik uygulanır. Frame Stack popover'ındaki `Gap` ve `Padding` alanları açık etiketlerle ayrıştırıldı.

### 2026-12-15 — Frame Stack İçin Öğe Boyutlarını Otomatik Düzenleme Toggle'ı Eklendi
- **`src/lib/canvasLayout.ts`, `src/components/canvas/CanvasView.tsx`, `tests/canvasLayout.test.ts`:**
  - Frame Stack (Auto Layout) menüsüne **"Öğeleri çerçeveye otomatik sığdır / Auto-size items to fill frame"** anahtarı (toggle switch) eklendi.
  - Açıkken çerçeve boyutu sabit tutulur ve içindeki tüm nesneler seçilen yöne (`Vertical` / `Horizontal`), `Gap` ve `Padding` değerlerine göre çerçevenin iç alanını eşit sütun/satırlarla tam dolduracak şekilde otomatik boyutlandırılır.

### 2026-12-15 — Canvas Sol Araç Çubuğundan Gereksiz Connector Arrow Aracı Kaldırıldı
- **`src/components/canvas/CanvasView.tsx`:**
  - Her kartta doğrudan 4 port üzerinden bağlantı çekilebildiği için sol araç çubuğundaki ayrı `Connector Arrow (C)` modu kaldırıldı; sol araç çubuğu sadeleştirildi.

### 2026-12-15 — Post-it Köşe Kıvrımı Gerçek Kesik Köşe (Clip-Path) ile Düzeltildi
- **`src/styles/terracotta.css`, `src/components/canvas/CanvasView.tsx`:**
  - Post-it notunun sağ alt kıvrımının arkasında ikinci bir yapışkan not köşesi gibi görünen sahte `::after` gölgesi kaldırıldı; yapışkan kağıt gövdesi gerçek kesik köşe (`clip-path`) + kıvrılmış üçgen kulakçık ve kesik kenarı takip eden `drop-shadow` ile yeniden çizildi.

### 2026-12-15 — Canvas'ta Tıkla-Sürükle (Click & Drag) ile Şekil ve Çerçeve Oluşturma
- **`src/components/canvas/CanvasView.tsx`:**
  - Şekil (`R`) ve Çerçeve/Grup (`G`) araçları artık tıkla-sürükle ile anlık canlı önizleme ve `W × H` boyut rozeti göstererek çizilebilir (`Shift` ile tam kare, `Alt` ile merkezden dışa çizim; sürüklemeden tek tık yine varsayılan boyutta oluşturur).
  - Oluşturma araçları aktifken mevcut bir Çerçevenin içinden başlayarak doğrudan içine yeni şekil veya metin çizilebilir; şekiller için minimum boyut `40×28px` seviyesine indirilerek UI buton/rozet prototiplemesi kolaylaştırıldı.

### 2026-12-15 — Canvas Objeleri Miro Görünümüne Geçirildi (Arka Plansız Metin + Flat & Outlinesız Şekiller)
- **`src/components/canvas/CanvasView.tsx`, `src/styles/terracotta.css`, `CANVAS_AI_GUIDE.md`:**
  - **Arka Plansız Metin (`T`):** Varsayılan (`default`) metin düğümleri artık tamamen şeffaf, kenarlıksız ve gölgesiz olarak doğrudan kanvas üzerine yazılır (yalnızca hover/seçimde ince çerçeve belirir); renk seçildiğinde düz (flat) dolgulu olur ve seçim çubuğundaki `Ban` swatch'ı ile tek tıkla tekrar arka plansız yapılabilir.
  - **Flat & Outlinesız Şekiller (`R`):** Tüm diyagram şekilleri (`Card`, `Square`, `Decision`, `Pill`, `Circle`) artık kenarlıksız, gölgesiz ve açık/koyu temaya uyumlu düz (flat) renk dolgularıyla gelir; `Decision (diamond)` gerçek düz eşkenar dörtgen SVG poligonu olarak render edilir.
  - **Temiz Miro Çerçeveleri (`G`):** Grup/Çerçeve düğümleri kesikli ağır kenarlık yerine ince düz hairline kenarlık ve kutusuz temiz üst başlıkla sadeleştirildi.

### 2026-12-15 — Canvas Array Duplicate Kaldırıldı, Yerine Figma Auto Layout (Dikey/Yatay Dizi) Eklendi
- **`src/lib/canvasLayout.ts`, `src/components/canvas/CanvasView.tsx`, `tests/canvasLayout.test.ts`:**
  - Çoğaltma yapan `Array Duplicate` aracı kaldırıldı; yerine bir **Çerçeve/Grup (Frame)** içindeki tüm öğeleri veya seçili 2+ öğeyi tek tıkla **Dikey (`Vertical`)** ya da **Yatay (`Horizontal`)** diziye hizalayan Figma tarzı **Auto Layout (`Stack / Dizi`)** eklendi.
  - Karşı eksen hizalama (`Baş / Orta / Son / Eşitle [Fill]`), aralık (`Gap: 8 / 16 / 24 / 32 px` + özel değer), çerçeve iç boşluğu (`Padding`) ve **"İçeriğe sar (Hug contents)"** otomatik çerçeve sığdırma desteği hem üst araç çubuğuna hem sağ tık menüsüne eklendi.

### 2026-12-15 — Yan Panel Sağ Tık Menüsünde Canvas Etiketine `(.canvas)` Eklendi
- **`src/components/vscode/SideBar.tsx`:**
  - Hem kök hem klasör sağ tık menüsündeki `New Canvas / Yeni Canvas` seçeneği `New Base (.base)` ile tutarlı olacak şekilde `New Canvas (.canvas) / Yeni Canvas (.canvas)` olarak güncellendi.

### 2026-12-15 — LLM Öncelikli Canvas Şema ve Prototip Üretim Rehberi (`CANVAS_AI_GUIDE.md`)
- **`CANVAS_AI_GUIDE.md`:**
  - Yapay zeka ajanlarının Kalemlique `.canvas` dosyalarında çakışmasız diyagramlar, sistem mimarileri, Figma tarzı ekran prototipleri, zihin haritaları ve beyin fırtınası panoları üretebilmesi için LLM okumasına optimize edilmiş tam şema, koordinat/yerleşim matematiği, renk semantiği, kopyalanabilir şablonlar ve çıktı öncesi doğrulama kontrol listesi eklendi.

### 2026-12-15 — Canvas Figma-Tarzı Prototipleme & UX İyileştirmeleri
- **`src/lib/canvasLayout.ts`, `src/components/canvas/CanvasContextMenu.tsx`, `src/components/canvas/CanvasView.tsx`, `src/components/canvas/CanvasRichTextEditor.tsx`, `tests/canvasLayout.test.ts`:**
  - **Trackpad & Zoom Düzeltmesi:** İki parmakla kaydırma artık akıcı 2B pan yapar; pinch (`ctrlKey`) / `⌘+Tekerlek` imlece doğru yakınlaştırır. `+` / `-` zoom butonları ve `⌘+` / `⌘-` / `⌘0` (%100 sıfırlama) / `Shift+1` (tümü) / `Shift+2` (seçime odaklan) artık ekranın tam merkezine göre yakınlaştırır.
  - **Figma Prototipleme Araçları:**
    - **Smart Duplicate (`⌘D` + `Alt+Sürükle`):** Bir öğeyi `Alt+Sürükle` ile klonladıktan veya `⌘D` kopyasını taşıdıktan sonra tekrar `⌘D` basınca aynı `(dx, dy)` aralığını otomatik tekrarlar; iç bağlantıları ve grup çocuklarını korur.
    - **Canlı Hayalet Önizlemeli Array Duplicate:** Dizi çoğaltma menüsü açıkken seçimin yerleşeceği tüm satır/sütun hücreleri kanvas üzerinde kesikli hayalet önizleme olarak canlı gösterilir; bağımsız/kilitli Yatay (`Gap X`) & Dikey (`Gap Y`) boşluk ve `1×3`, `1×4`, `3×1`, `2×2`, `2×3`, `3×3` hazır şablonları eklendi.
    - **4 Köşeden Boyutlandırma + Oran Kilidi + Canlı Boyut Rozeti:** Görsellerde varsayılan oran kilidi (`Shift` ile serbest), diğer kartlarda `Shift` ile oran kilidi, düşük zoom'da dahi kolay yakalanan ölçek-duyarlı tutamaçlar ve anlık `W × H` rozeti eklendi.
  - **Gelişmiş Bağlantılar (Connectors):** Hedef kart ve en yakın port otomatik vurgulanıp mıknatıslanır; boş alana bırakılan ok otomatik yeni bağlı kart oluşturup yazma moduna geçer. Çift tıkla ok üzerinde etiket düzenleme, otomatik genişleyen HTML etiket hapları, tek yönlü / çift yönlü / oksız mod ve yön ters çevirme (`Swap`) eklendi.
  - **Sağ Tık Menüsü, Z-Order, Pano & Refleksler:** Boş alan, kart ve ok için ekran kenarından taşmayan bağlam menüsü (`CanvasContextMenu`), katman sıralaması (`[` / `]` / `⇧[` / `⇧]`), kanvaslar arası `⌘C`/`⌘X`/`⌘V` kopyala-yapıştır, `⌘A`, yön tuşlarıyla (`1px` / `Shift+10px`) ince taşıma, `Enter` ile düzenleme, `⌘G` çerçeveye sarma ve boş alana çift tıkla kart oluşturma eklendi.
  - **Üst Araç Çubuğu, Arama (`⌘F`), Mini-Map & Hata Düzeltmeleri:** Sol üstte görünür Undo/Redo ve `⌘F` kanvas içi kart arama, satır içi metin/etiket/URL düzenlemeleri için gerçek `⌘Z` geçmişi, canlı görünüm çerçeveli sürüklenebilir/gizlenebilir mini-map, gruplu sol araç çubuğu + Görsel Ekle (`I`), gömülü notlarda Side Peek (`Eye`), uzun metinli kartlarda dikey kaydırma, boş kanvas rehberi, tam `readOnly` koruması ve `CanvasRichTextEditor` `@mention` yerel ayar hatası giderildi.

### 2026-12-15 — Uygulama Genelinde Tüm Native Form Kontrolleri Özel Tasarım Bileşenlerine Taşındı
- **`src/components/common/AppFormControls.tsx`:**
  - Kalemlique tasarım diline uyumlu, klavye navigasyonlu ve ekran kenarından taşmayan ortak form kontrolleri oluşturuldu: **`AppSelect`** (arama destekli, ikon/renk noktası/alt açıklama destekli açılır menü), **`AppCheckbox`** (`accent` ve `danger` tonlu özel onay kutusu) ve **`AppColorPicker`** (2B doygunluk/parlaklık alanı, renk tonu çubuğu, hazır renk paleti, hex girişi ve destekleyen sistemlerde ekran damlalığı sunan özel renk seçici).
- **`CodeBlockNode.tsx`, `SideBar.tsx`, `SettingsView.tsx`, `TeamSettingsSection.tsx`, `MembersView.tsx`, `ProfileSettingsSection.tsx`, `UpdateSettingsSection.tsx`:**
  - Kalan tüm 11 native `<select>` (kod bloğu dil seçici, yan panel profil seçici, favori sayfa ekleme, rol önizleme, katılım politikası, aktif üye, davet/yetki/durum seçicileri), 3 ham `<input type="checkbox">` ve 3 native `<input type="color">` kaldırılıp yeni ortak bileşenlere geçirildi.

### 2026-12-15 — Graph Settings Bölümleri ve Base Kartları Kapanıp Açılabilir (Accordion) Yapıldı
- **`src/components/graph/GraphView.tsx`:**
  - Sağdaki Grafik Ayarları panelindeki **Filtreler**, **Base Bağlantı & Renk** ve **Fizik Kuvvetleri** bölümleri varsayılan olarak kapalı açılan, tek tıkla açılıp kapanabilen akordeon gruplarına dönüştürüldü; her Base kartı da kendi başlığına tıklanarak açılıp kapanabilir hale getirildi.
  - Fizik kuvvet slider'ları ham tarayıcı `range` görünümünden çıkarılıp temaya tam uyumlu ince özel slider bileşeniyle yenilendi.

### 2026-12-15 — Graph View Görünüm Ayarları Sabit Varsayılanlara Alındı
- **`src/components/graph/GraphView.tsx`:**
  - Sağdaki Grafik Ayarları panelindeki **Görünüm (Display)** bölümü kaldırıldı; yön okları kapalı (`false`), düğüm boyutu `120%` (`1.2`) ve etiket görünürlük eşiği `100%` (`1.0`) sabit varsayılan değerler olarak ayarlandı.

### 2026-12-15 — Graph View'da Sayfa Düğümüne Tıklayınca Doğrudan Side Peek (Yan Panel) Açılması
- **`src/components/graph/GraphView.tsx`:**
  - Bir sayfa (`note`) düğümüne tek tıklandığında artık alttaki küçük önizleme kartı yerine doğrudan **Side Peek** yan paneli açılır (`⌘/Ctrl+Tık` veya çift tık ile tam sayfa açılır); bağlı düğüm komşuluğu grafik üzerinde vurgulu kalır.

### 2026-12-15 — Graph View'da Base Parametrelerine Göre Bağlama ve Renklendirme Ayarları
- **`src/lib/graphBaseEngine.ts`, `src/components/graph/GraphView.tsx`, `tests/core.test.ts`:**
  - Sağdaki **Grafik Ayarları** paneline her Base için ayrı **`Bağla (Link)`** ve **`Renk (Color)`** seçicileri eklendi (`localStorage` ile kalıcı, `Sıfırla` ile varsayılana döner):
    - **Bağla:** `Bağlama`, `Base merkezi` (Base'e çift tıkla açılan merkez hub düğüm), `Tüm ilişkiler` (Relation alanlarını doğrudan hedef sayfalara bağlar; ilişkisi olan Base'lerde varsayılan) veya seçili herhangi bir özellik (`Durum`, `Öncelik`, `Seçim`, `Çoklu Seçim`, `Kişi`, `İlişki`, `Etiketler`, `Onay Kutusu`).
    - **Renk:** `Varsayılan`, `Base rengi` veya seçili herhangi bir özellik (`Durum`, `Öncelik`, `Seçim`, `Çoklu Seçim`, `Kişi`, `İlişki`, `Onay Kutusu`) — Base'teki gerçek seçenek renklerini (`--pill-*-dot`) aktif temaya uyumlu biçimde düğümlere ve sol alt lejant çubuğuna yansıtır.
  - Base hub (yuvarlatılmış kare) ve özellik grup hub'ları (halkalı düğüm) görsel olarak ayrıştırıldı; seçili düğüm kartında ilgili Base'i doğrudan açan **"Base'i Aç"** düğmesi eklendi (`175/175` test geçti).

### 2026-12-15 — Graph View Toplam Düğüm/Bağ Sayısı Arama Pill'inin Altına Satır Satır Taşındı
- **`src/components/graph/GraphView.tsx`:**
  - Sol üst arama pill'i yalnızca arama kutusu ve `All Vault / Local` kapsam anahtarını tutacak şekilde sadeleştirildi; düğüm ve bağ toplamları pill dışına, hemen altına `pointer-events-none` ile satır satır yerleştirildi.

### 2026-12-15 — Base Filtre ve Sıralama Pill'lerine Tek Tıkla Kapatma (`X`) & Çubuğu Gizleme (`ChevronUp`) Eklendi
- **`BaseFilterSortBar.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`:**
  - Hem tam sayfa Base'lerde hem gömülü Inline Base'lerde her basit filtre çipine, gelişmiş filtre çipine (`AND / OR`) ve sıralama çipine tek tıkla kaldırma (`X`) düğmesi eklendi.
  - Filtre çubuğunun sağ ucuna, aktif filtreleri silmeden tüm çubuğu katlayıp gizleyen `ChevronUp` düğmesi eklendi (gizliyken araç çubuğundaki `Filtrele` veya `Sırala` düğmesine tıklayınca çubuk tekrar açılır).

### 2026-12-15 — Kalan Tüm Ham Unicode Sembol İkonları Lucide Vektör İkonlarıyla Değiştirildi
- **`BasePropertyCell.tsx`, `BaseColumnHeaderMenu.tsx`, `CanvasRichTextEditor.tsx`, `NoteEditor.tsx`, `StartPageView.tsx`, `MembersView.tsx`:**
  - Tüm `src/` taranarak UI içinde ikon yerine kullanılan ham Unicode glifler temizlendi: `№` → `IdCard`, `↔` → `ArrowLeftRight`, `∅` (renk sıfırlama) → `Ban`, `→` (`⌘N` kısayol satırı) → `ArrowRight`, `∞` (sınırsız davet sayacı) → `Infinity`.

### 2026-12-15 — Kapsamlı Base UX Yenilemesi (Ortak Görünümler, Takvim Sürükle-Bırak, Toplu İşlem, Sıfır Native `<select>` ve Güvenli Silme)
- **Tam Sayfa & Gömülü Base Görünüm Birliği (`BaseBoardView.tsx`, `BaseGalleryView.tsx`, `BaseCalendarView.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`):**
  - Pano (Board), Galeri (Gallery) ve Takvim (Calendar) görünümleri `BaseView` ve `InlineBaseNode` arasındaki kod kopyalarından çıkarılıp ortak bileşenlere taşındı; artık tam sayfa ve gömülü Inline Base'ler %100 aynı yeteneklere sahip (Inline Board'da Sub-items, Inline Calendar'da gün içi `+` ekleme ve tarih özelliği seçici, Inline Gallery'de `+ Yeni Kart` ve HD kapak desteği).
  - **Takvim (Calendar):** Etkinlik çipleri günler arası **sürükle-bırak** ile taşınabilir; tarihi olmayan kayıtlar için açılır **Tarihsiz (`No date`)** çekmecesi eklendi (öğeler çekmeceden doğrudan takvim gününe sürüklenebilir); etkinlik çipleri kayıtların Durum/Öncelik/Seçim rengine göre otomatik renklendirilir.
  - **Pano (Board) & Galeri (Gallery):** Kartlardaki sessiz `slice(0, 4)` / `slice(0, 2)` kırpması kaldırıldı, tüm görünür özellikler gösterilir ve kart üzerinde Checkbox/Durum/Seçim/Öncelik/Tarih doğrudan düzenlenebilir; Pano'ya **`+ Grup ekle`** ve **`Boşları gizle / göster`** eklendi; durum tamamlanma eşleşmesi `isStatusOptionFinished` (açık `group === 'finished'` + çok dilli yedek) üzerinden çalışır.
- **Tablo, Liste & Hücre UX (`BaseTableView.tsx`, `BaseListView.tsx`, `BasePropertyCell.tsx`, `shared/types.ts`, `shared/baseEngine.ts`):**
  - Tüm görünümlerde tutarlı tıklama kuralı: **tek tık** sayfayı yan panelde açar (`⌘+Tık` tam sekme), **çift tık / `F2` / hover Kalem ikonu / sağ tık** satır içi yeniden adlandırma başlatır (yeni oluşturulan kayıtlar yine otomatik yeniden adlandırma odağıyla açılır).
  - Tablo başlığı (`<thead>`) dikey kaydırmada **`sticky top-0`** sabitlendi; Başlık (`Title`) sütunu genişliği `view.titleWidth` olarak `.base` YAML içinde kalıcı kaydedilir.
  - Tablo satır hover aksiyonları (`↑`, `Pencil`, `+ Alt`, `Aç`) metni daraltmayan sağ kenar overlay'ine alındı; hücrelerdeki gereksiz hover `SlidersHorizontal` ikonu ve boş URL/Email/Phone/Place hücrelerindeki sahte placeholder metinleri temizlendi; raw Unicode `✎` yerine Lucide `Pencil` ikonu kondu; Sayı hücresinde `Escape` ile iptal düzeltildi.
  - **Çoklu Satır Seçimi & Toplu İşlem Barı + Klavye Gezinme:** Tablo satırlarına seçim onay kutuları, toplu Durum/Seçim atama, 2 adımlı onaylı toplu silme ve `↑`/`↓`/`Enter`/`F2`/`Esc` klavye kontrolü eklendi.
  - **Gruplanmış Tablo:** Gruplar arası sürükle-bırak ile kayıt taşıma ve boş grupları göster/gizle (`view.hideEmptyGroups`) desteği eklendi.
- **Sıfır Native `<select>`, Birleşik Özellik Yönetimi & Güvenli Silme (`BaseDropdownSelect.tsx`, `BasePropertiesMenu.tsx`, `BaseColumnHeaderMenu.tsx`, `PropertyEditPopover.tsx`, `BaseFilterSortBar.tsx`, `BaseViewsBar.tsx`, `BaseSubItemsMenu.tsx`):**
  - Gerçek DOM boyutunu ölçen `ViewportPopover` ve özel `BaseDropdownSelect` eklendi; Base modülündeki tüm native `<select>` öğeleri kaldırıldı ve ekran alt/sağ kenarında popover kesilmesi giderildi.
  - `BasePropertiesMenu` eski form yerine 22+ tipli aranabilir Notion özellik seçicisine geçirildi; `BaseColumnHeaderMenu` 24 özelliğin tamamını kapsayacak şekilde güncellendi; `PropertyEditPopover` çoklu ilişki switch'i ve Bar/Ring `Divide by` hedefiyle hizalandı.
  - `Filter` araç çubuğu düğmesi artık aktif filtre varken filtre çubuğunu beklenmedik biçimde gizlemek yerine yeni filtre ekleme menüsünü açar; `BaseViewsBar`'da tek tıkla silen tehlikeli hover `X` kaldırılıp sekme sürükle-bırak sıralama eklendi; Görünüm silme, Özellik silme ve çoklu Filtre/Sıralama sıfırlama için **2 adımlı onay** eklendi.
  - `BaseSubItemsMenu` ilk aktivasyonda oluşturulan `parent_task`/`sub_task` sütunlarını varsayılan gizli (`hiddenProperties`) ekleyerek tabloyu dağıtmaz; tüm Base bileşenlerinde **Read-only (Viewer)** kısıtlamaları eksiksiz uygulandı (`172/172` test geçti).

### 2026-12-15 — Status ve Frontmatter Özellik Değişiklikleri İçin Cmd+Z / Cmd+Shift+Z (Undo / Redo) Desteği
- **`src/lib/frontmatterUndo.ts`, `src/App.tsx`, `electron/appMenu.ts`, `NoteEditor.tsx`, `CanvasView.tsx`, `tests/core.test.ts`:**
  - Base görünümlerinde (Tablo, Kanban sürükle-bırak, Galeri, Liste, Takvim, Inline Base, Alt öğeler) ve Not / Side Peek `PropertiesBar` alanında yapılan Status ve tüm frontmatter özellik değişiklikleri için alan bazlı (`FrontmatterFieldDelta`) geri alma / yineleme yığını (`FrontmatterUndoStack`) eklendi.
  - macOS Electron menüsündeki `{ role: 'undo' }` / `{ role: 'redo' }` kısayollarının `Cmd+Z` / `Cmd+Shift+Z` olaylarını yutması giderildi; tüm platformlarda metin girişleri, yerel TipTap, Teamspace Yjs editörü ve Canvas geri alma akışlarını bozmadan `edit-undo` / `edit-redo` yönlendirmesi sağlandı.
  - `PropertiesBar` değişiklikleri artık gecikmesiz kaydedilir ve `kalemlique:frontmatter-replayed` olayı ile açık not/Side Peek anında güncellenir; geri alma/yineleme sonrası bildirim (toast) gösterilir (`170/170` test geçti).

### 2026-12-15 — Base Filtre Seçenekleri Yalnızca İlgili Özelliğin Alanına Sınırlandırıldı
- **`shared/baseEngine.ts`, `BaseFilterSortBar.tsx`, `tests/core.test.ts`:**
  - `resolveRelationFilterOptions` eklendi: `relation` tipi filtrelerde artık tüm Vault notları yerine yalnızca ilgili hedefteki Base kayıtları (iç içe başka Base klasörleri ve mevcut Base'in kendi satırları hariç) veya hedef belirtilmemişse yalnızca o özellikte gerçekten kullanılan değerler listelenir.
  - `tags` filtresi de tüm Vault yerine yalnızca ilgili Base'e ait kayıtlardaki etiketleri listeleyecek şekilde sınırlandırıldı (`165/165` test geçti).

### 2026-12-15 — Sub-items Tek Tıkla Toggle Haline Getirildi
- **`src/components/database/BaseSubItemsMenu.tsx`:**
  - `Sub-items` (`Alt öğeler`) araç çubuğu düğmesindeki ek açılır panel kaldırıldı; düğmeye tıklandığında doğrudan açılıp kapanan tek tık toggle olarak çalışır (henüz alt öğe ilişkisi yoksa ilk açılışta otomatik oluşturur).

### 2026-12-15 — Base Sütun Menüsü (`Edit property`, `Insert left/right`) ve Seçenekler Düzenleyicisi İyileştirildi
- **`BaseColumnHeaderMenu.tsx`, `BaseTableView.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`:**
  - Sütun menüsü düğmelerindeki istenmeyen tarayıcı odak halkaları (`outline-none`) temizlendi.
  - `Edit property >` alt menüsündeki `Property Type` listesi yarı kesilmiş kaydırma kutusu yerine Notion tarzı katlanabilir tek satırlık `Type` seçicisine (`Rollup` dahil) dönüştürüldü; alt menüye taşma koruması (`max-h-[75vh] overflow-y-auto`) eklendi.
  - `Insert left` (artık `Title` sütununda da kullanılabilir), `Insert right` ve `Duplicate property` işlemleri `view.columnOrder` ile tam senkronize hale getirildi.
  - Sütun menüsünden `Filter` tıklandığında ilgili sütun için Notion filtre çipi doğrudan açılır; `Sort >` etiketleri veri tipinden bağımsız temiz `Sort ascending / Sort descending` (`Artan sırala / Azalan sırala`) olarak güncellendi.
- **`BasePropertyCell.tsx` (`PropertyOptionsEditor`):**
  - Seçenekler düzenleyicisine **sürükle-bırak sıralama** (`GripVertical`), doğrudan **renk paleti seçici**, renkli `TagPill` görünümü eklendi; menü üstüne taşan tarayıcı `title` ipucu kaldırıldı.

### 2026-12-14 — Notion Tarzı Base Filtre/Sıralama Çubuğu (AND/OR + Pill Bar) ve Başlık (`Title`) Soluna Sütun Sürükleme
- **Başlık Soluna Özellik Sürükleme (`shared/types.ts`, `shared/baseEngine.ts`, `BaseTableView.tsx`, `BasePropertiesMenu.tsx`):**
  - `BaseViewConfig.columnOrder?: string[]` ile `resolveTableColumnOrder` / `reorderTableColumnOrder` motorları eklendi (`.base` YAML ile tam kalıcı).
  - Tablo görünümünde artık herhangi bir özellik sütunu **Başlık (`Title`) sütununun soluna veya sağına** sürüklenebilir; Başlık sütunu da serbestçe taşınabilir (sol/sağ yarım düşürme göstergesi, alt öğe satır hizalaması, alt toplam `<tfoot>` ve sabitlenmiş sütunlar `frozenColumnKey` tam hizalı). `Özellikler` menüsünde de Başlık satırı sürüklenebilir sırada yer alır.
- **Notion Tarzı Filtreleme & Sıralama (`BaseFilterSortBar.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`, `BaseColumnHeaderMenu.tsx`, `shared/baseEngine.ts`):**
  - Hem tam sayfa Base'lerde hem gömülü Inline Base'lerde görünüm sekmelerinin hemen altında **satır içi Notion Pill Bar** (`FilterSortPillBar`) eklendi: aktif sıralama tek bir sıralama çipi (`↑↓ Status ▾` / `↑↓ 2 sıralama ▾`), her basit filtre kendi çipi (`Durum: Yapılacak, Devam Ediyor ▾`), gelişmiş filtreler ise ayrı `AND / OR (VE / VEYA)` çipi olarak gösterilir.
  - Her filtre çipine tıklanınca doğrudan o çipin altında operatör seçici (`eşittir`, `eşit değildir`, `içerir`, `içermez`, `boş`, `dolu`, `>`, `≥`, `<`, `≤`), çoklu seçenek onay kutusu listesi, tarihler için göreceli kısayollar (`Bugün`, `Dün`, `Yarın`, `Son 7 gün`, `Gelecek 7 gün`) + takvim ve `···` menüsü (`Gelişmiş filtreye taşı`, `Filtreyi sil`) açılır; değer seçilmemiş yeni filtre çipi kayıtları boş yere gizlemez.
  - Sıralama motoru Notion davranışına geçirildi: `status` / `select` / `priority` özellikleri tanımlı seçenek sırasına göre sıralanır, boş değerler hem artan hem azalan sıralamada daima en alta yerleşir (`164/164` test geçti).

### 2026-12-14 — Base Filtrelerinde Çoklu Seçenek Desteği (Multi-Option Filters)
- **`shared/types.ts`, `shared/baseEngine.ts`, `InlineBaseNode.tsx`, `tests/core.test.ts`:**
  - `BaseFilterRule` şemasına geriye dönük tam uyumlu `values?: string[]` alanı ve `getFilterRuleValues` yardımcısı eklendi (`.base` YAML okuma/yazma ve seçenek yeniden adlandırma `renameOptionInBaseConfig` tam destekli).
  - `matchesFilterRule` ve `buildNewRecordFromFilters` çoklu seçenekleri destekleyecek şekilde güncellendi: `equals` / `contains` seçilen seçeneklerden **herhangi birini (OR)**, `not_equals` / `not_contains` ise seçilen seçeneklerin **hiçbirini (NOR)** içermeyen kayıtları eşleştirir; Inline Base hızlı filtresi `|` ayracı (`status=To Do|In Progress`) ile çoklu değer kabul eder.
- **`src/components/database/BaseFilterSortBar.tsx`:**
  - `status`, `priority`, `select`, `multi_select`, `tags`, `person` ve `relation` filtrelerine onay kutulu çoklu seçim açılır listesi eklendi: seçenek tıklandıkça açılır menü kapanmadan birden fazla değer işaretlenebilir, seçilen değerler özet çip (`+N` taşma göstergesiyle) olarak görünür; `Temizle` / `Tamam` alt çubuğu ve uzun listeler için arama kutusu eklendi (`163/163` test geçti).

### 2026-12-14 — `---` Ayırıcı Çizgisi (`horizontalRule`) Altındaki Blokta Backspace Koruması
- **`blockOps.ts`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `terracotta.css`, `tests/notionEditor.test.ts`:**
  - `horizontalRule` (`---`) `PROTECTED_ATOMIC_BLOCKS` kümesine dahil edildi ve tüm derinliklerde (üst düzey, Callout, Toggle, Columns) çalışan ortak `handleBackspaceAfterProtectedBlock` koruması eklendi.
  - `---` ile oluşturulan ayırıcı çizgisinin hemen altındaki bloğun başında `Backspace` basıldığında artık TipTap'in `undoInputRule` kuralı çizgiyi ham `---` metnine geri bozmuyor, ProseMirror'ın `joinBackward` komutu çizgiyi silmiyor veya bozuk mavi `NodeSelection` durumuna düşürmüyor.
  - Ayırıcının altında boş bir satır ve devamında başka bir blok varsa boş satır temizce silinip imleç sonraki bloğa geçer; ayırıcı kasıtlı olarak seçildiğinde (`hr.ProseMirror-selectednode`) varsayılan mavi `outline` yerine temiz tema vurgulu ince çizgi gösterilir (`162/162` test geçti).

### 2026-12-14 — `[[]]` ile Yeni Sayfa Bağlantısı Oluştururken Etiket Sızıntısı Düzeltildi
- **`WikilinkPopup.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `tests/notionEditor.test.ts`:**
  - `resolveWikilinkInsertAttrs` yardımcısı eklendi: `[[]]` açılır menüsünden yeni sayfa bağlantısı (`isNew: true`) seçildiğinde açılır listedeki yönlendirme metni (`Create link "..."` / `"..." bağlantısı oluştur`) artık eklenen wikilink etiketine sızmıyor; doğrudan temiz hedef sayfa adı (`target`) kullanılıyor (`161/161` test geçti).

### 2026-12-14 — Dışarıdan Sürükle-Bırak ile Klasör ve Dosya İçe Aktarma (Drag & Drop Import)
- **`electron/vaultService.ts`, `electron/preload.ts`, `electron/main.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`:**
  - `importExternalPaths` motoru, Electron 34 uyumlu `webUtils.getPathForFile` köprüsü, `vault:import-external` IPC kanalı ve tarayıcı önizleme yedeği (`importExternalFiles`) eklendi.
  - Dışarıdan (Finder / Dosya Gezgini) sürüklenen tekil veya çoklu **klasörler ve dosyalar** doğrudan hedef klasöre kopyalanarak içe aktarılır:
    - `.md`, `.markdown`, `.mdown`, `.mkd` ve `.txt` dosyaları `.md` sayfası; `.canvas` ve `.base` dosyaları yerel formatlarıyla doğrudan aktarılır (çakışmasız otomatik adlandırma ile).
    - Tekil veya referanssız PDF, görsel, video, ses ve diğer belgeler `_assets/` altına kaydedilir ve Gezgin'de anında açılabilir bir `.md` sarmalayıcı sayfa (`![...]`, `[pdf: ...]`, `[video: ...]`, `[audio: ...]`, `[file: ...]`) ile eklenir.
    - **Akıllı Klasör İçe Aktarma:** Klasör hiyerarşisi özyinelemeli olarak korunur; klasör içindeki Markdown notlarının referans verdiği yerel görseller/dosyalar (`![](...)` ve Obsidian `![[...]]`) otomatik olarak `_assets/` altına taşınıp bağlantıları yeniden yazılır (gereksiz sarmalayıcı sayfa üretilmez). `.DS_Store`, `.git`, `node_modules` ve kendi kendini içeren (self-import) döngüsel klasörler güvenle atlanır.
    - Teamspace kasalarında `Private/` dışına aktarılan öğeler otomatik senkronize edilir; `Private/` içine bırakılan öğeler yerel kalır.
- **`src/lib/externalDrop.ts`, `SideBar.tsx`, `NoteEditor.tsx`, `CanvasView.tsx`, `CoverPickerPopover.tsx`, `App.tsx`, `tests/core.test.ts`:**
  - Sol Gezgin'de herhangi bir **klasöre** (açık alt ağaç dahil), **Vault köküne** veya Teamspace **`PRIVATE` (Yerel)** bölümüne doğrudan sürükle-bırak desteği eklendi; pencere genelinde bırakma katmanı ve Türkçe/İngilizce özet bildirim (toast) eklendi.
  - Açık Not Editörü'ne görsel/PDF/medya bırakma (satır içi gömme) ve Canvas'a görsel bırakma davranışı korundu; editör veya Canvas üzerine **klasör** ya da **`.md`/`.canvas`/`.base`** bırakıldığında otomatik olarak Vault'a içe aktarılır (`160/160` test geçti).

### 2026-12-14 — Bookmark & Embed Bloklarının Sağlamlaştırılması ve Yjs Otomatik İyileştirme (Self-Healing)
- **`src/lib/markdown.ts`, `tests/embeds.test.ts`:**
  - `kalem-bookmark`, `kalem-base` ve `kalem-embed` (ayrıca `terracota-*` ve 3+ backtick / `~~~`) çit ayrıştırıcıları sağlamlaştırıldı ve üretilen özel blok HTML'leri boş satırla izole edildi; **Callout** (`> [!note]`) ve **Toggle** (`<details>`) içindeki bookmark/embed/medya/dosya/base blokları da artık canlı düğüm olarak ayrıştırılıyor.
  - `convertPastedKalemMarkdownToHtml` artık panodan yapıştırılan `kalem-bookmark`, `kalem-base`, `kalem-embed`, `[embed: ...]`, `[bookmark: ...]`, `[video/audio/file/pdf: ...]` bloklarını da doğrudan canlı TipTap düğümlerine dönüştürüyor.
- **`src/components/editor/blockOps.ts`, `NoteEditor.tsx`, `electron/main.ts`:**
  - `createRepairLegacyBlocksTransaction` eklendi: Teamspace Yjs odasından veya eski sürümlerden ham `codeBlock` (`language="kalem-bookmark"` / `kalem-base` / `kalem-embed`) ya da düz `[embed: ...]` / `[bookmark: ...]` bağlantısı olarak kalan mevcut bloklar sayfa açıldığında/senkronize olduğunda otomatik olarak gerçek canlı **Bookmark / Embed / Inline Base** kartlarına yükseltilir ve Teamspace'e temiz hâliyle senkronize edilir.
  - Paketli Electron (`file://`) sürümlerinde YouTube gömülü videolarında görülebilen Error 153'ü önlemek için `installEmbedRefererSupport()` eklendi (`159/159` test geçti).

### 2026-12-14 — Explorer'da Base, Canvas ve Klasörleri Sürükle-Bırak ile Taşıma
- **`electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`:**
  - `moveDatabase`, `moveCanvas` ve `moveFolder` motorları, IPC kanalları (`db:move`, `canvas:move`, `folder:move`) ve Teamspace senkronizasyon desteği eklendi.
  - Bir `.base` dosyası klasör içine veya köke taşındığında bağlı `sourceFolder` korunur (mevcut `.md` kayıtları kopmaz), serbest çizim (ink) sidecar dosyaları taşınır ve diğer Base'lerdeki `relationTarget` referansları otomatik güncellenir.
  - Bir klasör başka bir klasöre taşındığında kendi içine/alt klasörüne taşınma koruması uygulanır ve içindeki `.base` dosyalarının `sourceFolder` / `relationTarget` yolları otomatik yeniden yazılır.
- **`src/App.tsx`, `SideBar.tsx`, `tests/core.test.ts`:**
  - Sol Explorer ağacında artık yalnızca notlar değil, **Base (`.base`), Canvas (`.canvas`) ve Klasörler** de sürükle-bırak ile herhangi bir klasöre (hem klasör başlığına hem de açık klasörün alt öğe alanına), Teamspace `Private/` bölümüne veya ağacın boş alanına/kök başlığına bırakılarak köke taşınabilir; açık sekmeler, split sekmeler ve favoriler yeni yollara otomatik eşlenir.
  - `moveDatabase`, `moveCanvas` ve `moveFolder` için uçtan uca birim testi eklendi (156/156 test geçti).

### 2026-12-14 — "Hide properties" Seçeneğinin Toggle Switch'e Dönüştürülmesi
- `src/components/editor/NoteEditor.tsx` güncellendi:
  - Sayfa sağ üstündeki `···` menüsündeki `Hide properties` / `Özellikleri gizle` kontrolü onay kutusundan (`checkbox`) `Small text` ve `Full width` ile tutarlı olacak şekilde `role="switch"` toggle anahtarına dönüştürüldü.

### 2026-12-14 — Base Öğelerinde Sağ Tık Bağlam Menüsü (`BaseRecordContextMenu`)
- **`BaseRecordContextMenu.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`, `BasePropertyCell.tsx`, `App.tsx`, `WorkspaceContext.tsx`:**
  - Hem tam sayfa Base'lerde hem de sayfa içi gömülü Inline Base'lerde tüm görünümlere (**Table, List, Board, Gallery, Calendar**) kayıt bazlı sağ tık bağlam menüsü eklendi.
  - Menü aksiyonları: **Yan panelde aç**, **Tam sayfada aç**, **Yeniden adlandır** (satır içi başlık düzenleme), **Alt öğe ekle** (alt öğeler etkinse), **Favorilere ekle / çıkar**, **Bağlantıyı kopyala (`[[...]]`)**, **Çoğalt** (Base'ten ayrılmadan, çift yönlü ilişki senkronizasyonuyla), hücreye sağ tıklandıysa **"Özelliği düzenle"** ve **Sil**.
  - Tablo/Liste satırlarında bir özellik hücresine sağ tıklandığında da satır bağlam menüsü açılır ve ilgili özelliği düzenleme seçeneği menü içinde sunulur.
  - Gömülü Inline Base başlık çubuğundaki `+ New` düğmesinin yanındaki çöp kutusu (bloğu silme) düğmesi kaldırıldı (`InlineBaseNode.tsx`; blok kaldırma işlemi sol blok tutamacı `⋮⋮` veya seçim üzerinden yapılır).

### 2026-12-14 — Base'lerde Aktif Filtrelere Göre Yeni Sayfa Oluşturma & Satır İçi Ad Düzenleme
- **`shared/baseEngine.ts`, `tests/core.test.ts`:**
  - `buildNewRecordFromFilters` motoru eklendi: hem tam sayfa Base'lerde (`BaseView`) hem de sayfa içi gömülü Base'lerde (`InlineBaseNode`, `filterStr` hızlı filtreleri dahil) `+ New` / `Yeni Not` / `Yeni Kart` / `Yeni kayıt` düğmesine basıldığında oluşturulan sayfa, aktif görünümün tüm filtre kurallarına (`status`, `select`, `priority`, `person`, `multi_select`, `tags`, `relation`, `checkbox`, `number` `=`/`>`/`<`, `date`, `text`, `title`, `is_empty`, `is_not_empty`, `not_equals`, `not_contains`) ve grup/sütun/takvim günü bağlamına uygun frontmatter ile oluşturulur.
  - `matchesFilterRule` içinde `tags` filtrelerinin başındaki `#` işareti de normalize edildi; uçtan uca birim testleri eklendi (155/155 test geçti).
- **`src/App.tsx`, `WorkspaceContext.tsx`, `BaseInlineTitleEditor.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`:**
  - Base içinden yeni kayıt oluşturulduğunda artık otomatik olarak Side Peek (yan panel) açılmıyor (`openPeek: false`); yeni satır/kart doğrudan yerinde açılıp satır içi başlık düzenleme (`BaseInlineTitleEditor`) odağıyla geliyor (`Enter` ile kaydet, `Esc` ile iptal, `New Page` başlığı otomatik seçili).
  - Tablo ve Liste görünümlerinde herhangi bir kaydın adına (ör. `New Page`) tıklayarak doğrudan satır içi yeniden adlandırma yapılabilir; sayfayı yan panelde açmak için satır üzerindeki `Aç` (`Open`) düğmesi veya tam sekme için `⌘+Tık` kullanılır. Pano ve Galeri kartlarına da hover üzerinde satır içi yeniden adlandırma düğmesi eklendi.

### 2026-12-14 — Sıfır E-posta Discord Tarzı Kimlik (`username#4829`), 12 Kelimelik BIP-39 Seed Phrase, Sol Panel Presence ve Lokal `Private/` Klasörü
- **12 Kelimelik BIP-39 Seed Phrase & Deterministik Discord Etiketi (`shared/teamspace.ts`, `electron/teamspaceService.ts`, `electron/main.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`):**
  - `@scure/bip39` ile tüm yeni kimlikler otomatik olarak **12 kelimelik BIP-39 Seed Phrase** üzerinden deterministik Ed25519 anahtarı üretiyor (OS Keychain / `safeStorage` korumalı; geri yükleme ekranı 12 kelime, 24 kelime ve eski `klm_key_...` anahtarlarını geriye dönük uyumlu kabul ediyor).
  - Teknik `usr_...` kimliği arayüzden gizlendi; yerine public key tabanlı `userId`’den deterministik 4 haneli Discord etiketi (`username#4829`) üretildi (`deriveUserDiscriminator`, `formatDiscordUserTag`, `parseDiscordUserTag`).
- **Cloudflare Worker Homeserver & Sıfır E-posta Temizliği (`workers/auth-api/src/crypto.ts`, `router.ts`, `teamspaceRoom.ts`, `shared/membersBase.ts`, `ProfileSettingsSection.tsx`, `MembersView.tsx`):**
  - Homeserver üye ekleme (`POST /v1/spaces/:spaceId/members`) doğrudan `username#4829` etiketini doğruluyor; `ProfileSettingsSection` sadeleştirilip **Kelimeleri Göster (12 Kelime)** + kopyala/geri yükle ve tek tıkla kopyalanabilir `username#4829` rozetine geçirildi.
  - Members Base varsayılan sütunları, üye düzenleme modalı ve sol panel hızlı davet akışı tamamen e-postasız hale getirildi.
- **Sade Presence & Sağ Üst Bar’ın Kaldırılması (`TitleBar.tsx`, `SideBar.tsx`, `App.tsx`):**
  - Sağ üst `TitleBar`’daki aktif kullanıcı avatar çubuğu kaldırıldı.
  - Sol panel `MEMBERS` (sadece Teamspace’lerde) çevrimiçi/çevrimdışı ayrımı eklendi: çevrimiçi üyeler üstte ve yeşil noktalı, çevrimdışı üyeler gri/soluk görünür. Çevrimiçi üyeye tıklayınca doğrudan o an aktif olduğu sayfaya/Canvas’a gider; çevrimdışı üyeye tıklayınca hiçbir işlem yapılmaz (üye sayfaları `Members/` altında korunmaya devam eder).
- **Lokal `Private/` Klasörü (`shared/teamspace.ts`, `electron/teamspaceService.ts`, `electron/main.ts`, `workers/auth-api/src/teamspaceRoom.ts`, `SideBar.tsx`, `NoteEditor.tsx`, `CanvasView.tsx`, `App.tsx`):**
  - Teamspace sol panelinde ayrı, kilit ikonlu **PRIVATE (Yerel)** bölümü eklendi (sürükle-bırak ve `+` ile yeni özel sayfa oluşturma destekli).
  - `Private/` altındaki dosyalar istemci, Yjs, Canvas presence ve sunucu tarafında (`isPrivateVaultPath` / `isSyncableVaultPath` / `isSafeSyncPath`) senkronizasyondan ve presence yayınından kesin olarak hariç tutuldu; Teamspace Viewer rolündeki kullanıcılar dahi kendi lokal `Private/` sayfalarını düzenleyebilir.
  - `tests/auth.test.ts` içine 3 yeni uçtan uca test eklendi (154/154 test geçti).

### 2026-12-14 — Yapıştırılan `[[Sayfa]]`, `![[Base]]` ve `@[Üye]` Bağlantılarının Canlı Node Olarak Dönüştürülmesi
- **`src/lib/markdown.ts`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `tests/notionEditor.test.ts`:**
  - `convertPastedKalemMarkdownToHtml` eklendi ve editör `handlePaste` akışına bağlandı: kopyalanan `[[Kardiya: Chapter 1]]` gibi sayfa bağlantıları, `![[Base]]` gömmeleri ve `@[Üye](member:handle)` mention’ları yapıştırıldığında artık düz yazı yerine doğrudan tıklanabilir canlı **Wikilink / Mention / Inline Base** düğümlerine dönüştürülüyor (çok satırlı bağlantılar ayrı paragraflar halinde, tek satırlılar ise satır içi korunuyor).
  - Inline Base seçili öğe kopyalama (`⌘C`) akışında üye bağlantıları da `@[Ad](member:handle)` formatına geçirildi; 3 yeni birim testi eklendi.

### 2026-12-14 — Tüm Görsel Yükleme Alanlarında Kopyala-Yapıştır (`⌘V` / Clipboard) Desteği
- **`src/lib/clipboardImage.ts` (Yeni Ortak Yardımcı):**
  - `extractClipboardFiles`, `readImageFromClipboard` (`navigator.clipboard.read()`), `fileToDataUrl` ve `uploadImageFileToAsset` eklendi. macOS/Windows Electron ortamında `clipboardData.files` boş kalıp görselin yalnızca `clipboardData.items` içinde geldiği durumları da (ekran görüntüsü, tarayıcıdan "Resmi Kopyala" vb.) çift yükleme yapmadan güvenilir biçimde yakalar.
- **Kapak & İkon Seçiciler (`CoverPickerPopover.tsx`, `IconPickerPopover.tsx`):**
  - Kapak veya İkon penceresi açıkken herhangi bir sekmede `⌘V` basıldığında panodaki görsel doğrudan Vault `_assets/` klasörüne yüklenip anında uygulanır; ayrıca **Yükle** sekmesine tek tıkla **Panodan Görsel Yapıştır (`⌘V`)** düğmesi eklendi.
- **Not Editörü, Canvas, Base Dosya Hücresi ve Avatarlar (`NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `CanvasView.tsx`, `BasePropertyCell.tsx`, `ProfileSettingsSection.tsx`, `MembersView.tsx`):**
  - Not editöründe hem TipTap `handlePaste` hem de imleç editörde değilken sayfa düzeyi fallback `⌘V` görsel yapıştırma eklendi.
  - Canvas, Base `Files` sütunu (hücrede `⌘V` + yapıştır düğmesi), Kullanıcı Profili avatarı ve Üye Düzenle avatarı alanlarının tamamına panodan doğrudan görsel yapıştırma eklendi.

### 2026-12-14 — Inline Base Dikdörtgen (Marquee) Seçimi: Üst Bar ile Base Seçimi, İçerikte Öğe Seçimi
- **`NoteEditor.tsx`, `InlineBaseNode.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`, `terracotta.css`, `WorkspaceContext.tsx`, `App.tsx`:**
  - Dikdörtgen (marquee) seçim yaparken bir **Inline Base** bloğu artık yalnızca **üst başlık çubuğu (`[data-inline-base-header]`)** dikdörtgenle kesişirse bütün blok olarak seçiliyor.
  - Üst başlık çubuğuna dokunmadan Inline Base gövdesi (Galeri kartları, Pano kartları, Tablo satırları, Liste satırları, Takvim öğeleri) üzerinden dikdörtgen çekildiğinde Base bloğu seçilmiyor; bunun yerine kesişen **içerik kayıtları (`[data-inline-base-record-id]`)** ayrı ayrı seçilip vurgulanıyor.
  - Seçili Inline Base öğeleri için yüzen aksiyon çubuğu ve klavye kısayolları eklendi: **Aç (`Enter`)**, **Bağlantı kopyala (`⌘C`)**, **Sil (`Backspace`/`Delete`)** ve **Temizle (`Esc`)**; ayrıca sürükleme bitiminde kartların yanlışlıkla açılmasını önleyen tıklama bastırma eklendi.

### 2026-12-14 — Members Sayfası Sadeleştirildi, Teamspace Kontrolleri Team Settings'e Taşındı
- **`MembersView.tsx`:**
  - Members sayfasının üstündeki özel araç çubuğu (`Owner` rozeti, `!spc_...` Space ID kopyalama, `rev #...` senkronizasyon, `Preview: My Role`, `My Profile`, `Team Settings`, `Invite by ID`) kaldırıldı. Members sayfası artık doğrudan saf, sade bir **Base** görünümü olarak açılıyor (üye davet etmek için Base içindeki `+ New Note` / `+ New` akışı aynen çalışıyor; bekleyen katılım isteği olduğunda yalnızca ilgili onay şeridi gösteriliyor).
- **`TeamSettingsSection.tsx`, `SettingsView.tsx`, `App.tsx`:**
  - Kaldırılan Teamspace kontrolleri **Settings → Vaults & Teamspace (Team & Identity)** bölümüne temiz şekilde taşındı: efektif rol rozeti, kopyalanabilir **Teamspace ID**, manuel **Sync Now (`rev #...`)** veya **Create Serverless Teamspace ID**, yönetici **Role Preview** seçicisi ve doğrudan **Invite by ID** kısayolu artık Team Settings altında yer alıyor.

### 2026-12-14 — Üye Sayfası Özellikleri (PropertiesBar) Doğrudan `Members` Base Şemasına ve Verisine Bağlandı
- **`PropertiesBar.tsx`:**
  - Bir üye sayfası (`Members/Uluckaymak.md` vb.) açıldığında `findMemberForNote` ile eşleşen üye ve `membersBase` otomatik tespit edilerek sayfa artık bağımsız (standalone) sayfa yerine doğrudan **Members Base kaydı** olarak açılıyor.
  - Sayfadaki `Status`, `Permission`, `Username`, `Email`, `Cursor Color`, `Joined` ve özel property'ler artık Members Base ile **birebir aynı şema, renk ve seçenekleri** (`invited / pending / active / archived`) gösteriyor; her iki taraftan yapılan değişiklikler canlı ve çift yönlü olarak `.kalem/members.json` ve `.kalem/members.base` ile senkronize oluyor.
  - Bonus: Normal Base klasörlerinin içindeki alt klasörlerde bulunan sayfalar da artık üst Base'in şemasına otomatik bağlanıyor (`note.folder.startsWith(src + '/')`).

### 2026-12-14 — Inline Base & Kart Blokları Seçim Kutusu (Overlay) Geometrisi Düzeltildi
- **`NoteEditor.tsx`:**
  - `resolveBlockVisualBox` eklendi: tam genişlikli breakout Inline Base (`.terracota-inline-base-breakout > div`), Markdown tablo, Callout ve medya/kart blokları seçildiğinde seçim overlay'i artık dar dış ProseMirror sarmalayıcısı yerine doğrudan kartın gerçek sınırlarına milimetrik oturuyor (üstten/alttan taşmıyor ve tam genişliği kaplıyor).
  - `ResizeObserver` ile pencere/kenar çubuğu genişliği değiştiğinde seçim kutusu anında güncellenir; 2D marquee sürükleyerek seçim testi de gerçek kart sınırları üzerinden çalışır.

### 2026-12-14 — `@` ve `[[]]` ile Doğrudan Inline Base Gömme (Members Dahil)
- **`MentionPopup.tsx`, `WikilinkPopup.tsx`, `NoteEditor.tsx`, `WikilinkNode.tsx`, `App.tsx`:**
  - Hem `@` (`MentionPopup`) hem `[[` (`WikilinkPopup`) açılır listelerine **Members** veritabanı da dahil edildi; her Base satırının sağında doğrudan **`Inline`** aksiyon düğmesi eklendi.
  - `@Base` veya `[[Base` yazarken **`Inline` düğmesine tıklayarak**, **`Shift+Enter`** basarak veya Obsidian tarzı **`![[Base]]`** + `Enter` ile herhangi bir Base (Projects, Task Tracker, Members vb.) doğrudan canlı **Inline / Linked Base** bloğu olarak sayfaya gömülür (normal `Enter` / tıklama ile satır içi bağlantı ekleme akışı aynen korunur).

### 2026-12-14 — Kalıcı macOS & Windows Dinamik OS Uygulama İkonu Senkronizasyonu
- **Saf Çok Boyutlu `.ico` Kodlayıcı & OS İkon Motoru (`shared/icoEncoder.ts`, `electron/osAppIcon.ts`):**
  - **Açılış Önbelleği:** Seçilen tema/vurgu renginden üretilen 512×512 PNG (ve Windows'ta 16/32/48/256px çok boyutlu `.ico`) `userData/app-icon/` altına kaydedilir; uygulama açılırken pencere çizilmeden hemen `resolveAppIcon()` tarafından yüklenir.
  - **macOS Kalıcı Paket İkonu:** Paketli `.app` sürümünde Apple'ın resmi `NSWorkspace.setIcon(_:forFile:)` API'si (JXA/AppKit bridge) ile Dock, Finder ve Spotlight ikonu **kod imzasını (`codesign` / Gatekeeper) bozmadan** güncellenir ve sıfırlanabilir (dev moddaki `Electron.app` korunur).
  - **Windows Kalıcı Kısayol İkonu:** Benzersiz hash'li çok boyutlu `.ico` üretilip Electron `shell.writeShortcutLink` ile Başlat Menüsü, Masaüstü ve sabitlenmiş Görev Çubuğu `.lnk` kısayollarının ikonu güncellenir ve `SHChangeNotify` ile kabuk önbelleği yenilenir.
- **IPC, Ayarlar & Testler (`shared/types.ts`, `electron/preload.ts`, `electron/main.ts`, `src/App.tsx`, `SettingsView.tsx`, `vaultClient.ts`, `tests/core.test.ts`):**
  - `app:set-icon` ve `app:reset-os-icon` IPC kanalları bağlandı; **Ayarlar → Çalışma Alanı (Görünüm)** altına **"OS Uygulama İkonunu Temayla Eşitle"** anahtarı ve **"Sıfırla"** düğmesi eklendi.

### 2026-12-14 — Members Veritabanı Inline / Linked Base Olarak Sayfalara Gömülebilir Oldu
- **`InlineBaseNode.tsx`, `shared/membersBase.ts`, `MembersView.tsx`, `WorkspaceContext.tsx`, `App.tsx`:**
  - `/base` ile açılan **"Choose Inline / Linked Base View"** seçicisine **Members (Üyeler)** veritabanı kartı eklendi (Team Vault veya üyesi bulunan Vault'larda doğrudan seçilebilir).
  - Gömülen Members bloğu tüm görünümleri (**Table, Gallery, Board, List, Calendar**), canlı satır içi üye düzenlemeyi (`onUpdateMemberFrontmatter`), üye şeması kaydetmeyi (`onSaveMembersBase`), tam sekmede Members açmayı ve üye kartına tıklayınca üyenin gerçek Markdown sayfasını (`onOpenMemberPage`) açmayı destekler.
  - `memberToVirtualNote(member, linkedNote)` üyenin bağlı Markdown sayfasındaki kapak görselini (`cover`, `coverPosition`) ve ikonunu (yoksa avatarını) otomatik devralır; böylece hem Members ana sayfası hem de Inline Members **Gallery (16:9)** kartlarında üye sayfalarının kapakları tam HD olarak görünür.

### 2026-12-14 — Sekme Pinleme (Pinned Tabs — Sadece İkon & Solda Gruplama)
- **`TabBar.tsx`, `SideBar.tsx`, `App.tsx`:**
  - `EditorTab` modeline `pinned?: boolean` eklendi (oturum kaydı `localStorage` üzerinden kalıcı olarak korunur).
  - Herhangi bir sekme üzerine **sağ tık** yapıldığında açılan menü eklendi: **Sekmeyi Sabitle / Sabitlemeyi Kaldır** (`Pin Tab` / `Unpin Tab`), **Kapat**, **Diğer Sekmeleri Kapat** (pinlileri korur) ve **Sağdaki Sekmeleri Kapat** (pinlileri korur).
  - Pinlenen sekmeler **sadece ikon** (`38px` kompakt kare, başlık ve `X` gizli, hover'da başlık tooltip'i) haline dönüşür ve sekme çubuğunun **en solunda** belirgin bir ayırıcı çizgiyle gruplanarak birikir.
  - Sürükle-bırak sıralama ve yeni sekme açılışı pinli sekmelerin daima solda kalmasını garanti eder; `OPEN EDITORS` listesinde de pinli sekmeler `Pin` ikonuyla işaretlenir.

### 2026-12-14 — The Met Top 100 Kapak Görselleri Tam HD Çözünürlüğe Yükseltildi
- **`metMuseumCovers.ts`, `NoteEditor.tsx`, `BaseView.tsx`, `CoverPickerPopover.tsx`:**
  - 68 The Met Museum eserinin `imageUrl` bağlantısı düşük çözünürlüklü `/web-large/` (~120 KB) yerine tam HD orijinal müze taraması olan `/original/` (~1.5–4 MB, 68/68 canlı 200 OK doğrulandı) sürümüne, 32 Wikimedia Commons eseri ise `?width=2560` HD sürümüne yükseltildi; seçici ızgarasının hızlı açılması için `thumbUrl` hafif önizleme olarak korundu.
  - `resolveHdCoverUrl` ve `getFallbackCoverUrl` yardımcıları sayesinde daha önce kaydedilmiş not ve Base kapakları da otomatik olarak HD sürümüyle render edilir (ağ/fallback korumalı).

### 2026-12-14 — Pinned Pages → `FAVORITES` (Favoriler) Olarak Yeniden Adlandırıldı
- `Pin` kavramı başka bir özellik için ayrıldığından tüm arayüz, ikonlar ve veri modeli **`Favorites` (`favoriteNoteIds`, `Star` ikonu)** olarak güncellendi (`shared/types.ts`, `electron/main.ts`, `vaultClient.ts`, `WorkspaceContext.tsx`, `App.tsx`, `SideBar.tsx`, `NoteEditor.tsx`, `SettingsView.tsx`, `CommandPalette.tsx`):
  - Explorer üst paneli **`FAVORITES` / `FAVORİLER`** (`Star` ikonu, katlanabilir, sürükle-bırak sıralamalı).
  - Sayfa `...` menüsü ve Explorer sağ tık menüsü: **Favorilere Ekle / Favorilerden Çıkar** (`Add to Favorites` / `Remove from Favorites`).
  - Ayarlar → Kayıtlı Vault'lar → Düzenle ve `Cmd+K` Komut Paleti'nde **Favorites / Favoriler** yönetimi ve hızlı erişim.
  - Eski `pinnedNoteIds` / `homeNoteId` kayıtları otomatik olarak `favoriteNoteIds`'e göç ettirilir.

### 2026-12-14 — Sol Panel (Page Browser) Sağ Tık Oluşturma Menüsü & Base Klasörlerinde Alt Klasör Desteği
- **Explorer Sağ Tık Menüsü & Alt Klasör Oluşturma (`SideBar.tsx`, `App.tsx`):**
  - Sol paneldeki dosya ağacının boş alanına veya Vault başlık satırına sağ tıklandığında kök dizinde **Yeni Sayfa**, **Yeni Klasör**, **Yeni Base (.base)**, **Yeni Canvas** ve **Finder/Explorer'da Göster** menüsü açılıyor.
  - Herhangi bir klasöre (Base için kurulmuş klasörler ve alt klasörler dahil) sağ tıklandığında **Yeni Klasör** seçeneği ve klasör satırı hover'ında hızlı **Alt Klasör Ekle (`FolderPlus`)** düğmesi eklendi; böylece Base klasörlerinin içine sınırsız alt klasör ve bunların içine doğrudan yeni sayfa/dosya açılabiliyor (`noteMatchesBase` alt klasörlerdeki notları da otomatik kapsar).
  - `.base` dosyalarına sağ tıklandığında doğrudan o Base'in kaynak klasörüne **Base'e Yeni Sayfa** ve **Base'e Yeni Klasör** ekleme aksiyonları sunuldu.
  - Yeni Klasör / Yeni Base modalında hangi üst klasörün içinde oluşturulduğu (`parentFolder/`) gösteriliyor.

### 2026-12-14 — Homepage Yerine Katlanabilir `PINNED PAGES` (Sabitlenenler) Paneli
- **Çoklu Sabitlenen Sayfa Desteği (`shared/types.ts`, `electron/main.ts`, `src/lib/vaultClient.ts`, `src/App.tsx`, `WorkspaceContext.tsx`):**
  - Tekil `homeNoteId` yapısı Vault bazlı sıralı `pinnedNoteIds: string[]` listesine dönüştürüldü (eski `homeNoteId` kayıtları otomatik olarak ilk sabitlenen sayfaya göç ettirilir).
  - Vault ilk açılışında (kayıtlı sekme yoksa) veya Vault değişiminde ilk sabitlenmiş sayfa otomatik açılır; sayfa yeniden adlandırma, taşıma, silme ve klasör yeniden adlandırma/silme işlemlerinde sabit liste otomatik güncellenir.
- **`OPEN EDITORS` Tarzı `PINNED PAGES` Paneli & Yönetim (`SideBar.tsx`, `NoteEditor.tsx`, `SettingsView.tsx`, `CommandPalette.tsx`):**
  - Explorer kenar çubuğunda `OPEN EDITORS` ile birebir aynı yapıda açılır/kapanır **`PINNED PAGES` / `SABİTLENENLER`** paneli eklendi: sayaç rozeti, aktif sekme vurgusu, tek tıkla sabitleme kaldırma (`X`) ve **sürükle-bırak ile yeniden sıralama**.
  - Sayfa `...` menüsünde, Explorer dosya ağacı sağ tık menüsünde (*Sayfayı Sabitle / Sabitlemeyi Kaldır*), Ayarlar → Kayıtlı Vault'lar → Düzenle alanında ve `Cmd+K` Komut Paleti'nde tam Pinned Pages desteği sağlandı.

### 2026-12-14 — Sayfa & Base Hero İkon ve Başlık (Header) Tasarımı Yenilendi
- **Çerçevesiz Büyük Hero İkon (`AppIcon.tsx`, `NoteEditor.tsx`, `BaseView.tsx`):**
  - Sayfa üst ikonu 46px küçük kutulu görünümden çıkarılıp Notion oranlarına uygun **`96px × 96px`** (Side Peek'te `72px × 72px`, kapaklı Base'lerde `88px × 88px`) **çerçevesiz/kutusuz** hero ikona yükseltildi.
  - Kapak görseli varken ikon tam `%50` oranında kapağın alt kenarına biner (`-mt-[48px]` / `-mt-[44px]`), kapak altındaki sert çizgi kaldırıldı.
  - `AppIcon` büyük hero boyutlarda (`size >= 48`) görsel ikonları `object-contain rounded-xl` ile kenarları kırpmadan (şeffaf dairesel/özel PNG logoları bozmadan) ve emojileri tam orantılı render eder.
  - Hover kontrolleri (`Change icon` / `Change cover` / `Add property`) ikonun sağından alınıp ikon ile başlık arasındaki temiz satıra taşındı; böylece ikon + başlık hiyerarşisi netleşti ve layout kayması kalmadı.

### 2026-12-14 — Link Tiplerine Göre Semantik İkon Sistemi ve Sayfa İçi Bölüm/TOC Yönlendirmesi
- **Link Sınıflandırıcı & İkon Bileşeni (`shared/linkKind.ts`, `src/components/common/LinkTypeIcon.tsx`):**
  - `classifyHrefKind` ile tüm bağlantılar otomatik sınıflandırılır:
    - **Tarayıcı / Web linkleri** (`https://`, `http://`, `www.`, domain) → **Dünya (`Globe`) ikonu**
    - **Sayfa linkleri** (`[[Sayfa]]`, `.md`, `note:`) → **Sayfa (`FileText`) ikonu** (veya sayfanın kendi özel ikonu)
    - **Sayfa içi başlık / Table of Contents / bölüm yönlendirmeleri** (`#başlık`, `[[#Başlık]]`, `[[Sayfa#Başlık]]`, `Sayfa.md#bölüm`) → **İçindekiler (`ListTree`) ikonu**
    - **Base linkleri** (`.base`, `base:`, `[[Base]]`) → **Database ikonu**
    - **E-posta** (`mailto:`) → **Mail ikonu**, **Yerel dosya/ek** (`_assets/`, `file://`, `.pdf` vb.) → **Paperclip ikonu**
- **Editör & Canvas & Property Entegrasyonu (`KalemLink.ts`, `terracotta.css`, `WikilinkNode.tsx`, `WikilinkPopup.tsx`, `InlineLinkedText.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `BasePropertyCell.tsx`, `App.tsx`, `markdown.ts`, `frontmatter.ts`, `AutoPairsExtension.ts`):**
  - `KalemLink` TipTap eklentisi ve `markdownToHtml` her `<a>` etiketine `data-link-type` ekler; tema uyumlu vektör SVG `::before` ikonları ProseMirror imleç/seçim deneyimini hiç bozmadan gösterilir.
  - `#başlık` ve `[[#Başlık]]` / `[[Sayfa#Başlık]]` linklerine tıklandığında ilgili başlığa yumuşak kaydırma + vurgu animasyonu yapılır (`slugifyHeading` Türkçe karakter uyumludur); `[[#` yazıldığında mevcut sayfanın başlıkları otomatik tamamlamada `ListTree` ikonuyla listelenir.
  - Base URL hücreleri ve link ekleme baloncuğu canlı olarak hedef tipine göre ikon (`Globe` / `FileText` / `ListTree` vb.) gösterir.

### 2026-12-14 — Vault Bazlı Ana Sayfa (Homepage) Belirleme
- **Kalıcı Vault Profili Desteği (`shared/types.ts`, `electron/main.ts`, `src/lib/vaultClient.ts`):**
  - `VaultProfile` modeline `homeNoteId?: string` alanı ve `vault:update-profile` IPC kanalına `homeNoteId?: string | null` güncelleme/sıfırlama desteği eklendi (tarayıcı önizleme modunda `localStorage` üzerinden de kalıcı).
- **Her Yerden Ana Sayfa Seçimi & Hızlı Erişim (`NoteEditor.tsx`, `SideBar.tsx`, `SettingsView.tsx`, `CommandPalette.tsx`, `WorkspaceContext.tsx`, `App.tsx`):**
  - **Sayfa `...` menüsü:** "Ana Sayfa Yap / Ana Sayfayı Kaldır" (`Set as Homepage` / `Remove Homepage`) seçeneği eklendi.
  - **Sol kenar çubuğu (Explorer):** Not sağ tık menüsüne "Ana Sayfa Yap / Kaldır" eklendi; belirlenen ana sayfa Explorer'ın en üstünde sabit **Home / Ana** kısayol satırı olarak görünür ve dosya ağacında küçük bir `Home` rozetiyle işaretlenir.
  - **Ayarlar → Kayıtlı Vault'lar → Düzenle:** Aktif Vault için **Ana Sayfa (Homepage)** açılır listesi (`Otomatik` veya herhangi bir sayfa) ve Vault kartında aktif Homepage rozeti eklendi.
  - **Komut Paleti (`Cmd+K`):** Ana sayfa tanımlıysa `Ana Sayfayı Aç: <Başlık>` (`Open Homepage`) komutu doğrudan listelenir.
  - **Otomatik Açılış & Yaşam Döngüsü Senkronizasyonu:** Vault ilk açıldığında veya Vault değiştirildiğinde seçilen Ana Sayfa otomatik olarak açılır. Ana sayfa yeniden adlandırıldığında, taşındığında veya klasörü yeniden adlandırıldığında `homeNoteId` otomatik güncellenir; silindiğinde otomatik temizlenir.

### 2026-12-14 — Üye Sayfası ve `@Üye` Mention Tek Sayfada Birleştirildi (`@Ad` Görünümü)
- **Çift Yönlü Üye–Sayfa Eşleştirme (`shared/frontmatter.ts`, `electron/vaultService.ts`, `src/App.tsx`, `WorkspaceContext.tsx`):**
  - `resolveMemberNote` ve `findMemberForNote` eklendi; `onOpenMemberPage` çalışma alanı genelinde tek merkezden çalışıyor.
  - Artık `[[Uluckaymak]]`, `@Uluckaymak`, `Person`/`Created By` hücreleri ve `Members` tablosundaki **Open** düğmesinin tamamı **birebir aynı sayfaya** gider (mevcut sayfa varsa onu açıp `member.noteId` ile eşler, yoksa `Members/<Ad>.md` oluşturup bağlar; sayfa yeniden adlandırıldığında `member.noteId` otomatik güncellenir; `@üye` bahsetmeleri o sayfanın Backlinks listesine düşer).
- **`@Ad` Görünümü & Tekilleştirme (`WikilinkNode.tsx`, `InlineLinkedText.tsx`, `MentionPopup.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `BasePropertyCell.tsx`, `MembersView.tsx`):**
  - Bir üyeye bağlanan wikilink'ler sayfa ikonu yerine doğrudan **`@ÜyeAdı`** mention çipi olarak gösteriliyor.
  - `@` otomatik tamamlama listesinde üyenin sayfası ile üye kaydı iki kez çıkmıyor; tek bir `@Üye` seçeneği olarak sunuluyor.

### 2026-12-14 — Members Sayfasında "Open" ile Üye Sayfası (Page) Açma
- `src/components/team/MembersView.tsx`, `src/components/database/BaseView.tsx`, `BaseTableView.tsx`, `BaseListView.tsx` güncellendi:
  - Members tablosunda/listesinde/panosunda bir üye satırına veya **Open / Aç** düğmesine tıklandığında artık Edit Member modalı yerine üyenin gerçek Markdown sayfası (`Members/<Üye>.md`) Side Peek olarak açılıyor (`⌘/Ctrl+Tık` ile tam sekmede).
  - Üyenin henüz bağlı bir sayfası yoksa otomatik olarak `Members/` klasöründe profil sayfası oluşturulup `member.noteId` alanına bağlanıyor (böylece `@üye` mention'ları da otomatik Backlink olarak o sayfaya bağlanır).
  - Üye bilgileri (`handle`, `permission`, `status`, `email`, `color` vb.) doğrudan Members tablosu üzerinde satır içi düzenlendiği için gereksiz `Edit` satır düğmesi ve modal tetikleyicisi kaldırıldı; her üye satırı artık saf Base deneyimiyle çalışıyor.

### 2026-12-14 — Saved Vaults Personal / Team Ayrımı Edit Bölümüne Taşındı
- `src/components/vscode/SettingsView.tsx` güncellendi:
  - Kayıtlı Vault satırlarındaki gereksiz doğrudan `Personal | Team` geçiş düğmeleri kaldırılarak satırlar sadeleştirildi (yalnızca mevcut türü gösteren rozet kaldı).
  - Personal / Team geçişi tamamen her Vault'un **Düzenle (`Edit`)** bölümüne toplandı ve açıklayıcı iki kartlı (`Personal` yerel kasa / `Team` üyeler ve canlı senkron) seçiciye dönüştürüldü.

### 2026-12-14 — Sayfa Başlığından Yazarken İlk Gömülü Base / Galeri Bloğunun Silinmesi Düzeltildi
- `src/components/editor/blockOps.ts` ve `src/components/editor/NoteEditor.tsx` güncellendi:
  - Sayfanın ilk bloğu metin dışı bir atom blok (`inlineBase` Galeri/Tablo, görsel, medya, dosya vb.) olduğunda başlıktan `Enter` veya `↓` tuşuyla gövdeye geçerken `focus('start')` tüm belgeyi kapsayan bir `AllSelection` oluşturuyor ve yazılan ilk harf gömülü bloğu siliyordu.
  - `createFocusBodyStartTransaction` eklendi: ilk blok metin bloğu değilse üstüne (`pos: 0`) otomatik boş bir paragraf ekleyip imleci içine yerleştiriyor; ayrıca atom-only belgelerde `AllSelection` üstüne yazma koruması eklendi.

### 2026-12-14 — Galeri Görünümünde Kapak (Cover) Görseli Düzeltmesi
- `src/components/database/BaseView.tsx` ve `src/components/editor/extensions/InlineBaseNode.tsx` güncellendi:
  - Galeri (Gallery) kartlarında yalnızca CSS gradyan sınıfları (`cover-*`) uygulanıyor, URL (`https://...`), The Met koleksiyonu, `data:` veya yerel `_assets/...` kapak görselleri için `<img>` etiketi render edilmiyordu.
  - Her iki Galeri görünümünde de (tam sayfa Base ve gömülü Inline Base) görsel kapaklar artık `resolveAssetUrl` ve sayfanın `coverPosition` dikey konumlandırması ile 16:9 (`aspect-video`) oranında tam çerçeve (`object-cover`) olarak gösteriliyor; gradyan kapaklar da aynı 16:9 alanda `cover-*` sınıfıyla çalışmaya devam ediyor.

### 2026-12-14 — Base Kapak (Cover) Görseli Desteği
- **`.base` Şeması & YAML Kalıcılığı (`shared/types.ts`, `shared/baseEngine.ts`):**
  - `BaseConfig` arayüzüne `cover`, `coverPosition` ve `coverHeight` alanları eklendi; `serializeBaseFileContent` ve `normalizeBaseConfig` bu alanları `.base` YAML dosyalarına kayıpsız yazıp okuyor.
- **Tam Notion Tarzı Base Kapak Deneyimi (`src/components/database/BaseView.tsx`):**
  - Base başlığı üzerinde beliren **Kapak ekle / Kapağı değiştir** düğmesi ile `CoverPickerPopover` (The Met Top 100 koleksiyonu, gradyanlar, yerel görsel yükleme ve URL) açılıyor.
  - Kapak eklendiğinde üstte tam genişlikli kapak alanı, üzerine binen çerçeveli Base ikonu, **sürükleyerek dikey konumlandırma (Reposition)**, **yükseklik boyutlandırma (çift tıkla sıfırla)**, **rastgele The Met eseri** ve **kapağı kaldırma** kontrolleri sunuluyor.

### 2026-12-14 — Tüm Özelliklerde "Edit property" (Özelliği Düzenle) Desteği
- **Ortak `PropertyEditPopover` & `EditPropertyFooterButton` (`src/components/database/PropertyEditPopover.tsx`):**
  - Tüm özellik türlerini (ad, tür değiştirme, seçenek yönetimi, sayı biçimi/çubuk/halka, formül, ilişki hedef Base + çoklu ilişki, rollup ilişki/özellik/hesaplama, ID öneki, düğme etiketi, açıklama, çoğaltma ve silme) destekleyen ortak özellik düzenleme penceresi ve Notion tarzı alt **Özelliği düzenle (Edit property)** çubuğu oluşturuldu.
- **Her Hücrede ve Her Menüde "Edit property" (`BasePropertyCell.tsx`, `BasePropertiesMenu.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`, `PropertiesBar.tsx`):**
  - Açılır menüye sahip tüm hücrelerin (`Status`, `Select`, `Priority`, `Multi-select`, `Tags`, `Relation`, `Person`, `Date`) en altına sabit `Edit property` / `Özelliği düzenle` düğmesi eklendi.
  - Satır içi ve salt-okunur tüm diğer hücrelere (`Text`, `Number`, `Checkbox`, `URL`, `Email`, `Phone`, `Place`, `Formula`, `Rollup`, `ID`, `Button`, `Files`, `Created/Last Edited`) hover üzerinde `Özelliği düzenle` düğmesi ve her hücrede sağ tıkla doğrudan özellik düzenleyici açma eklendi.
  - Base üst araç çubuğundaki **Özellikler (`BasePropertiesMenu`)** listesinde de her özelliğin satırına tıklayarak veya `SlidersHorizontal` düğmesiyle doğrudan `PropertyEditPopover` açılabiliyor.

### 2026-12-14 — Seçenek (Option) Yeniden Adlandırma & Tüm Kayıtlara Yayılım
- **Motor Yardımcıları (`shared/baseEngine.ts`):**
  - `renameOptionInList` (tekrarlı adları birleştirerek güvenli yeniden adlandırma), `renameOptionInBaseConfig` (`.base` özellik seçeneklerini ve ilgili görünüm filtrelerini birlikte güncelleme) ve `computeOptionRenameNotePatches` (tekli `select`/`status`/`priority` ile çoklu `multi_select` alanlarındaki mevcut kayıt değerlerini otomatik güncelleme) eklendi.
- **Hücre Seçicisi & Özellik Düzenleme Menülerinde Option Adı Değiştirme (`BasePropertyCell.tsx`, `BaseColumnHeaderMenu.tsx`, `PropertiesBar.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`):**
  - `Select`, `Multi-select`, `Status` ve `Priority` hücre açılır menülerindeki `...` düzenleme çekmecesine satır içi **seçenek adı düzenleme** kutusu (renk paleti ve silme ile birlikte, `@`/`[[` destekli) eklendi.
  - Sütun başlığı **Özelliği düzenle** menüsü (`BaseColumnHeaderMenu`) ve sayfa içi özellik düzenleyici (`PropertiesBar`) içine tüm seçeneklerin adını tıklayarak değiştirme, rengini değiştirme, ekleme ve silme sağlayan `PropertyOptionsEditor` eklendi.
  - Bir seçenek yeniden adlandırıldığında değişiklik hem Base şemasına/filtrelerine hem de o seçeneği kullanan tüm notların frontmatter değerlerine otomatik yansır.

### 2026-12-14 — Her Yerde Sayfa ve Öğe Bağlama (`@` ve `[[]]` Başlık, Özellikler, Etiketler & Editör)
- **Paylaşılan Satır İçi Bağlantı Altyapısı (`shared/frontmatter.ts`, `electron/vaultService.ts`, `src/lib/vaultClient.ts`):**
  - `parseInlineLinkSegments`, `hasInlineLinks`, `stripInlineLinksToPlainText`, `extractFrontmatterWikilinks` ve `normalizeTagToken` yardımcıları eklendi.
  - Başlık (`title`), metin özellikleri ve etiket (`tags`) içindeki `[[Sayfa]]` bağlantıları artık `outgoingLinks`, **Backlinks** ve **Graph View** tarafından indeksleniyor; bağlı bir sayfa yeniden adlandırıldığında `propagateNoteRename` diğer sayfaların başlık, özellik ve etiketlerindeki `[[...]]` bağlantılarını da otomatik güncelliyor.
  - Başlıkta bağlantı içeren sayfaların disk dosya adları `sanitizeFileName` ile temiz metne (`Voidle Plan.md`) çevrilirken `frontmatter.title` ham bağlantı sözdizimini koruyor; bağlantılı etiketlerin büyük/küçük harf yapısı bozulmuyor.
- **Tıklanabilir Bağlantı Çipleri & Evrensel Otomatik Tamamlama (`src/components/common/InlineLinkedText.tsx`, `src/components/common/InlineLinkAutocomplete.tsx`):**
  - Herhangi bir `<input>` veya `<textarea>` alanına bağlanabilen `useInlineLinkAutocomplete`, `InlineLinkInput` ve `InlineLinkTextarea` bileşenleri eklendi; `[[` (Sayfa ve Base) ile `@` (Sayfa, Base, Üye ve Tarih) yazıldığında klavye ve fare destekli açılır seçici sunuluyor.
  - `InlineLinkedText`, metin içindeki tüm `[[...]]` ve `@[...](member|date|base:...)` ifadelerini tıklanabilir Notion tarzı bağlantı çiplerine dönüştürüyor.
- **Editör, Başlık, Özellikler, Etiketler & Görünümler (`MentionPopup.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `BasePropertyCell.tsx`, `PropertiesBar.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`, `BaseView.tsx`, `SideBar.tsx`, `TabBar.tsx`, `CommandPalette.tsx`, `SidePeekPanel.tsx`):**
  - `@` mention menüsü artık tüm Vault sayfalarını (`kind: 'page'`) da arayarak doğrudan sayfa bağlantısı ekliyor (hem ana editörde hem Canvas kartlarında).
  - Sayfa başlığı, Base metin (`text`) hücreleri, `select`/`multi_select`/`tags` açılır kutuları, sayfa içi `Etiketler` girişi ve hızlı alt öğe oluşturma kutuları `@` ve `[[` otomatik tamamlama + tıklanabilir bağlantı gösterimi kazandı.
  - Tablo, Liste, Pano, Galeri, Kenar Çubuğu, Sekme Çubuğu, Hızlı Arama (`Cmd+K`) ve Yan Önizleme yüzeyleri bağlı başlık ve etiketleri ham `[[...]]` sözdizimi yerine temiz ve etkileşimli biçimde gösteriyor.

### 2026-12-14 — Kapsamlı Base Subtask Deneyimi (Tablo, Liste, Pano & Sayfa İçi Alt Öğeler)
- **Motor Yardımcıları (`shared/baseEngine.ts`):**
  - `computeSubItemProgress` (`done/total` alt görev ilerleme hesabı), `canReparentRecord` (döngü korumalı sürükle-bırak ebeveyn değiştirme kontrolü) ve `pickDefaultStatusValue` (yeni görev/alt görevlerin `Done` yerine her zaman `not_started` durumunda açılması) eklendi.
- **Tablo Görünümünde Gelişmiş Subtask Akışı (`src/components/database/BaseTableView.tsx`):**
  - **Satır İçi Hızlı Alt Öğe Ekleme:** `+ Yeni alt öğe` / `+ Alt` tıklandığında satır içi başlık kutusu açılır; `Enter` ile ardışık hızlı alt öğe eklenir (boş bırakılırsa `New Page`).
  - **Sürükle-Bırak ile Alt Öğe Yapma & Kök Düzeye Çıkarma:** Satırlar tutamaçtan (`GripVertical`) başka bir satırın üzerine sürüklenerek alt öğe yapılabilir; alt öğeler üstte beliren bırakma şeridine sürüklenerek veya hover `Üst düzeye çıkar` (`CornerLeftUp`) düğmesiyle tek tıkla kök düzeye taşınabilir.
  - **İlerleme Rozeti & Aramada Otomatik Genişletme:** Üst satırlarda canlı `tamamlanan/toplam` rozeti (`done === total` olunca yeşil) gösterilir ve arama yapılırken eşleşen alt öğelerin üst satırları otomatik açılır.
- **Liste, Pano (Kanban) & Sayfa İçi Subtask Yönetimi (`BaseListView.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`, `PropertiesBar.tsx`):**
  - **Liste Görünümü:** Çok seviyeli açılır alt öğeler, ilerleme rozeti ve satır içi `+ Yeni alt öğe` eklendi.
  - **Pano (Kanban) Kartları:** Alt görev kartlarında `↳ Üst Görev` bağlantısı; üst görev kartlarında açılır-kapanır `2/4 alt öğe` mini listesi ve kart içi `+ Yeni alt öğe` eklendi.
  - **Üst Görev Sayfası (`PropertiesBar`):** Alt öğe destekli Base kayıtlarının sayfasında katlanabilir **Alt Öğeler (Sub-items)** paneli, satır içi canlı durum/onay kutusu düzenleme ve doğrudan sayfa içinden `+ Yeni alt öğe` ekleme özelliği eklendi.

### 2026-12-14 — Hazır Yeni Not Şablonlarını Silme Desteği
- `src/components/vscode/TemplateSettingsSection.tsx` güncellendi:
  - Önceden yalnızca özel (custom) şablonlarda görünen **Şablonu Sil** (`Trash2`) düğmesi artık `Blank Note` dışındaki tüm hazır (built-in) şablonlar (`Weekly Meeting Note`, `Quick Note`, `Reminder`, `Daily Note`, `Hourly Focus Log`) için de hem üst araç çubuğunda hem sol şablon listesi satırlarında (hover ile) görünür ve silme işlemini kalıcı olarak uygular; istenirse üstteki **Varsayılanlara Sıfırla** ile tüm hazır şablonlar geri getirilebilir.

### 2026-12-14 — Sayfa Üç Nokta Menüsüne "Hide properties" Onay Kutusu Eklendi
- `src/components/editor/NoteEditor.tsx` güncellendi:
  - Sayfa sağ üstündeki `···` menüsüne `Hide properties` / `Özellikleri gizle` onay kutusu eklendi (`localStorage` — `terracota_hide_properties` üzerinde kalıcı saklanır).
  - İşaretli olduğunda sayfa başlığı altındaki `PropertiesBar` gizlenir; başlık üzerindeki `+ Özellik` düğmesine tıklandığında otomatik tekrar görünür hale gelir.

### 2026-12-14 — Birleşik `/media`, Gömülü PDF, `/file`, `/bookmark` ve Zengin `/embed` Blokları
- **URL Çözümleyici (`src/lib/embeds.ts`):**
  - Görsel, Video, Ses ve PDF dosya/URL sınıflandırması (`classifyMediaKind`, `isPdfSource`) ile sıfır yapılandırmalı 20+ servis dönüştürücüsü eklendi: **YouTube** (watch, youtu.be, Shorts, zaman damgası, playlist), **Vimeo**, **Loom**, **Spotify**, **SoundCloud**, **Apple Music**, **Figma & FigJam**, **Miro**, **Excalidraw**, **Canva**, **CodePen**, **CodeSandbox**, **StackBlitz**, **Google Maps**, **Google Docs / Sheets / Slides / Forms**, **Tally**, **Typeform**, **Airtable**, **Twitch**, **Streamable**, **GIPHY** ve genel web iframe.
- **Yeni TipTap Blok Düğümleri & Slash Menüsü (`SlashMenu.tsx`, `MediaBlockNode.tsx`, `FileAttachmentNode.tsx`, `BookmarkNode.tsx`, `EmbedBlockNode.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`):**
  - **`/media`:** Görsel, video ve ses için birleşik blok (yerel dosya seçici veya URL yapıştırma; görseller kırpma destekli `ImageBlockNode`'a, video/ses yerel HTML5 oynatıcıya, YouTube/Spotify gibi linkler otomatik `EmbedBlockNode`'a dönüşür).
  - **`/file` & `/pdf` (Gömülü PDF Okuyucu):** Eklenen veya sürükle-bırak/yapıştırılan `.pdf` dosyaları varsayılan olarak sayfa içinde yüksekliği ayarlanabilir gömülü PDF görüntüleyici olarak açılır; tek tıkla kompakt dosya kartına daraltılabilir veya sistem uygulamasında açılabilir.
  - **`/bookmark` (Web Yer İmi):** Electron main process üzerinden SSRF korumalı `link:fetch-preview` IPC kanalıyla OpenGraph başlık, açıklama, favicon ve kapak görseli çekilerek zengin yer imi kartı oluşturulur.
  - **`/embed` & Zahmetsiz Link Yapıştırma:** Editöre herhangi bir `https://...` linki yapıştırıldığında açılan kayan eylem çubuğuyla tek tıkla **Bağlantı · Yer İmi · Göm** seçimi yapılabilir; gömülü bloklarda yükseklik sürükleme tutamacı, yer imine dönüştürme ve alt metin desteği eklendi.
- **Electron Altyapısı & Markdown Serileştirme (`electron/main.ts`, `index.html`, `src/lib/markdown.ts`):**
  - `kalem-asset` protokolüne `stream: true` ve `Range` başlık iletimi (video/ses ileri-geri sarma için), `webPreferences.plugins: true` (yerleşik PDF okuyucu), üretim CSP kuralının yalnızca ana pencereye uygulanması ve `media-src`/`frame-src`/`object-src` izinleri eklendi.
  - `[video: ...]`, `[audio: ...]`, `[embed: ...]`, `[bookmark: ...]`, ` ```kalem-bookmark ` ve `[file: ...]` (`card` / `h=...`) sözdizimleri tam Markdown gidiş-dönüş (round-trip) desteğiyle bağlandı.
- **Doğrulama:** `tests/embeds.test.ts` (9 yeni test, toplam 136/136 test), `npm run typecheck` ve `npm run build` doğrulandı.

### 2026-12-14 — Yeni Base'lerin Yalnızca Tablo Görünümüyle Açılması
- `shared/baseEngine.ts` (`normalizeBaseConfig`) güncellendi:
  - Yeni oluşturulan Base'ler artık varsayılan olarak 5 görünüm yerine yalnızca tek bir **Tablo (Table)** görünümüyle açılır; Pano, Galeri, Liste ve Takvim görünümleri görünüm çubuğundaki `+` düğmesinden istenildiği zaman eklenebilir.

### 2026-12-14 — Başlangıç Sayfasından Marka Başlığı ve Local-First Teamspaces Kartının Kaldırılması
- `src/components/vscode/StartPageView.tsx` ve `src/App.tsx` güncellendi:
  - Başlangıç sayfasındaki üst marka/çalışma alanı başlık satırı (`Kalemlique · Local-First Collaborative Workspace`) ve orta bölümdeki `Local-First Teamspaces` kartı kaldırılarak sayfa doğrudan arama çubuğu ve hızlı oluşturma kartlarıyla başlayacak şekilde sadeleştirildi.

### 2026-12-14 — "About Kalemlique" Ayarlar Sayfasının Kaldırılması
- `src/components/vscode/AboutSettingsSection.tsx` silindi; `src/components/vscode/SettingsView.tsx` içinden `'about'` (`About Kalemlique` / `Kalemlique Hakkında`) ayarlar kategorisi ve görünümü kaldırıldı.
- `src/components/vscode/StartPageView.tsx` içindeki üst marka başlığının kaldırılan `about` ayar sayfasına yönlendiren tıklama aksiyonu temizlendi.

### 2026-12-14 — Klasör Yeniden Adlandırma (Folder Rename) Desteği
- `electron/vaultService.ts` (`renameFolder`), `electron/main.ts` (`folder:rename`), `electron/preload.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`, `src/App.tsx` ve `src/components/vscode/SideBar.tsx` güncellendi:
  - Sol Gezgin'deki klasörlere sağ tıklayınca **Yeniden Adlandır (Rename)** seçeneği eklendi; satır içi düzenleme (inline input) ile `Enter`/`Blur` onay ve `Esc` iptal desteklenir.
  - Yeniden adlandırma sırasında büyük/küçük harf değişiklikleri (macOS APFS/Windows NTFS iki adımlı yeniden adlandırma) güvenle yapılır; açık sekmeler, split sekmeler, Side Peek ve önbellek yolları kesintisiz güncellenir.
  - Vault genelindeki `.base` dosyalarının yeniden adlandırılan klasöre işaret eden `sourceFolder` ve `relationTarget` alanları otomatik olarak güncellenir.

### 2026-12-14 — Yeni Base'lerin Özellike/Sütunsuz (Boş) Olarak Oluşturulması
- `shared/baseEngine.ts`, `shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `src/lib/vaultClient.ts` ve `src/components/database/BaseView.tsx` güncellendi:
  - Yeni oluşturulan `.base` dosyaları artık varsayılan 6 özelliği (`Durum`, `Öncelik`, `Sorumlu`, `Son Tarih`, `Tamamlandı`, `Etiketler`) eklemeden **tamamen boş (`properties: []`)** olarak oluşturulur; ileride eklenecek Base şablonları için isteğe bağlı `options.properties` parametresi desteklenir.
  - `normalizeBaseConfig` boş `properties: []` dizisini koruyacak ve olmayan `dueDate`/`status` alanlarına sahte sıralama/gruplama atamayacak şekilde düzeltildi.
  - Özelliği olmayan boş bir Base'de **Pano (Board)** görünümüne geçildiğinde bilgilendirici boş durum ve tek tıkla "Durum özelliği ekle" yönlendirmesi eklendi.

### 2026-12-14 — Notion Standardında Çift Yönlü Relations, Gerçek Rollups & Çoklu Kişi Desteği
- **İki Yönlü (Two-Way) İlişki Senkronizasyonu (`shared/types.ts`, `shared/baseEngine.ts`, `src/App.tsx`, `BaseColumnHeaderMenu.tsx`, `BaseSubItemsMenu.tsx`):**
  - `BasePropertyDef.pairedRelationKey` eklendi; sütun menüsündeki **Çift yönlü (Hedef Base)** anahtarıyla hedef Base'de (veya aynı Base içinde self-relation olarak) karşılıklı ilişki sütunu otomatik oluşturulur.
  - Kayıt oluşturma (`+ Alt öğe` dahil), hücre düzenleme, sayfa özellik çubuğundan kaydetme ve not silme işlemlerinde `computeTwoWayRelationSyncPatches` her iki tarafın `.md` frontmatter'ını otomatik eşzamanlı tutar (`parent_task ↔ sub_task` otomatik eşleştirilir).
  - Relation hücrelerine çip üzeri hızlı kaldırma (`×`) ve arama kutusundan hedef Base'de doğrudan **`"<Ad>" oluştur ve bağla`** aksiyonu eklendi; Türkçe karakter/NFC eşleşmesi ve hedef klasör önceliği eklendi.
- **Gerçek Notion Rollup Motoru (`shared/baseEngine.ts`, `BaseColumnHeaderMenu.tsx`, `BasePropertyCell.tsx`):**
  - Eski yer tutucu `rollup` görünümü yerine gerçek `evaluateRollup` motoru (`rollupRelationKey` → `rollupTargetProperty` → `rollupCalculation`: `show_original`, `show_unique`, `count_all`, `count_checked`, `percent_checked`, `sum`, `avg`, `min`, `max`, `earliest_date`, `latest_date`, `date_range`) ve 3 adımlı sütun ayar menüsü eklendi.
  - Yüzde hesaplamaları mini ilerleme çubuğuyla, durum/seçim özetleri hedef renkli haplarla (pills) gösterilir.
- **Çoklu Kişi (`person`) & Çoklu Değer Gruplama (`BasePropertyCell.tsx`, `BaseTableView.tsx`):**
  - `person` sütunları birden fazla atanan üyeyi (`Tufan İskender, UlucKaymak`) ayrı renkli avatar çipleriyle yan yana gösterir, açılır menüden çoklu seçim ve çip üzeri kaldırma destekler.
  - Tablo gruplama (`Grupla`) `multi_select`, `person`, `relation` ve `tags` alanlarındaki çoklu değerleri her ilgili gruba yerleştirir.

### 2026-12-14 — Sağ Üst "Edited X ago" Göstergesinin Sade Metin Olarak Gösterilmesi
- `src/components/editor/NoteEditor.tsx` güncellendi:
  - Sayfa üst sağındaki `Edited X ago` göstergesinin hap (pill) arka planı, kenarlığı, gölgesi ve iç dolgusu kaldırılarak `···` menü düğmesinin solunda yalın metin olarak hizalandı.

### 2026-12-14 — Tüm Yeni Sayfalar İçin Varsayılan `New Page` Başlığı
- `src/App.tsx`, `src/lib/noteTemplates.ts`, `src/components/database/BaseView.tsx`, `src/components/editor/extensions/InlineBaseNode.tsx`, `src/components/editor/NoteEditor.tsx`, `electron/vaultService.ts` ve `src/lib/vaultClient.ts` güncellendi:
  - `⌘N`, Yeni Sayfa, klasör içi yeni not, Base/Inline Base yeni kayıt & alt öğe oluşturma, boş şablon (eski `localStorage` önbelleğindeki `Untitled`/`Adsız` geçişi dahil) ve boş başlık yedeklerinin tamamı artık **`New Page`** adıyla oluşturulur ve açılır.

### 2026-12-14 — Bases Tablo Görünümünde Çok Seviyeli Hiyerarşik Alt Öğeler (Sub-items)
- **Çift Yönlü & Çok Seviyeli Hiyerarşi Motoru (`shared/baseEngine.ts`):**
  - `resolveSubItemConfig`, `buildBaseHierarchy`, `isSelfRelationProperty` ve `collectSubtreeRecords` eklendi.
  - Hem `parent_task` (çocuk → üst) hem `sub_task` (üst → çocuklar) öz-ilişki (self-relation) özelliklerini ve dizi (`string[]`) ilişkilerini otomatik eşleştirerek sınırsız derinlikte döngü korumalı (cycle-safe) ağaç yapısı oluşturur.
  - Filtreli görünümlerde (örn. `Status != Done`) görünen üst görev ile görünen alt görevler arasındaki filtrelenmiş ara düğümleri (`dimmedIds`) soluk bağlam satırı olarak korur (Notion davranışı).
- **Notion Tarzı Hiyerarşik Tablo Görünümü (`src/components/database/BaseTableView.tsx`):**
  - Özyinelemeli satır çizimi (`depth * 22px` girinti, dikey hiyerarşi kılavuz çizgileri, `▶`/`▼` açma-kapama düğmeleri, alt öğe sayacı ve soluk köprü satırı desteği).
  - Her genişletilen üst öğenin altında o seviyeye hizalanmış satır içi **`+ Yeni alt öğe`** (`+ New sub-item`) satırı ve her derinlikte çalışan hover `+ Alt` düğmesi eklendi; yeni alt öğe ebeveyn ilişkisini, aktif grup değerini ve kapsamını otomatik devralır.
  - İsim sütunu başlığına tek tıkla **Tüm alt öğeleri genişlet / daralt** düğmesi ve gruplu tablolar için alt ağaç toplamlı footer hesaplaması eklendi.
- **Alt Öğeler Araç Çubuğu Menüsü (`src/components/database/BaseSubItemsMenu.tsx`, `BaseView.tsx`, `InlineBaseNode.tsx`, `BaseColumnHeaderMenu.tsx`):**
  - Hem tam `BaseView` hem gömülü `InlineBaseNode` tablo araç çubuğuna **Alt öğeler (Sub-items)** açılır menüsü eklendi: hiyerarşiyi aç/kapat, ilişki sütunu seç veya öz-ilişki yoksa tek tıkla `Üst öğe` ↔ `Alt öğeler` özellik çiftini oluştur.
- **Doğrulama (`tests/core.test.ts`):** 3 seviyeli ağaç, çift yönlü ilişki eşleştirme, soluk köprü düğümü ve döngü koruması birim testleri eklendi; `npm run typecheck` ve 10 test dosyası (124/124 test) geçti.

### 2026-12-14 — Tam Notion Klavye Kısayolu Hizalaması & Sayfa İçi Bul (`⌘F`)
- **Çalışma Alanı & Gezinme Kısayolları (`src/App.tsx`, `src/lib/interfacePrefs.ts`, `electron/appMenu.ts`, `src/components/vscode/WindowMenuBar.tsx`, `src/lib/i18n.tsx`, `src/components/vscode/SettingsView.tsx`, `electron/starterVault.ts`):**
  - **Sol Kenar Çubuğu (`⌘\` / `Ctrl+\`)** Notion ile birebir hizalandı; `⌘B` artık yalnızca **Kalın (Bold)** için çalışır, **Split View** çakışmasız `⌘⌥\` (`Ctrl+Alt+\`) kısayoluna taşındı.
  - **Koyu / Açık Tema (`⌘⇧L`)**, **Yeni Sayfa (`⌘N` varsayılan `'note'`)**, **Yeni Sekme (`⌘T`)**, **Son Kapatılan Sekmeyi Yeniden Aç (`⌘⇧T`)**, **Sekme Geçişi (`⌃Tab` / `⌃⇧Tab`, `⌘⇧]` / `⌘⇧[`, `⌘1–⌘9`)**, **Sayfa Geçmişi Geri/İleri (`⌘[` / `⌘]` ve Win/Linux `Alt+←/→`)**, **Üst Düzeye Çık (`⌘⇧U`)** ve **Sayfa Bağlantısını Kopyala (`⌘L` + bildirim)** eklendi.
  - Hem `⌘K` hem `⌘P` Hızlı Arama paletini açıp kapatır (editörde metin seçiliyken `⌘K` bağlantı ekleme penceresini açmayı sürdürür).
- **Editör, Blok & Canvas Kısayolları (`src/components/editor/extensions/NotionShortcuts.ts`, `ToggleNode.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `src/styles/terracotta.css`):**
  - **Sayfa İçi Bul (`⌘F` / `Ctrl+F`):** Hem Zengin hem Kaynak Markdown görünümünde çalışan, CSS Custom Highlight API ile eşleşmeleri vurgulayan ve `Enter` / `⇧Enter` / `Esc` ile yönetilen yüzer arama çubuğu eklendi.
  - **Çapraz Platform Dönüştür (`0–9`):** macOS `⌘⌥0–9` yanında Windows/Linux Notion standardı **`Ctrl+Shift+0–9`** desteği eklendi; seçili blok(lar) üzerinde de çalışır.
  - **Toggle Kısayolları:** Tüm Toggle bloklarını tek tuşla aç/kapat (**`⌘⌥T` / `Ctrl+Alt+T`**), aktif Toggle'ı aç/kapat (**`⌘↵`**) ve Toggle başlığında `Enter`/`↓` ile içeriğe geçiş eklendi.
  - **Blok Seçimi Klavye Akışı & Hızlı Yazım:** `Esc` ile blok seçiliyken `↑`/`↓` (gezin), `⇧↑`/`⇧↓` (çoklu seçim), `Enter` (düzenlemeye dön), `⌘/` (blok menüsü), `⌘⇧H` (son renk) ve `0–9` dönüştürme eklendi; ayrıca ilk blok başında `↑` ile sayfa başlığına geçiş, tek tilde `~üstü çizili~` ve `" ` ile alıntı bloğu eklendi.
  - `CanvasRichTextEditor` içine `UnderlineMark` ve `NotionShortcutsExtension` (`⌘U`, `⌘⇧S`, `⌘E`, `⌘K`, `⌘⌥0–9`) entegre edildi.

### 2026-12-14 — Editör ve Canvas Linklerinin Tarayıcıda Açılması
- **Harici Bağlantı Açma (`src/lib/vaultClient.ts`, `src/components/editor/NoteEditor.tsx`, `src/components/canvas/CanvasRichTextEditor.tsx`, `src/styles/terracotta.css`):**
  - `openExternalHref` yardımcısı eklendi (`http://`, `https://`, `mailto:`, şemasız alan adları ve yerel `_assets/...` dosyalarını güvenli şekilde normalize edip Electron `shell.openExternal` veya sistem tarayıcısında açar).
  - Not editörü ve Canvas kartlarındaki `a[href]` bağlantıları tek tıkla varsayılan tarayıcıda açılacak şekilde bağlandı; TipTap `Link` eklentisinde `autolink: true` etkinleştirildi ve metin düzenleme için `Alt+Tık` / sürükleyerek metin seçimi korundu.

### 2026-12-14 — Tüm Uygulamada Bütünleşik VS Code Tasarım Dili
- **Keskin VS Code Geometri & Yüzey Birliği (`NoteEditor`, `ImageBlockNode`, `CanvasView`, `GraphView`, `BaseView`, `InspectorPanel`, `BottomPanel`, `SideBar`, `StartPageView`, `InkToolbar`, `CommandPalette`, `Settings` & tüm popover menüler):**
  - Uygulama genelindeki yuvarlatılmış SaaS tarzı `rounded-2xl` / `rounded-xl` / `rounded-full` buton, rozet, etiket, yüzer araç çubuğu ve popover bileşenleri VS Code kabuğuyla birebir uyumlu `rounded-[4px]` / `rounded-md` geometrisine çekildi.
  - Kapak aksiyonları, görsel blok araç çubuğu, Canvas/Graph/Ink yüzer çubukları, sayfa ikon rozeti ve tüm açılır menüler sabit koyu cam (`bg-black/60 backdrop-blur`) yerine uygulamanın kendi yüzey/kenarlık/metin token'larını (`--vsc-elevated`, `--vsc-border-strong`, `--vsc-hover`) kullanacak şekilde tekilleştirildi.

### 2026-12-14 — Notion Tarzı Dikdörtgen (Marquee) Çoklu Blok Seçimi İyileştirmesi
- **Gerçek 2B Kesişim & Blok Üstü Saydam Seçim Katmanı (`src/components/editor/NoteEditor.tsx`, `src/styles/terracotta.css`):**
  - Dikdörtgen seçim artık kenar boşluklarındaki uzak blokları yanlışlıkla seçmez; yalnızca dikdörtgenin gerçekten temas ettiği bloklarla 2B kesişim hesaplar.
  - Seçilen her bloğun üzerine (metin, boş satır, görsel, kod bloğu, callout, tablo ve inline base dahil) Notion tarzı yarı saydam vurgu kaplaması (`z-20` overlay katmanı) anlık olarak çizilir; `::before` placeholder veya `H1–H3` `::after` rozetleriyle çakışmaz.
  - Sürükleme dikdörtgeni içinde seçilen blok sayısı canlı küçük rozetle gösterilir.

### 2026-12-14 — Sayfa Hero Yenileme (Net Kapak Kenarı, Çerçeveli İkon Rozeti & Sıfır Boşluk)
- **Sayfa Üst Alanı (`src/components/editor/NoteEditor.tsx`):**
  - Kapak görseli alt kenarda net bir `border-b` çizgisiyle sonlanacak şekilde (erime olmadan) dengeli varsayılan yüksekliğe (`clamp(220px, 28vh, 320px)`) çekildi; yalnızca üst kenarda ince okunabilirlik gölgesi ve tek parça buzlu cam kapak aksiyon çubuğu (`Rastgele / Konumlandır / Değiştir / Kaldır`) eklendi.
  - Sayfa ikonu kapağın alt sınırına oturan çerçeveli ve gölgeli `52×52` yuvarlatılmış rozet (`rounded-2xl`) içine alındı; özel görsel ikonlar rozeti kenardan kenara doldurur.
  - Hover aksiyonları (`İkon / Kapak / Özellik`) ikon satırının sağına hizalanarak ikon ile sayfa başlığı arasındaki ölü dikey boşluk tamamen kaldırıldı.
  - Sağ üst `Edited just now` ve `···` kontrolleri eş yükseklikte (`h-7`) buzlu cam haplara hizalandı.

### 2026-12-14 — Sistem Diline Tam Uyumlu Varsayılanlar & Mockup/Placeholder Temizliği
- **Mockup & Sahte Referans Temizliği (`electron/vaultService.ts`, `src/lib/vaultClient.ts`, `electron/starterVault.ts`, `src/components/vscode/SideBar.tsx`):**
  - Yeni `.base` oluşturulduğunda otomatik eklenen `İlk Kayıt.md` mockup notu ve sahte Türkçe açıklama metni kaldırıldı; yeni Base'ler temiz/boş başlar.
  - `getDefaultBaseProperties(locale)` ile var olmayan `Projeler` / `Görevler` ilişki sütunları ve sabit Türkçe özellik etiketleri kaldırıldı; sistem/aktif dile göre temiz özellikler (`Status`/`Durum`, `Priority`/`Öncelik`, `Assignee`/`Sorumlu`, `Due Date`/`Son Tarih`, `Done`/`Tamamlandı`, `Tags`/`Etiketler`) üretilir.
  - Sol gezgindeki eski demo klasör varsayılanları (`Görevler`, `Projeler`, `Üyeler`, `Günlükler`) temizlendi; yalnızca `Rehber` / `Guide` klasörü açık başlar.
- **İngilizce Sistemlerde Sıfır Sabit Türkçe Varsayılan (`shared/baseEngine.ts`, `shared/membersBase.ts`, `electron/main.ts`, `electron/vaultService.ts`, `electron/appMenu.ts`, `electron/authService.ts`, `src/lib/i18n.tsx`, `src/lib/noteTemplates.ts`, `src/lib/vaultClient.ts`):**
  - Varsayılan Base görünüm adları (`Table`/`Tablo`, `Board`/`Pano`, `Gallery`/`Galeri`, `List`/`Liste`, `Calendar`/`Takvim`), yerel dosya iletişim kutuları, ekip üye klasörü (`Members`/`Üyeler`), `scanVault` ve tüm dil geri dönüşleri sistem dilini (`auto`) takip edecek ve İngilizce sistemlerde hiçbir sabit Türkçe metin bırakmayacak şekilde düzenlendi.

### 2026-12-14 — Yeni Vault Açılış Sayfası ve Kullanım Wiki'si
- **Başlangıç Vault Yapısı (`electron/starterVault.ts`):**
  - Yeni bir Vault oluşturulduğunda kökte çok kısa ve sade bir açılış sayfası (`Hoş Geldiniz.md` / `Welcome.md`) ile birlikte `Rehber/` (`Guide/`) klasörü altında 3 sayfalık bağlı kullanım wiki'si oluşturulur:
    - `Rehber/Nasıl Kullanılır.md` (`Guide/How to Use.md`) — İlk adımlar, wiki dizini ve temel klavye kısayolları.
    - `Rehber/Kalemlique Rehberi.md` (`Guide/Kalemlique Guide.md`) — Yerel öncelikli dosya yapısı, blok editör, çift yönlü bağlantılar, Bases, Canvas, Kalem Modu ve Teamspaces özeti.
    - `Rehber/Markdown Rehberi.md` (`Guide/Markdown Guide.md`) — Başlıklar, metin biçimlendirme, listeler, alıntı & Callout kutuları, katlanabilir Toggle bloğu, kod blokları ve Kalemlique uzantıları için canlı örnekli rehber.
- **Varsayılan Açılış & Gezgin Deneyimi (`src/App.tsx`, `src/components/vscode/SideBar.tsx`):**
  - `pickDefaultWelcomeNote` yardımcısıyla hem ilk açılışta hem de yeni Vault'a geçişte alt klasör notları yerine kök dizindeki açılış sayfasının otomatik açılması sağlandı; kenar çubuğunda `Rehber` / `Guide` klasörü varsayılan olarak açık başlar.
- **Doğrulama (`tests/core.test.ts`):**
  - Türkçe ve İngilizce başlangıç kasaları için dosya hiyerarşisi, `pickDefaultWelcomeNote` seçimi, tüm wikilink hedeflerinin kırık olmadan çözümlenmesi ve boş görev/etiket hijyeni testleri güncellendi.

### 2026-12-14 — Kurumsal Kimlik & Local-First Collaboration Konumlandırması
- **Marka Konumlandırması & Dokümantasyon (`README.md`, `package.json`, `electron/main.ts`, `electron/starterVault.ts`, `shared/membersBase.ts`, `workers/auth-api/src/email.ts`):**
  - Uygulama **Kalemlique — Local-First Collaborative Workspace** konumlandırmasıyla kurumsal/B2B ekip odaklı (veri egemenliği, sıfır satıcı kilidi, Yjs CRDT, e-postasız Ed25519 kimlik, RBAC, self-hostable Homeserver) bir dille yeniden yapılandırıldı.
  - Electron Hakkında paneli, ilk açılış notları (`Giriş.md` / `Introduction.md`) ve ekip davet / OTP doğrulama e-postaları kurumsal üslupla güncellendi.
- **Arayüz Temizliği & Kurumsal Dil Birliği (`src/lib/i18n.tsx`, `BaseColumnHeaderMenu.tsx`, `SideBar.tsx`, `CommandPalette.tsx`, `TitleBar.tsx`, `StatusBar.tsx`, `JoinTeamspaceModal.tsx`, `VaultKindConfirmModal.tsx`, `ProfileSettingsSection.tsx`, `TeamSettingsSection.tsx`, `SettingsView.tsx`):**
  - Kullanıcıya görünen rakip/üçüncü parti ürün ifadeleri (`Notion Pro`, `Obsidian`, `Miro`, `VS Code`) ve eski `Faz 3 Planlı` ibareleri temizlendi; Türkçe arayüzde kurumsal "siz" hitap birliği sağlandı.
- **Uygulama İçi Kimlik & İş Birliği Vitrini (`src/components/vscode/StartPageView.tsx`, `src/components/vscode/AboutSettingsSection.tsx`, `src/components/vscode/SettingsView.tsx`, `src/App.tsx`):**
  - Başlangıç Ekranı'na sade **Kalemlique** marka başlığı, aktif Vault/Teamspace durum rozeti ve **Local-First Teamspaces** iş birliği çubuğu (Teamspace'e Katıl / Üyeler / Vaultlar) eklendi.
  - Ayarlar altına mimari ve kurumsal güvenceleri (Veri Egemenliği, Yjs CRDT, Ed25519 & `safeStorage`, Self-Hostable Homeserver, uyumluluk ve açık kaynak lisansları) özetleyen **Kalemlique Hakkında (`About`)** bölümü eklendi.

### 2026-12-14 — Başlık Çubuğu Sadeleştirme (Explorer Üstü Marka Yazısı Kaldırıldı)
- **Üst Başlık Çubuğu (`src/components/vscode/TitleBar.tsx`):** Explorer üzerindeki `[ikon] Kalemlique` marka metni kaldırıldı (Windows satır içi menü çubuğu açıkken menü ikonu korunur).

### 2026-12-14 — Belirgin Tipografi ve Başlık Hiyerarşisi (Title → H1 → H2 → H3 → Body)
- **Editör & Canvas Tipografi Ölçeği (`src/styles/terracotta.css`, `src/components/editor/NoteEditor.tsx`, `src/components/editor/SlashMenu.tsx`):**
  - Göreli `em` ölçeğine geçilerek **Sayfa Başlığı (`40px`) → H1 (`2em` / ~31px, 700 bold + ince alt ayırıcı çizgi) → H2 (`1.48em` / ~23px, 650 semibold) → H3 (`1.14em` / ~18px, 600, daha sakin alt başlık tonu) → Gövde (`15.5px`, 400)** arasında tek bakışta ayrılan net bir hiyerarşi kuruldu.
  - Başlıkların üzerine gelindiğinde sağ kenarda sessiz bir **`H1` / `H2` / `H3`** seviye rozeti görünür; seçim araç çubuğuna **`H3`** butonu eklendi.
  - **Küçük Metin (`Small text`)** seçeneğinin `.ProseMirror` üzerinde uygulanmama hatası (`.notion-small-text`) ve **Serif** modunda H1'in H2/H3'ten daha ince (`500`) görünme hatası giderildi; Canvas kartlarına da uyumlu H1–H3 hiyerarşisi eklendi.

### 2026-12-14 — Başlangıç Ekranı Hızlı Oluşturma Kısayolları (`1`, `2`, `3`)
- **Başlangıç Ekranı (`src/components/vscode/StartPageView.tsx`, `src/App.tsx`, `src/components/vscode/SettingsView.tsx`):**
  - Başlangıç ekranındayken klavyeden `1` (Yeni Sayfa), `2` (Yeni Canvas) ve `3` (Yeni Base) tuşlarıyla doğrudan oluşturma kısayolları ve kart köşelerinde `1` / `2` / `3` tuş rozetleri eklendi.
  - Kısayollar yalnızca odaklanmış Başlangıç ekranında aktiftir; arama paleti, modal pencere, Side Peek veya metin giriş alanları açıkken devre dışı kalır.

### 2026-12-14 — Notion Tarzı Bağımsız Liste Blokları, Otomatik Parantez/Tırnak Kapatma & Tam Yazım Kısayolları
- **Bağımsız Düz Liste Blokları (`src/components/editor/extensions/NotionListBlocks.ts`, `src/lib/markdown.ts`, `src/styles/terracotta.css`):**
  - Madde işaretli (`bulletItem`), numaralı (`orderedItem`) ve yapılacaklar (`todoItem`) listelerinin her bir maddesi artık tek bir `<ul>`/`<ol>` sarmalayıcısı yerine bağımsız üst düzey ProseMirror bloğu olarak çalışır; her madde kendi `+`/`⋮⋮` tutamacına, sürükle-bırak sırasına, marquee çoklu seçimine, blok rengine ve *Dönüştür (Turn into)* desteğine sahiptir.
  - Numaralı liste blokları ProseMirror Node Decoration ile anlık olarak `1. 2. 3.` → `a. b. c.` → `i. ii. iii.` şeklinde otomatik numaralanır; sürükleyip bırakınca veya `Tab`/`Shift+Tab` ile girintileyince anında güncellenir.
  - Markdown içe/dışa aktarım (`markdownToNotionHtml`, `flattenListsToBlocksHtml`, `tiptapDocToMarkdown`) iç içe listeleri, `start` değerlerini, madde bazlı `<!-- block-style: ... -->` renklerini ve harici yapıştırmaları CommonMark uyumlu olarak kayıpsız dönüştürür (`CanvasRichTextEditor` uyumluluğu korunur).
- **Otomatik Parantez / Tırnak Kapatma ve Akıllı Sarma (`src/components/editor/extensions/AutoPairsExtension.ts`):**
  - `()`, `[]`, `{}`, `""`, `''` ve `` `` `` otomatik kapatma, kapanış karakterinin üzerinden atlama (overtype), boş çifti tek `Backspace` ile silme, seçili metni parantez/tırnak ile sarma (veya `` ` `` ile satır içi koda çevirme) ve kod bloğu içinde `{|}` + `Enter` akıllı girintileme eklendi.
  - Türkçe/İngilizce kesme işaretleri (`Notion'daki`, `don't`), `[[Wikilink]]` çift köşeli parantez tamamlama, `[] ` To-do ve ```` ``` ```` kod bloğu tetikleyicileriyle tam uyumludur.
- **Tam Notion Yazım Kısayolları & Editör Rahatlığı (`src/components/editor/extensions/NotionShortcuts.ts`, `blockOps.ts`, `NoteEditor.tsx`, `SlashMenu.tsx`, `SettingsView.tsx`, `electron/appMenu.ts`, `App.tsx`):**
  - `⌘B` (Electron menü çakışması giderilerek editör içinde Kalın, dışarıda Kenar Çubuğu), `⌘I`, `⌘U` (yeni `UnderlineMark` + `<u>` Markdown desteği), `⌘⇧S` (Üstü Çizili), `⌘E` (Satır İçi Kod), `⌘⇧H` (Son Kullanılan Renk / Vurgu), `⌘K` (Seçili metne Link Ekle / boşken Hızlı Aç), `⌘⌥0–9` (Metin, H1–H3, To-do, Madde, Numaralı, Toggle, Kod, Alıntı — macOS Option karakterlerinden bağımsız `event.code` uyumlu), `⌘⇧↑/↓` (Blok Taşı), `⌘D` (Blok Çoğalt), `⌘/` (Blok Menüsü), `⌘↵` (To-do işaretle / Callout-Toggle-Kod bloğundan çık), `Esc` (Aktif bloğu seç), akıllı çift `⌘A`, `>> ` Toggle kısayolu ve sayfa altına tıklayınca otomatik yeni paragraf eklendi.
  - **Doğrulama (`tests/notionEditor.test.ts`):** Düz liste blokları, otomatik numaralama, Markdown gidiş-dönüş, otomatik parantez/tırnak kapatma ve blok taşıma/çoğaltma için 12 yeni birim testi eklendi (`120/120` test, `tsc --noEmit` ve `npm run build` geçti).

### 2026-12-14 — Tam İngilizce / Türkçe (i18n) Arayüz Yerelleştirme Denetimi ve Düzeltmesi
- **Gezgin, Kabuk & Pencereler (`SideBar.tsx`, `CommandPalette.tsx`, `InspectorPanel.tsx`, `TemplateSettingsSection.tsx`, `IconPickerPopover.tsx`, `ImageCropModal.tsx`, `ErrorBoundary.tsx`, `App.tsx`):**
  - `AÇIK SEKMELER` → `OPEN EDITORS` dahil tüm gezgin başlıkları, ipuçları, arama/etiket boş durumları, sağ tık menüleri, ikon/kırpma pencereleri, hata sınırı ekranı ve aktivite günlükleri `useI18n()` / `locale === 'en'` ile tam uyumlu hale getirildi.
- **Editör, Açılır Menüler & TipTap Eklentileri (`NoteEditor.tsx`, `SlashMenu.tsx`, `PropertiesBar.tsx`, `CoverPickerPopover.tsx`, `MentionPopup.tsx`, `WikilinkPopup.tsx`, `TagPopup.tsx`, `SidePeekPanel.tsx`, `extensions/*`):**
  - Dil değişiminde anında güncellenen editör yer tutucuları, blok menüleri, seçim araç çubuğu, tüm 19 `/` Slash komutu (İngilizce arama anahtar kelimeleriyle), özellikler çubuğu, kapak seçici, Callout/Toggle/Code/Image/File/InlineBase/Tag/Mention eklentileri yerelleştirildi.
- **Veritabanı / Bases Görünümleri (`BaseView.tsx`, `BaseTableView.tsx`, `BaseListView.tsx`, `BaseViewsBar.tsx`, `BaseColumnHeaderMenu.tsx`, `BasePropertiesMenu.tsx`, `BasePropertyCell.tsx`, `BaseFilterSortBar.tsx`, `AddPropertyPopover.tsx`, `DatePickerCalendar.tsx`):**
  - Tüm özellik tipleri, filtre operatörleri, sıralama/gruplama/hesaplama etiketleri, görünüm adları ve takvim ay/gün adları (`Mon–Sun`, `January–December`, `Today`) yerelleştirildi.
- **Canvas & Graph View (`CanvasView.tsx`, `CanvasRichTextEditor.tsx`, `GraphView.tsx`):**
  - Tüm araç çubukları, hizalama/dizi çoğaltma/çerçeve menüleri, zengin metin baloncuğu, Graph filtre/fizik paneli ve istatistikler yerelleştirildi (`107/107` test, `tsc --noEmit` ve `npm run build` geçti).

### 2026-12-14 — Kurulumsuz Yerinde `app.asar.gz` Otomatik Güncelleyici & Doğrudan Ayarlar Butonu
- **Doğrudan Yerinde Dosya Güncelleme (`electron/updaterService.ts`, `electron/main.ts`, `.github/workflows/release.yml`, `package.json`):**
  - Yeni bir setup kurulum dosyası (`.exe` / `.dmg`) indirip çalıştırmak yerine doğrudan mevcut `resources/app.asar` dosyasını güvenli biçimde değiştiren **Obsidian tarzı yerinde `app.asar.gz` güncelleyici** eklendi.
  - `package.json` `build.files` yapılandırmasında Vite/esbuild tarafından zaten paketlenmiş renderer bağımlılıkları hariç tutulup yalnızca saf JS çalışma zamanı (`chokidar`, `readdirp`) bırakılarak `app.asar` **76 MB → 13 MB** (`~9.2 MB` gzip) boyutuna indirildi ve platformdan bağımsız hale getirildi.
  - `.github/workflows/release.yml` artık her sürümde evrensel `Kalemlique-<version>-app.asar.gz` dosyasını GitHub Release'e ekler; `updaterService` bu paketi indirip Chromium Pickle + JSON başlık bütünlüğünü (`verifyAsarBundleFile`) doğruladıktan sonra `.bak` geri alma korumasıyla `resources/app.asar` dosyasını atomik olarak değiştirir (macOS'ta `Info.plist` sürümü + `xattr -cr`, Windows'ta dosya kilidi yeniden deneme döngüsü ve gerekirse yalnızca dosya değişimi için UAC yükseltme) ve uygulamayı otomatik yeniden başlatır.
  - `fetchPublicReleasesFallback` artık CI derlemesi henüz tamamlanmamış asset'siz ham Git tag'lerini filtreleyerek erken `"Open Release on GitHub"` durumunu önler; `getAppBuildInfo` macOS'ta `app.asar` içindeki güncel `embedded.version` sürümünü esas alır.
- **Doğrudan Ayarlar Butonu (`src/components/vscode/ActivityBar.tsx`):** Sol alttaki Ayarlar (dişli) ikonundaki küçük açılır menü kaldırılarak doğrudan Ayarlar sayfasının açılması sağlandı.
- **Doğrulama (`tests/updater.test.ts`):** `app.asar.gz` önceliği, Windows/macOS yerinde dosya değişim betikleri, ASAR ikili başlık doğrulaması ve gerçek `electron-builder --dir` paket doğrulaması tamamlandı (`107/107` test, `tsc --noEmit`, `npm run build` geçti).

### 2026-12-14 — Teamspace Sayfa Giriş/Çıkışında Metin İki Katına Çıkma & Sayfa Çoğalma (Duplicate) Düzeltmesi
- **Yjs CRDT İçerik Çiftlenmesi Kök Neden Düzeltmesi (`src/components/editor/NoteEditor.tsx`, `src/lib/yjsCollabProvider.ts`, `workers/auth-api/src/teamspaceRoom.ts`):**
  - `NoteEditor` açılır açılmaz `yjs:sync` cevabı gelmeden önce yerel disk Markdown'ını `runExternalReplace` ile `Y.Doc` içine basıyordu; ardından gelen `yjs:sync` farklı `clientID` ile birleşince tüm metin 2× oluyordu ve `needsVectorCatchup` + geç set edilen `isRemoteYjsUpdateRef` yüzünden sayfa çıkışında hem sunucuya hem diske 2× olarak yazılıyordu.
  - `NoteEditor` artık aktif Yjs oturumlarında diskten gövde enjeksiyonu yapmaz; `provider.isApplyingRemote` + `transaction.getMeta('y-sync$')` ile uzak Yjs güncellemeleri senkron olarak tespit edilip gereksiz yerel disk kaydı engellenir.
  - `TeamspaceYjsProvider` artık yalnızca gerçek yerel düzenleme varsa `yjs:update` gönderir (salt okuma / aç-kapa sıfır yazım); çevrimdışı yedek veya eşzamanlı `yjs:seed` yarışını kaybeden istemciler `yjs:sync` geldiğinde onaylanmamış yerel fragment'ı temizleyerek çiftlenmeyi matematiksel olarak imkânsız hale getirir.
  - `TeamspaceRoom` içinde bayat `yjs_docs` satırı `yjs:seed-needed` öncesinde silinir ve salt-okur izleyicilerin `yjs:seed` yazması engellenir.
- **Sayfa Çoğalma (Duplicate / Sahte Conflict Kopyası) Düzeltmesi (`electron/teamspaceService.ts`, `electron/main.ts`, `electron/vaultService.ts`, `src/App.tsx`):**
  - Canlı Yjs ile yönetilen notlar (`source: 'yjs'` veya aktif `activeYjsPaths`) ve mevcut `(Conflict ...)` dosyaları için sahte `(Conflict ...).md` kopyalarının üretilip tüm ekibe geri gönderilmesi engellendi.
  - `.kalem/sync-state.json` okumaları/yazmaları `withSyncStateLock` sırasal kilidi altına alınarak eşzamanlı `lastSyncedHashes` ezilmeleri giderildi.
  - macOS NFD / Windows NFC Türkçe karakterli dosya adlarının (`ğ, ü, ş, ı, ö, ç`) ayrı dosya gibi algılanmaması için tüm senkron ve Vault tarama yolları `.normalize('NFC')` ile standartlaştırıldı.
  - Başlık yeniden adlandırma (`commitTitleRename`), taşıma ve silme işlemlerinde unmount `flushPendingSave()` yarışıyla eski/silinmiş sayfanın diskte yeniden doğması engellendi.
- **Doğrulama (`tests/realtime.test.ts`):** 5 tekrarlı sayfa giriş/çıkışı, eşzamanlı `yjs:seed` yarışı + devamında düzenleme, `isApplyingRemote` senkron bayrağı ve Yjs / Türkçe NFC-NFD çakışma koruması testleri eklendi (`104/104` birim testi, kök + worker `tsc --noEmit` ve `npm run build` geçti).

### 2026-12-14 — Canvas Canlı Çoklu Kullanıcı İmleçleri (Multiuser Cursors) & Seçim Varlığı
- **Sıfır SQLite Yazımlı Canvas Awareness Sağlayıcısı (`src/lib/canvasPresenceProvider.ts`):**
  - Mevcut Teamspace WebSocket (`yjs:join` / `yjs:awareness` / `yjs:leave` / `yjs:peer-left`) kanalı üzerinden dünya koordinatlı (world-space) imleç konumu ve seçili kart ID'lerini yayınlayan `CanvasPresenceProvider` eklendi.
  - Yeni katılan kullanıcılar için karşılıklı anında tanıtım (reciprocal awareness intro), 55ms akıcı throttle, WebSocket yeniden bağlanmada otomatik odaya dönüş (`yjs:ws-reconnected`) ve pencere terk edildiğinde imleç temizleme desteklenir.
- **Figma / Miro Tarzı Canvas İmleç & Seçim Arayüzü (`src/components/canvas/CanvasView.tsx`, `src/App.tsx`):**
  - Her uzak kullanıcı için yakınlaştırmadan bağımsız (`1 / zoom` ölçekli) renkli ok imleci ve isim rozeti (`translate3d` + 65ms akıcı geçiş), seçili kartlarda renkli çerçeve + kullanıcı rozeti ve sağ üstte tıklayınca kullanıcının imlecine odaklanan çevrimiçi üye şeridi eklendi.
  - `App.tsx` içindeki `setTeamspacePresence` artık yalnızca `.md` notları değil aktif `.canvas` sekmelerini de bildirir.
- **Worker `yjs:leave` Yarış Koruması & Doğrulama (`workers/auth-api/src/teamspaceRoom.ts`, `tests/canvasPresence.test.ts`):**
  - Sekme geçişlerinde eski bir belgenin gecikmeli `yjs:leave` mesajının yeni katılınan belgenin `yjsPath` değerini silmesini önleyen eşleşme kontrolü eklendi.
  - `tests/canvasPresence.test.ts` eklendi (`100/100` birim testi, kök + worker `tsc --noEmit` ve `npm run build` geçti).

### 2026-12-14 — Canvas Yerleşim Araçları: Hizala, Eşit Dağıt, Tidy Up, Dizi (Array), Çerçeveye Al, Smart Guides ve Alt+Sürükle
- **Saf Canvas Yerleşim & Hizalama Motoru (`src/lib/canvasLayout.ts`):**
  - **Hizala (Align):** 2+ seçili kart için 6 yönlü hizalama (Sol, Yatay Orta, Sağ, Üst, Dikey Orta, Alt) ve **Boyut Eşitle** (Aynı Genişlik / Aynı Yükseklik).
  - **Eşit Dağıt (Distribute):** 3+ seçili kartı yatay veya dikey eksende eşit aralıklarla dağıtma.
  - **Izgaraya Diz (Tidy Up):** Dağınık seçili kartları okuma sırasını koruyarak otomatik sütun sayısına ve 24px aralıklı düzenli ızgaraya toplama.
  - **Dizi / Array Çoğalt (`createArrayDuplicates`):** Tek veya çoklu seçimi satır × sütun + boşluk parametreleriyle çoğaltma; seçili kartlar arasındaki iç okları (`edges`) yeni kopyalara otomatik eşleme.
  - **Çerçeveye Al (`wrapSelectionInGroup`):** Seçili kartların etrafına otomatik kenar boşluklu `group` çerçevesi ekleme (JSON Canvas 1.0 %100 uyumlu).
  - **Akıllı Hizalama Çizgileri (`computeSmartGuides`):** Sürükleme sırasında diğer kartların kenar ve merkez çizgilerine zoom'a duyarlı hassasiyetle mıknatıslanma ve SVG kılavuz çizgisi üretimi.
- **Bağlamsal Canvas Araç Çubuğu & Etkileşimler (`src/components/canvas/CanvasView.tsx`):**
  - Çoklu seçimde öğe sayacı (`N öğe`), **Hizala & Boyut Eşitle** açılır menüsü, **Yatay/Dikey Eşit Dağıt**, **Izgaraya Diz (Tidy Up)**, hızlı ön ayarlı (`1×3`, `3×1`, `2×2`, `2×3`, `3×3`) **Dizi Çoğalt (Array)** menüsü ve **Çerçeveye Al** butonları eklendi.
  - Sürüklerken canlı kesikli **Smart Guides** kılavuz çizgileri (`⌘`/`Ctrl` basılı tutarak geçici olarak devre dışı bırakılabilir) ve **`Alt/Option + Sürükle`** ile yerinde çoğaltma (tek adımda Undo destekli) eklendi.
- **Doğrulama (`tests/canvasLayout.test.ts`):** Hizalama, dağıtma, Tidy Up, boyut eşitleme, çerçeveye alma, iç oklu dizi çoğaltma ve Smart Guides için 7 birim testi eklendi (`98/98` test, `tsc --noEmit` ve `npm run build` geçti).

### 2026-12-14 — Vault Listeden Kaldırma / Çöp Kutusuna Taşıma ve Owner Kalıcı Teamspace Silme
- **Cloudflare Durable Object & D1 Kalıcı Silme (`workers/auth-api/src/teamspaceRoom.ts`, `workers/auth-api/src/router.ts`):**
  - `DELETE /v1/spaces/:spaceId` (yalnızca Owner) artık D1'deki davet, üye ve Teamspace kayıtlarıyla birlikte Durable Object'teki tüm `files`, `assets`, `yjs_docs` ve `meta` tablolarını tamamen siler (`destroySpace`) ve bağlı tüm WebSocket istemcilerine `space:deleted` bildirimi gönderip bağlantıyı kapatır.
- **Güvenli Çöp Kutusu Koruması & İstemci İşleyicileri (`electron/teamspaceService.ts`, `electron/main.ts`, `electron/preload.ts`, `shared/types.ts`):**
  - `isSafeTrashableVaultPath` ile kök dizin, Home, Desktop, Documents, Downloads ve aktif Vault klasörlerinin asla yanlışlıkla Çöp Kutusuna atılmaması güvence altına alındı.
  - `vault:remove-profile` isteğe bağlı `{ deleteFromDisk: true }` desteğiyle klasörü sistem Çöp Kutusuna (`shell.trashItem`) taşıyabilir; `teamspace:delete-remote` ise sunucudan kalıcı silip isteğe bağlı yerel klasörü de temizleyerek başka bir Vault'a geçer.
  - Başka bir üyenin açık oturumuna `space:deleted` geldiğinde WebSocket bağlantısı kesilir, yerel dosyalar çevrimdışı korunur.
- **Onay Arayüzleri & Testler (`src/components/vscode/SettingsView.tsx`, `src/components/vscode/TeamSettingsSection.tsx`, `src/App.tsx`, `tests/realtime.test.ts`):**
  - Kayıtlı Vault'lar listesinde silme butonuna **"Listeden Kaldır"** (varsayılan) ve **"Yerel klasörü Çöp Kutusuna taşı"** seçenekli onay penceresi eklendi.
  - Ekip ayarlarına Owner'lara özel **"Teamspace'i Sunucudan Kalıcı Sil"** akışı (isteğe bağlı yerel klasörü çöpe atma kutucuğuyla) eklendi.

### 2026-12-14 — Electron 34 WebSocket (`ws`) & Yjs State-Vector Senkron Düzeltmesi ve `main` Birleştirmesi
- **Electron 34 Node 20 WebSocket Düzeltmesi (`electron/main.ts`, `package.json`):**
  - Electron 34 ana sürecindeki gömülü Node `v20.19.1` çalışma zamanında global `WebSocket` tanımsız olduğu için WebSocket bağlantısı sessizce atlanıyordu; MIT lisanslı `ws` paketi eklenerek canlı Cloudflare Durable Object WebSocket bağlantısı ve eşzamanlı `CONNECTING` koruması düzeltildi.
- **Kayıpsız Yjs State-Vector Yakalama (`src/lib/yjsCollabProvider.ts`, `src/components/editor/NoteEditor.tsx`, `tests/realtime.test.ts`):**
  - Bağlantı öncesi oluşan yerel Yjs saat (clock) farklarının `pendingStructs` içinde takılmaması için ilk gönderimde ve yeniden bağlantıda `Y.encodeStateAsUpdate(doc, serverStateVector)` ile kayıpsız fark aktarımı ve `serverConfirmed` geriye dönük disk senkron yedeği eklendi.
- **Canlı 2-Pencere Electron E2E Doğrulaması (`main`):**
  - `beta` dalındaki tüm Teamspace, realtime ve arayüz güncellemeleri `main` dalına birleştirildi; canlı Cloudflare Worker üzerinde 2 ayrı izole Electron örneği ile yapılan uçtan uca testte **E1 → E2: 267 ms**, **E2 → E1: 268 ms**, **Canvas oluşturma → senkron: 333 ms**, canlı uzak imleç (`E2E Alice`), `"Edited just now"` etiketi ve **0 konsol hatası** doğrulandı (90/90 birim testi geçti).

### 2026-12-14 — Vurgu Renginden Ton Alan Dim Modu (Contrast Yerine)
- **Dinamik Tonlamalı Dim Tema (`src/lib/themeEngine.ts`, `src/styles/terracotta.css`, `shared/types.ts`, `src/App.tsx`, `src/components/vscode/SettingsView.tsx`):**
  - `Contrast` tema stili kaldırılarak yerine seçili vurgu renginden (Terracotta, Cobalt, Emerald, Amethyst, Amber, Rose, Cihaz Rengi veya Özel Renk) hafif ton alan, göz yormayan **Dim** modu eklendi (hem Koyu hem Açık mod destekli).
  - `computeDimSurfaceTokens` ile yüzey, kenarlık, kod/callout arka planı ve metin tonları seçili accent rengiyle dengeli oranlarda harmanlanır; Monochrome vurgu seçiliyken sakin nötr loş palet korunur.
  - Ayarlar ekranındaki Dim tema kartının canlı mini önizlemesi ve Windows TitleBarOverlay rengi de seçili vurgu rengine göre anlık güncellenir; eski `contrast` kayıtları otomatik `dim` moduna geçirilir.

### 2026-12-14 — PKM Alt Paneli (Görevler, Karalama, Vault Sağlığı, Aktivite) & Bağlama Duyarlı Sağ Denetçi Paneli
- **Vault Dizinleme Genişletmesi (`shared/types.ts`, `shared/frontmatter.ts`, `electron/vaultService.ts`, `src/lib/vaultClient.ts`):**
  - `extractTasks`, `toggleMarkdownTaskAtLine`, `extractLocalAssets`, `findUnlinkedMentions` ve `linkFirstUnlinkedMention` yardımcı fonksiyonları eklendi.
  - `scanVault` artık tek geçişte tüm Vault görevlerini (`tasks`), eksik `_assets/...` referanslarını (`missingAssets`) ve bağlanmamış bahsetmeleri (`unlinkedMentions`) dizinler.
- **Üretken Alt Panel (`src/components/vscode/BottomPanel.tsx`, `src/App.tsx`):**
  - Eski `Problems` / `Output` kabuğu 4 sekmeli PKM alt çekmecesine dönüştürüldü:
    - **Görevler (Tasks):** Tüm Vault'taki `- [ ]` / `- [x]` maddelerini toplar, Açık/Tamamlanan/Tümü filtresi ve arama sunar; doğrudan alt panelden tek tıkla tamamlama/yeniden açma destekler.
    - **Karalama (Scratchpad):** Vault bazlı otomatik kaydedilen hızlı taslak alanı + tek tıkla **"Nota Dönüştür"** aksiyonu.
    - **Vault Sağlığı (Vault Health):** Kırık `[[Wikilink]]`, Yetim Notlar, Eksik Medya/Ekler, Base Formül Hataları ve Teamspace Senkron Çakışmalarını kategorize eder.
    - **Aktivite (Activity):** Son düzenlenen not şeridi, canlı Teamspace senkron durumu ve çalışma alanı olay akışı.
- **Bağlama Duyarlı Sağ Panel (`src/components/inspector/InspectorPanel.tsx`, `TitleBar.tsx`, `NoteEditor.tsx`, `CanvasView.tsx`):**
  - Yeniden boyutlandırılabilir (230–420px) ve tüm pencere genişliklerinde açılabilir hale getirildi.
  - **Not:** Etkileşimli **Mini Yerel Graph** (SVG), Geri/Giden Bağlantılar, tek tıkla **`Bağla`** destekli **Bağlanmamış Bahsetmeler**, tıklayınca ilgili başlığa kaydıran **İçindekiler (TOC)**, sayfa görevleri ve **Bilgi & Medya/Ekler** sekmeleri.
  - **Canvas:** Aranabilir katman/öğe listesi, tıklayınca tuvalde ilgili öğeye odaklanma ve satır içi hızlı renk değiştirici.
  - **Base:** Kayıt/görünüm/alan özeti, kayıtlı görünüm değiştirici ve özellik görünürlük (gizle/göster) kontrolleri.
  - **Graph & Çalışma Alanı:** Merkez notlar (Top Hubs), yetim notlar, popüler etiketler ve son düzenlenen notlar.
- **Doğrulama (`tests/core.test.ts`):** Görev çıkarma/değiştirme, yerel ek tarama, bağlanmamış bahsetme bağlama ve `scanVault` entegrasyon testleri eklendi.

### 2026-12-14 — Sekme Çubuğu Sadeleştirme & Breadcrumbs Alt Çubuğa Taşıma
- **Yalnızca İkon Markdown/Önizleme Butonu (`src/components/vscode/TabBar.tsx`):**
  - Sağ üst sekme aksiyon çubuğundaki Markdown/Önizleme geçiş butonundaki metin kaldırılarak diğer aksiyon butonlarıyla uyumlu sade ikon (`Code2` / `Eye`) görünümüne dönüştürüldü; tooltip ve erişilebilirlik etiketi korundu.
- **Breadcrumbs Alt Durum Çubuğuna Taşındı (`src/components/vscode/StatusBar.tsx`, `TabBar.tsx`, `App.tsx`, `SettingsView.tsx`, `i18n.tsx`):**
  - Sekmelerin altındaki `parent > subparent > document` breadcrumb şeridi kaldırılarak Ayarlar'dan açılıp kapatılabilen alt Status Bar (footer) içerisine taşındı; odaklanan editör grubunun (ana veya bölünmüş) yolunu canlı olarak gösterir.
  - Arayüz Düzenleme ayarındaki Breadcrumbs açıklaması ve Status Bar açıklamaları yeni konuma göre güncellendi.

### 2026-12-14 — Vault Değiştirme Sessiz Hata Düzeltmesi ve Eksik Klasör Kurtarma
- **Eksik Vault Klasörü Kurtarma & Temiz Oturum Sıfırlama (`electron/main.ts`):**
  - Kayıtlı bir Vault klasörü diskte silinmiş/taşınmış olduğunda `vault:open-profile` artık sessizce başarısız olmaz: varsayılan `~/Documents/Kalemlique Vault` otomatik yeniden oluşturulur; diğer eksik klasörlerde kullanıcıya **"Klasörü Yeniden Oluştur / Yeni Konum Seç… / İptal"** diyaloğu sunulur ve yeni konum seçildiğinde profil yolu otomatik güncellenir.
  - Vault değiştirirken bekleyen Teamspace push zamanlayıcısı ve sync kuyruğu (`resetTeamspaceSessionForVaultSwitch`) temizlenerek eski Vault verisinin yeni Vault'a karışması önlendi.
- **SideBar Vault Değiştirici (`src/components/vscode/SideBar.tsx`):**
  - Alt Vault menüsüne doğrudan **"Başka Klasör Aç…"** seçeneği eklendi.

### 2026-12-14 — Notion Tarzı Sağ Üst "Edited X ago" Göreceli Düzenleme Göstergesi
- **Göreceli Zaman Biçimlendirici (`src/lib/timeFormat.ts`, `src/components/editor/NoteEditor.tsx`):**
  - Sayfa üst sağında `···` menüsünün hemen solunda Notion tarzı canlı göreceli düzenleme etiketi eklendi (`Edited just now` / `Edited 5m ago` / `Edited 15h ago` / `Edited 3d ago` ve Türkçe karşılıkları `Az önce düzenlendi`, `15 sa önce düzenlendi` vb.).
  - Etiket her 30 saniyede bir otomatik tazelenir, yerel kayıtlarda ve canlı Yjs/WebSocket ekip güncellemelerinde anında yenilenir; üzerine gelindiğinde tam tarih-saat ve son düzenleyen (`@kullanıcı`) bilgisini tooltip olarak gösterir.
- **Doğrulama (`tests/realtime.test.ts`):** TR/EN tüm zaman aralıkları ve tooltip biçimlendirmesi için birim testleri eklendi.

### 2026-12-14 — \$0 Bedava Gerçek Zamanlı Ekip İşbirliği (Cloudflare Free Tier WebSocket + Yjs CRDT)
- **Cloudflare Workers Free Plan Uyumlu Durable Object (`workers/auth-api/src/teamspaceRoom.ts`, `workers/auth-api/src/router.ts`):**
  - `setWebSocketAutoResponse('ping', 'pong')` ile kenar (edge) keepalive eklendi — WebSocket bağlantısı düşmeden Durable Object'i uyandırmadan (0 istek, 0 GB-s) yaşar.
  - Doğrudan WebSocket dosya gönderimi (`sync:push`) ve 256 KB'a kadar değişen dosyaların doğrudan WebSocket üzerinden **inline broadcast** (`sync:files`) ile iletilmesi eklendi — alıcı istemcilerde 0 ek HTTP isteği, ~150 ms senkron gecikmesi.
  - Aynı `TeamspaceRoom` Durable Object içinde `yjs_docs` SQLite tablosu, atomik tek-kazananlı (`INSERT OR IGNORE`) `yjs:seed`, `Y.mergeUpdates` sıkıştırmalı `yjs:update` yayını ve SQLite yazmayan bellek içi `yjs:awareness` canlı imleç aktarımı eklendi.
  - RBAC izinleri WebSocket upgrade anında eklenir ve üye çıkarıldığında/rolü değiştiğinde açık WebSocket oturumuna anında yansıtılır; medya güncellemeleri ayrı `asset:changed` kanalıyla iletilir.
- **Sıfır Boşta Polling & Tam Kapsamlı Electron Senkron Motoru (`electron/main.ts`, `electron/preload.ts`, `electron/teamspaceService.ts`, `shared/types.ts`):**
  - WebSocket bağlıyken 20 saniyelik boşta HTTP polling kaldırıldı (5 dakikalık hafif güvenlik doğrulaması ile Free Plan kotasında ~%95 tasarruf); `teamspaceSyncInFlight` yarış koşulundaki kaçırılan bildirimler kuyruklama (`teamspaceSyncQueued`) ile giderildi.
  - Eksik olan tüm **Bases** (`db:create/update-config/rename/delete`) ve **Canvas** (`canvas:write/create/rename/delete`) değişiklikleri 150 ms hızlı push kuyruğuna bağlandı; `teamspace:yjs-send` ve `teamspace:yjs-event` IPC köprüsü eklendi.
- **Canlı Yjs Editör, İmleçler & Anlık Canvas/Ink Yenileme (`src/lib/yjsCollabProvider.ts`, `src/components/editor/NoteEditor.tsx`, `src/components/canvas/CanvasView.tsx`, `src/components/common/InkLayer.tsx`, `src/App.tsx`, `src/styles/terracotta.css`):**
  - Ekip Vault'larında TipTap `@tiptap/extension-collaboration` + `@tiptap/extension-collaboration-cursor` ile çok kullanıcılı eşzamanlı canlı yazma, renkli kullanıcı imleçleri (100 ms delta batch + 120 ms awareness throttle) ve arka planda kanonik `.md` disk senkronu eklendi; Kişisel Vault'lar %100 yerel kalır.
  - `CanvasView` ve `InkLayer` açıkken uzak ekip üyelerinin yaptığı değişiklikleri anında ekrana yansıtacak şekilde güncellendi.
- **Doğrulama (`tests/realtime.test.ts`):** Atomik seed, 100 ms batch + eşzamanlı CRDT yakınsama, awareness imleç temizliği, `readOnly` viewer kilidi ve reconnect sonrası otomatik oda katılım testleri eklendi; 85/85 test ve `wrangler deploy --dry-run` (62.6 KiB gzip) geçti.

### 2026-12-14 — Accent Color'a Otomatik Uyum Sağlayan Dinamik Uygulama İkonu
- **Tema & Renk Motoru (`src/lib/themeEngine.ts`, `src/lib/appIcon.ts`, `src/components/common/KalemLogo.tsx`):**
  - Aktif vurgu renginden (`--accent` — Sistem Cihaz Rengi, Monochrome, Terracotta, Cobalt, Emerald, Violet, Amber, Rose veya özel hex) otomatik 3 tonlu tablet degrade paleti (`gradTop`, `gradMid`, `gradBottom`), kenar pahları ve WCAG parlaklık eşiğine göre yüksek kontrastlı glif rengi türeten `computeIconPalette` eklendi.
  - `KalemLogo` bileşeni `--kalem-icon-*` CSS değişkenlerine bağlandı; TitleBar, yükleme ekranı, başlangıç sayfası ve tarayıcı favicon'u (`syncDocumentFavicon`) vurgu rengiyle anlık senkronize olur.
- **Canlı OS Görev Çubuğu & Dock İkonu (`electron/main.ts`, `electron/preload.ts`, `shared/types.ts`, `src/App.tsx`):**
  - Renderer'da 256×256 yüksek çözünürlüklü PNG üreten `renderKalemIconPngDataUrl` (macOS Dock ve Windows/Linux Taskbar oranlarına uyumlu) ve `app:set-icon` IPC kanalı eklendi; Windows/Linux'ta `mainWindow.setIcon(...)`, macOS'ta `app.dock.setIcon(...)` üzerinden sistem ikonu çalışma zamanında otomatik güncellenir.
- **Doğrulama (`tests/core.test.ts`):** Açık/koyu monokrom, Terracotta ve doygun sistem renkleri için kontrast/palet ve SVG üretim birim testleri eklendi.

### 2026-12-14 — Kurulumsuz Yerinde Öz-Güncelleme (In-Place Self-Update & Auto-Restart)
- **Çapraz Platform Yerinde Güncelleme Motoru (`electron/updaterService.ts`, `electron/main.ts`, `shared/types.ts`):**
  - Paketlenmiş uygulamalarda artık yeni kurulum sihirbazı veya DMG penceresi açılmaz; uygulama kendini doğrudan yerinde günceller ve otomatik yeniden başlatır.
  - **macOS:** `.zip` (öncelikli, `ditto -xk`) veya `.dmg` (`hdiutil attach -nobrowse`) paketini arka planda açar, `xattr -cr` ile karantina bayrağını temizler, mevcut `.app` klasörünün yanına hazırlar, uygulama kapandığında geri alma (rollback) korumalı atomik `mv` ile mevcut `.app` ile değiştirir ve `open -n` ile yeni sürümü otomatik başlatır.
  - **Windows:** NSIS paketini kurulum sihirbazı olmadan `/S /D=<mevcut_dizin>` sessiz yerinde güncelleme moduyla çalıştırır, bittiğinde `Kalemlique.exe`’yi otomatik yeniden başlatır.
  - **Linux (AppImage):** Yeni `.AppImage` dosyasını aynı dizine hazırlayıp atomik `mv -f` ile değiştirir ve otomatik yeniden başlatır.
- **Güncelleme Arayüzü & Testler (`src/components/vscode/UpdateSettingsSection.tsx`, `tests/updater.test.ts`):**
  - Paketlenmiş modda ana aksiyon düğmesi **`Güncelle ve Yeniden Başlat`** olarak güncellendi; indirme → çıkarma (`extracting`) → kurma (`installing`) → otomatik yeniden başlatma (`restarting`) aşamaları canlı ilerleme çubuğunda gösterilir.
  - macOS `.zip` önceliği, `.app` yolu çözümleme, platform bazlı yerinde güncelleme uygunluğu ve tırnak/boşluk güvenli macOS/Windows/Linux swap betikleri için birim testleri eklendi.

### 2026-12-14 — Windows İçin VS Code Tarzı Tek Satırlı Pencere Başlık Çubuğu (TitleBarOverlay & Inline MenuBar)
- **Electron Windows Frameless + WCO (`electron/main.ts`, `electron/preload.ts`, `shared/types.ts`):**
  - Windows (`win32`) üzerinde üst üste binen yerel OS başlık çubuğu ve yerel menü şeridi kaldırılarak `titleBarStyle: 'hidden'`, `autoHideMenuBar: true`, `setMenuBarVisibility(false)` ve yerel Windows 10/11 pencere kontrolleri + Snap Layouts destekli `titleBarOverlay` (`height: 35`) etkinleştirildi (macOS `hiddenInset` trafik ışıkları korundu).
  - Tema değişikliklerini yerel pencere kontrollerine anlık yansıtan `window:set-titlebar-overlay` IPC kanalı ve özel menü çubuğunun yerel komutlarını (`undo`/`redo`/`cut`/`copy`/`paste`, yakınlaştırma, tam ekran, pencere küçült/büyüt/kapat, Vault klasörünü göster) çalıştıran `window:menu-command` IPC kanalı eklendi.
- **VS Code Tarzı Satır İçi Menü Çubuğu & Tema Senkronu (`src/components/vscode/WindowMenuBar.tsx`, `src/components/vscode/TitleBar.tsx`, `src/lib/themeEngine.ts`, `src/styles/terracotta.css`, `src/App.tsx`):**
  - Windows'ta sol üstte `KalemLogo` yanında doğrudan satır içi **Dosya / Düzenle / Görünüm / Git / Pencere / Yardım** (`File / Edit / View / Go / Window / Help`) açılır menü çubuğu eklendi; açıkken menüler arası fareyle gezinme, klavye ok tuşları (`ArrowLeft/Right/Up/Down`, `Enter`, `Escape`) ve editör odağını bozmama (`onMouseDown` koruması) sağlandı.
  - macOS'a özel `pl-[68px]` boşluğu Windows/Linux'ta kaldırıldı, sağ tarafta yerel Windows pencere butonları için dinamik `env(titlebar-area-width)` tabanlı `.titlebar-win-overlay-inset` boşluğu eklendi ve tüm 6 tema × mod kombinasyonu için `getTitleBarOverlayColors` ile renk uyumu sağlandı; Windows/Linux kısayol ipuçları `Ctrl+` biçimine uyarlandı.
- **Doğrulama (`tests/core.test.ts`):** Tüm tema/mod kombinasyonları için `getTitleBarOverlayColors` ve TR/EN + dev/paketli mod için `buildWindowMenus` birim testleri eklendi.

### 2026-12-14 — Blok Tutamacından (`⋮⋮`) Klavyeyle Silme (`Backspace` / `Delete`)
- **Notion Tarzı Tutamaç Seçimi ve Klavye Kısayolu (`src/components/editor/NoteEditor.tsx`, `src/components/editor/blockOps.ts`):**
  - Sol kenar `⋮⋮` blok tutamacına tıklandığında ilgili blok anında görsel olarak seçilir (`data-block-selected="true"`), editör odağı bırakılır ve **`Backspace` / `Delete`** tuşuna basıldığında (tutamaca tıkladıktan sonra veya basılı tutarken) blok tek seferde silinir; ardından geri alma (`⌘Z`) ve yazmaya devam için odak güvenle editöre döner.
  - Tüm üst seviye blok tipleri (paragraf, başlık, tablo, görsel, callout, ayırıcı çizgi, gömülü Base) ve tek bloklu belgeler için şema güvenli `deleteTopLevelBlocks` yardımcısı eklendi; blok menüsündeki **Sil** öğesine `⌫` kısayol ipucu eklendi.
- **Doğrulama (`tests/core.test.ts`):** Tekli/çoklu blok, tablo, atom düğüm ve tek bloklu belge silme birim testleri eklendi.

### 2026-12-14 — Sayfa Başlığı Kırpılma Düzeltmesi ve Markdown Tablo İyileştirmeleri
- **Sayfa Başlığı Kırpılma Düzeltmesi (`src/components/editor/NoteEditor.tsx`, `src/components/database/BaseView.tsx`):**
  - Tek satırlık `<input>` yerine otomatik satır saran ve yüksekliğini dinamik hesaplayan `<textarea rows={1}>` bileşenine geçildi; uzun başlıkların yatayda kırpılması ve `leading-[1.2]` kaynaklı Türkçe karakter (`İ, Ş, Ğ, Ç, g, y, p`) dikey kesilmeleri (`leading-[1.28]`, güvenli üst/alt boşluk, `ResizeObserver` ve `document.fonts.ready` senkronizasyonu) tamamen giderildi.
  - SidePeek (`compact`) görünümünde başlık boyutu (`30px`) optimize edildi; çok satırlı başlıklarda `ArrowDown` ve `Enter` klavye geçişleri korundu.
- **Markdown Tablo Motoru ve Etkileşimleri (`src/components/editor/extensions/TableExtensions.ts`, `src/components/editor/NoteEditor.tsx`, `src/lib/markdown.ts`, `src/styles/terracotta.css`):**
  - Özel `KalemTable`, `KalemTableHeader` ve `KalemTableCell` eklentileri eklendi: minimum `96px` sütun genişliği, sütun hizalama (`left` / `center` / `right`), `Cmd/Ctrl+Enter` ve son satırda `ArrowDown` ile tablodan güvenle çıkma.
  - Aktif tablonun üzerinde Notion tarzı yüzer **Tablo Araç Çubuğu** (üste/alta satır ekle, satır sil, sola/sağa sütun ekle, sütun sil, sütun hizalama, başlık satırı aç/kapat, hücre birleştir/böl, tabloyu sil) ile tablo altı/sağında hızlı **`+` satır ve sütun ekleme şeritleri** eklendi.
  - Boş tablo hücrelerinde taşan placeholder metinleri kaldırıldı, marquee çoklu blok seçiminin tablo içi tıklama/hücre seçimi/sütun yeniden boyutlandırmayı ele geçirmesi önlendi ve tablo hücrelerinde yanlışlıkla `/` blok menüsünün tetiklenmesi engellendi.
  - Pano üzerinden yapıştırılan GFM Markdown tablolarının (`handlePaste`) ve zengin editörde canlı yazılan `| Başlık |` + `| --- |` satırlarının otomatik gerçek tabloya dönüşmesi sağlandı.
  - `serializeTable` güncellenerek çok satırlı hücreler (`<br>`), sütun hizalamaları (`:---`, `:---:`, `---:`), kaçışlı `\|` karakterleri ve `colspan` yapıları kayıpsız Markdown dönüşümüyle korundu.
  - `.tableWrapper` yatay kaydırma, `.selectedCell` vurgulama ve `.column-resize-handle` görsel tutamacı stilleri eklendi.
- **Doğrulama (`tests/core.test.ts`):** Markdown tablo algılama, başlık/hizalama ayrıştırma, HTML render ve ProseMirror → GFM tablo serileştirme testleri eklendi.

### 2026-12-14 — Teamspace Tam Yaşam Döngüsü: Canlı WebSocket & Presence, Medya/Ink Senkronu, Çakışma Koruması ve Davet/Üye Yönetimi (`feat/team-collaboration`)
- **Cloudflare Worker & Durable Object (`workers/auth-api/src/router.ts`, `workers/auth-api/src/teamspaceRoom.ts`):**
  - `DELETE /v1/spaces/:spaceId/members/:userId` (üye çıkarma ve Teamspace'den ayrılma — son aktif Owner korumalı ve anında `members:changed` yayınlı), `GET /v1/spaces/:spaceId/invites` & `DELETE /v1/spaces/:spaceId/invites/:code` (aktif davetleri listeleme ve iptal etme), `PATCH /v1/spaces/:spaceId` (`name` ve `joinPolicy` güncelleme) ve `DELETE /v1/spaces/:spaceId` eklendi.
  - Durable Object SQLite içine `assets` tablosu ve `GET/PUT /v1/spaces/:spaceId/assets` ikili dosya uçları (2 MB'a kadar `_assets/` görselleri/ekleri, İzleyici 403 korumalı) ile `.kalem/ink/*.json` Kalem Modu çizim senkronu eklendi ve canlıya alındı.
- **Electron Canlı WebSocket, Kalıcı Çevrimdışı Kuyruk & Çakışma Koruması (`electron/main.ts`, `electron/teamspaceService.ts`, `electron/preload.ts`, `electron/vaultService.ts`, `shared/teamspace.ts`, `shared/types.ts`):**
  - `wss://.../v1/spaces/:spaceId/ws` canlı WebSocket bağlantısı (otomatik yeniden bağlanma, anlık `sync:changed` / `members:changed` tetikleme ve `presence:list` / `presence:update`) eklendi.
  - `.kalem/sync-state.json` ile kalıcı çevrimdışı push kuyruğu ve hash tabanlı çevrimdışı değişiklik tespiti eklendi; hem yerel hem uzak taraf değiştiğinde sessiz ezme yerine `<dosya> (Conflict YYYY-MM-DD HH-mm).<ext>` çakışma kopyası oluşturulur.
  - `team:delete-member` artık sunucudan da üyeyi siler ve `mergeRemoteMembersIntoLocalVault` sunucudan silinmiş üyeleri yerelde yeniden canlandırmaz; `ink:write`, `asset:save` ve `asset:pick` otomatik senkronize olur.
- **Arayüz (`StatusBar.tsx`, `TitleBar.tsx`, `TeamSettingsSection.tsx`, `MembersView.tsx`, `SettingsView.tsx`, `App.tsx`):**
  - **StatusBar:** Canlı WebSocket/Sync göstergesi (`Canlı · rev #N`, çevrimiçi üye sayısı, çakışma sayısı, tıkla-senkronize et).
  - **TitleBar:** Çevrimiçi ekip üyelerinde yeşil durum noktası ve tooltip listesi.
  - **Üyeler → Davet Penceresi:** Aktif davetleri listeleme, tek tıkla link kopyalama ve daveti iptal etme (Revoke).
  - **Ayarlar → Vaultlar → Ekip & Kimlik:** `Teamspace Katılım Politikası` (`invite_only` / `request_approval` / `open`) ve onaylı **`Teamspace’den Ayrıl`** düğmesi.
- **Testler (`tests/auth.test.ts`):** İkili asset yükleme/indirme ve İzleyici 403 koruması, davet listeleme/iptal, `joinPolicy` güncelleme, son Owner korumalı üye çıkarma, çakışma kopyası oluşturma ve silinmiş üyenin yerelde geri gelmemesi doğrulandı (67/67 test geçti).

### 2026-12-14 — `kalemlique://` Özel URL Protokolü Kaydı & Tarayıcı Dostu HTTPS Davet Sayfası (`feat/team-collaboration`)
- **OS & Electron Özel Protokol Kaydı (`package.json`, `scripts/patch-macos-dev-bundle.mjs`, `electron/openWith.ts`, `electron/main.ts`):**
  - `package.json` (`build.protocols`) ve macOS geliştirme paketi yaması (`scripts/patch-macos-dev-bundle.mjs` → `CFBundleURLTypes` + `lsregister -f`) üzerinden `kalemlique://` URL şeması macOS Launch Services, Windows ve Linux için kaydedildi.
  - Electron ana sürecinde `app.setAsDefaultProtocolClient('kalemlique')`, soğuk/sıcak açılış için `app.on('open-url')`, Windows/Linux için `second-instance` / `argv` deep-link çıkarıcı (`extractDeepLinksFromArgv`) ve `pendingDeepLinks` kuyruğu eklendi.
- **Ön-Doldurulmuş Global Katılım Penceresi (`shared/teamspace.ts`, `shared/types.ts`, `src/components/common/JoinTeamspaceModal.tsx`, `src/App.tsx`):**
  - `parseTeamspaceAddress` hem `kalemlique://join/...` hem de `https://<host>/join/...` davet linklerini ayrıştıracak şekilde genişletildi (`formatTeamspaceWebJoinLink` eklendi).
  - Gelen `teamspace-join` hedefleri `App.tsx` üzerinden global `JoinTeamspaceModal` penceresini Teamspace ID ve davet kodu otomatik dolu olarak açar.
- **Cloudflare Worker HTTPS Davet Karşılama Sayfası (`workers/auth-api/src/router.ts`, `tests/auth.test.ts`):**
  - `GET /join/:spaceId?code=inv_...` tarayıcı karşılama sayfası eklendi ("Kalemlique'de Aç" `kalemlique://` düğmesi + tek tıkla kopyalanabilir Teamspace ID ve Davet Kodu); `POST /v1/spaces/:spaceId/invites` artık tarayıcı/mesajlaşma uygulamalarında tıklanabilir HTTPS `joinLink` ve doğrudan uygulama açan `appJoinLink` döndürür.

### 2026-12-14 — Matrix Tarzı Serverless Teamspace (`!spc_<id>:<host>`), Mailsiz Ed25519 Kimlik & Profil Fotoğrafı (`feat/team-collaboration`)
- **Serverless Teamspace Sunucusu (Cloudflare Workers + D1 + SQLite Durable Objects Free Tier — `$0`):**
  - E-posta/OTP yerine tamamen mailsiz **Ed25519 kriptografik kimlik doğrulama** (`/v1/auth/challenge`, `/v1/auth/verify`, `identities`, `auth_challenges`, `identity_sessions`) ve Matrix tarzı **`!spc_<12hex>:<host>`** Teamspace modeli (`teamspaces`, `teamspace_members`, `teamspace_invites`) eklendi (`workers/auth-api/src/router.ts`, `migrations/0002_teamspaces_ed25519.sql`).
  - Her Teamspace için ayrı SQLite destekli **Durable Object (`TeamspaceRoom`)** (`workers/auth-api/src/teamspaceRoom.ts`) kuruldu ve canlıya alındı (`https://kalemlique-auth-api.uluckaymak.workers.dev`, WebSocket Hibernation + artımlı `/snapshot`, `/changes?since=rev`, `/push` dosya senkronizasyonu ve RBAC salt-okunur koruması).
- **Electron OS Keychain Ed25519, Profil Fotoğrafı & Otomatik Senkron (`shared/teamspace.ts`, `electron/teamspaceService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Cihazda OS Keychain (`safeStorage`) içinde şifrelenen Ed25519 anahtar çiftiyle deterministik sabit `userId` (`usr_<16hex>`), cihazlar arası taşıma için **Kurtarma Anahtarı (`klm_key_...`)** ve çoklu homeserver oturum önbelleği eklendi.
  - Yerel görsel seçiciden otomatik 192×192 kare kırpma ve JPEG sıkıştırma ile **Profil Fotoğrafı (`user:pick-avatar`)** eklendi; fotoğraf yerel profil, `.kalem/members.json` ve Teamspace sunucusuyla otomatik senkronize olur.
  - Bağlı Ekip Vault'larda not kaydetme/oluşturma/yeniden adlandırma/silme işlemlerinde otomatik arka plan push ve 8 saniyelik artımlı pull senkronizasyonu eklendi.
- **ID Tabanlı Arayüz (`ProfileSettingsSection.tsx`, `JoinTeamspaceModal.tsx`, `MembersView.tsx`, `SettingsView.tsx`, `App.tsx`):**
  - **Ayarlar → Profilim:** Profil fotoğrafı yükleme/kaldırma, Ad Soyad, İngilizce `@username`, İmleç Rengi (canlı Display Name önizlemeli), **Ed25519 Kurtarma Anahtarı** kopyalama/yükleme ve Homeserver adresi ayarı (mail/OTP kaldırıldı).
  - **Ayarlar → Vaultlar:** **`Teamspace ID ile Katıl`** penceresi (`!spc_...:host`, `kalemlique://join/...` linki ve isteğe bağlı davet kodu desteği; katılınca yerel Vault klasörünü otomatik oluşturup senkronize eder).
  - **Üyeler Sekmesi:** Üst şeritte kopyalanabilir **`!spc_...:host`** Teamspace ID + canlı `rev #N` senkron düğmesi (veya tek tıkla **`Teamspace ID Oluştur`**) ve **ID ile Davet Et** penceresi (**Davet Kodu & Link** + **User ID ile Ekle** sekmeleri).
- **Testler (`tests/auth.test.ts`):** Ed25519 Kurtarma Anahtarı, `!spc_...:host` adres/link ayrıştırma, avatar senkronizasyonu, Teamspace oluşturma, davet koduyla katılım, Durable Object dosya senkronu ve İzleyici (403) koruması doğrulandı (66/66 test geçti).

### 2026-12-14 — Canlı Cloudflare Workers + D1 + Cloudflare Email Sending Deploy (`feat/team-collaboration`)
- **Canlı Altyapı (`workers/auth-api/`):**
  - Cloudflare hesabında **`kalemlique-auth-db`** D1 veritabanı (`596eaef6-3ac2-4881-b7d3-2ce5e1a15db5`, EEUR) oluşturuldu ve `0001_initial.sql` (`users`, `otp_codes`, `sessions`, `vault_invites`) migrasyonu uygulandı.
  - `uluckaymak.com` zone'u üzerinde **`mail.uluckaymak.com`** Cloudflare Email Sending alt alan adı (`status: ready` — MX/SPF/DKIM/DMARC aktif) yapılandırıldı ve Worker'a doğrudan native **`send_email` (`env.EMAIL`)** binding'i eklendi (harici servis/API anahtarı gerekmeden).
  - **`kalemlique-auth-api`** Worker'ı `https://kalemlique-auth-api.uluckaymak.workers.dev` adresine deploy edildi, kriptografik `SESSION_SECRET` tanımlandı ve canlı `/health` + D1 `/users/check-username` doğrulandı.
- **Uygulama Varsayılan Bağlantısı (`electron/authService.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`, `ProfileSettingsSection.tsx`, `MembersView.tsx`, `App.tsx`, `tests/auth.test.ts`):**
  - Uygulamanın varsayılan Auth API adresi doğrudan canlı Cloudflare Worker URL'ine (`https://kalemlique-auth-api.uluckaymak.workers.dev`) bağlandı ve `cloudflare-email` teslimat türü uçtan uca desteklendi (67/67 test geçti).

### 2026-12-14 — E-posta + 6 Haneli OTP Hesap Sistemi (Cloudflare Workers + D1 + Resend & Electron Keychain) (`feat/team-collaboration`)
- **Cloudflare Workers + D1 Auth API (`workers/auth-api/`):**
  - Şifresiz **E-posta + 6 Haneli OTP** kimlik doğrulama, global benzersiz `@username` kontrolü, 30 günlük oturum yönetimi ve sunucu taraflı **Resend** ekip daveti e-postası gönderimi için bağımsız Worker servisi oluşturuldu (`GET /health`, `POST /auth/request-otp`, `POST /auth/verify-otp`, `GET /auth/me`, `POST /auth/logout`, `GET /users/check-username`, `PATCH /users/me`, `POST /invites`, `POST /invites/accept`).
  - D1 SQLite şeması (`workers/auth-api/migrations/0001_initial.sql`: `users`, `otp_codes`, `sessions`, `vault_invites`) ve Web Crypto CSPRNG + HMAC-SHA256 OTP hash + SHA-256 oturum token hash + 5 hatalı deneme kilidi + sabit zamanlı doğrulama (`workers/auth-api/src/crypto.ts`, `email.ts`) eklendi; yerel geliştirmede `RESEND_API_KEY` olmadan `dev-preview` moduyla anında test edilebilir.
- **Electron OS Keychain Oturum & IPC Köprüsü (`shared/types.ts`, `electron/authService.ts`, `electron/main.ts`, `electron/preload.ts`, `electron/vaultService.ts`, `src/lib/vaultClient.ts`):**
  - Bearer oturum token'ı yalnızca `electron.safeStorage` (macOS Keychain / Windows DPAPI) şifreli kasasında saklanır; çevrimdışı açılışta son doğrulanmış profil güvenli önbellekten yüklenir.
  - Doğrulanan bulut `userId` otomatik olarak yerel `user-profile.json` ve aktif Vault `.kalem/members.json` kaydıyla senkronize edilir (çevrimdışı oluşturulmuş ekip sahipliği kaybolmadan yükseltilir).
  - `team:invite-member` oturum açıkken Cloudflare Worker + Resend üzerinden gerçek davet e-postası gönderir; çevrimdışıysa yerel davet + `mailto:` akışına kesintisiz geri döner.
- **Arayüz (`ProfileSettingsSection.tsx`, `SettingsView.tsx`, `MembersView.tsx`, `App.tsx`):**
  - **Kişisel Vault'lar %100 çevrimdışı ve girişsiz** çalışmaya devam eder; **Ayarlar → Profilim** ekranına 2 adımlı E-posta + 6 haneli OTP giriş kartı, yerel dev OTP kolay doldurma, yapılandırılabilir Auth sunucu adresi, canlı global `@username` müsaitlik kontrolü (`✓ Uygun` / `✗ Kullanılıyor`), **Çıkış Yap** ve gelen **Bekleyen Ekip Davetleri** tek tıkla kabul listesi eklendi.
- **Testler (`tests/auth.test.ts`):** Auth URL güvenlik doğrulaması, uçtan uca OTP girişi, tek kullanımlık kod koruması, 5 deneme kilidi, global `@username` 409 çakışma kontrolü, davet oluşturma/kabul ve çıkışta oturum iptali doğrulandı (66/66 test geçti).

### 2026-12-14 — E-posta ile Üye Daveti (`mailto:`, Davet Kodu `inv_*` & Daveti Kabul Et Akışı) (`feat/team-collaboration`)
- **E-posta Davet Motoru (`shared/types.ts`, `shared/membersBase.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - `team:invite-member` ve `team:accept-invite` IPC uçları ile `app:open-external-url` içinde güvenli `mailto:` desteği eklendi.
  - E-posta ile davet edilen her üye `.kalem/members.json` içinde `status: 'invited'` ve tek kullanımlık kriptografik `inv_*` davet koduyla kaydedilir; yinelenen e-postalar engellenir, arşivlenmiş üyeler yeniden davet edilebilir.
  - `buildInviteEmailContent` ile varsayılan e-posta uygulamasında (`mailto:`) konu, yetki rolü, kişisel not, davet kodu ve katılım adımları hazır doldurulmuş davet e-postası oluşturulur.
- **Davet Etme & Kabul Etme Arayüzü (`MembersView.tsx`, `SideBar.tsx`, `App.tsx`):**
  - `MembersView` (`Üye Davet Et` + Base `+ Yeni`) ve sol Gezgin/Inbox hızlı ekleme formu doğrudan **E-posta ile Davet** akışına geçirildi: e-posta + yetki rolü + isteğe bağlı isim/not girilerek tek tıkla Mail uygulamasında açma, davet mesajını veya `inv_*` kodunu kopyalama ve bekleyen davetler için **Maili Tekrar Aç (`Resend`)** eklendi.
  - Davetli e-postayla Vault'u açan kullanıcıya üst şeritte **"Daveti Kabul Et"** düğmesi, farklı e-postayla açan misafirlere ise **"Davet Kodu Gir (`inv_*`)"** girişi eklendi; kabul edildiğinde kullanıcının sabit `userId`, Display Name, Username ve İmleç Rengi otomatik bağlanıp `status: 'active'` olur.
- **Testler (`tests/team.test.ts`):** E-posta doğrulama, `mailto:` içerik üretimi, yinelenen davet koruması ve tek kullanımlık davet koduyla kabul akışı doğrulandı (62/62 test geçti).

### 2026-12-14 — Vault'a Özel Sistem Üyeler Base'i (`.kalem/members.base` + `BaseView`) (`feat/team-collaboration`)
- **Vault'a Özel Üyeler Base Motoru (`shared/membersBase.ts`, `shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Bir Vault Ekip Vault yapıldığında kendi içine otomatik olarak **`.kalem/members.base`** YAML Base şeması üretilir (`Tüm Üyeler` Tablo, `Yetkiye Göre` Kanban, `Duruma Göre` Kanban, `Galeri` ve `Liste` görünümleriyle; Markdown dosya ağacını kirletmez).
  - `.kalem/members.json` kayıtları canlı olarak sanal Base satırlarına yansıtılır (`memberToVirtualNote`) ve hücre düzenleme / Kanban sürükle-bırak değişiklikleri (`frontmatterPatchToMemberUpdate`) RBAC yetki kurallarıyla doğrudan `.kalem/members.json`'a yazılır; kullanıcıların eklediği özel Base sütunları `member.customFields` altında kalıcı saklanır.
- **Native `BaseView` Tabanlı `MembersView` & Bases Paneli (`MembersView.tsx`, `BaseView.tsx`, `SideBar.tsx`, `App.tsx`):**
  - `Üyeler` sekmesi artık doğrudan Kalemlique'in kendi `BaseView` motoru üzerinde çalışır (Tablo, Kanban, Galeri, Liste, Filtre, Sıralama, Gruplama, Sütun Sabitleme, Hesaplamalar ve özel sütun ekleme); bir üyeye tıklandığında RBAC korumalı üye düzenleme/avatar/imleç rengi penceresi açılır.
  - Sol **Bases** panelinde Ekip Vault'lar için **`Üyeler` (`TEAM`)** Vault Base'i en üstte birinci sınıf Base olarak listelenir.
- **Testler (`tests/team.test.ts`):** `.kalem/members.base` otomatik üretimi, Kişisel Vault izolasyonu, özel sütun (`customFields`) kalıcılığı ve çift yönlü Base ↔ `members.json` senkronizasyonu doğrulandı (61/61 test geçti).

### 2026-12-14 — Kişisel ↔ Ekip Vault Geçiş Onay Penceresi ("Emin misin?") & Yalnızca Ekip Vault'ta Açılan Ekip Özellikleri (`feat/team-collaboration`)
- **Onay Penceresi (`src/components/common/VaultKindConfirmModal.tsx`):**
  - Hem **Ayarlar → Vaultlar** kartlarındaki doğrudan `Kişisel | Ekip` anahtarı ve profil düzenleme formu, hem de **Ekip & Kimlik** içindeki mod geçişi artık uygulamadan önce **"Emin misin?"** onay penceresi açar ve hangi ayar/özelliklerin değişeceğini (`.kalem/team.json` & `.kalem/members.json`, otomatik Sahip kaydı, yetki kilitleri ve disk koruma bilgisi) açıkça listeler.
- **Kişisel Vault'larda Sıfır Ekip Karmaşası (`SettingsView.tsx`, `TeamSettingsSection.tsx`, `ActivityBar.tsx`, `App.tsx`):**
  - `Ekip & Kimlik` ayar sekmesi, sol aktivite çubuğundaki `@Ekip Gelen Kutusu` & `Üyeler` kısayolları, Gezgin `ÜYELER` bölümü ve üst bar avatar yığını yalnızca **Ekip Vault**'larda görünür; bir Kişisel Vault onaylanarak Ekip Vault yapıldığında tüm bu özellikler anında açılır.
  - Ekip Vault'tan Kişisel Vault'a geçildiğinde `Üyeler` sekmesi, `Rol Önizleme`, `@Gelen Kutusu` ve `Ekip & Kimlik` görünümü otomatik olarak güvenli şekilde kapanır/gezgine döner.

### 2026-12-14 — Marka Güncellemesi: Kalem → Kalemlique
- **Uygulama Kimliği & Paketleme (`package.json`, `.github/workflows/release.yml`, `scripts/patch-macos-dev-bundle.mjs`, `index.html`, `electron/main.ts`, `electron/appMenu.ts`, `electron/updaterService.ts`):**
  - Uygulama adı **Kalemlique** (`app.kalemlique.desktop`, `Kalemlique.app`, `Kalemlique-*` dağıtım paketleri) olarak güncellendi; macOS yerel geliştirme betiği `Electron.app` veya `Kalem.app` paketini otomatik olarak `Kalemlique.app`'e taşır.
  - Eski `Kalem` ve `Terracota` `userData` klasörlerindeki `kalem-config.json`, `kalem-secrets.json` ve `user-profile.json` dosyaları için kesintisiz geriye uyumlu okuma desteği eklendi; mevcut `.kalem/` Vault meta dosyaları ve `UlucKaymak/kalemapp` GitHub güncelleyici bağlantısı korunur.
- **Arayüz & Belgeler (`TitleBar.tsx`, `KalemLogo.tsx`, `CommandPalette.tsx`, `UpdateSettingsSection.tsx`, `ProfileSettingsSection.tsx`, `MembersView.tsx`, `i18n.tsx`, `vaultClient.ts`, `README.md`):**
  - Üst çubuk, komut paleti, güncelleme ayarları, yükleme/hata ekranları ve README **Kalemlique** olarak güncellendi ("Kalem Modu" çizim aracı adı korunarak).

### 2026-12-14 — Global Kullanıcı Profili (`userId` + `@username`), RBAC Yetki Kilidi & Katılım İsteği Akışı (`feat/team-collaboration`)
- **2 Katmanlı Kimlik Modeli (`shared/types.ts`, `electron/main.ts`, `electron/vaultService.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Uygulama genelinde tek sabit kimlik (**`userData/user-profile.json`** — değişmez `usr_*` `userId`, `@username`, `displayName`, `email`, `title`, `color`) eklendi (`user:get-profile`, `user:save-profile`).
  - Team Vault açıldığında aktif kullanıcı `userId` → `email` → `@username` önceliğiyle o Vault'un `.kalem/members.json` listesinde otomatik tanınır; yeni bir Vault Ekip Vault'a çevrildiğinde kullanıcı otomatik ilk **Sahip (`owner`)** olarak bağlanır; Global Profil güncellemeleri bağlı Vault üyesine otomatik yansır.
- **Merkezi RBAC Yetki Motoru & Salt-Okunur Kilidi (`shared/permissions.ts`, `WorkspaceContext.tsx`, `NoteEditor.tsx`, `BaseView.tsx`, `CanvasView.tsx`, `SideBar.tsx`, `App.tsx`):**
  - `resolveVaultIdentity`, `roleCan` ve `canManageTargetMember` ile tam yetki matrisi kuruldu: `viewer` / `guest` / `pending` / `archived` rollerinde TipTap (`editable={false}`), başlık, Raw Markdown, Base kayıt oluşturma/düzenleme, Canvas düzenleme, Kalem (Ink) çizimi ve sol gezgin oluşturma butonları salt-okunur kilidine alınır; `editor` üye/ekip ayarlarını değiştiremez; `admin` `owner` üyelerine dokunamaz.
  - Bilinmeyen kullanıcılar paylaşılan bir Team Vault'u **Salt-Okunur Misafir** olarak açar ve tek tıkla **"Katılım İsteği Gönder"** (`team:request-join` → `status: 'pending'`) gönderebilir; `owner`/`admin` üyeler **`MembersView`** içinden tek tıkla Düzenleyici/İzleyici olarak onaylayabilir veya reddedebilir.
  - `owner`/`admin` kullanıcılar için canlı **"Rol Önizleme (Role Preview)"** anahtarı ve üst durum şeridi eklendi.
- **Ayarlar → Profilim (`ProfileSettingsSection.tsx`, `SettingsView.tsx`, `MembersView.tsx`):**
  - Kopyalanabilir sabit `userId`, `@username`, ad, e-posta, varsayılan ünvan, avatar/imleç rengi ve aktif Vault'taki çözümlenen yetki rozeti eklendi.
- **Testler (`tests/permissions.test.ts`, `tests/team.test.ts`):** `userId`/email/handle öncelikli kimlik eşleştirme, 4 rol yetki matrisi, misafir/bekleyen/arşivli salt-okunur davranış, rol önizleme güvenlik sınırı, hedef üye hiyerarşisi ve katılım isteği/onay akışı doğrulandı (59/59 test geçti).

### 2026-12-14 — Vault Bazlı `.kalem/members.json` Member Sistemi, Yetki Rolleri & Tam Sayfa Üyeler Sekmesi (`feat/team-collaboration`)
- **Vault Başına `.kalem/members.json` Depolama Motoru (`shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Her Ekip Vault'unun kendi üye dizinini Markdown dosya ağacını, Graph View'ı ve aramayı kirletmeden `.kalem/members.json` dosyasında sakladığı yapısal mimariye geçildi (eski `Üyeler/*.md` notları olan Vault'lar için kesintisiz geriye uyumluluk korundu).
  - Tam üye şeması: sabit `mem_*` UUID kimliği, benzersiz `@handle`, yetki rolü (`owner` / `admin` / `editor` / `viewer`), ünvan (`role`), e-posta, avatar görseli (`_assets/`), vurgu rengi, yaşam döngüsü durumu (`active` / `invited` / `archived`) ve katılım zamanı (`joinedAt`).
  - İlk üye otomatik **Sahip (`owner`)** olur; son aktif Sahip'i düşürmeye, arşivlemeye veya silmeye karşı güvenlik kilidi ve çakışan `@handle` koruması eklendi.
  - Yetkilendirilmiş çoklu Vault IPC (`team:list-members`, `team:create-member`, `team:update-member`, `team:delete-member`) eklendi.
- **Sadece Team Vault'larda Görünen Üye Arayüzü (`MembersView.tsx`, `MemberAvatar.tsx`, `TitleBar.tsx`, `ActivityBar.tsx`, `SideBar.tsx`, `TabBar.tsx`, `SettingsView.tsx`, `TeamSettingsSection.tsx`, `App.tsx`):**
  - **Tam Sayfa `Üyeler` Sekmesi (`MembersView`):** Arama, yetki rolü & durum (`Aktif / Tümü / Arşiv`) filtreleri, yerel *"Bu Cihazda Aktif"* kimlik şeridi, özel avatar görseli yükleme + 7 renk paleti, satır içi yetki değiştirme, arşivle/geri yükle (geçmiş yazarlık izini koruyarak) ve yetki rolleri referansı.
  - **Üst Başlık Çubuğu (`TitleBar`):** Team Vault'larda sağ üstte aktif üyelerin üst üste binen avatar yığını (`+N` taşma göstergesiyle); tıklayınca doğrudan `Üyeler` sekmesini açar.
  - **Sol Gezgin & Aktivite Çubuğu (`SideBar`, `ActivityBar`):** Yalnızca Team Vault'larda Explorer altında açılır-kapanır **`ÜYELER`** bölümü (hızlı `+` ekleme + yetki rozetleri) ve ActivityBar'da `Üyeler` sekme kısayolu; Kişisel Vault'larda tamamen gizlenir.
  - **`@Mention` & Yazarlık Entegrasyonu (`NoteEditor.tsx`, `CanvasRichTextEditor.tsx`, `MentionPopup.tsx`, `BasePropertyCell.tsx`):** Arşivlenmiş üyeler yeni `@mention`/`person` seçim listelerinden gizlenirken geçmiş `created_by`/`last_edited_by` kayıtlarında çözümlenmeye devam eder; üye çiplerine tıklamak ilgili üyeyi `Üyeler` sekmesinde vurgulayarak açar.
- **Testler (`tests/team.test.ts`):** Vault başına `.kalem/members.json` izolasyonu, `.md` ağacının temiz kalması, otomatik ilk Sahip, son Sahip kilidi, arşivleme, `@handle` çakışma kontrolü ve eski üye notu uyumluluğu doğrulandı (52/52 test geçti).

### 2026-12-14 — Ekip & Kimlik Yönetimi (Faz 1: Team Vault, Üye Dizini & Otomatik Yazarlık — `feat/team-collaboration`)
- **Vault İçi Ekip Yapılandırması & Üye CRUD Motoru (`shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - `.kalem/team.json` sidecar yapılandırması (`enabled`, `teamName`, `membersFolder`, `autoAuthorMetadata`) eklendi; Git/Syncthing/iCloud üzerinden paylaşılan bir Vault klasörü açıldığında Ekip Vault modu otomatik algılanır.
  - Her ekip üyesini yapılandırılmış klasörde (`Üyeler/` veya `Members/`) standart `.md` profil notu (`type: member`, `handle`, `role`, `email`, `color`, `icon`) olarak oluşturan, benzersiz `@handle` üreten, gövde içeriğini koruyarak güncelleyen (isim değiştiğinde `[[Wikilink]]` güncellemesiyle yeniden adlandıran) ve silen uçtan uca IPC + tarayıcı önizleme motoru eklendi (`team:get-config`, `team:save-config`, `team:create-member`, `team:update-member`, `team:delete-member`).
- **Otomatik `created_by` & `last_edited_by` Yazarlık Takibi (`src/lib/memberUtils.ts`, `shared/baseEngine.ts`, `src/App.tsx`, `BasePropertyCell.tsx`, `PropertiesBar.tsx`):**
  - Cihaza ve Vault'a özel **"Ben Kimim?"** kimliği (`kalem_current_user:<vaultPath>`) üzerinden not/Base kaydı oluşturma ve kaydetmede `created_by` / `last_edited_by` frontmatter alanları otomatik işlenir (anonim kişisel Vault'larda frontmatter'ı kirletmez).
  - `BasePropertyCell` içinde `person`, `created_by` ve `last_edited_by` hücreleri gerçek üye adı, renkli baş harf avatarı ve tıklanabilir profil bağlantısıyla yenilendi; Türkçe/özel sütun adlarında (`olusturan` / `son_duzenleyen`) otomatik `created_by`/`last_edited_by` çözümlemesi eklendi.
- **Ayarlar → Ekip & Kimlik + Vault Modu Geçişi (`TeamSettingsSection.tsx`, `SettingsView.tsx`, `SideBar.tsx`):**
  - Ayarlara yeni **Ekip & Kimlik (`team`)** kategorisi eklendi: Kişisel ↔ Ekip Vault geçişi, Ekip Adı / Üyeler klasörü / otomatik yazarlık anahtarı, yerel cihaz kimliği seçici ve tam üye dizini yönetimi (`+ Üye Ekle`, düzenle, profil notunu aç, güvenli sil).
  - **Ayarlar → Vaultlar** kartlarına `Kişisel / Ekip` rozetleri ve düzenleme formunda doğrudan tür geçişi eklendi.
  - Sol **`@` Ekip & Gelen Kutusu (`SideBar.tsx`)** paneli tam TR/EN i18n desteği, hızlı `+ Üye Ekle` formu, Ayarlar → Ekip kısayolu ve tıklanabilir **Ekip Üyeleri** listesiyle yenilendi.
- **Testler (`tests/team.test.ts`):** `.kalem/team.json` kalıcılığı, üye CRUD + çakışan handle ayrıştırma + gövde koruma, otomatik yazarlık ve yerelleştirilmiş `created_by`/`last_edited_by` çözümlemesi birim/entegrasyon testleriyle doğrulandı (50/50 test geçti).

### 2026-12-14 — Wikilink HTML Entity Çift Kaçış (`&amp;`) ve macOS NFD/NFC Çözümleme Düzeltmesi
- **Markdown → HTML Dönüşümü (`src/lib/markdown.ts`):**
  - `[[Wikilink]]` ve `@[Mention]` ifadeleri `marked.parse` öncesinde (kod blokları ve satır içi kod aralıkları korunarak) işlenecek şekilde güncellendi; son işleme adımına da HTML entity çözümleme (`decodeHtmlEntities`) eklenerek `&` → `&amp;amp;` çift kaçış hatası ve tırnak/kesme (`&#39;`) kırılmaları tamamen giderildi.
  - Tablo içi kaçışlı alias sözdizimi (`[[Hedef\|Etiket]]`) desteği eklendi.
- **Unicode NFC/NFD & Alt Klasör Wikilink Çözümlemesi (`shared/frontmatter.ts`, `electron/vaultService.ts`, `src/lib/vaultClient.ts`, `src/App.tsx`, `WikilinkNode.tsx`, `InspectorPanel.tsx`, `GraphView.tsx`, `CanvasRichTextEditor.tsx`, `WikilinkPopup.tsx`):**
  - Ortak `decodeHtmlEntities`, `parseWikilinkInner`, `normalizeNoteMatchKey`, `resolveNoteByTarget` ve `resolveBaseByTarget` yardımcıları eklendi; macOS dosya sisteminden gelen NFD Türkçe dosya adları (`ş`, `ç`, `ğ`, `ö`, `ü`, `İ`) ile NFC wikilink'ler ve alt klasörlerdeki mevcut sayfalar tüm görünümlerde (Editör, Backlinks, Problems, Graph, Inspector, Canvas, Wikilink Popup) tutarlı biçimde eşleştirildi.
  - `handleNavigateWikilink` ve Problems panelindeki `onCreateMissingNote` akışı, yeni sayfa oluşturmadan önce Vault'u tazeleyip mevcut bir sayfa varsa yenisini oluşturmak yerine var olanı açacak şekilde sertleştirildi.
- **Testler (`tests/core.test.ts`):**
  - `&`, `'`, `"`, tablo alias'ları, macOS NFD/NFC Türkçe adları ve alt klasör backlink çözümlemesi için regresyon testleri eklendi.

### 2026-12-14 — Ayarlar Kategori Sıralaması & Tekilleştirme Güncellemesi
- **Ayarlar Arayüzü (`src/components/vscode/SettingsView.tsx`, `src/lib/i18n.tsx`):**
  - Ayarlar sekmesindeki kategori sırası `Workbench` → `Vault` → `Interface` → `Templates` → `Shortcuts` → `Updates` olacak şekilde güncellendi.
  - Ayarlar üst başlığındaki yinelenen **Ayarlar Klasörünü Aç** (`userData`) butonu kaldırıldı; kullanıcı ayarları klasörü bölümü yalnızca **Vault** sekmesi içinde bırakıldı.

### 2026-12-14 — İmzasız (Unsigned) Beta Kurulum Rehberi & Opsiyonel Notarization Hazırlığı
- **Release Workflow & Güncelleme Arayüzü (`.github/workflows/release.yml`, `src/components/vscode/UpdateSettingsSection.tsx`):**
  - GitHub Release açıklamalarına otomatik olarak macOS (`xattr -cr /Applications/Kalem.app`), Windows (SmartScreen) ve Linux (`chmod +x`) ilk kurulum notları eklendi; ileride Apple Developer sertifika secrets'ları (`CSC_LINK`, `APPLE_ID` vb.) eklendiğinde otomatik imzalama/notarization devreye girecek şekilde hazırlandı.
  - Uygulama içi güncelleme paketi indirildiğinde tek tıkla kopyalanabilir `xattr -cr /Applications/Kalem.app` rehber kutusu eklendi.

### 2026-12-14 — Çapraz Platform GitHub Actions Release Sertleştirmesi (macOS, Windows, Linux)
- **`package.json` & `.github/workflows/release.yml`:**
  - Linux `.deb` paketlemesinin Ubuntu CI üzerinde hatasız çalışması için `author`, `homepage`, `repository` ve `linux.maintainer` alanları eklendi.
  - Tüm platformlar için standart çıktı dosya adları (`Kalem-${version}-mac-${arch}`, `Kalem-${version}-win-${arch}`, `Kalem-${version}-linux-${arch}`), macOS `arm64 + x64` (`.dmg` + `.zip`), Windows NSIS `.exe` ve Linux `.AppImage + .deb` hedefleri yapılandırıldı.
  - GitHub Actions `workflow_dispatch` üzerinden manuel Mac/Windows/Linux build (isteğe bağlı `publish_release` anahtarıyla) desteği eklendi.

### 2026-12-14 — GitHub Hız Limiti / Private Repo Yedeklemesi, Keychain Token & `electron-builder` Paketleme
- **Çok Katmanlı Güncelleme Yedeklemesi (`electron/updaterService.ts`, `electron/main.ts`, `shared/types.ts`):**
  - `api.github.com` 403 hız limiti (örn. iCloud Private Relay / paylaşımlı IP) veya özel (private) repo durumunda otomatik yedekleme eklendi: açık repolarda sıfır limitli `/releases.atom` + `expanded_assets` ayrıştırıcısı, yerel Git çalışma alanında ise mevcut Git kimliğiyle `git ls-remote --tags origin` ve `git fetch origin main`.
  - İşletim sistemi şifreli anahtar deposu (`safeStorage` → macOS Keychain / Windows DPAPI) üzerinden opsiyonel **GitHub Erişim Anahtarı (Token)** desteği ve private release varlıkları için `api.github.com` (`Accept: application/octet-stream`) indirme desteği eklendi.
  - Sade `-beta` etiket biçimi (`v0.1.0`, `v0.1.0-beta`, `v0.1.1-beta`) için SemVer 2.0 testleri ve arayüz metinleri güncellendi (`tests/updater.test.ts` — 44/44 test).
- **Paketleme (`package.json`, `UpdateSettingsSection.tsx`):**
  - `electron-builder` `devDependencies` içine eklendi ve `release/` çıkış klasörüne gerçek macOS `.dmg`/`.zip` paketleme doğrulaması yapıldı.

### 2026-12-14 — Stable / Beta / Dev (`main`) Sürüm Kanalları & Otomatik GitHub Releases Pipeline
- **Kanal Tabanlı Güncelleme Motoru (`shared/types.ts`, `electron/updaterService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - **Stable (`Kararlı` — varsayılan):** Yalnızca `draft: false` ve `prerelease: false` olan resmi GitHub Releases yayınlarını denetler; geliştirme commit'lerini asla çekmez.
  - **Beta (`Ön İzleme`):** Hem `prerelease: true` (`v0.2.0-beta.1` vb.) hem de daha yeni kararlı sürümleri kapsar; tam **SemVer 2.0** pre-release karşılaştırması (`0.2.0 > 0.2.0-rc.1 > 0.2.0-beta.10 > 0.2.0-beta.2`) uygular.
  - **Dev (`main`):** Yalnızca yerel `.git` kaynak çalışma alanında görünür (`canUseDevChannel: true`), paketlenmiş uygulamalarda tamamen gizlenir ve güvenlik gereği **yalnızca `origin/main`** dalından çeker (`main` dışındaki dallarda otomatik çekmeyi engeller).
- **Ayarlar → Güncellemeler Arayüzü (`src/components/vscode/UpdateSettingsSection.tsx`, `src/components/vscode/SettingsView.tsx`, `src/App.tsx`):**
  - Kanal seçici kartlar (`Kararlı`, `Beta`, geliştirici ortamında `Geliştirici (main)`), sürüm notları (release notes), `Beta`/`Stable` rozeti ve platforma uygun tüm kurulum paketlerini tek tıkla indirme düğmeleri eklendi; seçili kanal `kalem_update_channel` olarak saklanır ve geçişte GitHub'ı anında denetler.
- **Otomatik GitHub Actions Yayın Akışı (`.github/workflows/release.yml`, `package.json`):**
  - `v*` tag gönderildiğinde (`v0.2.0-beta.1` → otomatik **Pre-release Beta**, `v0.2.0` → otomatik **Stable Release**) macOS (`.dmg`/`.zip`), Windows (`.exe`) ve Linux (`.AppImage`/`.deb`) kurulum paketlerini derleyip otomatik sürüm notlarıyla GitHub Releases'te yayınlar; `electron-builder` çıktısı `release/` klasörüne ayrıldı.
- **Testler (`tests/updater.test.ts`):**
  - SemVer 2.0 pre-release sıralama, varsayılan kanal çıkarımı, `dev` kanalının paketli uygulamada kısıtlanması ve `Stable` vs `Beta` release filtreleme testleri eklendi (43/43 test geçti).

### 2026-12-14 — Ayarlar Sol Alt Sürüm/Güncelleme Kartını Kaldırma (`SettingsView`)
- **Sade Ayarlar Navigasyonu (`src/components/vscode/SettingsView.tsx`):**
  - Ayarlar sol menüsünün altına sabitlenmiş sürüm/commit/GitHub kontrol kartı kaldırıldı; tüm sürüm, commit ID ve güncelleme kontrolleri yalnızca yukarıdaki ayrı **Güncellemeler (`Updates`)** sekmesinde yer alır.

### 2026-12-14 — Daha Ferah Ayarlar Düzeni & Genişletilmiş Not Şablonu Editörü
- **Ayarlar & Şablon Genişliği (`src/components/vscode/SettingsView.tsx`, `src/components/vscode/TemplateSettingsSection.tsx`):**
  - Ayarlar konteyneri `max-w-4xl` (`896px`) yerine **`max-w-[1360px]`** olarak genişletildi; özellikle **Not Şablonları** master-detail düzeni (`264px` liste + geniş sağ editör), tarih formatı açılır menüsü ve tek satırlık hizalanmış native özellik grid'iyle kırpılmasız ve ferah bir görünüme kavuştu.

### 2026-12-14 — Ayarlar Commit ID Göstergesi & GitHub Otomatik Güncelleme Sistemi
- **Derleme & Git Commit Metaverisi (`scripts/build-meta.mjs`, `scripts/build-electron.mjs`, `vite.config.ts`, `shared/types.ts`, `src/global.d.ts`):**
  - Hem Electron ana sürecine (`esbuild` `define`) hem Renderer/tarayıcı önizlemesine (`vite` `define`) `__KALEM_BUILD_INFO__` gömüldü (`version`, `commitHash`, `shortHash`, `branch`, `commitDate`, `commitMessage`, `dirty`, `repoOwner/Name/Url`, `buildTime`).
  - Masaüstü kaynak/Git çalışma alanında canlı `git rev-parse HEAD` ve çalışma ağacı durumu okunur; paketlenmiş uygulamalarda gömülü derleme metaverisi ve GitHub Releases kanalı kullanılır.
- **GitHub Öz-Güncelleme Motoru (`electron/updaterService.ts`, `electron/main.ts`, `electron/preload.ts`, `scripts/dev.mjs`, `src/lib/vaultClient.ts`):**
  - `app:get-build-info`, `updater:check`, `updater:apply`, `updater:relaunch`, `app:open-external-url` IPC kanalları ve canlı ilerleme akışı (`updater:progress`) eklendi.
  - **GitHub Karşılaştırma & Denetleme:** GitHub REST API (`/commits/<branch>`, `/compare/<sha>...<branch>`, `/releases/latest`) üzerinden geride/ileride/ayrışmış commit sayısını ve gelen commit listesini çeker; yerel push edilmemiş commit'lerde otomatik `git fetch` + `git rev-list` yedeklemesi yapar.
  - **Kendi Kendini Güncelleme:** Git çalışma alanında `git fetch` → `git pull --ff-only` → gerekirse (`package.json`/`package-lock.json` değiştiyse) `npm install` → `npm run build` → temiz yeniden başlatma (`app.relaunch()` veya `dev.mjs` exit code `42` ile otomatik yeniden başlatma) uygular; commit edilmemiş yerel değişiklik varsa veri kaybını önlemek için güvenli `git stash` onayı ister. Paketlenmiş modda platforma uygun GitHub Release kurulum paketini yalnızca doğrulanmış `https://github.com` / `githubusercontent.com` alan adlarından canlı ilerleme ile indirip açar.
- **Ayarlar Arayüzü (`src/components/vscode/SettingsView.tsx`, `src/components/vscode/UpdateSettingsSection.tsx`, `src/App.tsx`, `src/lib/i18n.tsx`):**
  - Ayarlar sol menüsünün altına sürüm, branch, kopyalanabilir monospace **Commit ID** ve canlı GitHub güncelleme durum kartı sabitlendi.
  - Yeni **Güncellemeler / Updates** sekmesi eklendi: gelen GitHub commit listesi, tek tık güncelle & yeniden derle, canlı ilerleme çubuğu, açılır-kapanır güncelleme günlüğü, yeniden başlatma düğmesi ve açılışta otomatik güncelleme denetimi tercihi.
- **Testler (`tests/updater.test.ts`):**
  - GitHub URL ayrıştırma, semver karşılaştırma, platform/mimari bazlı release varlık seçimi, `npm install` tetikleme algılama, HTTPS GitHub indirme URL doğrulama ve canlı/paketlenmiş `getAppBuildInfo` birim testleri eklendi.

### 2026-12-14 — Daha Geniş & Sürüklenebilir Hero Kapak Görselleri (`NoteEditor`)
- **Genişletilmiş Varsayılan Hero Yüksekliği (`src/components/editor/NoteEditor.tsx`):**
  - Sayfa kapak görsellerinin varsayılan yüksekliği sabit `208px` (`h-52`) yerine viewport'a uyumlu **`clamp(300px, 38vh, 440px)`** olarak genişletildi (Side Peek / kompakt görünümde `220px`); The Met Museum ve özel görsellerin çok daha büyük bir bölümü kesilmeden görünür.
  - Kapak alt kenarına sürükleyerek yükseklik ayarlama tutamacı (`180px` – `680px`, `frontmatter.coverHeight` olarak kaydedilir; çift tıkla varsayılana döner) eklendi.

### 2026-12-14 — İçi Dolu (Filled) Material İkonlar
- **Dolu İkon Stili (`src/styles/terracotta.css`, `src/components/common/AppIcon.tsx`, `src/components/vscode/SideBar.tsx`, `src/components/vscode/TabBar.tsx`):**
  - Material Symbols Rounded değişken font ekseni `'FILL' 1, 'wght' 400` olarak güncellendi; tüm sayfa, Base, şablon, callout, komut paleti ve ikon seçici (`IconPickerPopover`) ikonları artık içi dolu (filled) görünür.
  - Sol Gezgin klasör/canvas ikonları ve Sekme Çubuğu (`TabBar`) sekme ikonları da tutarlı biçimde dolu Material ikonlarıyla eşleştirildi.

### 2026-12-14 — İşletim Sistemi "Open With Kalem" (Birlikte Aç) & Dosya Aç (`⌘O`)
- **Dosya İlişkilendirmeleri (`package.json`, `scripts/patch-macos-dev-bundle.mjs`):**
  - `electron-builder` yapılandırmasına ve macOS geliştirme paketi yamasına `.md`, `.markdown`, `.mdown`, `.mkd`, `.canvas`, `.base` dosyaları ile klasörler için `fileAssociations` ve `CFBundleDocumentTypes` tanımları eklendi; Finder'da sağ tık → **Birlikte Aç (Open With) → Kalem** ve Dock üzerine bırakma desteklenir.
- **Akıllı Açılış & Tek Örnek Kilidi (`electron/openWith.ts`, `electron/main.ts`, `electron/preload.ts`, `shared/types.ts`):**
  - `app.requestSingleInstanceLock()`, `second-instance`, soğuk başlatma `process.argv` ve macOS `open-file` olayları yakalanarak kuyruklanır ve pencere hazır olduğunda otomatik açılır.
  - Açılan dosya aktif Vault içindeyse doğrudan sekmede açılır; kayıtlı başka bir Vault içindeyse ilgili Vault'a geçilip açılır; herhangi bir Vault dışındaki bağımsız `.md`/`.markdown`/`.canvas` dosyaları ise yalnızca main sürecinin yetkilendirdiği `ext::` kimliğiyle aktif Vault'u bozmadan ayrı sekmede düzenlenip atomik olarak diske kaydedilir.
- **Menü & Kısayol (`electron/appMenu.ts`, `src/App.tsx`, `SettingsView.tsx`):**
  - **Dosya → Dosya Aç… (`⌘O`)** menü öğesi ve klavye kısayolu eklendi; `tests/core.test.ts` içinde hedef sınıflandırma, Vault kapsama ve harici dosya okuma/yazma testleri eklendi.

### 2026-12-14 — Ayarlarda Yeni Not Şablonları & Native Zaman/Özellik Motoru
- **Şablon Motoru ve Hazır Şablonlar (`src/lib/noteTemplates.ts`):**
  - 6 hazır şablon eklendi: **Boş Not**, **Haftalık Toplantı Notu** (ISO hafta `YYYY-Wxx`), **Anlık Not** (günlük & saatlik `YYYY-AA-GG SS:DD`), **Hatırlatma** (hedef tarih + öncelik + tamamlandı kutusu), **Günlük Not** (hafta günü + enerji + gün sonu toggle) ve **Saatlik Odak Kaydı** (saat dilimi `YYYY-AA-GG SS:00` + süre).
  - **7 Oluşturulma Zamanı (`created`) Formatı:** `Günlük`, `Günlük & Saatlik`, `Saat Dilimi`, `Haftalık (ISO)`, `Aylık`, `Okunabilir Tarih` ve `Ekleme (none)`; dinamik başlık/içerik/özellik değişkenleri (`{{date}}`, `{{time}}`, `{{hour}}`, `{{datetime}}`, `{{week}}`, `{{weekday}}`, `{{month}}`, `{{tomorrow}}`, `{{next_week}}`).
  - Şablonlar otomatik `#etiket` ve native sayfa özelliklerini (`_props`: `created_time`, `status`, `priority`, `select`, `date`, `checkbox`, `person`, `url`, `number`, `relation`) doğrudan `PropertiesBar` içinde yerel olarak açar.
- **Ayarlar & Hızlı Erişim (`SettingsView.tsx`, `TemplateSettingsSection.tsx`, `NewPageQuickMenu.tsx`, `CommandPalette.tsx`, `App.tsx`):**
  - Ayarlara **Not Şablonları** sekmesi eklendi: varsayılan `⌘N` şablonu seçimi, özel şablon oluşturma/çoğaltma/silme, ikon seçici, dinamik değişken çipleri, etiket ve native özellik düzenleyici, canlı çıktı önizleme ve tek tıkla **"Not Aç"** düğmesi.
  - Şablonlar ayrıca Yeni Sayfa açılır menüsünden (`NewPageQuickMenu`), Komut Paletinden (`⌘⇧P`) ve boş sekme kısayollarından tek tıkla başlatılabilir.
- **Testler (`tests/core.test.ts`):**
  - Tüm `created` zaman biçimleri, hazır şablon değişken/özellik üretimi ve disk üzerinde frontmatter kalıcılığı birim testleriyle doğrulandı.

### 2026-12-14 — Birinci Sınıf `.base` YAML Veritabanı Dosyaları
- **`.base` Dosya Motoru (`shared/types.ts`, `shared/baseEngine.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Yeni oluşturulan tüm veritabanları artık doğrudan Vault içinde insan tarafından okunabilir YAML biçiminde `<Ad>.base` dosyası olarak saklanır (`name`, `icon`, `description`, `sourceFolder`, `properties`, `views`, `activeViewId`).
  - `sourceFolder` desteğiyle bir `.base` dosyası kendi kayıt klasöründeki (veya boş bırakıldığında tüm Vault'taki) `.md` notlarını sorgulayabilir; eski `.kalem-base.json` / `.terracota-base.json` / `.terracota-db.json` klasör tabanlı veritabanları kayıpsız biçimde taranmaya devam eder.
  - `db:rename` ve `db:delete` IPC kanalları eklendi; `.base` dosyasını yeniden adlandırmak veya silmek bağlı `.md` kayıt klasörünü korur.
- **Gezgin & Base Arayüzü (`SideBar.tsx`, `App.tsx`, `BaseView.tsx`, `PropertiesBar.tsx`, `BasePropertyCell.tsx`, `BaseFilterSortBar.tsx`, `BaseColumnHeaderMenu.tsx`, `InlineBaseNode.tsx`):**
  - `.base` dosyaları Sol Gezginde `BASE` rozetli birinci sınıf dosya öğesi olarak listelenir; satır içi yeniden adlandırma, Finder/Dosya Yöneticisinde gösterme, klasör sağ tıkından **Yeni Base (.base)** oluşturma ve silme desteklenir.
  - İlişki (`relation`), filtreler, gömülü Inline Base blokları ve `[[Wikilink]]` yönlendirmesi hem `.base` dosya kimliklerini (`Projeler.base`) hem de kaynak klasör adlarını (`Projeler`) sorunsuz çözümler.
- **Testler (`tests/core.test.ts`):**
  - `.base` YAML serileştirme/ayrıştırma, oluşturma, tarama, güncelleme, yeniden adlandırma, silme, ilişki çözümleme ve eski `.kalem-base.json` geriye uyumluluk testleri eklendi (32/32 test geçti).

### 2026-12-14 — Ayarlardan Kullanıcı Ayarları Klasörünü Açma (`userData`)
- **Electron IPC & API (`electron/main.ts`, `electron/preload.ts`, `shared/types.ts`, `src/lib/vaultClient.ts`):**
  - `app:get-user-data-path` ve `app:open-user-data-folder` IPC kanalları eklendi; `app.getPath('userData')` klasörünü yerel dosya yöneticisinde (`shell.openPath`) doğrudan açar.
- **Ayarlar Arayüzü (`src/components/vscode/SettingsView.tsx`, `src/App.tsx`, `src/lib/i18n.tsx`):**
  - Ayarlar üst başlığına tek tıkla erişilen **Ayarlar Klasörünü Aç / Open User Settings Folder** düğmesi ve **Kayıtlı Vaultlar** sekmesinin altına tam disk yolunu gösteren **Kullanıcı Ayarları Klasörü / User Settings Folder** kartı eklendi.

### 2026-12-14 — Minimal Varsayılan Starter Vault (Tek Markdown Rehber — TR/EN)
- **Tek Dosyalık, Dil Duyarlı Başlangıç Vault'u (`electron/starterVault.ts`, `electron/vaultService.ts`, `electron/main.ts`, `src/lib/vaultClient.ts`, `src/App.tsx`):**
  - Yeni / boş Vault kurulumunda oluşturulan çok klasörlü örnek veri seti (`Üyeler`, `Projeler`, `Görevler`, `Günlükler` ve demo notlar) kaldırılarak yalnızca tek bir ağırbaşlı, etiketsiz başlangıç notuna indirildi: İngilizcede **`Introduction.md`**, Türkçede **`Giriş.md`**.
  - Başlangıç notu; lokal öncelikli markdown editörü yapısı, `/` blok menüsü, `[[Not]]` + Graph View (`⌘G`), `#etiket` & `@`, Bases & `.canvas`, Kalem Modu (`⇧⌘D`) ve temel kısayolları kırık bağlantı oluşturmadan birkaç satırda özetler.
  - `tests/core.test.ts` içinde hem `en` (`Introduction.md`) hem `tr` (`Giriş.md`) varsayılan Vault kurulumunun etiketsiz tek `.md` dosyası ve sıfır kırık bağlantı ürettiğini doğrulayan birim testi eklendi.

### 2026-12-14 — Arayüz Düzenleme: Yeni Canvas, Yeni Base & Yeni Klasör Buton Konumları
- **Tüm Hızlı Oluşturma Butonları İçin Bağımsız Konum Dropdown'ları (`src/lib/interfacePrefs.ts`, `SettingsView.tsx`, `TitleBar.tsx`, `ActivityBar.tsx`, `SideBar.tsx`, `TabBar.tsx`, `App.tsx`):**
  - `Yeni Sayfa` butonuna ek olarak **Yeni Canvas**, **Yeni Base** ve **Yeni Klasör** butonları da 5 arayüz alanında (`Üst Başlık Çubuğu`, `Sol Aktivite Çubuğu`, `Sol Gezgin Üst Çubuğu`, `Sekme Çubuğu`, `Sağ Alt Yüzer Buton`) bağımsız olarak çoklu seçim dropdown'larıyla açılıp kapatılabilir.
  - Sağ alt yüzer alanda birden fazla buton seçildiğinde otomatik olarak kompakt bir yüzer hızlı oluşturma çubuğu (dock) oluşur.

### 2026-12-14 — Sadeleştirilmiş Ayarlar Menüsü (`ActivityBar`)
- **Minimal Ayarlar Popover'ı (`src/components/vscode/ActivityBar.tsx`):**
  - Sol alt Ayarlar dişli ikonuna tıklandığında açılan 8 öğeli kalabalık menü sadeleştirilerek yalnızca 4 temel öğeye indirildi: **Ayarlar (`⌘,`)**, **Arayüz Düzenleme**, **Klavye Kısayolları** ve **Komut Paleti (`⌘⇧P`)**.

### 2026-12-14 — Sayfa Özelliklerine Tıklayıp Düzenleme ve Silme (`PropertiesBar`)
- **Özellik Düzenleme & Silme Menüsü (`src/components/editor/PropertiesBar.tsx`):**
  - Hem Base sayfalarında hem bağımsız `.md` sayfalarında herhangi bir özellik adına tıklandığında (veya sağ tıklandığında) portallanmış Notion tarzı düzenleme paneli açılır (`PropertyEditPopover`).
  - Özellik adı anında yeniden adlandırılabilir, **Tür** satırından 22 Notion özellik tipi arasında geçiş yapılabilir (sayı biçimi, formül, hedef Base, ID öneki, düğme etiketi ve açıklama dahil), özellik çoğaltılabilir veya tek tıkla silinebilir.

### 2026-12-14 — Ayarlar: Arayüz Düzenleme (Dropdown Tercihleri & Yeni Sayfa Buton Konumları)
- **Arayüz Düzenleme Ayarları (`src/lib/interfacePrefs.ts`, `src/components/vscode/SettingsView.tsx`):**
  - Ayarlara özel **`Arayüz Düzenleme` (`interface`)** kategorisi ve her tercih için portallanmış VS Code açılır menü (`SettingsDropdown` / `SettingsMultiDropdown`) bileşenleri eklendi; tüm tercihler `localStorage` (`kalem_ui_layout_prefs`) üzerinde kalıcı saklanır ve **Varsayılanlara Sıfırla** düğmesiyle tek tıkta sıfırlanabilir.
- **Yeni Sayfa Buton Konumları & Eylemi (`TitleBar.tsx`, `ActivityBar.tsx`, `SideBar.tsx`, `TabBar.tsx`, `NewPageQuickMenu.tsx`, `App.tsx`):**
  - **5 Arayüz Konumu:** `Üst Başlık Çubuğu`, `Sol Aktivite Çubuğu`, `Sol Gezgin Üst Çubuğu`, `Sekme Çubuğu` ve `Sağ Alt Yüzer Buton` — çoklu seçim dropdown'u ile istenen kombinasyon açılıp kapatılabilir.
  - **Varsayılan Eylem:** `Yeni Not (.md)`, `Yeni Canvas (.canvas)` veya tıklanan düğmenin yanında açılan **Tür Seçim Menüsü (`NewPageQuickMenu`: Not / Canvas / Base / Klasör)**.
  - **Ek Arayüz Dropdown Tercihleri:** Sekme Çubuğu `(+)` konumu (`Sağ Aksiyonlar` / `Sekmelerin Yanında` / `Her İkisi`), Üst Başlık Arama Alanı (`Tam` / `Kompakt` / `Gizli`), Sekme Aksiyonları (`Tümü` / `Temel` / `Minimal`), Breadcrumbs (`Göster`/`Gizle`), Gezgin Açık Sekmeler (`Göster`/`Gizle`), Sol Aktivite Çubuğu (`Görünür`/`Gizli — Odak Modu`) ve Arayüz Yoğunluğu (`Rahat`/`Kompakt`).

### 2026-12-14 — Açık Kaynak Motor Yükseltmeleri (`perfect-freehand`, `yaml`, `lowlight`, `minisearch`, `d3-force`)
- **Mürekkep & Kaligrafi Motoru (`perfect-freehand` → `src/lib/inkEngine.ts`, `src/components/common/InkToolbar.tsx`):**
  - El yapımı basınç şeridi yerine endüstri standardı `perfect-freehand` motoruna geçildi; hem Apple Pencil/Wacom donanım basıncında hem fare/trackpad çizimlerinde hız tabanlı doğal incelme ve pürüzsüz kaligrafik uçlar sağlandı.
- **Tam YAML 1.2 Frontmatter Ayrıştırıcısı (`yaml` → `shared/frontmatter.ts`):**
  - Regex tabanlı frontmatter parser yerine gerçek YAML 1.2 (`yaml`) ayrıştırıcısı/serileştiricisine geçildi; çok satırlı metin blokları (`|`/`>`), yorumlar, özel karakterli başlıklar ve Obsidian eklenti metaverileri hatasız okunup yazılır.
- **Kod Bloğu Sözdizimi Renklendirmesi (`@tiptap/extension-code-block-lowlight` + `lowlight` → `CodeBlockNode.tsx`, `terracotta.css`):**
  - Hem `NoteEditor` hem `CanvasRichTextEditor` içindeki kod bloklarına 35+ dilde (TypeScript, JS, Python, GDScript, C#, C++, Rust, Go, SQL, YAML, Bash vb.) Açık/Koyu temaya otomatik uyumlu canlı sözdizimi renklendirmesi eklendi.
- **Bulanık & Ağırlıklı Tam Metin Arama (`minisearch` → `src/lib/searchEngine.ts`, `CommandPalette.tsx`, `SideBar.tsx`):**
  - Türkçe karakter normalleştirmeli (`gorev` ↔ `Görev`), yazım hatası toleranslı (fuzzy) ve başlık/etiket öncelikli `MiniSearch` indeksine geçildi.
- **Barnes-Hut $O(N \log N)$ Grafik Fiziği (`d3-force` → `src/components/graph/GraphView.tsx`):**
  - El yapımı $O(N^2)$ itme döngüsü yerine `d3-force` (quadtree itme, çakışma önleme `forceCollide`, yumuşak durulma/alpha cooling) bağlandı; büyük Vault'larda akıcı 60 FPS ve durulduğunda sıfıra yakın CPU tüketimi sağlandı.

### 2026-12-14 — Görsel Kırpma (Crop) ve Alt Metin (Caption) Düzenleme
- **Etkileşimli Kırpma Modalı & Tahribatsız Görsel Çizici (`src/components/common/ImageCropModal.tsx`):**
  - 4 köşe + 4 kenar tutamacı, orta sürükleme, üçler kuralı kılavuz çizgisi ve oran önayarları (`Serbest`, `16:9`, `4:3`, `1:1`, `3:4`, `9:16`) ile 60fps etkileşimli görsel kırpma penceresi eklendi.
  - Kırpma tahribatsız (non-destructive) yüzdelik koordinatlarla saklanır (`Sıfırla` ile istenildiği zaman orijinal görsele dönülebilir; hem yerel `_assets/` hem uzak `https://` görsellerde CORS sorunu olmadan çalışır).
- **Sayfa Görselleri & Markdown Kalıcılığı (`src/components/editor/extensions/ImageBlockNode.tsx`, `src/lib/markdown.ts`):**
  - Görsel üzerindeki araç çubuğuna **Kırp** ve **Alt metin** düğmeleri eklendi; alt metin girişi ProseMirror olaylarından yalıtıldı (`Enter` ile kaydeder, `Esc` ile iptal eder, doğrudan tıklayarak düzenlenir).
  - Kırpma verisi standart Markdown başlık sözdiziminde (`![Alt metin](_assets/ornek.png "crop=10,15,80,70")`) kayıpsız saklanır.
- **Canvas Görsel Kartları (`shared/types.ts`, `src/components/canvas/CanvasView.tsx`):**
  - Canvas üzerine yapıştırılan/bırakılan görseller için seçili üst araç çubuğuna **Kırp** ve **Alt metin** eklendi; kırpma uygulandığında kart yüksekliği yeni orana göre otomatik uyarlanır.

### 2026-12-14 — Paralel Geliştirme Birleştirme & Uyumluluk Düzeltmeleri
- **Eski `Terracota` `userData` & Varlık Geçişi (`electron/main.ts`, `electron/vaultService.ts`, `src/lib/vaultClient.ts`, `src/lib/inkEngine.ts`, `src/components/editor/PropertiesBar.tsx`):**
  - `app.setName('Kalem')` sonrası eski `~/Library/Application Support/Terracota/terracota-config.json` ve `terracota-secrets.json` dosyalarının otomatik okunması sağlandı.
  - Ink sidecar deposu `.kalem/ink/<hash>.json` yoluna taşındı (mevcut `.terracota/ink` dosyalarını şeffaf okuyup yazımda taşıyarak); tarayıcı önizleme asset ve ink ayar anahtarlarına eski `terracota_*` geriye uyumluluğu eklendi ve `PropertiesBar` varsayılan ID öneki `KLM` olarak eşitlendi.
- **Editör, Kapak, Canvas & Çoklu `InkLayer` Düzeltmeleri (`NoteEditor.tsx`, `CanvasView.tsx`, `InkLayer.tsx`, `inkEngine.ts`):**
  - `NoteEditor` Rich ↔ Source modlarında `InkLayer` koordinat ekseni (`center-x`) eşitlendi; not değişiminde `repositioningCover` sıfırlaması ve kapak denetimlerinde `onPointerDown` yayılım engeli eklendi.
  - `CanvasView` ilk açılışta Kalem Modu'nu kapatan `useEffect` çakışması, `⇧⌘D` + kart kopyalama çakışması ve çizim modunda `P/H/E` kısayolları düzeltildi.
  - Split View ve Side Peek'te birden fazla `InkLayer` aktifken `⌘Z` / `Esc` kısayollarının çakışmaması için aktif katman odak yığını (`registerActiveInkLayer`) eklendi.

### 2026-12-14 — Base Filtre Operatör Menüsü Clipping Düzeltmesi
- **Portallanmış Operatör Seçici (`src/components/database/BaseFilterSortBar.tsx`):**
  - Base filtre panelindeki operatör açılır menüsü (`eşittir`, `eşit değildir`, `içerir`, `boş`, `boş değil` vb.) kaydırılabilir kural listesinin ve `FloatingPanel`'in `overflow-hidden` sınırına takılmaması için `createPortal(..., document.body)` ile üst katmana (`z-[160]`) taşındı ve pencere kenarına göre otomatik konumlandırma eklendi.

### 2026-12-14 — Marka Kimliği & Rebrand: Terracota → Kalem ("Clay Tablet" App İkonu)
- **Marka Kimliği & "02 — Clay Tablet" İkon Sistemi (`build/icon.png`, `build/icon.icns`, `public/icon.png`, `public/kalem-icon.svg`, `src/components/common/KalemLogo.tsx`):**
  - Uygulamanın resmi adı, kil tabletlere yazı basan antik kamış kalem (*calamus*) ve yerel kalıcılık manifestosuyla **Kalem** olarak yenilendi.
  - Pişmiş toprak kil tablet üzerine oyulmuş **K** kalem ucu ve 3 metin bloğunu taşıyan yüksek çözünürlüklü 1024×1024 şeffaf PNG, native macOS `.icns` ikonu ve uygulama içi vektör `<KalemLogo />` bileşeni üretildi; Electron Dock ikonu (`app.dock.setIcon`), `BrowserWindow`, `index.html` favicon, `TitleBar`, yükleme ekranı ve boş sekme ekranına entegre edildi.
- **Geriye Uyumlu Kod Tabanı Geçişi (`package.json`, `electron/main.ts`, `preload.ts`, `appMenu.ts`, `vaultService.ts`, `starterVault.ts`, `shared/types.ts`, `shared/baseEngine.ts`, `src/lib/markdown.ts`, `src/lib/i18n.tsx`, `src/lib/vaultClient.ts`):**
  - Uygulama adı, pencere başlığı, yerel macOS/masaüstü menüleri (`Kalem`), komut paleti, i18n metinleri ve varsayılan ID öneki (`KLM-xxx`) **Kalem** olarak güncellendi.
  - Mevcut kullanıcı kasalarını korumak için tam geriye uyumluluk sağlandı: `.kalem-base.json` (+ `.terracota-base.json` / `.terracota-db.json`), `kalem-asset://` (+ `terracota-asset://`), `kalem-config.json` (+ `terracota-config.json` otomatik okuma), ```` ```kalem-base ```` (+ ```` ```terracota-base ````), `window.kalem` (+ `window.terracota`) ve `/__kalem/system-accent` (+ `/__terracota/system-accent`).

### 2026-12-14 — Sol Panelden Bağlantılar Bölümü Kaldırıldı
- **Daha Temiz Sol Gezgin (`src/components/vscode/SideBar.tsx`, `src/App.tsx`, `src/lib/i18n.tsx`):**
  - Sol Gezgin (`SideBar`) altındaki `BAĞLANTILAR` (Backlinks / Outgoing Links) bölümü kaldırıldı; tüm geri bağlantılar ve giden bağlantılar yalnızca sağ `InspectorPanel` içinde gösterilmeye devam eder.

### 2026-12-14 — The Met Museum En Popüler 100 Eser Sayfa Kapak Galerisi & Konumlandırma
- **The Met Museum Top 100 Koleksiyonu (`src/components/editor/metMuseumCovers.ts`):**
  - The Metropolitan Museum of Art Open Access (CC0 Public Domain) koleksiyonundan küresel popülerliğe göre seçilmiş **100 ikonik başyapıt** (Hokusai *The Great Wave*, Jacques-Louis David *The Death of Socrates*, El Greco *View of Toledo*, Van Gogh *Wheat Field with Cypresses* & *Irises*, Monet *Garden at Sainte-Adresse*, Bruegel *The Harvesters*, Sargent *Madame X*, Vermeer, Rembrandt, Caravaggio, Dürer vb.) eklendi.
- **Yeni Kapak Seçici (`src/components/editor/CoverPickerPopover.tsx`, `src/components/editor/NoteEditor.tsx`):**
  - **The Met (100)** sekmesi: eser/sanatçı/yıl araması, kategori filtreleri (`Tümü (100)`, `Empresyonizm`, `Avrupa Klasikleri`, `Amerikan`, `Asya & Dünya`), tembel yüklemeli (`loading="lazy"`) 3 sütunlu galeri ve tek tıkla **Rastgele** eser seçimi.
  - **Gradyan** ve **Yükle / URL** (sürükle-bırak + diskten seçme + doğrudan URL) sekmeleri korundu.
  - **Kapak Üzeri Denetimler & Atıf:** Kapak üzerine gelindiğinde sol altta The Met eser künyesi (`Eser · Sanatçı (Yıl) · The Met`), sağ altta `Rastgele`, dikey odak noktasını sürükleyerek ayarlayıp YAML frontmatter'a (`coverPosition`) kaydeden `Konumlandır`, `Kapağı değiştir` ve `Kaldır` düğmeleri eklendi.

### 2026-12-14 — Her Yerde Kalem (Document Ink Overlay, Ortak Kalem Motoru & Sidecar Kayıt)
- **Ortak Çizim Motoru & Tam Kalem Seti (`src/lib/inkEngine.ts`, `src/components/common/InkToolbar.tsx`, `src/components/common/InkLayer.tsx`):**
  - Canvas dışındaki tüm görünümlerde (Notlar, Side Peek, Base görünümleri ve Graph View) doğrudan içerik üzerinde çizim yapılmasını sağlayan `InkLayer` bileşeni ve yüzer `InkToolbar` geliştirildi.
  - **Araçlar:** Kalem (3 kalınlık seviyesi, `P`/`1`), Fosforlu Kalem (yarı saydam, 3 kalınlık, `H`/`2`), Nesne Silgisi (çizgiye dokunarak/sürükleyerek tek hamlede silme, `E`/`3`), 7 temaya duyarlı renk, Geri Al / İleri Al (`⌘Z` / `⇧⌘Z`), Çizimleri Gizle/Göster ve Tümünü Temizle.
  - **Stylus / Tablet Desteği:** `PointerEvent.pressure` ile basınç duyarlı değişken kalınlıklı kaligrafik mürekkep şeridi (`strokeToPressureOutlinePath`) ve `pointerType === 'pen'` algılandığında kalem moduna otomatik geçiş.
  - **İçeriğe Sabitlenmiş Koordinatlar & Canlı Senkron:** `NoteEditor` içinde sayfa merkez eksenine (`center-x`) sabitlenerek kaydırma ve pencere yeniden boyutlandırmada yerinden kaymaz; `BaseView`'da her görünüm (Tablo, Kanban, Galeri, Liste, Takvim) kendi ayrı çizim katmanını taşır; Split View ve Side Peek aynı notu açık tutarken çizimler anlık senkronlanır (`subscribeInkSync`).
- **Local-First Sidecar Kalıcılığı (`shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts`, `src/lib/vaultClient.ts`):**
  - Çizimler `.md` dosyalarını kirletmeden (Obsidian uyumluluğunu bozmadan) Vault içi gizli `.kalem/ink/<hash>.json` (geriye dönük `.terracota/ink` uyumlu) dosyalarına atomik kaydedilir; tüm çizimler temizlendiğinde sidecar dosyası otomatik kaldırılır.
  - Not yeniden adlandırıldığında (`renameNote`), taşındığında (`moveNote`) veya silindiğinde (`deleteNote`) ilgili ink sidecar dosyası da otomatik taşınır/temizlenir.
- **Her Yerden Erişim & Birleşik Canvas Deneyimi (`TabBar.tsx`, `SidePeekPanel.tsx`, `CanvasView.tsx`, `CommandPalette.tsx`, `App.tsx`):**
  - Sekme çubuğuna (`TabBar`) ve `SidePeekPanel` üst barına tek tıkla açılan **Kalem Modu** butonu (sayfada kayıtlı çizim varsa ince vurgu noktası göstergesiyle), global `⇧⌘D` kısayolu ve Komut Paleti (`⌘⇧P`) komutu eklendi.
  - `CanvasView.tsx` aynı ortak `InkToolbar`, `InkStrokePath`, Fosforlu Kalem, Nesne Silgisi ve Stylus basınç motoruna yükseltildi.

### 2026-12-14 — Split View & Sekme Grupları Arası Sürükle-Bırak Sekme Taşıma
- **Çapraz Grup Sekme Taşıma (`src/components/vscode/TabBar.tsx`, `src/App.tsx`, `src/components/canvas/CanvasView.tsx`):**
  - Sekmeler hem kendi sekme çubuğu içinde (sol/sağ yarım algılamalı ince bırakma çizgisiyle ve boş şerit sonuna bırakarak) yeniden sıralanabilir hem de **Birincil ↔ Bölünmüş (Split View)** panelleri arasında doğrudan sürüklenip taşınabilir.
  - Bir sekme diğer panelin sekme çubuğuna veya doğrudan panel gövdesine bırakıldığında (`onDragOverCapture` / `onDropCapture`) otomatik olarak taşınır ve aktif hale gelir; özel `application/x-terracota-tab` MIME tipi sayesinde editörlere veya Canvas'a metin olarak düşmez.
  - Split View kapalıyken (2+ sekme varken) bir sekmeyi editörün sağ kenarına sürükleyip bırakmak anında **Sağa Böl** ile Split View açar; bir paneldeki son sekme diğerine taşındığında boş kalan grup otomatik olarak kapanır.

### 2026-12-14 — Birleşik Material Icons (Material Symbols Rounded) + Native Emoji + Arama + Upload Seçici
- **Yerel Çevrimdışı Material Symbols Rounded Motoru (`package.json`, `src/main.tsx`, `src/components/common/AppIcon.tsx`, `src/components/common/materialIconsCatalog.ts`):**
  - `material-symbols` paketi yerel WOFF2 değişken yazı tipi olarak projeye dahil edildi (`material-symbols/rounded.css`); tüm sayfa, Base, Callout ve `[[Wikilink]]` ikonları Material Symbols Rounded ile tutarlı şekilde çizilir (`ms:<sembol>` ve renkli `ms:<sembol>:<renk>` desteği, eski ikon adlarıyla tam geriye dönük uyumluluk).
  - 8 kategoride 175 doğrulanmış Material Symbols ikonu Türkçe ve İngilizce anahtar kelimelerle indekslendi; katalog dışındaki herhangi bir Material Symbol adı da doğrudan yazılarak seçilebilir.
- **Birleşik 3 Sekmeli İkon Seçici (`src/components/common/IconPickerPopover.tsx`):**
  - **İkonlar:** Anlık TR/EN arama çubuğu, renk tonlama noktaları ve kategorili 8 sütunlu Material Symbols ızgarası.
  - **Emoji:** İşletim sisteminin yerel emoji panelini (`app.showEmojiPanel()`) otomatik açan ve seçilen emojiyi anında uygulayan yerel yakalama alanı (kaynak kodda sıfır sabit emoji).
  - **Yükle:** Dosya seçici (`pickAssetFile`), sürükle-bırak görsel yükleme (`saveAsset` → Vault `_assets/`) ve doğrudan görsel URL desteği.
- **Kapsam:** Sayfa başlığı (`NoteEditor.tsx`), Veritabanı/Base başlığı (`BaseView.tsx`), Callout blokları (`CalloutNode.tsx`), Yeni Base modalı (`App.tsx`) ve `[[Wikilink]]` çipleri (`WikilinkNode.tsx`) birleşik sisteme geçirildi.

### 2026-12-14 — Blok İçi İtalik `#tag` Yazma & Otomatik Tamamlama
- **Canlı Blok İçi `#tag` Dekorasyonu (`src/components/editor/extensions/InlineTagExtension.ts`, `src/styles/terracotta.css`):**
  - Hem normal sayfa bloklarında (`NoteEditor.tsx`) hem de Canvas kartlarında (`CanvasRichTextEditor.tsx`) `#etiket` (Türkçe karakterler ve `#proje/alt-etiket` hiyerarşik etiketler dahil) yazıldığı anda gerçek zamanlı **italik** (`font-style: italic`) ve vurgu renkli olarak görüntülenir.
  - `# ` başlık kısayolu (`H1/H2/H3`), kod blokları, satır içi kod, URL bağlantıları ve hex renk kodları (`#1f1c14`) yanlışlıkla etiket olarak işaretlenmez; `⌘+Tık` ile etiket paneline geçilebilir.
- **`#` Etiket Otomatik Tamamlama Paneli (`src/components/editor/TagPopup.tsx`, `NoteEditor.tsx`, `CanvasRichTextEditor.tsx`):**
  - Blok içinde `#` yazıldığında mevcut Vault etiketleri kullanım sıklığına göre listelenir ve yeni etiket oluşturma seçeneği sunulur (`Enter`/`Tab` ile eklenir, `Space`/`Esc` ile kapatılır); saf Markdown `#tag` olarak kaydedilip `shared/frontmatter.ts` (`extractTags`) ile otomatik indekslenir.

### 2026-12-14 — Canvas Zengin Metin Editörü (`@`/`#`/`[[`/`/` + Bubble Toolbar), Gerçekçi Sticky Note, `⌘V` Görsel Yapıştırma & Sade Tahta
- **Tam Sayfa Özellikli Canvas Metin Editörü (`src/components/canvas/CanvasRichTextEditor.tsx`, `src/components/canvas/CanvasView.tsx`, `src/App.tsx`):**
  - Canvas içindeki metin kartları, yapışkan notlar ve şekiller düz `<textarea>` yerine tüm `NoteEditor` eklentilerini taşıyan TipTap zengin editöre yükseltildi (`StarterKit`, `CodeBlock`, `TaskList`, `Callout`, `Toggle`, `ImageBlock`, `FileAttachment`, `TextColor`/`TextBg`, `BlockColor`, `Wikilink`, `Mention`).
  - Metin seçildiğinde (`highlight`) normal sayfalardakiyle birebir aynı yüzer biçimlendirme araç çubuğu (`H1`, `H2`, `B`, `I`, `S`, `<>`, `A` Metin/Arka Plan Renk Seçici, `Link`, `Sayfa Haline Getir`) Canvas yakınlaştırmasından etkilenmeden (`createPortal`) açılır.
  - `/` (Slash komutları), `@` (Kişi/Tarih/Veritabanı bahsetme), `[[` (Wikilink sayfa bağlama) ve `#` (Vault etiket otomatik tamamlama + `# ` başlık kısayolu) tetikleyicileri kart içinde eksiksiz çalışır; dinlenme halinde `[[Wikilink]]`, `@mention` ve `#tag` çipleri tıklanabilir/vurgulu görünür.
- **Gerçekçi Post-it Yapışkan Notlar (`CanvasView.tsx`, `src/styles/terracotta.css`):**
  - Yapışkan notlar opak pastel kağıt tonları (`#fef08a`, `#fecdd3`, `#fed7aa`, `#bbf7d0`, `#bfdbfe`, `#ddd6fe`), koyu mürekkep (`#1f1c14`), üst yapışkan şerit parlaklığı, sağ alt kıvrık köşe efekti ve gerçekçi kağıt gölgesiyle yenilendi.
- **`⌘V` ve Sürükle-Bırak ile Görsel Yapıştırma (`shared/types.ts`, `CanvasView.tsx`, `CanvasRichTextEditor.tsx`):**
  - Panodaki görseller `⌘V` ile doğrudan Canvas tuvaline (`image` düğümü olarak, orijinal en-boy oranını koruyup Vault `_assets/` klasörüne atomik kaydedilerek) veya aktif bir kartın içine yapıştırılabilir; Finder'dan görsel sürükleyip bırakma da desteklenir.
- **Temiz Boş Canvas:** Boş Canvas ortasındaki *"Sonsuz Canvas Hazır"* filigran yazısı kaldırıldı (**typecheck, 19/19 test ve production build geçti**).

### 2026-12-14 — Obsidian JSON Canvas 1.0 + Miro Hibrit Sonsuz Canvas Sistemi (`.canvas`)
- **Yerel `.canvas` Motoru (`shared/types.ts`, `electron/vaultService.ts`, `electron/main.ts`, `preload.ts`, `vaultClient.ts`):**
  - Obsidian **JSON Canvas 1.0** uyumlu `.canvas` dosyaları Vault içinde otomatik taranır, atomik olarak okunur/yazılır, yeniden adlandırılır ve silinir (`canvas:read`, `canvas:write`, `canvas:create`, `canvas:rename`, `canvas:delete`).
- **Miro + Obsidian Sonsuz Tahta Arayüzü (`src/components/canvas/CanvasView.tsx`):**
  - İmlece odaklı yakınlaştırma, `Space + Sürükle` / El aracı / orta tuş ile kaydırma, tema uyumlu noktalı sonsuz ızgara, **Ekrana Sığdır (`Shift+1`)**, etkileşimli **Mini-Map** ve tam **Geri Al / Yinele (`⌘Z` / `⌘⇧Z`)**.
  - **Sol Yüzer Araç Çubuğu:** `Seç (V)` (çoklu seçim dikdörtgeni + grup taşıma + köşe boyutlandırma), `El (H)`, `Metin Kartı (T)`, `Yapışkan Not (S)`, `Diyagram Şekli (R)` (Kart, Kare, Karar/Baklava, Kapsül, Daire), `Çerçeve / Grup (G)` (içindeki tüm kartları birlikte taşır), `Vault Notu Göm (N)` (canlı `.md` kartı + SideBar'dan sürükle-bırak), `Web Bağlantısı (L)`, `Bağlantı Oku (C)` (4 kenar bağlantı noktası + kübik Bézier + etiket + kesikli çizgi + renk) ve `Serbest Çizim Kalemi (P)`.
- **Workbench Entegrasyonu (`SideBar.tsx`, `TabBar.tsx`, `CommandPalette.tsx`, `App.tsx`):** Dosya gezgini üst barından, klasör sağ tık menüsünden, boş sekmeden veya `⌘P / ⌘⇧P` üzerinden `.canvas` oluşturma/açma, Split View desteği ve SideBar'dan not sürükleyip Canvas'a bırakma eklendi (**19/19 test geçti**).

### 2026-12-14 — Baştan Tasarlanan Obsidian/VS Code Uyumlu Graph View & Native OS Emoji Seçici
- **Baştan Tasarlanan Graph View (`src/components/graph/GraphView.tsx`):**
  - Eski/uyumsuz üst başlık ve sabit renkler kaldırılarak tam ekran (`--vsc-editor-bg`) tuval tasarımına geçildi.
  - Canvas paleti `MutationObserver` ile aktif tema tipi (`Monochrome / Contrast / Catppuccin`), ışık modu (`Koyu / Açık / Sistem`) ve canlı vurgu rengini (`--accent`) gerçek zamanlı okur.
  - Sol üstte sade yüzer arama + `Tüm Vault / Yerel` kapsam anahtarı + canlı düğüm/bağ sayacı; sağ üstte Obsidian tarzı açılır **Grafik Ayarları** paneli (`Filtreler`: Etiketler, Bekleyen bağlantılar, Bağlantısız notlar; `Görünüm`: Yön okları, Düğüm boyutu, Etiket eşiği; `Fizik Kuvvetleri`: İtme, Bağ uzunluğu, Merkez çekimi); sağ altta imlece odaklı yakınlaştırma ve **Ekrana Sığdır (Fit)** denetimi; seçili düğüm için tıklanabilir komşu düğümlü yüzer kart eklendi.
- **Native İşletim Sistemi Emoji Seçici (`main.ts`, `preload.ts`, `CalloutNode.tsx`, `NoteEditor.tsx`, `BaseView.tsx`):** Electron `app.showEmojiPanel()` ile Callout, Sayfa ve Base ikonları için macOS/Windows yerel emoji paneli entegre edildi.

### 2026-12-14 — Çoklu Blok Seçimi (Click & Drag Marquee), Bağımsız Split View Sekmeleri & Callout İkon Seçici
- **Click & Drag Çoklu Blok Seçimi (`NoteEditor.tsx`, `terracotta.css`):**
  - Sayfa kenar boşluklarından, blok aralarından veya satır sonu boşluklarından tıklayıp sürükleyerek (metin içi seçimi bozmadan) Notion tarzı seçim dikdörtgeniyle birden fazla blok seçilebilir; kenarlara yaklaşınca otomatik kaydırma (auto-scroll) çalışır. `Shift+Tık` / `⌘+Tık` ile `⋮⋮` tutamacından da çoklu seçim yapılabilir.
  - Seçili bloklar için alt yüzer aksiyon çubuğu (**Renk**, **Çoğalt `⌘D`**, **Sil `Backspace/Delete`**, **Markdown Kopyala/Kes `⌘C/⌘X`**) ve seçili blokların tamamını `⋮⋮` tutamacından **grup halinde sürükleyip taşıma** eklendi.
- **Bağımsız Split View Sekme Çubuğu (`App.tsx`, `TabBar.tsx`):** `Bölünmüş` dropdown'u yerine sağ bölünmüş panel için kendi sekme çubuğu, odak takibi ve oturum kalıcılığı eklendi.
- **Callout İkon Seçici (`CalloutNode.tsx`, `markdown.ts`):** Callout ikonuna tıklandığında 24 aranabilir Lucide vektör ikonlu popover açılır ve `> [!note|icon=...]` olarak Markdown'a kalıcı kaydedilir.

### 2026-12-14 — Sıfır Emoji & Tam Lucide Vektör İkon Sistemi (`AppIcon`)
- **Merkezi Vektör İkon Motoru (`src/components/common/AppIcon.tsx`):**
  - Uygulama genelindeki tüm emojiler (`📄`, `🗂️`, `📝`, `💡`, `🌿`, `⚠️`, `👤`, `🏷️`, `📁`, `🖼️`, `▶`, `📎` vb.) tamamen kaldırılarak yerine tek tip Lucide vektör ikon sistemi getirildi.
  - Eski `.md` dosyalarının frontmatter'ında kalmış emoji ikonları dahi çalışma anında otomatik olarak karşılık gelen Lucide vektör ikonuna dönüştürülür; özel yüklenmiş görsel/logo ikonları desteklenmeye devam eder.
- **Kapsam:** `NoteEditor`, `CalloutNode`, `ToggleNode`, `InlineBaseNode`, `WikilinkPopup`, `MentionPopup`, `BaseView`, `BaseTableView`, `BaseListView`, `BaseFilterSortBar`, `BasePropertyCell`, `SideBar`, `TabBar`, `CommandPalette`, `GraphView`, `InspectorPanel`, `App.tsx`, `markdown.ts`, `baseEngine.ts`, `vaultService.ts`, `starterVault.ts` — kod tabanı Unicode taramasında **0 emoji** doğrulandı (`npm run typecheck`, 18/18 test ve `npm run build` geçti).

### 2026-12-14 — Notion Tarzı Sayfa & Tablo "+ Özellik Ekle" Paneli (22 Özellik Tipi)
- **Birleşik Notion "+ Özellik ekle" Paneli (`AddPropertyPopover.tsx`, `PropertiesBar.tsx`, `BaseTableView.tsx`):**
  - Sayfalardaki (hem Base sayfaları hem bağımsız `.md` notlar) `+ Özellik ekle` ve tablolardaki `+` sütun ekle düğmesi, üstte canlı tip ikon kutusu + odaklanmış `Özellik adı` alanı, altında açılır arama ikonlu `Tür 🔍` satırı ve **22 Notion özellik tipini** içeren klavye destekli (`↑/↓`, `Enter`, `Esc`) panelle yenilendi.
- **22 Özellik Tipi & Hücre Motoru (`shared/types.ts`, `shared/baseEngine.ts`, `BasePropertyCell.tsx`):**
  - `E-posta` (`mailto:`), `Telefon` (`tel:`), `Özet (Rollup)`, `Oluşturan`, `Son düzenleme zamanı`, `Son düzenleyen`, `Düğme` (tıklanabilir sayaçlı aksiyon), `Konum` (harita bağlantılı) ve `ID` (`TC-xxx` otomatik benzersiz kimlik) tipleri ve ikonları eklendi.
- **Bağımsız Sayfalarda Özel Özellik Kalıcılığı (`shared/frontmatter.ts`, `tests/core.test.ts`):**
  - Bağımsız Markdown notlarına eklenen özel özellikler değerleriyle birlikte YAML frontmatter'da kayıpsız saklanır (`_props` şema meta verisi), boşken dahi görünür kalır ve Select/Multi-select/Status seçenekleri doğrudan sayfadan düzenlenebilir (**18/18 test geçti**).

### 2026-12-14 — Notion Pro Veritabanı Sütun Menüsü, 19 Hesaplama, Freeze, Wrap, Progress Bar/Ring & Çoklu Relation
- **Sütun Başlığı Sağ Tık / Sol Tık Menüsü (`BaseColumnHeaderMenu.tsx`, `BaseTableView.tsx`):**
  - Hem Başlık (`Title`) hem de tüm özellik sütunlarının başlığına sol veya sağ tıklandığında Notion Pro tarzı bağlam menüsü açılır: satır içi yeniden adlandırma, `(i)` açıklama/tooltip düzenleyici, Başlık sütunu için **Sayfa ikonunu göster** (`Show page icon`) anahtarı, **Özelliği düzenle** alt menüsü (15 özellik tipi, sayı formatı, formül ifadesi, hedef Base), **Filtrele**, **Sırala >**, **Grupla**, **Hesapla >**, **Sütuna kadar sabitle (Freeze)**, **Metni kaydır / Tek satır (Wrap / Unwrap)**, **Sola / Sağa sütun ekle**, **Görünümde gizle**, **Özelliği çoğalt** ve **Özelliği sil**.
- **19 Notion Pro Hesaplama & Özel Popover (`shared/baseEngine.ts`, `BaseColumnHeaderMenu.tsx`):**
  - Tablo altındaki yerel `<select>` kaldırılarak yerine Notion tarzı `∑ Hesapla` portal popover'ı eklendi (hem düz hem gruplu tablolarda per-group hesaplama desteği).
  - Tüm Notion Pro hesaplamaları desteklenir: `Tümü`, `Değerler`, `Benzersiz`, `Boş`, `Dolu`, `Boş %`, `Dolu %`, `Toplam`, `Ortalama`, `Medyan`, `Minimum`, `Maksimum`, `Aralık`, `İşaretli`, `İşaretli %`, `En erken tarih`, `En geç tarih`, `Tarih aralığı`.
- **Progress Bar / Ring & Çoklu Relation (`BasePropertyCell.tsx`, `shared/types.ts`):**
  - Sayı (`number`) ve Formül (`formula`) sütunlarına Notion Pro **İlerleme Çubuğu (Bar)** ve **Daire (Ring)** görselleştirmesi + hedef değer (`progressTarget`) ayarı eklendi.
  - İlişki (`relation`) sütunlarına **Çoklu ilişki** (`multiRelation`) desteği eklendi (birden fazla nota bağlanma ve çip olarak gösterim).
- **Test & Derleme:** `tests/core.test.ts` içine Notion Pro hesaplama testleri eklendi — `npm run typecheck`, `npm test` (17/17 geçti) ve `npm run build` sıfır hata ile geçti.

### 2026-12-14 — Her Blok ve Yazı İçin Notion Renk Sistemi & Sadeleştirilmiş Callout
- **Metin & Blok Renk Motoru (`ColorSystem.ts`, `terracotta.css`):**
  - 9 Notion kalibreli renk (`Gri`, `Kahverengi`, `Turuncu`, `Sarı`, `Yeşil`, `Mavi`, `Mor`, `Pembe`, `Kırmızı`) + `Varsayılan` desteği hem açık hem koyu temalara uyumlu şekilde eklendi.
  - **Satır İçi Yazı Rengi (`TextColorMark`) & Arka Planı (`TextBgMark`):** Seçim araç çubuğundaki tek sarı vurgu düğmesi yerine **`A`** renk seçicisi eklendi (10 metin rengi + 10 arka plan rengi).
  - **Blok Rengi (`BlockColorExtension`):** `⋮⋮` blok menüsüne **Renk** alt menüsü eklendi — paragraf, başlık, Callout, Toggle, alıntı, madde/görev listesi dahil her bloğun metin ve arka plan rengi değiştirilebilir.
- **Sadeleştirilmiş Slash Menüsü (`SlashMenu.tsx`):** `İpucu Callout` ve `Uyarı Callout` kaldırılarak tek ve renklendirilebilir `Callout` bloğu bırakıldı.
- **Taşınabilir Markdown Round-Trip (`markdown.ts`, `tests/core.test.ts`):** Satır içi renkler `<span data-text-color/data-bg-color>`, blok renkleri ise harici okuyucularda görünmez `<!-- block-style: color=... bg=... -->` yorumuyla kayıpsız kaydedilip geri yüklenir (14/14 test geçti).

### 2026-12-14 — Obsidian Tarzı Sol Alt Vault Switcher & Ayarlar'da Vault Profilleri Yönetimi
- **Sol Alt Vault Switcher Çubuğu (`SideBar.tsx`):** Sol panelin en altına Obsidian'daki gibi `[⇅ Vault Adı | (?) Yardım | ⚙ Ayarlar]` alt çubuğu eklendi. Vault adına tıklanınca yukarı açılan menüden kayıtlı profiller arasında tek tık geçiş, yeni klasör açma veya Vault Profilleri ayarına gitme sağlanır.
- **Vault Profilleri Yönetimi (`SettingsView.tsx`, `electron/main.ts`, `preload.ts`, `App.tsx`):**
  - `vault:update-profile` ve `vault:remove-profile` IPC uçları eklendi (`terracota-config.json` kalıcı).
  - Ayarlar → **Kişisel & Ekip Vaultlar** sekmesinde profil ekleme (`+ Vault Ekle`), satır içi profil adı düzenleme (`Pencil`), `Kişisel / Ekip` tipi değiştirme, tek tıkla açma ve listeden kaldırma (disk dosyalarına dokunmadan) eklendi.

### 2026-12-14 — 3 Tema Tipi (Monochrome / Contrast / Catppuccin) × 3 Işık Modu (Koyu / Açık / Sistem)
- **Ortogonal Tema Sistemi (`src/lib/themeEngine.ts`, `src/styles/terracotta.css`, `shared/types.ts`):**
  - **3 Işık Modu (`AppearanceMode`):** **Koyu**, **Açık** ve işletim sisteminin `prefers-color-scheme` ayarını canlı takip eden **Sistem** modu.
  - **3 Tema Tipi (`ThemeStyleId`):** **Monochrome**, **Contrast** (yüksek kontrastlı keskin kenarlıklar) ve **Catppuccin** (Koyuda Mocha, Açıkta Latte) — her biri Koyu ve Açık mod için ayrı ayrı kalibre edildi (6 kombinasyon) ve dinamik vurgu rengi (Accent Color) motoruyla uyumlu çalışır.
- **Ayarlar & Komut Paleti (`SettingsView.tsx`, `CommandPalette.tsx`, `App.tsx`, `i18n.tsx`):**
  - Ayarlar (`⌘,`) sekmesinde **Işık Modu (`Koyu | Açık | Sistem`)** 3'lü kontrolü ve aktif ışık moduna göre canlı güncellenen 3 sütunlu **Tema Tipi (`Monochrome`, `Contrast`, `Catppuccin`)** önizleme kartları eklendi.
- **Doğrulama:** `npm run typecheck`, `npm test` (13/13 geçti) ve `npm run build` sıfır hata ile geçti.

### 2026-12-14 — Çoklu Dil Desteği (Türkçe / English / Sistem Dili) & Canlı Native Menü Senkronizasyonu
- **i18n Çekirdek Motoru (`src/lib/i18n.tsx`, `shared/types.ts`):**
  - `Sistem Dili (Otomatik)` (`auto`), `Türkçe` (`tr`) ve `English` (`en`) dil seçenekleri eklendi (`localStorage` kalıcı, `document.documentElement.lang` canlı güncellenir).
  - Tüm çeviri anahtarları `TR_STRINGS` ve `EN_STRINGS` arasında %100 anahtar eşliğiyle tip güvenli ve parametreli (`{count}`, `{words}`, `{hex}` vb.) hale getirildi.
- **Native Uygulama Menüsü Dil Senkronizasyonu (`electron/appMenu.ts`, `electron/main.ts`, `electron/preload.ts`):**
  - Dil değiştirildiğinde `app:set-locale` IPC kanalı üzerinden macOS/masaüstü üst menü çubuğu (`Dosya / File`, `Düzenle / Edit`, `Görünüm / View`, `Git / Go`, `Pencere / Window`, `Yardım / Help`) yeniden başlatma gerektirmeden anında seçilen dile geçer.
- **Arayüz Entegrasyonu:** `SettingsView` (Workbench & Görünüm üstünde 3'lü dil anahtarı), `ActivityBar` Manage menüsü (tek tık `Dil / Language` geçişi), `CommandPalette`, `TitleBar`, `TabBar`, `StatusBar`, `BottomPanel`, `SideBar` bağlam menüsü ve `App.tsx` tamamen i18n'e bağlandı.
- **Testler (`tests/core.test.ts`):** 13/13 test geçti (`TR`/`EN` sözlük eşliği, sistem dili çözümleme ve parametreli çeviri testleri dahil).

### 2026-12-13 — Native Uygulama Menüsü, VS Code Manage Menüsü & Accent Color Düzeni
- **Native macOS / Masaüstü Uygulama Menüsü (`electron/appMenu.ts`, `electron/main.ts`, `preload.ts`, `App.tsx`):**
  - Varsayılan Electron menüsü yerine tam Türkçe **Terracota** menü çubuğu (`Terracota`, `Dosya`, `Düzenle`, `Görünüm`, `Git`, `Pencere`, `Yardım`) eklendi; tüm kısayollar (`⌘N`, `⌘W`, `⌘,`, `⌘P`, `⌘⇧P`, `⌘B`, `⌘J`, `⌘⇧B`, `⌘\`, `⌘G`, `⌘⇧F`, `⌘⇧O`) doğrudan `menu:action` IPC üzerinden uygulamaya bağlandı.
- **VS Code Activity Bar Manage Menüsü (`ActivityBar.tsx`):**
  - Sol alttaki Ayarlar (dişli) ikonuna tıklandığında VS Code tarzı temiz açılır menü (`Komut Paleti`, `Ayarlar`, `Renk Teması & Vurgu Rengi`, `Klavye Kısayolları`, `Status Bar`, `Alt Panel`, `Vault Klasörü Değiştir`) eklendi; `SideBar` sağ tık menüsü tam Türkçe (`Yeniden Adlandır`, `Sil`) hale getirildi.
- **Vurgu Rengi Düzeni & Tarayıcı Dev Cihaz Rengi (`SettingsView.tsx`, `vite.config.ts`, `vaultClient.ts`):**
  - `SettingsView` vurgu rengi seçicisi "Cihaz Vurgu Rengini Kullan (Otomatik)" anahtarı + düzenli dairesel renk paleti olarak sadeleştirildi.
  - Tarayıcı önizleme modunda (`localhost:5173`) da gerçek macOS `AppleAccentColor` değerini döndüren `/__terracota/system-accent` dev-server endpoint'i eklendi.

### 2026-12-13 — Çoklu Renk Temaları (8 Tema) & Canlı Cihaz Accent Color Motoru
- **Canlı OS Accent Color Algılama (`electron/main.ts`, `preload.ts`, `vaultClient.ts`):**
  - Electron `systemPreferences.getAccentColor()` ile macOS ve Windows sistem vurgu rengi otomatik algılanır; `accent-color-changed` ve macOS `AppleColorPreferencesChangedNotification` dinleyicileriyle işletim sistemi rengi değiştirildiğinde uygulama anlık güncellenir.
  - Tarayıcı önizleme modunda CSS `AccentColor` fallback desteği eklendi.
- **Dinamik Accent & Kontrast Motoru (`src/lib/themeEngine.ts`):**
  - Varsayılan olarak **Cihaz Rengi (Otomatik)** aktiftir; ayrıca **Monochrome**, **Terracotta**, **Cobalt**, **Emerald**, **Amethyst**, **Amber**, **Rose** hazır paletleri ve **Özel Renk Seçici** (`<input type="color">`) bulunur.
  - Seçilen veya cihazdan algılanan her renk için WCAG 2.1 parlaklık hesabıyla otomatik okunaklı metin kontrastı (`--accent-fg`), hover, soft, border ve metin seçim (`--notion-selection`) değişkenleri dinamik üretilir.
- **8 Renk Teması (`src/styles/terracotta.css`, `SettingsView.tsx`, `CommandPalette.tsx`):**
  - **Kiln Monochrome (Koyu)**, **Paper Monochrome (Açık)**, **VS Code Dark Modern**, **Terracotta Kiln**, **Warm Parchment**, **Nord Polar**, **Catppuccin Mocha**, **Solarized Warm**.
  - Ayarlar (`⌘,`) sekmesinde canlı mini VS Code önizlemeli tema galerisi + vurgu rengi seçici; Komut Paleti'nde (`⌘K` / `⌘P`) tema adıyla anlık geçiş eklendi.
- **Testler (`tests/core.test.ts`):** 11/11 birim ve entegrasyon testi geçti.

### 2026-12-13 — VS Code Workbench: Split View (`⌘\`), Sekme Sıralama, Oturum Kalıcılığı, Bottom Panel (`⌘J`) & Settings (`⌘,`)
- **Bölünmüş Ekran & Sekme Ergonomisi (`TabBar.tsx`, `App.tsx`):**
  - `⌘\` veya Tab Bar'daki bölme düğmesiyle iki notu, Base + Notu veya Graph + Notu yeniden boyutlandırılabilir dikey bölünmüş ekranda (Split Editor) yan yana açma desteği eklendi.
  - Sekmelerde sürükle-bırak yeniden sıralama (drop göstergeli) ve Vault bazlı **oturum kalıcılığı** (açık sekmeler, aktif/bölünmüş sekme, panel genişlik/yükseklikleri yeniden başlatmada otomatik geri yüklenir) eklendi.
- **Açılır-Kapanır Alt Panel (`BottomPanel.tsx`, `⌘J`):**
  - **Problems:** Vault genelindeki çözümlenmemiş `[[Wikilink]]` bağlantılarını listeler; tıklayınca kaynak notu açar, satır içi **Oluştur** düğmesiyle eksik notu tek tıkla üretir.
  - **Output:** Vault yükleme, dış dosya senkronizasyonu ve Vault geçişlerini zaman damgalı günlükler.
- **VS Code Ayarlar Sekmesi (`SettingsView.tsx`, `⌘,`):**
  - Editör sekmesi olarak açılan aranabilir **Ayarlar**: Tema, Opsiyonel Status Bar (`⌘⇧B`), Alt Panel (`⌘J`), Sol Panel (`⌘B`), **Kayıtlı Kişisel Vault Profilleri** arasında tek tık geçiş, Güvenlik (`safeStorage`/Atomik yazım/AST formül) durumu ve klavye kısayolları referansı.
- **TitleBar, ActivityBar & StatusBar Entegrasyonu:** TitleBar'a Alt Panel düğmesi, ActivityBar'a Ayarlar ikonu, StatusBar'a tıklanabilir Problems sayacı ve Komut Paleti'ne tüm yeni Workbench aksiyonları eklendi.

### 2026-12-13 — Faz 1: Prodüksiyon Güvenlik Sertleştirmesi, Artımlı Vault Önbelleği, AST Formül, Opsiyonel Status Bar & Vitest
- **CSP-Uyumlu AST Formül Motoru (`shared/baseEngine.ts`):** `Function(...)` çağrısı kaldırılarak sıfır bağımlılıklı, `unsafe-eval` gerektirmeyen recursive-descent aritmetik ifade parser'ı yazıldı (`+`, `-`, `*`, `/`, parantez, tekli işaret, sıfıra bölme ve kod enjeksiyon koruması).
- **Atomik Yazım, Artımlı Vault Önbelleği & Otomatik Link Güncelleme (`electron/vaultService.ts`):**
  - Tüm not, Base config ve asset yazımları `.tmp` + `fs.rename` ile atomik hale getirildi.
  - `scanVault()` içinde `mtimeMs + size` tabanlı artımlı not önbelleği eklenerek değişmeyen `.md` dosyalarının yeniden okunması engellendi.
  - `renameNote()` sırasında Vault genelindeki tüm `[[Eski Not]]` (alias ve `#başlık` korunarak, kod blokları atlanarak) ve Base `relation` frontmatter alanları otomatik güncellenir hale getirildi.
- **Electron Güvenlik & Multi-Vault Altyapısı (`electron/main.ts`, `electron/preload.ts`, `shared/types.ts`):**
  - Üretim modunda sıkı **Content-Security-Policy (CSP)**, `sandbox: true`, harici `will-navigate` engeli ve `electron.safeStorage` (OS Keychain / DPAPI) şifreli gizli anahtar IPC servisi (`secrets:*`) eklendi.
  - Kişisel vs. Ekip Vault ayrımı için `VaultKind` (`personal` | `team`) ve `VaultProfile` (`vault:get-profiles`, `vault:open-profile`) altyapısı kuruldu.
- **Kararlılık & VS Code Workbench (`ErrorBoundary.tsx`, `StatusBar.tsx`, `CommandPalette.tsx`):**
  - Veri kaybını önleyen React `ErrorBoundary` (kök + aktif sekme kurtarma) eklendi.
  - Varsayılan gizli, `⌘⇧B` veya Komut Paleti'nden açılıp kapanabilen opsiyonel VS Code `StatusBar` eklendi (Vault tipi, toplam not/Base, canlı kırık `[[Wikilink]]` sayacı, kelime sayısı ve aktif görünüm).
- **Otomatik Test Altyapısı (`tests/core.test.ts`):** `vitest` kuruldu; AST formül güvenliği, YAML/Wikilink round-trip, atomik yazım, artımlı önbellek, link refactor ve path traversal koruması için 8 test eklendi (`npm test`, `npm run typecheck`, `npm run build` sıfır hata).

### 2026-12-13 — Saf Notion Deneyimi (Local-First + Obsidian Wikilink & Bases)
- **Notion Side Peek (`src/components/editor/SidePeekPanel.tsx`):** Herhangi bir tam Base veya sayfa içi Inline Base kaydına tıklayınca mevcut sayfadan ayrılmadan sağda yeniden boyutlandırılabilir canlı Notion editörü açılır (`Esc` ile kapat, `⤢` ile tam sekmeye genişlet, `⌘+Tık` ile doğrudan tam sekmede aç, `+ Yeni` yeni kaydı anında Side Peek'te açar).
- **Inline Base Tam Parite (`BaseViewsBar.tsx`, `BasePropertiesMenu.tsx`, `InlineBaseNode.tsx`):** Sayfa içi gömülü Base'lere görünüm ekleme/çıkarma/yeniden adlandırma/çoğaltma/tip değiştirme, 15 tipli **Özellikler** (sütun ekle/sil/gizle), **Pano sürükle-bırak**, `Group By` seçici, **Takvim** görünümü ve tablo altı `+ Yeni` eklendi.
- **Klavye Akışı, Flush & Canlı Senkron (`NoteEditor.tsx`, `App.tsx`):** Başlık ↔ gövde arasında `Enter` / `↓` / `↑` / `Backspace` geçişi; sekme veya Side Peek kapanırken bekleyen debounce kaydını kaybetmeden anında diske yazma (`flush`); `chokidar` dış değişiklikleri ve Base ↔ Side Peek özellik düzenlemelerini anlık senkronlama.
- **Çoklu Sütun Bloğu (`ColumnsNode.ts`, `markdown.ts`):** `/2sutun` ve `/3sutun` komutlarıyla yan yana Notion sütun düzeni (`:::columns` / `:::column` taşınabilir Markdown formatı).
- **Notion Kod Bloğu & Gezgin Sürükle-Bırak (`CodeBlockNode.tsx`, `SideBar.tsx`, `vaultService.ts`):** Kod bloklarına dil seçici + tek tıkla kopyala başlığı; sol VS Code gezgininde notları klasörler ve Base'ler arasında sürükle-bırak taşıma (`note:move`), sağ tıkla **Çoğalt**, **Rename**, **Finder/Explorer'da Göster** ve **Delete**.

### 2026-12-13 — Adım 2, 3 ve 4: Yerel `@Mention` + Inbox, Inline Bases (`/base`) ve `_assets/` Dosya Ekleri
- **Yerel `@Mention` & Ekip Sistemi (Adım 2):**
  - `Üyeler/` (`Members`) Base klasörü otomatik ekip dizini olarak taranır (`MemberProfile`), her üye gerçek bir `.md` dosyasıdır.
  - Editörde `@` ile **Kişi (`@[Uluç](member:uluc)`)** ve **Tarih (`@[2026-12-13](date:2026-12-13)`)** mention otomatik tamamlama + tıklanabilir çipler (`MentionNode.ts`, `MentionPopup.tsx`).
  - Base `Person` sütunu doğrudan Vault üyelerinden avatar/handle seçicisine bağlandı.
  - Sol alt Status Bar'da cihaza özel **"Ben kimim?"** profil seçimi + VS Code Activity Bar'da okunmamış rozetli **`@` Mention & Bana Atananlar (Inbox)** paneli eklendi.
- **Sayfa İçi Gömülü Base / Inline & Linked View (Adım 3):**
  - `InlineBaseNode.tsx` ve `/base` Slash komutu ile herhangi bir Notion sayfasına canlı Tablo, Pano, Galeri veya Liste görünümü gömülebilir; yeni Inline Base oluşturup doğrudan sayfaya eklenebilir.
  - Markdown'da temiz ```` ```terracota-base ```` bloğu olarak saklanır ve çift yönlü senkronize çalışır.
- **Yerel Medya, Dosya Ekleri & Özel Kapak/Logo (Adım 4):**
  - Electron'da güvenli `terracota-asset://` protokolü ve `_assets/` deposu (`saveAssetBuffer`, `asset:pick`, `asset:open`) kuruldu.
  - Sayfaya sürükle-bırak, `Cmd+V` yapıştırma veya `/image` & `/file` komutlarıyla yerel görsel (`ImageBlockNode.tsx`) ve doküman eki (`FileAttachmentNode.tsx`, tıklayınca sistem uygulamasıyla açılır) eklenebilir.
  - Base `Files & Media` sütunu yerel dosya seçiciye bağlandı; sayfa başlığında özel yerel PNG/JPEG **kapak görseli** ve **özel logo ikonu** desteği eklendi.

### 2026-12-13 — Notion Tipografisi + Obsidian Bases Motoru (Adım 1)
- **Notion Birebir Font Yığını:**
  - Varsayılan: Sistem UI Sans (`ui-sans-serif`, `-apple-system`, `Segoe UI`, `Inter`)
  - Serif: `Source Serif 4` / `Lyon-Text` / `Georgia`
  - Mono: `IBM Plex Mono` / `SF Mono`
- **Obsidian Bases Motoru (`shared/baseEngine.ts`, `src/components/database/BaseView.tsx`, `BasePropertyCell.tsx`):**
  - Veritabanı kavramı Obsidian standardıyla **Base / Bases** (`.terracota-base.json`, eski `.terracota-db.json` ile geriye uyumlu) olarak isimlendirildi.
  - **15 Özellik (Property) Tipi + Dinamik Sütun Ekle/Sil/Gizle:** `text`, `number` (sade/`₺`/`$`/`%`), `select`, `multi_select`, `status`, `priority`, `person`, `date`, `checkbox`, `url`, `files`, `relation` (Başka Base'lere veya üst/alt göreve bağlantı), `formula` (canlı aritmetik formüller, ör. `adet * fiyat`), `created_time`, `tags`.
  - **5 Görünüm & Çoklu Kayıtlı Görünüm Sekmeleri (Saved Views):** **Tablo** (açılır `▶ Alt görevler` + sütun altı `Sum/Avg/Min/Max/%` hesaplamaları), **Pano / Kanban** (dinamik `Group By` + sürükle-bırak), **Galeri**, **Liste** ve **Takvim**.
  - **Görünüm Araç Çubuğu:** Çoklu **Filtre** oluşturucu, çoklu **Sıralama**, **Group By** ve görünüm bazlı özellik görünürlüğü.
  - Starter Vault'a birbirine `Relation` ile bağlı **Projeler** (`🎮`) ve **Görev Takibi** (`🧠`) Base'leri eklendi.

### 2026-12-13 — Tipografi & Font Sistemi İyileştirmesi
- Türkçe karakter (`ğ, ü, ş, ı, İ, ö, ç`) tam destekli, optik ölçeklemeli modern font eşleşmesi eklendi:
  - **VS Code Arayüzü:** `Inter` (optical sizing + OpenType `cv02/cv03/cv04/cv11`)
  - **Notion Sayfa (Varsayılan):** `Plus Jakarta Sans`
  - **Notion Sayfa (Serif):** `Newsreader` (editöryal optik serif)
  - **Kod, Markdown & Mono:** `JetBrains Mono` (ligatür destekli)
- Seçilen sayfa fontu, küçük metin ve tam genişlik tercihleri `localStorage` üzerinden kalıcı hale getirildi.

### 2026-12-13 — VS Code Çalışma Alanı Kabuğu + Saf Notion Sayfa Deneyimi
- **VS Code Arayüz Kabuğu (`src/components/vscode/`):**
  - **Activity Bar:** Gezgin (Explorer), Vault İçi Arama, Etiketler (`#tags`), Veritabanları, Graph View, Komut Paleti, Vault Değiştirici ve Tema geçişi.
  - **Primary Side Bar (Yeniden Boyutlandırılabilir Sash):** `AÇIK SEKMELER`, `VAULT AĞACI` (girinti kılavuz çizgileri ve satır içi aksiyonlar), `İÇİNDEKİLER (OUTLINE)` ve `BAĞLANTILAR` akordeon bölümleri + tam metin Arama, Etiket ağacı ve Veritabanı listesi panelleri.
  - **Title Bar & Command Center:** Ortada tıklanabilir VS Code arama/komut çubuğu (`⌘K` / `⌘P`) ve sağda panel aç/kapa düğmeleri.
  - **Çoklu Sekme Çubuğu (Tab Bar) & Breadcrumbs:** Aynı anda birden fazla sayfa, veritabanı ve Graph View sekmesi açma, orta tık/`⌘W` ile kapatma, aktif sekme üst vurgu şeridi ve dosya yolu breadcrumb'ları.
  - **Status Bar:** Sol altta Terracotta Vault rozeti, toplam sayfa/etiket/geri bağlantı sayısı; sağ altta kelime sayısı, tahmini okuma süresi, UTF-8 ve aktif görünüm modu.
- **Saf Notion Sayfa İçi Deneyimi (`src/components/editor/`):**
  - Kapak banner'ı + kapağın üzerine taşan büyük Notion sayfa ikonu, başlık üstü hover kontrolleri (`İkon ekle`, `Kapak ekle`).
  - Sağ üst `···` Notion Sayfa Stili menüsü (**Varsayılan / Serif / Mono** yazı tipi, **Küçük metin**, **Tam genişlik**).
  - Kenarlıksız Notion Özellikler (Properties) tablosu.
  - Her bloğun sol kenarında hover ile beliren **`+` (yeni blok & `/` menüsü)** ve **`⋮⋮` (Dönüştür, Yukarı/Aşağı Taşı, Çoğalt, Sil)** blok tutamacı.
  - Metin seçildiğinde açılan Notion **Selection Bubble Toolbar** (`H1`, `H2`, `B`, `I`, `S`, `<>`, Vurgu, `[[Bağla]]`).

### 2026-12-13 — Terracota v0.1.0 MVP
- **Kurulum & Tema:** Electron 34 + Vite 6 + React 19 + Tailwind CSS v4 + Terracotta Açık/Koyu tasarım sistemi kuruldu.
- **Vault Motoru:** `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts` ve `shared/frontmatter.ts` ile yerel `.md` + YAML frontmatter okuma/yazma, klasör/veritabanı yönetimi, backlink hesaplama ve `chokidar` dosya izleyici oluşturuldu.
- **Hibrit Blok Editör:** TipTap tabanlı blok editör, `/` Slash komut menüsü, `[[Wikilink]]` çipleri & otomatik tamamlama, Obsidian uyumlu Callout ve Toggle blokları, sayfa ikonu/kapak seçici, Notion tarzı Frontmatter Özellik çubuğu ve ham Markdown kaynak modu eklendi.
- **Navigasyon & Arama:** Sol ağaç menüsü, `#etiket` filtresi, sağ Inspector (Geri Bağlantılar, Giden Bağlantılar, İçindekiler) ve `Cmd+K` Komut Paleti tamamlandı.
- **Graph View:** HTML5 Canvas 2D üzerinde 60fps çalışan force-directed bilgi ağı (Global/Local mod, pan/zoom/drag, düğüm önizleme) tamamlandı.
- **Veritabanları:** Tablo (hücre içi düzenleme & sıralama), Kanban (sürükle-bırak ile anlık YAML güncelleme) ve Takvim (aylık görünüm & güne hızlı kayıt ekleme) görünümleri tamamlandı.
- **Doğrulama:** `npm run typecheck`, `npm run build` ve yerel Vault CRUD + Backlinks + Veritabanı testi sıfır hata ile geçti.
