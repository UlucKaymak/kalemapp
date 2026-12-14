# Kalemlique — VS Code Visual Design System

> **Durum:** Taslak (Düzenlemeye Açık) · **Hedef Sürüm:** v0.7.0 Redesign  
> **Amaç:** Kalemlique'in tüm arayüzünü (Workbench iskeleti, Editör, Bases, Canvas, Graph, Ayarlar, Başlangıç, Modallar ve Popover'lar) tutarlı, keskin, yoğun ve yüksek hassasiyetli **Visual Studio Code (Modern Dark / Modern Light)** görsel estetiğine taşımak için tek doğruluk kaynağı (Single Source of Truth).
>
> **Nasıl Kullanılır?** Bu dosyadaki renk kodlarını, piksel değerlerini, kenar yuvarlaklıklarını veya bölüm sonundaki **Karar Noktalarını** doğrudan düzenleyip kaydedin. Onay verdiğinizde tüm uygulama bu dokümandaki token ve bileşen kurallarına göre baştan düzenlenecektir.

---

## 1. Tasarım Felsefesi & Temel İlkeler

VS Code estetiğini benzerlerinden ayıran 6 temel kural — uygulama genelinde **istisnasız** uygulanır:

1. **Enstrüman Hassasiyeti (Instrument-Grade Density):** Arayüz bir "pazarlama sayfası" veya "SaaS dashboard" değil, profesyonel bir çalışma tezgâhıdır. Şişkin kart boşlukları, dekoratif bento kutuları ve gereksiz dolgu alanları yerine bilgi yoğunluğu yüksek, okunaklı ve kompakt satırlar kullanılır.
2. **Keskin Geometri (Crisp Corners):**
   - Workbench iskeleti (sekmeler, paneller, kenar çubuğu, durum çubuğu, liste satırları): **`0px`**
   - Form kontrolleri (input, buton, select, checkbox, kbd, rozet): **`2px`**
   - Hover vurguları, küçük araç düğmeleri, tooltip'ler: **`4px`**
   - Kayan menüler, popover'lar, Command Palette, diyaloglar: **`5px`–`6px`**
   - `rounded-lg` (`8px`), `rounded-xl` (`12px`) ve `rounded-2xl` kullanımı **kaldırılır**.
3. **1px Çizgi Disiplini (Hairline Borders over Shadows):** Yüzey ayrımı kaba gölgelerle değil, kontrollü yüzey tonu farkı ve **`1px solid`** sınır çizgileriyle yapılır. Glassmorphism / `backdrop-blur` kullanılmaz.
4. **Tek Odak Dili (Sharp Focus Border):** Klavye veya fare odağı aldığında tüm input, liste, buton ve panellerde bulanık hale (`ring` / `glow`) yerine keskin **`1px solid var(--vsc-focus-border)`** uygulanır.
5. **Anlık ve Sessiz Hareket (Subtle Motion):** Geçişler `80ms–120ms ease` aralığındadır. Zıplayan `scale()` efektleri, abartılı hover animasyonları ve dikkat dağıtan dekoratif efektler kullanılmaz.
6. **Öngörülebilir Hiyerarşi:** Sol Sidebar, Sağ Inspector ve Alt Panel aynı başlık yüksekliği (`35px`), aynı katlanabilir bölüm başlığı (`22px`) ve aynı liste satır davranışını paylaşır.

---

## 2. Renk & Yüzey Mimarisi (Token Sözleşmesi)

Mevcut kod tabanındaki dağınık `--bg-*`, `--border-*`, `--notion-*` ve tanımsız `--vsc-bg` değişkenleri tek bir semantik **`--vsc-*`** katmanında birleştirilir.

### 2.1. Varsayılan Tema: **VS Code Modern** (Yeni Varsayılan)

> VS Code 1.80+ **Dark Modern** ve **Light Modern** paletlerinin birebir referans değerleri.

| Semantik Token | Kullanım Alanı | Dark Modern | Light Modern |
| --- | --- | --- | --- |
| `--vsc-bg-chrome` | Title Bar, Activity Bar, Side Bar, Bottom Panel, Status Bar | `#181818` | `#f8f8f8` |
| `--vsc-bg-editor` | Ana editör tuvali, aktif sekme, ana çalışma yüzeyi | `#1f1f1f` | `#ffffff` |
| `--vsc-bg-tab-inactive` | Pasif sekme arka planı | `#181818` | `#f8f8f8` |
| `--vsc-bg-tab-active` | Aktif sekme (editörle kesintisiz birleşir) | `#1f1f1f` | `#ffffff` |
| `--vsc-bg-widget` | Command Palette, Context Menu, Popover, Modal, Tooltip | `#252526` | `#ffffff` |
| `--vsc-bg-input` | Input, Select, Search kutusu, Textarea | `#313131` | `#ffffff` |
| `--vsc-bg-subtle` | İkincil buton, kbd, kod bloğu üst bar, grup yüzeyi | `#2b2b2b` | `#eeeeee` |
| `--vsc-bg-hover` | Liste, tab, ağaç ve araç çubuğu hover arka planı | `#2a2d2e` | `#e8e8e8` |
| `--vsc-bg-list-active` | Odaklı seçili liste/ağaç/menü satırı | `#04395e` | `#0060c0` |
| `--vsc-bg-list-active-fg` | Odaklı seçili satır metni | `#ffffff` | `#ffffff` |
| `--vsc-bg-list-inactive` | Odak dışındaki seçili liste/ağaç satırı | `#37373d` | `#e4e6f1` |
| `--vsc-border` | Panel ayırıcıları, tab çizgileri, tablo ızgaraları | `#2b2b2b` | `#e5e5e5` |
| `--vsc-border-strong` | Input, dropdown, kart ve sekme grubu kenarlığı | `#3c3c3c` | `#cecece` |
| `--vsc-border-widget` | Kayan menü, Command Palette ve Modal çerçevesi | `#454545` | `#c8c8c8` |
| `--vsc-tree-indent` | Dosya ağacı girinti kılavuz çizgisi | `#404040` | `#d4d4d4` |
| `--vsc-fg-primary` | Ana metin, aktif sekme, aktif başlıklar | `#cccccc` | `#3b3b3b` |
| `--vsc-fg-bright` | Yüksek vurgulu başlıklar, aktif ikonlar, H1–H2 | `#ffffff` | `#1f1f1f` |
| `--vsc-fg-secondary` | Açıklamalar, pasif sekme, breadcrumb | `#9d9d9d` | `#616161` |
| `--vsc-fg-muted` | Placeholder, pasif ikonlar, yardımcı meta | `#6e7681` | `#8c8c8c` |
| `--vsc-fg-disabled` | Devre dışı kontroller | `#5a5a5a` | `#a6a6a6` |
| `--vsc-focus-border` | Aktif odak çerçevesi (`1px solid`) | `var(--vsc-accent)` | `var(--vsc-accent)` |
| `--vsc-selection-bg` | Editör metin seçimi | `#264f78` | `#add6ff` |
| `--vsc-find-match` | Sayfa içi arama eşleşmesi | `rgba(234, 92, 0, 0.33)` | `rgba(234, 92, 0, 0.25)` |
| `--vsc-find-current` | Aktif arama eşleşmesi | `#515c6a` | `#a8ac94` |

### 2.2. Alternatif Tema Stilleri (Opsiyonel Seçenekler)

Mevcut Kalemlique tema motoru korunur; tüm stiller aynı `--vsc-*` token sözleşmesini doldurur:

| Tema Stili | Dark Chrome / Editor / Border / Text | Light Chrome / Editor / Border / Text | Karakter |
| --- | --- | --- | --- |
| **`vscode-modern`** *(Varsayılan)* | `#181818` / `#1f1f1f` / `#2b2b2b` / `#cccccc` | `#f8f8f8` / `#ffffff` / `#e5e5e5` / `#3b3b3b` | Orijinal VS Code Modern |
| **`monochrome`** | `#111111` / `#181818` / `#262626` / `#ececec` | `#f3f3f3` / `#ffffff` / `#e5e5e5` / `#141414` | Saf yüksek kontrast siyah-beyaz |
| **`dim`** | Vurgu renginden dinamik `%6–10` tonlanan loş yüzey | Vurgu renginden dinamik `%4–8` tonlanan yumuşak gri | Göz yormayan tonlu çalışma alanı |
| **`catppuccin`** | `#181825` / `#1e1e2e` / `#313244` / `#cdd6f4` | `#e6e9ef` / `#eff1f5` / `#ccd0da` / `#4c4f69` | Mocha (Dark) / Latte (Light) |

### 2.3. Vurgu Renkleri (Accent Presets)

| Preset ID | Ad | Dark Hex | Light Hex | Not |
| --- | --- | --- | --- | --- |
| `vscode-blue` *(Varsayılan)* | VS Code Blue | `#0078d4` | `#005fb8` | Klasik VS Code vurgu rengi |
| `system` | Sistem Rengi | OS Accent | OS Accent | macOS / Windows canlı vurgu |
| `terracotta` | Terracotta | `#d96b43` | `#c2552e` | Kalemlique imza rengi |
| `monochrome` | Monochrome | `#e5e5e5` | `#1f1f1f` | Nötr monokrom vurgu |
| `emerald` | Emerald | `#2ea043` | `#1a7f37` | Yeşil vurgu |
| `violet` | Amethyst | `#8957e5` | `#6639ba` | Mor vurgu |
| `amber` | Amber | `#d29922` | `#9a6700` | Kehribar vurgu |
| `rose` | Rose | `#e5534b` | `#cf222e` | Kırmızı/gül vurgu |
| `custom` | Özel | Kullanıcı seçimi | Kullanıcı seçimi | WCAG otomatik ön plan kontrastı |

Türetilen Accent Tokenları (otomatik hesaplanır):
- `--vsc-accent`: Ana vurgu
- `--vsc-accent-hover`: Dark'ta `%12` aydınlatılmış, Light'ta `%12` koyulaştırılmış
- `--vsc-accent-fg`: WCAG luminans kontrolü (`#ffffff` veya `#111111`)
- `--vsc-accent-soft`: `%14` opaklık (badge, seçili filtre, aktif ikon arka planı)
- `--vsc-accent-selection`: `%26` opaklık (odaklı liste seçimi için alternatif ton)

### 2.4. Semantik Durum & Tanılama Renkleri (Diagnostics / Sync / Git)

| Token | Anlamı | Dark Modern | Light Modern |
| --- | --- | --- | --- |
| `--vsc-info` | Bilgi, bağlantı, senkron | `#3794ff` | `#1a85ff` |
| `--vsc-success` | Tamamlandı, canlı bağlı, eklendi | `#89d185` | `#388a34` |
| `--vsc-warning` | Uyarı, çakışma, kırık bağlantı | `#cca700` | `#bf8803` |
| `--vsc-error` | Hata, silme, çevrimdışı | `#f14c4c` | `#e51400` |
| `--vsc-modified` | Değiştirilmiş öğe / taslak | `#e2c08d` | `#895503` |

### 2.5. Kod Sözdizimi Renklendirme (VS Code Dark+ / Light+)

| Token Sınıfı | Dark+ | Light+ |
| --- | --- | --- |
| Comment (`hljs-comment`) | `#6a9955` | `#008000` |
| Keyword (`hljs-keyword`) | `#569cd6` | `#0000ff` |
| Control / Meta (`hljs-meta`) | `#c586c0` | `#af00db` |
| String (`hljs-string`) | `#ce9178` | `#a31515` |
| Number (`hljs-number`) | `#b5cea8` | `#098658` |
| Function (`hljs-title.function_`) | `#dcdcaa` | `#795e26` |
| Type / Class (`hljs-type`, `built_in`) | `#4ec9b0` | `#267f99` |
| Variable / Property (`hljs-attr`) | `#9cdcfe` | `#001080` |

### 2.6. Base Özellik & Durum Çip Paleti (VS Code Badge Kalibrasyonu)

Mevcut 9 renkli özellik sistemi korunur; ancak dolgun "Notion hapı" yerine **düşük doygunluklu, `1px` çerçeveli, `3px` köşeli** VS Code rozet görünümüne çekilir:
- `gray`, `brown`, `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`
- Her çip: `background: color-mix(in srgb, <dot> 16%, transparent)`, `border: 1px solid color-mix(in srgb, <dot> 32%, transparent)`, `color: <fg>`, `border-radius: 3px`.

---

## 3. Tipografi Sistemi

### 3.1. Font Aileleri

```css
:root {
  --font-ui: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', system-ui, sans-serif;
  --font-editor-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', system-ui, sans-serif;
  --font-editor-serif: 'Source Serif 4', Georgia, Cambria, serif;
  --font-mono: 'IBM Plex Mono', 'SF Mono', Menlo, Monaco, Consolas, 'Cascadia Code', monospace;
}
```

### 3.2. Workbench & İçerik Tipografi Ölçeği

| Rol | Boyut | Ağırlık | Satır Yüksekliği | Harf Aralığı | Kullanım |
| --- | --- | --- | --- | --- | --- |
| `ui-section` | `11px` | `700` | `16px` | `+0.04em` (UPPERCASE) | Sidebar viewlet başlığı, Accordion başlığı (`EXPLORER`, `OUTLINE`), Bottom panel sekmeleri |
| `ui-micro` | `11px` | `500` | `14px` | `0` | Status Bar, Breadcrumbs, Sayaç rozetleri, `kbd` kısayolları |
| `ui-caption` | `12px` | `400` | `16px` | `0` | Yardımcı açıklamalar, dosya yolu alt metinleri, zaman damgaları |
| `ui-body` | `13px` | `400` | `18px` | `0` | **Standart Workbench metni:** Tree satırları, Sekmeler, Input'lar, Butonlar, Menüler, Ayarlar, Tablo hücreleri |
| `ui-body-strong` | `13px` | `600` | `18px` | `0` | Ayar başlıkları, modal başlıkları, seçili grup adları |
| `ui-title` | `15px` | `600` | `20px` | `-0.01em` | Modal/Diyalog üst başlığı, Settings ana kategori başlığı |
| `editor-body` | `15px` | `400` | `1.62` | `-0.003em` | Not editörü gövde metni (Small Text: `13.5px`) |
| `editor-h1` | `28px` (`1.86em`) | `700` | `1.24` | `-0.024em` | Sayfa içi H1 (altında `1px solid var(--vsc-border)`) |
| `editor-h2` | `21px` (`1.4em`) | `600` | `1.3` | `-0.016em` | Sayfa içi H2 |
| `editor-h3` | `17px` (`1.13em`) | `600` | `1.38` | `-0.008em` | Sayfa içi H3 |
| `editor-page-title` | `30px` | `700` | `1.2` | `-0.025em` | Not / Base sayfa başlığı |
| `code-inline` | `12.5px` | `400` | `1.4` | `0` | Satır içi kod (`--font-mono`) |
| `code-block` | `13px` | `400` | `1.55` | `0` | Kod blokları & Source Mode (`--font-mono`, ligatures açık) |

> **Sayısal Hizalama:** Tüm sayaçlar, tarih/saatler, tablo sayı sütunları, satır numaraları ve revizyon numaraları `font-variant-numeric: tabular-nums` kullanır.

---

## 4. Geometri, Boşluk (Spacing), Yoğunluk & Katmanlar

### 4.1. Border Radius Ölçeği (Kesin Kural)

| Token | Değer | İzin Verilen Bileşenler |
| --- | --- | --- |
| `--vsc-radius-none` | `0px` | Title Bar, Activity Bar, Side Bar, Tabs, Tree satırları, Bottom Panel, Status Bar, Scrollbar, Tablo hücreleri |
| `--vsc-radius-xs` | `2px` | Input, Select, Textarea, Primary/Secondary Button, Checkbox, Badge/Chip, `kbd`, Inline Code |
| `--vsc-radius-sm` | `4px` | Icon/Toolbar button hover, Context Menu satır seçimi, Tooltip, Canvas kartları, Code Block, Callout |
| `--vsc-radius-menu` | `5px` | Context Menu, Dropdown listesi, Popover konteyneri |
| `--vsc-radius-md` | `6px` | Command Palette (Quick Input), Command Center arama kutusu, Modal/Diyalog penceresi |
| `--vsc-radius-full` | `9999px` | Yalnızca: Activity Bar sayaç rozeti, canlı online durum noktası (`6px`), kullanıcı avatarı |

### 4.2. Boşluk & Yoğunluk (4px Grid + Compact / Comfortable)

| Ölçü | `compact` *(Orijinal VS Code)* | `comfortable` *(Rahat)* |
| --- | --- | --- |
| Title Bar yüksekliği | `35px` | `35px` |
| Tab Bar yüksekliği | `35px` | `35px` |
| Breadcrumbs yüksekliği | `22px` | `24px` |
| Status Bar yüksekliği | `22px` | `22px` |
| Activity Bar genişliği | `48px` | `48px` |
| Viewlet Header yüksekliği | `35px` | `35px` |
| Accordion Section Header | `22px` | `24px` |
| Tree / Liste satır yüksekliği | `22px` | `26px` |
| Menu satır yüksekliği | `24px` | `26px` |
| Input / Button yüksekliği | `26px` | `28px` |
| Base Tablo satır yüksekliği | `28px` | `32px` |

### 4.3. Gölgeler & Z-Index Katmanları

```css
/* Dark */
--vsc-shadow-scroll: 0 6px 6px -6px rgba(0, 0, 0, 0.65); /* Scroll edilen listede üst gölge */
--vsc-shadow-widget: 0 2px 8px rgba(0, 0, 0, 0.36);       /* Popover, Context Menu, Tooltip */
--vsc-shadow-overlay: 0 8px 28px rgba(0, 0, 0, 0.56);     /* Command Palette, Modal */

/* Light */
--vsc-shadow-scroll: 0 6px 6px -6px rgba(0, 0, 0, 0.14);
--vsc-shadow-widget: 0 2px 8px rgba(0, 0, 0, 0.14);
--vsc-shadow-overlay: 0 8px 28px rgba(0, 0, 0, 0.2);
```

| Katman | Z-Index | Kullanım |
| --- | --- | --- |
| `base` | `0–10` | Editör, Canvas, Graph, Base |
| `chrome` | `20` | Activity Bar, Side Bar, Bottom Panel, Status Bar, Resize Sash |
| `sticky` | `30` | Tablo başlıkları, Sticky ayar başlığı |
| `titlebar` | `40` | Title Bar & Window Menu |
| `floating` | `60` | Canvas/Ink araç çubuğu, Editor bubble toolbar |
| `popover` | `120` | Context Menu, Dropdown, Slash Menu, Wikilink/Mention Popup, Date Picker |
| `palette` | `180` | Command Palette (Quick Input) |
| `modal` | `220` | Diyaloglar (`JoinTeamspaceModal`, `ImageCropModal`, vb.) |
| `toast` | `260` | Sağ alt bildirimler (Notifications) |
| `tooltip` | `300` | Tooltip'ler |

### 4.4. VS Code Scrollbar

- Genişlik: Editörde `10px`, Sidebar/Panel/Popover'da `6px`.
- Track: Şeffaf (`transparent`), sol kenarda opsiyonel `1px solid var(--vsc-border)`.
- Thumb: `border-radius: 0px`, varsayılan `rgba(121, 121, 121, 0.35)`, hover `rgba(121, 121, 121, 0.6)`, active `rgba(191, 191, 191, 0.5)`.
- Kaydırılmış kapsayıcıların üst kenarında VS Code'un imzası olan ince **scroll shadow** (`--vsc-shadow-scroll`).

---

## 5. İkonografi (Codicon Dili)

Mevcut `lucide-react` ikon kütüphanesi korunur; ancak tüm uygulamada **VS Code Codicons** inceliği ve oranları zorunlu kılınır:

| Konum | Boyut | Stroke Width | Renk (Varsayılan → Hover/Aktif) |
| --- | --- | --- | --- |
| Activity Bar | `22px–24px` | `1.5` | `--vsc-fg-muted` → `--vsc-fg-bright` |
| Title Bar / Tab Bar / Toolbar Aksiyonları | `15px–16px` | `1.5` | `--vsc-fg-secondary` → `--vsc-fg-bright` |
| Tree / Liste / Tab / Menu İkonları | `14px–15px` | `1.5` | Dosya tipine göre veya `--vsc-fg-secondary` |
| Chevron / Close (`×`) / Status Bar | `12px–13px` | `1.6` | `--vsc-fg-muted` → `--vsc-fg-primary` |

**Dosya Tipi İkon Renk Kodlaması (VS Code File Icon Theme yaklaşımı):**
- Klasör: `--vsc-fg-secondary` (açık/kapalı chevron ile; klasör ikonu opsiyonel veya minimalist)
- `.md` Not: `--vsc-info` (`#519aba` / `#3794ff`) veya nötr `--vsc-fg-secondary`
- `.base` Veritabanı: `--vsc-warning` (`#cbcb41` / `#d29922`)
- `.canvas` Pano: `#c586c0` (mor/pembe diyagram tonu)
- Graph / Team / Settings: `--vsc-fg-secondary` (seçiliyken `--vsc-fg-bright`)

---

## 6. Ortak UI Bileşenleri (Primitives)

Yeniden tasarım aşamasında `src/components/ui/` altında tek standart bileşen seti oluşturulacak ve tüm ekranlardaki ad-hoc Tailwind buton/input/modal sınıfları bunlara bağlanacaktır:

### 6.1. Butonlar (`VscButton`)
- **Primary:** `height: 26px/28px`, `padding: 0 12px`, `radius: 2px`, `bg: var(--vsc-accent)`, `fg: var(--vsc-accent-fg)`, `font: 13px / 500`. Hover: `var(--vsc-accent-hover)`. Focus: `1px solid var(--vsc-focus-border)` + `1px` iç boşluk.
- **Secondary:** `bg: var(--vsc-bg-subtle)`, `fg: var(--vsc-fg-primary)`, `border: 1px solid var(--vsc-border-strong)`, `radius: 2px`. Hover: `var(--vsc-bg-hover)`.
- **Danger:** `bg: var(--vsc-error)`, `fg: #ffffff`, `radius: 2px` (veya subtle danger: `border: 1px solid var(--vsc-error)`, `fg: var(--vsc-error)`).
- **Icon / Toolbar Button (`VscIconButton`):** `22px × 22px` (Title/Tab/Header) veya `26px × 26px` (Editör/Canvas), `radius: 4px`, şeffaf zemin → hover `var(--vsc-bg-hover)`. Aktif/toggle durumunda `bg: var(--vsc-accent-soft)`, `fg: var(--vsc-accent)`, `border: 1px solid var(--vsc-accent-border)`.

### 6.2. Form Kontrolleri (`VscInput`, `VscSelect`, `VscCheckbox`, `VscToggle`)
- **Text / Search Input:** `height: 26px/28px`, `padding: 0 8px`, `radius: 2px`, `bg: var(--vsc-bg-input)`, `border: 1px solid var(--vsc-border-strong)`, `font: 13px`. Focus: `border-color: var(--vsc-focus-border)` (gölgesiz, keskin).
  - *Search Input içi mini toggle'lar (VS Code tarzı):* Sağ içte `20px × 20px` `2px` radiuslu küçük butonlar (`Aa`, `.*`, filtre vb.).
- **Select / Dropdown:** Input ile birebir aynı kutu (`26px`, `2px` radius) + sağda `12px` chevron. Açılan liste `VscMenu` stilini kullanır.
- **Checkbox:** `16px × 16px`, `radius: 2px` (VS Code kutu estetiği — yuvarlak `4.5px` değil!), `bg: var(--vsc-bg-input)`, `border: 1px solid var(--vsc-border-strong)`. İşaretli: `bg: var(--vsc-accent)`, `border: var(--vsc-accent)`, keskin beyaz/kontrast tik.
- **Kbd (`VscKbd`):** `font-family: var(--font-mono)`, `font-size: 11px`, `padding: 1px 5px`, `radius: 3px`, `bg: var(--vsc-bg-subtle)`, `border: 1px solid var(--vsc-border-strong)`, alt kenar `border-bottom-width: 2px` (klasik VS Code tuş kapağı hissi!).

### 6.3. Liste, Ağaç & Katlanabilir Bölüm (`VscSectionHeader`, `VscTreeRow`)
- **Section Accordion Header (`22px`):** Üstte `1px solid var(--vsc-border)`, solda `12px` chevron, `11px` bold UPPERCASE başlık, sağda yalnızca hover'da beliren `20px` aksiyon ikonları (`+`, klasör, daralt).
- **Tree / List Row (`22px` compact / `26px` comfortable):**
  - Tam genişlik (`0px` radius, yan margin yok — VS Code'da satırlar kenardan kenara uzanır).
  - Hover: `var(--vsc-bg-hover)`.
  - Seçili (odaklı): `var(--vsc-bg-list-active)` + metin `var(--vsc-bg-list-active-fg)` + `1px inset var(--vsc-focus-border)`.
  - Seçili (odak dışı): `var(--vsc-bg-list-inactive)` + metin `var(--vsc-fg-primary)`.
  - Girinti: seviye başına `12px` + her seviyede `1px` dikey `--vsc-tree-indent` çizgisi.

### 6.4. Context Menu & Popover (`VscMenu`, `VscPopover`)
- Konteyner: `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `radius: 5px`, `padding: 4px`, `box-shadow: var(--vsc-shadow-widget)`.
- Menü satırı: `height: 24px`, `padding: 0 10px`, `radius: 4px`, `font: 13px`. Hover/odakta **`bg: var(--vsc-bg-list-active)` + `fg: #ffffff`** (VS Code imzası!).
- Ayırıcı çizgi: `1px solid var(--vsc-border-strong)`, `margin: 4px 0`.
- Sağ sütunda hizalanmış kısayol metni (`12px`, muted / aktifken `#ffffff/80`).

### 6.5. Modal / Diyalog (`VscDialog`)
- Arka plan örtüsü: `rgba(0, 0, 0, 0.4)` — **`backdrop-blur` YOK**.
- Kutu: `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `radius: 6px`, `box-shadow: var(--vsc-shadow-overlay)`, `max-width: 460px`.
- Üst başlık şeridi (`40px`): Sol başlık (`14px` semibold), sağda `×` ikon butonu, altta `1px solid var(--vsc-border)`.
- Alt aksiyon şeridi: Sağ hizalı Secondary + Primary butonlar (`8px` boşluk).

### 6.6. Resize Sash (`VscSash`)
- Görünmez `4px` etkileşim alanı (`-2px` taşma).
- Hover veya sürükleme sırasında `150ms` gecikmeyle `2px` kalınlığında `var(--vsc-accent)` çizgisine dönüşür (VS Code'un birebir sash davranışı).

---

## 7. Workbench İskeleti (Shell Anatomy)

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ ● ● ●   [◀ ▶]          [ 🔍 Kalemlique Vault   ⌘P ]          [◧ ⬓ ◨]  ⚙   │  Title Bar (35px)
├───┬──────────────────┬───────────────────────────────────┬─────────────────┤
│ ▌📄│ EXPLORER     ··· │ 📄 Introduction.md × │ ⊞ Tasks × │ OUTLINE    ···  │  Tab Bar (35px)
│ 🔍 │ ▾ OPEN EDITORS   ├──────────────────────────────────┤ ▾ HEADINGS      │
│ ＠ │   📄 Intro.md    │ Vault › Notes › Introduction.md  │   H1 Overview   │  Breadcrumbs (22px)
│ #  │ ▾ VAULT       +📁├──────────────────────────────────┤   H2 Setup      │
│ ⊞  │ │ ▾ Projects     │                                  │ ▾ BACKLINKS (3) │
│ 🕸 │ │   📄 Spec.md   │         Editor / Base /          │   ↗ Roadmap     │
│    │ │   ⊞ Tasks.base │         Canvas / Graph           │ ▾ TAGS          │
│    │ │   ◫ Arch.canvas│                                  │   #design       │
│    │ │                ├──────────────────────────────────┤                 │
│    │ │                │ TASKS 4  SCRATCHPAD  HEALTH 1  × │                 │  Bottom Panel (200px)
│ 👤 │ │                │ ☐ Review VS Code design tokens   │                 │
│ ⚙  │ │                │ ☐ Unify border radii across app  │                 │
├───┴──┴────────────────┴──────────────────────────────────┴─────────────────┤
│ [⊞ Kalemlique Vault]  ● Live · rev #42  ⚠ 1   │  420 words  Markdown  UTF-8│  Status Bar (22px)
└───────────────────────────────────────────────┴────────────────────────────┘
```

### 7.1. Title Bar (`35px`)
- Arka plan: `var(--vsc-bg-chrome)`, alt sınır `1px solid var(--vsc-border)`.
- Sol: macOS trafik ışıkları boşluğu (`72px`) + geçmiş **Geri/İleri (`◀ ▶`)** ok butonları (VS Code tarzı). Windows'ta logo + satır içi klasik menü (`File Edit View Go Help`).
- Orta: **Command Center** — `height: 22px`, `max-width: 480px`, `width: 38%`, `radius: 6px`, `bg: var(--vsc-bg-input)` (%50 şeffaf), `border: 1px solid var(--vsc-border-strong)`, içinde arama ikonu + aktif Vault adı (tıklayınca `⌘P` açılır). *(Ayarlardan gizlenebilir)*
- Sağ: 3 klasik VS Code yerleşim anahtarı (`PanelLeft`, `PanelBottom`, `PanelRight`) — aktif olan dolu/vurgulu ikon, pasif olan çizgisel ikon; Team modunda kompakt çevrimiçi avatarlar.

### 7.2. Activity Bar (`48px`)
- Arka plan: `var(--vsc-bg-chrome)`, sağ sınır `1px solid var(--vsc-border)`.
- Her ikon hücresi: `48px × 48px`, `0px` radius, **kutu/hap arka planı YOK**.
- Aktif durum: En sol kenarda tam `48px` boyunda **`2px solid var(--vsc-accent)`** dikey gösterge + ikon rengi `var(--vsc-fg-bright)`.
- Sayaç rozeti (Inbox / bildirim): Sağ alt köşede `16px` yuvarlak `var(--vsc-accent)` dolgu, `10px` bold `var(--vsc-accent-fg)`.
- Alt sabit grup: Hesap/Profil (`UserCircle2`), Tema Hızlı Geçişi (opsiyonel), Ayarlar (`Settings`).

### 7.3. Primary Side Bar (`220px–380px`)
- Arka plan: `var(--vsc-bg-chrome)`, sağ sınır `1px solid var(--vsc-border)`.
- Üstte `35px` Viewlet başlığı (`EXPLORER`, `SEARCH`, `TAGS`, `BASES`, `INBOX`) + sağda `···` / hızlı aksiyonlar.
- Explorer içinde VS Code accordion bölümleri: `OPEN EDITORS` (opsiyonel), `VAULT` (dosya ağacı).
- Search viewlet: Üstte tam genişlik `VscInput` + satır içi küçük toggle'lar, altında dosya bazlı gruplanmış ve eşleşen kelimesi `var(--vsc-find-match)` ile vurgulanmış sonuç ağacı.

### 7.4. Editor Tab Bar (`35px`) & Breadcrumbs (`22px`)
- Tab şeridi arka planı: `var(--vsc-bg-tab-inactive)`, alt sınır `1px solid var(--vsc-border)`.
- Aktif sekme: `bg: var(--vsc-bg-tab-active)`, en üstte **`1px` (veya `2px`) `var(--vsc-accent)`** üst çizgi, alt sınır `transparent` (editör yüzeyiyle kesintisiz birleşir), sağda `1px solid var(--vsc-border)`.
- Odak dışı Split grubundaki aktif sekme: üst çizgi `var(--vsc-border-strong)` olur.
- Sağ aksiyon grubu: `22px × 22px` Codicon butonları (Kalem Modu, Kaynak/Zengin Mod, Split Editor, Yeni Sayfa, Grubu Kapat).
- **Breadcrumbs Bar (`22px`):** Sekme şeridinin hemen altında, `bg: var(--vsc-bg-editor)`, `12px` `var(--vsc-fg-secondary)`, `›` ayırıcılı tıklanabilir yol (`Vault › Klasör › Not.md › Başlık`).

### 7.5. Secondary Side Bar / Inspector (`240px–380px`)
- Sol Sidebar'ın ayna simetriğidir: `bg: var(--vsc-bg-chrome)`, sol sınır `1px solid var(--vsc-border)`, `35px` başlık + `22px` katlanabilir bölümler (`OUTLINE`, `BACKLINKS`, `OUTGOING LINKS`, `INFO`, `ASSETS` — sekmeli kutu yerine VS Code accordion yapısı!).

### 7.6. Bottom Panel (`140px–440px`)
- `bg: var(--vsc-bg-chrome)`, üst sınır `1px solid var(--vsc-border)`.
- `35px` üst sekme çubuğu: `11px` UPPERCASE sekmeler (`TASKS`, `SCRATCHPAD`, `HEALTH`, `ACTIVITY`). Aktif sekmenin altında **`1px solid var(--vsc-accent)`** çizgi; yanında yuvarlak sayaç rozeti.
- Sağda filtre inputu + temizle/yenile aksiyonları + maksimize/kapat (`×`).

### 7.7. Status Bar (`22px`)
- `bg: var(--vsc-bg-chrome)`, üst sınır `1px solid var(--vsc-border)`, `12px` metin.
- **En sol köşe — Remote / Vault Indicator:** VS Code'un en ikonik detayı! Aktif Vault adını ve tipini (Personal / Team) taşıyan **`var(--vsc-accent)`** dolgulu (veya nötr) keskin `0px` blok (`height: 22px`, `padding: 0 10px`).
- Orta/Sol: Canlı Teamspace senkron durumu, not/base sayıları, sorun (`⚠ 0`) göstergesi.
- Sağ: Kelime sayısı, okuma süresi, aktif görünüm modu (`Rich Markdown` / `Source` / `Base` / `Canvas`), `UTF-8`.
- Her öğe `height: 22px`, `0px` radius, hover'da `var(--vsc-bg-hover)`.

### 7.8. Command Palette / Quick Input (`⌘P` / `⌘⇧P`)
- Konum: Ekranın ortasında değil, **VS Code gibi en üstten `40px` aşağıda** (Title Bar'ın hemen altında) açılır!
- Genişlik: `600px` (`max-w-[calc(100vw-24px)]`), `radius: 6px`, `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `box-shadow: var(--vsc-shadow-overlay)`.
- Arka plan dimmer: **Yok** (veya en fazla `%15` karartma — blur kesinlikle yok).
- Üstte `8px` iç boşlukla çerçeveli `VscInput` (`height: 28px`, odak rengi `--vsc-focus-border`).
- Liste satırları: `26px` yüksekliğinde tek satır yoğun düzen — `[ikon] Başlık  alt-yol (muted)` + sağda `VscKbd` kısayol rozeti. Seçili satır `var(--vsc-bg-list-active)` + `#ffffff`.

---

## 8. Uygulama Görünümlerinin VS Code Estetiğine Uyarlanması

Kalemlique'in benzersiz yetenekleri (Notlar, Bases, Canvas, Graph, Teamspaces) korunur; görsel kabukları VS Code diliyle bütünleştirilir:

### 8.1. Start Page (`StartPageView` → VS Code Welcome Tab)
- Mevcut ortalanmış "Spotlight + 3 Bento Kart" yapısı yerine **gerçek VS Code Welcome ekranı**:
  - **Üst Başlık:** `Kalemlique` (`26px` hafif/semibold) + altında alt başlık (`Local-First Workspace · <VaultName>`).
  - **2 Sütunlu Asimetrik Düzen (`max-w-[920px]`):**
    - **Sol Sütun:**
      - `Start` listesi: İkon + vurgu renkli metin linkleri (`New Note…`, `New Canvas…`, `New Base…`, `Open Vault…`, `Command Palette…`) — kart değil, temiz VS Code aksiyon listesi!
      - `Recent` listesi: Son notlar (`Not Adı` + muted klasör yolu + göreli zaman), `24px` satırlar.
    - **Sağ Sütun:**
      - `Templates & Walkthroughs`: Solunda `3px` vurgu şeritli, `4px` köşeli, `bg: var(--vsc-bg-chrome)`, `border: 1px solid var(--vsc-border)` kompakt şablon kartları + klavye kısayol özetleri.

### 8.2. Settings (`SettingsView` → VS Code Settings Editor)
- Mevcut büyük yuvarlak kartlı SaaS ayar sayfası yerine **gerçek VS Code Settings Editor**:
  - **Üst Sticky Bar:** Tam genişlik `Search settings` inputu + sağda `Reset` / `Open JSON/Folder` ikon butonları.
  - **Sol Sütun (`190px`):** `22px` ağaç düğümlerinden oluşan yapışkan kategori listesi (`Workbench`, `Appearance`, `Interface`, `Templates`, `Profile`, `Vaults`, `Team`, `Shortcuts`, `Updates`).
  - **Sağ İçerik (`max-w-[760px]`):**
    - Her ayar bağımsız satırdır; **dış kutu/kart yok**, sadece hover'da hafif zemin ve değiştirilmiş/odaklı ayarda **sol `2px solid var(--vsc-accent)` şeridi** vardır.
    - Başlık formatı: `Workbench: ` *(muted)* **`Color Theme`** *(bold `13px`)*.
    - Altında `13px` açıklama, hemen altında kompakt `VscSelect` / `VscInput` / `VscCheckbox` (`max-w-[320px]`).

### 8.3. Note Editor (Markdown & Bloklar)
- Tuval arka planı `var(--vsc-bg-editor)` — sekme ile sıfır kesinti.
- Sayfa üstü Cover, Icon, Title ve `PropertiesBar` korunur; `PropertiesBar` satırları `26px` yüksekliğinde, `1px` hairline ayırıcılı, keskin `2px` input/çip düzenine çekilir.
- **Kod Blokları:** Üstünde `28px` VS Code başlık çubuğu (`bg: var(--vsc-bg-chrome)`, solda dil etiketi mono `11px`, sağda `Copy` ikon butonu), altında `Dark+ / Light+` sözdizimi renklendirmesi, `radius: 4px`, `border: 1px solid var(--vsc-border)`.
- **Source Mode (Ham Markdown):** Sol kenarda sabit genişlikli **satır numaraları (gutter)**, `var(--font-mono)`, aktif satır vurgusu — tam Monaco Editor deneyimi.
- **Callout & Tablolar:** `radius: 4px`, `border: 1px solid var(--vsc-border)`, Callout sol kenarında `3px` semantik vurgu şeridi.
- **Slash Menu / Wikilink / Mention / Tag Popup:** Tamamen `VscMenu` standardını kullanır (`5px` radius, `24px–28px` satırlar, accent seçim satırı).

### 8.4. Bases (Tablo, Pano, Liste, Galeri, Takvim)
- **Görünüm Sekmeleri (`BaseViewsBar`):** VS Code Panel Tab estetiği (`11px–12px`, aktif görünümde `2px` alt çizgi, keskin filtre/sıralama çubuğu).
- **Tablo (`BaseTableView`):** VS Code Data Grid — `28px` satırlar, `bg: var(--vsc-bg-chrome)` sticky başlıklar, `1px solid var(--vsc-border)` ızgara çizgileri, odaklı hücrede `1px solid var(--vsc-focus-border)`.
- **Kanban Pano (`BaseView` Board):** Sütunlar `bg: var(--vsc-bg-chrome)`, `border: 1px solid var(--vsc-border)`, `radius: 4px`; kartlar `bg: var(--vsc-bg-editor)`, `border: 1px solid var(--vsc-border-strong)`, `radius: 3px`, gölgesiz.
- **Liste & Takvim:** `26px` yoğun satırlar, keskin `1px` takvim ızgarası, bugün hücresinde `var(--vsc-accent)` `2px` köşeli rozet.

### 8.5. Canvas (Sonsuz Tahta)
- Zemin: `var(--vsc-bg-editor)` + düşük kontrastlı teknik nokta ızgarası.
- Düğüm Kartları: `radius: 4px`, `border: 1px solid var(--vsc-border-strong)`, seçiliyken `1.5px solid var(--vsc-accent)` + keskin `6px × 6px` kare tutamaçlar (yuvarlak değil). *(Yapışkan notların post-it estetiği korunabilir.)*
- Kayan Araç Çubukları (Üst/Alt & Zoom/Minimap): `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `radius: 4px`, `box-shadow: var(--vsc-shadow-widget)`, içinde `VscIconButton`'lar.

### 8.6. Graph View & Members View
- **Graph View:** Tuval tam `var(--vsc-bg-editor)`, düğümler VS Code semantik renkleri, sol/sağ üst kontroller `VscWidget` kutuları (`4px` radius, `1px` border).
- **Members View:** VS Code Extensions / Accounts yönetim paneli estetiği — kompakt `36px` üye satırları, `2px` rol rozetleri (`Owner`, `Admin`, `Editor`, `Viewer`), keskin davet kodu alanı.

---

## 9. Mevcut Kod Tabanı Denetimi (Değişecek Tutarsızlıklar)

Mevcut `src/` taramasında tespit edilen ve redesign sırasında temizlenecek uyumsuzluklar:

1. **Köşe Yuvarlaklığı Dağınıklığı:** Kod tabanında `rounded-md` (441×), `rounded` (382×), `rounded-lg` (113×), `rounded-full` (92×), `rounded-xl` (1×) ve keyfi `rounded-[4px]` / `rounded-[11px]` karmaşası var → Tümünün `0px / 2px / 4px / 5px / 6px` ölçeğine indirilmesi gerekiyor.
2. **Çift ve Eksik CSS Tokenları:** `--vsc-*`, `--bg-*`, `--border-*`, `--notion-*` paralel yaşıyor ve 10 yerde tanımsız `var(--vsc-bg)` referansı mevcut → Tek `--vsc-*` token setine geçilecek, geriye dönük aliaslar geçici olarak korunup temizlenecek.
3. **Bulanık Arka Plan & Büyük Gölgeler:** Modallarda ve Command Palette'te `backdrop-blur-[2px]` ve 59× `var(--shadow-lg)` kullanılıyor → VS Code'un keskin `1px` çerçeveli widget diline dönüştürülecek.
4. **SaaS / Bento Kalıntıları:** `StartPageView` bento kartları, `SettingsView` yuvarlak ayar kutuları, `ActivityBar` `rounded-lg` hızlı oluşturma butonları ve ortada açılan `CommandPalette` → Birebir VS Code Welcome, Settings Editor, Activity Bar ve üstten açılan Quick Input tasarımına çevrilecek.
5. **Bileşen Tekrarı:** Input, buton, modal, popover ve dropdown sınıfları 40+ dosyada elle tekrar yazılmış → `src/components/ui/` altında merkezi `Vsc*` primitives katmanı kurulacak.

---

## 10. Senin Karar Noktaların (Düzenleyebilirsin!)

Uygulamaya geçmeden önce aşağıdaki tercihleri istediğin gibi değiştirebilirsin (`[x]` seçili olanı gösterir):

### A. Varsayılan Tema & Renk
- **Varsayılan Tema Stili:**
  - [x] **VS Code Modern** (`#181818` / `#1f1f1f` Dark Modern & `#f8f8f8` / `#ffffff` Light Modern)
  - [ ] **Monochrome** (`#111111` / `#191919` saf siyah-beyaz)
- **Varsayılan Vurgu Rengi (Accent):**
  - [x] **VS Code Blue** (`#0078d4` / `#005fb8`)
  - [ ] **Sistem Rengi** (macOS / Windows OS accent)
  - [ ] **Terracotta** (`#d96b43`)
  - [ ] **Monochrome** (`#e5e5e5` / `#1f1f1f`)

### B. Workbench Detayları
- **Varsayılan Yoğunluk (Density):**
  - [x] **Compact (Orijinal VS Code)** — `22px` ağaç/liste satırları, `26px` input/butonlar
  - [ ] **Comfortable (Biraz Ferah)** — `26px` ağaç/liste satırları, `28px` input/butonlar
- **Title Bar'daki Command Center (Ortadaki Arama Kutusu):**
  - [x] **Varsayılan Açık** (VS Code'daki gibi ortada Vault adı + `⌘P` arama çubuğu)
  - [ ] **Varsayılan Gizli** (mevcut davranış gibi ayarlardan açılır)
- **Status Bar (Alt Çubuk):**
  - [x] **Varsayılan Açık** + sol köşede vurgulu **Remote/Vault Indicator** bloğu
  - [ ] **Varsayılan Açık** + tamamen nötr (renksiz) sol köşe
  - [ ] **Varsayılan Gizli** (`⌘⇧B` ile açılır)
- **Command Palette Konumu:**
  - [x] **Üstten Açılan (Orijinal VS Code)** — Title Bar'ın hemen altında, blur yok
  - [ ] **Ekran Ortasında (Spotlight tarzı)** — hafif koyu arka plan

### C. Editör & Domain Görünümleri Dengesi
- **Not Editörü (NoteEditor) Hissiyatı:**
  - [x] **Hibrit VS Code + Temiz Doküman** (Chrome tamamen VS Code, kod blokları/tablolar/properties keskin VS Code; ancak yazı alanı okunaklı tipografi, kapak ve blok tutamaçlarını korur)
  - [ ] **Tam IDE / Minimalist Markdown** (Kapak görselleri daha sade, maksimum yoğunluk, neredeyse sıfır dekorasyon)
- **Start Page (Yeni Sekme):**
  - [x] **VS Code Welcome Layout** (2 sütun: solda Start/Recent listeleri, sağda Templates/Walkthroughs)
  - [ ] **Kompakt Merkezi Arama + Hızlı Eylemler** (mevcut düzenin VS Code keskin hali)
- **Settings Görünümü:**
  - [x] **VS Code Settings Editor** (kartsız yalın satırlar, sol `2px` accent şerit, üst arama)
  - [ ] **Keskin Çerçeveli Kompakt Bölümler** (`2px` radiuslu düzenli grup kutuları)

### D. Eklemek / Değiştirmek İstediğin Özel Notlar
> *(Buraya kendi notlarını, özel renk hexlerini, sevdiğin VS Code eklenti/tema detaylarını veya "şurası şöyle olsun" isteklerini yazabilirsin.)*
>
> - 

---

## 11. Uygulama Yol Haritası (Onayın Sonrası)

Bu dokümanı düzenleyip onayladığında tüm uygulama 5 temiz fazda baştan düzenlenecek ve her fazda `typecheck` + `test` + `build` doğrulanacaktır:

1. **Faz 1 — Token & Tema Motoru:** `src/styles/vsc-tokens.css` (tüm `--vsc-*` değişkenleri, `vscode-modern` + diğer 3 stil, Dark+/Light+ syntax, scrollbar, density), `src/lib/themeEngine.ts` ve `src/styles/terracotta.css` sadeleştirmesi.
2. **Faz 2 — Merkezi VS Code Primitives (`src/components/ui/`):** `VscButton`, `VscIconButton`, `VscInput`, `VscSelect`, `VscCheckbox`, `VscKbd`, `VscBadge`, `VscMenu`, `VscPopover`, `VscDialog`, `VscSectionHeader`, `VscSash`.
3. **Faz 3 — Workbench İskeleti:** `TitleBar`, `ActivityBar`, `SideBar`, `TabBar` + `Breadcrumbs`, `InspectorPanel`, `BottomPanel`, `StatusBar`, `CommandPalette`, `WindowMenuBar`.
4. **Faz 4 — Welcome & Settings:** `StartPageView` (VS Code Welcome), `SettingsView` + alt bölümleri (`Profile`, `Team`, `Template`, `Update`) (VS Code Settings Editor).
5. **Faz 5 — Domain Görünümleri & Ortak Modallar:** `NoteEditor`, `PropertiesBar`, `SidePeekPanel`, `SlashMenu`/`Wikilink`/`Mention`/`Tag` popup'ları, `BaseView` (`Table`, `Board`, `List`, `Gallery`, `Calendar`, popover'lar), `CanvasView`, `GraphView`, `MembersView`, `JoinTeamspaceModal`, `VaultKindConfirmModal`, `ImageCropModal`, `IconPickerPopover`.
