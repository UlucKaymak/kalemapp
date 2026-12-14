# Kalemlique — VS Code Visual Design System

> **Durum:** Taslak (Düzenlemeye Açık) · **Hedef Sürüm:** v0.7.0 Redesign  
> **Amaç:** Kalemlique'in tüm arayüzünü (Workbench iskeleti, Editör, Bases, Canvas, Graph, Ayarlar, Başlangıç, Modallar ve Popover'lar) süssüz, anlık tepkili, keskin ve yüksek hassasiyetli **Visual Studio Code (Modern Dark / Modern Light)** görsel estetiğine taşımak için tek doğruluk kaynağı.
>
> **Nasıl Kullanılır?** Bu dosyadaki renk kodlarını, piksel değerlerini veya bölüm sonundaki **Karar Noktalarını** doğrudan düzenleyip kaydedin. Onay verdiğinizde tüm uygulama bu dokümana göre baştan düzenlenecektir.

---

## 1. Tasarım Felsefesi & Temel İlkeler

1. **Enstrüman Hassasiyeti (Instrument-Grade Density):** Arayüz bir SaaS paneli değil, masaüstü bir geliştirici aracıdır. Şişkin kartlar, bento kutuları, alt sloganlar ve dekoratif boşluklar yerine kompakt, taranabilir, yoğun satırlar kullanılır.
2. **Sıfır Geçiş / Anlık Tepki (`0ms`):** Gerçek VS Code'da buton, sekme, liste satırı, menü, checkbox veya ikon üzerine gelindiğinde yumuşak solma (`transition`) veya büyüme (`scale`) olmaz. Durum değişimleri **anlık (`0ms`)** gerçekleşir.
3. **Keskin Geometri:**
   - Workbench iskeleti (sekmeler, paneller, kenar çubuğu, durum çubuğu, liste/ağaç satırları): **`0px`**
   - Form kontrolleri (input, buton, select, checkbox, kbd, rozet): **`2px`**
   - Araç çubuğu ikon hover'ı, tooltip, kod bloğu, canvas kartı: **`4px`**
   - Kayan menüler, popover'lar, Command Palette, diyaloglar: **`5px`–`6px`**
   - `rounded-lg`, `rounded-xl`, `rounded-2xl` kullanımı **yasaktır**.
4. **1px Çizgi Disiplini:** Yüzey ayrımı gölge veya bulanıklıkla değil, kontrollü ton farkı ve **`1px solid`** sınır çizgileriyle yapılır.
5. **Tek Odak Dili:** Odaklanan input, liste, buton ve panellerde bulanık `ring` / `glow` yerine yalnızca keskin **`1px solid var(--vsc-focus-border)`** kullanılır.
6. **Sıfır Dekorasyon:** Nötr monokrom chrome ikonları, mat düz yüzeyler, gereksiz vurgu rengi veya süs efektleri olmayan yalın arayüz.

---

## 2. Yasaklı "AI Arayüz" Hareketleri (Anti-Patterns)

Kod tabanında tespit edilen ve redesign sırasında **tamamen kaldırılacak** yapay / jenerik AI arayüz alışkanlıkları:

| Yasak (AI Cliché) ❌ | Kod Tabanındaki Durum | Gerçek VS Code Doğrusu ✅ |
| --- | --- | --- |
| Her yere `transition` / `transition-all` eklemek | `586` kullanım (`57` dosya) | **`0ms` anlık durum değişimi** (buton, tab, ağaç, menü, input). Yalnızca yükleme spinner'ı (`animate-spin`) ve sash bekleme gecikmesi serbesttir. |
| Hover/aktifte `scale()` veya `translate()` kaydırması (ör. sağa kayan `ArrowUpRight`, zıplayan checkbox) | `17` kullanım (`8` dosya) | **Sıfır hareket.** Öğeler yerinde durur; yalnızca renk/arka plan değişir. |
| İkon ve aktif buton arkasında yarı şeffaf renkli kutu (`--accent-soft` tinted pill/box) | `129` kullanım (`32` dosya) | **Kutusuz düz ikonlar.** Aktif toolbar toggle: `1px solid var(--vsc-accent)` + nötr arka plan veya düz `var(--vsc-bg-hover)`. |
| Chrome ikonlarını vurgu rengiyle boyamak (sekme, modal başlığı, arama ikonu) | `TabBar`, `CommandPalette`, modallar | Chrome ikonları **nötr monokromdur** (`--vsc-fg-secondary` → `--vsc-fg-bright`). Renk yalnızca hata/uyarı/durum anlamı taşıdığında kullanılır. |
| Bulanık arka plan (`backdrop-blur`) & büyük gölgeler (`shadow-lg`) | `9` blur, `116` shadow | **Sıfır `backdrop-blur`.** Gölge yalnızca gerçek kayan pencere/menülerde kısa ve keskin (`--vsc-shadow-widget` / `--vsc-shadow-overlay`). |
| Bulanık odak halkaları (`ring-*` / double offset glow) | `114` kullanım (`20` dosya) | Keskin **`1px solid var(--vsc-focus-border)`**; sıfır blur/spread. |
| `Sparkles` ikonu, pazarlama alt metinleri ve bento ızgara kartları | `8` `Sparkles`, `StartPageView` | `Sparkles` tamamen kaldırılır (yerine fonksiyonel ikon). Start Page'de bento kart ve alt slogan yok; düz metin/link satırları. |
| Gradyan yüzeyler ve sahte 3D `kbd` tuş kapakları (`border-bottom: 2px`) | `9` gradyan | **Düz mat yüzeyler.** `kbd` yalnızca düz `1px` çerçeveli (veya çerçevesiz) monospace metin. |
| Kart/callout kenarına dekoratif renkli sol şerit eklemek | Şablon kartları, callout'lar | Düz `1px` kenarlıklı yalın yüzey. *(Sol `2px` şerit yalnızca gerçek VS Code'da olan Activity Bar aktif ikonu ve Settings değiştirilmiş ayar göstergesinde kullanılır.)* |
| Yuvarlak hap butonlar / şişkin kart padding'i (`rounded-lg`, `rounded-full` haplar) | `113` `rounded-lg`, `441` `rounded-md` | `0px / 2px / 4px` keskin köşeler; `rounded-full` yalnızca avatar ve `6px` online durum noktası için. |

---

## 3. Renk & Yüzey Mimarisi (Token Sözleşmesi)

Mevcut kod tabanındaki dağınık `--bg-*`, `--border-*`, `--notion-*`, `--accent-soft` ve tanımsız `--vsc-bg` değişkenleri tek bir semantik **`--vsc-*`** katmanında birleştirilir.

### 3.1. Varsayılan Tema: **VS Code Modern** (Dark Modern & Light Modern)

| Semantik Token | Kullanım Alanı | Dark Modern | Light Modern |
| --- | --- | --- | --- |
| `--vsc-bg-chrome` | Title Bar, Activity Bar, Side Bar, Bottom Panel, Status Bar | `#181818` | `#f8f8f8` |
| `--vsc-bg-editor` | Ana editör tuvali, aktif sekme, ana çalışma yüzeyi | `#1f1f1f` | `#ffffff` |
| `--vsc-bg-tab-inactive` | Pasif sekme arka planı | `#181818` | `#f8f8f8` |
| `--vsc-bg-tab-active` | Aktif sekme (editörle kesintisiz birleşir) | `#1f1f1f` | `#ffffff` |
| `--vsc-bg-widget` | Command Palette, Context Menu, Popover, Modal, Tooltip | `#252526` | `#ffffff` |
| `--vsc-bg-input` | Input, Select, Search kutusu, Textarea | `#313131` | `#ffffff` |
| `--vsc-bg-subtle` | İkincil buton, kbd, kod bloğu üst bar, pasif grup yüzeyi | `#2b2b2b` | `#eeeeee` |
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

### 3.2. Alternatif Tema Stilleri

| Tema Stili | Dark Chrome / Editor / Border / Text | Light Chrome / Editor / Border / Text | Karakter |
| --- | --- | --- | --- |
| **`vscode-modern`** *(Varsayılan)* | `#181818` / `#1f1f1f` / `#2b2b2b` / `#cccccc` | `#f8f8f8` / `#ffffff` / `#e5e5e5` / `#3b3b3b` | Orijinal VS Code Modern |
| **`monochrome`** | `#111111` / `#181818` / `#262626` / `#ececec` | `#f3f3f3` / `#ffffff` / `#e5e5e5` / `#141414` | Saf yüksek kontrast siyah-beyaz |
| **`dim`** | Vurgu renginden hafif (`%6–9`) tonlanan loş yüzey | Vurgu renginden hafif (`%4–7`) tonlanan mat gri | Düşük parlamalı nötr yüzey |
| **`catppuccin`** | `#181825` / `#1e1e2e` / `#313244` / `#cdd6f4` | `#e6e9ef` / `#eff1f5` / `#ccd0da` / `#4c4f69` | Mocha (Dark) / Latte (Light) |

### 3.3. Vurgu Renkleri (Accent Presets)

Neon/gökkuşağı SaaS paleti yerine sade, çalışma alanına yakışan seçenekler:

| Preset ID | Ad | Dark Hex | Light Hex |
| --- | --- | --- | --- |
| `vscode-blue` *(Varsayılan)* | VS Code Blue | `#0078d4` | `#005fb8` |
| `system` | Sistem Rengi | OS Accent | OS Accent |
| `monochrome` | Monochrome | `#e5e5e5` | `#1f1f1f` |
| `terracotta` | Terracotta | `#d96b43` | `#c2552e` |
| `custom` | Özel | Kullanıcı seçimi | Kullanıcı seçimi |

Türetilen Accent Tokenları (sadece gerekli olanlar — `--accent-soft` yok):
- `--vsc-accent`: Ana vurgu (Primary buton, aktif sekme üst çizgisi, Activity Bar sol çizgisi, odak çerçevesi)
- `--vsc-accent-hover`: Dark'ta `%10` açık, Light'ta `%10` koyu
- `--vsc-accent-fg`: WCAG luminans kontrolü (`#ffffff` veya `#111111`)

### 3.4. Semantik Durum & Tanılama Renkleri

| Token | Anlamı | Dark Modern | Light Modern |
| --- | --- | --- | --- |
| `--vsc-info` | Bilgi, bağlantı | `#3794ff` | `#1a85ff` |
| `--vsc-success` | Tamamlandı, bağlı, eklendi | `#89d185` | `#388a34` |
| `--vsc-warning` | Uyarı, çakışma, kırık link | `#cca700` | `#bf8803` |
| `--vsc-error` | Hata, silme, çevrimdışı | `#f14c4c` | `#e51400` |
| `--vsc-modified` | Değiştirilmiş öğe | `#e2c08d` | `#895503` |

### 3.5. Kod Sözdizimi Renklendirme (VS Code Dark+ / Light+)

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

### 3.6. Base Özellik & Durum Rozetleri

9 renkli özellik desteği korunur; ancak parlak hap yerine **mat, opak/düşük doygunluklu, `2px` köşeli, `1px` kenarlıklı** düz etiketler kullanılır (parlayan yarı şeffaf efekt yok).

---

## 4. Tipografi Sistemi

```css
:root {
  --font-ui: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', system-ui, sans-serif;
  --font-editor-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', system-ui, sans-serif;
  --font-editor-serif: 'Source Serif 4', Georgia, Cambria, serif;
  --font-mono: 'IBM Plex Mono', 'SF Mono', Menlo, Monaco, Consolas, 'Cascadia Code', monospace;
}
```

| Rol | Boyut | Ağırlık | Satır Yüksekliği | Kullanım |
| --- | --- | --- | --- | --- |
| `ui-section` | `11px` | `700` | `16px` (`+0.04em` UPPERCASE) | Viewlet başlığı, Accordion başlığı (`EXPLORER`, `OUTLINE`), Bottom panel sekmeleri |
| `ui-micro` | `11px` | `400`–`500` | `14px` | Status Bar, Breadcrumbs, sayaçlar, `kbd` |
| `ui-caption` | `12px` | `400` | `16px` | Açıklamalar, dosya yolu alt metinleri, zaman |
| `ui-body` | `13px` | `400` | `18px` | **Standart Workbench metni:** Ağaç satırları, Sekmeler, Input, Buton, Menü, Ayarlar, Tablo |
| `ui-body-strong` | `13px` | `600` | `18px` | Ayar başlıkları, modal başlığı, grup adları |
| `ui-title` | `15px` | `600` | `20px` | Diyalog/Ayar ana başlığı |
| `editor-body` | `15px` | `400` | `1.62` | Not editörü gövde metni (Small Text: `13.5px`) |
| `editor-h1 / h2 / h3` | `28 / 21 / 17px` | `700 / 600 / 600` | `1.24 / 1.3 / 1.38` | Sayfa başlıkları (H1 altında `1px solid var(--vsc-border)`) |
| `editor-page-title` | `30px` | `700` | `1.2` | Not / Base sayfa başlığı |
| `code-block` | `13px` | `400` | `1.55` | Kod blokları & Source Mode (`--font-mono`) |

Tüm sayaçlar, tarih/saatler, satır numaraları ve sayısal tablo sütunları `font-variant-numeric: tabular-nums` kullanır.

---

## 5. Geometri, Yoğunluk, Gölgeler & Katmanlar

### 5.1. Border Radius Ölçeği

| Token | Değer | Kullanım |
| --- | --- | --- |
| `--vsc-radius-none` | `0px` | Title Bar, Activity Bar, Side Bar, Tabs, Tree satırları, Bottom Panel, Status Bar, Scrollbar, Tablo hücreleri |
| `--vsc-radius-xs` | `2px` | Input, Select, Textarea, Primary/Secondary Button, Checkbox, Badge/Chip, `kbd`, Inline Code |
| `--vsc-radius-sm` | `4px` | Toolbar ikon hover, Context Menu satır seçimi, Tooltip, Canvas kartı, Code Block, Callout |
| `--vsc-radius-menu` | `5px` | Context Menu, Dropdown listesi, Popover konteyneri |
| `--vsc-radius-md` | `6px` | Command Palette (Quick Input), Command Center kutusu, Modal/Diyalog penceresi |
| `--vsc-radius-full` | `9999px` | Yalnızca: Kullanıcı avatarı ve `6px` online durum noktası |

### 5.2. Yoğunluk Ölçüleri (`compact` vs `comfortable`)

| Ölçü | `compact` *(Orijinal VS Code)* | `comfortable` |
| --- | --- | --- |
| Title Bar / Tab Bar / Viewlet Header | `35px` | `35px` |
| Breadcrumbs | `22px` | `24px` |
| Status Bar | `22px` | `22px` |
| Activity Bar genişliği | `48px` | `48px` |
| Accordion Section Header | `22px` | `24px` |
| Tree / Liste satır yüksekliği | `22px` | `26px` |
| Context Menu satır yüksekliği | `24px` | `26px` |
| Input / Button yüksekliği | `26px` | `28px` |
| Base Tablo satır yüksekliği | `28px` | `32px` |

### 5.3. Gölgeler, Z-Index & Scrollbar

```css
/* Dark */
--vsc-shadow-scroll: 0 6px 6px -6px rgba(0, 0, 0, 0.65);
--vsc-shadow-widget: 0 2px 8px rgba(0, 0, 0, 0.36);
--vsc-shadow-overlay: 0 6px 24px rgba(0, 0, 0, 0.52);

/* Light */
--vsc-shadow-scroll: 0 6px 6px -6px rgba(0, 0, 0, 0.14);
--vsc-shadow-widget: 0 2px 8px rgba(0, 0, 0, 0.14);
--vsc-shadow-overlay: 0 6px 24px rgba(0, 0, 0, 0.18);
```

- **Z-Index:** `0–10` base → `20` chrome/sash → `30` sticky → `40` titlebar → `60` floating → `120` popover/menu → `180` palette → `220` modal → `260` toast → `300` tooltip.
- **Scrollbar:** Editörde `10px`, Sidebar/Panel/Popover'da `6px`; `0px` radius, şeffaf track, hover'da koyulaşan düz dikdörtgen thumb.

---

## 6. İkonografi (Monokrom Codicon Dili)

`lucide-react` ikonları **VS Code Codicons** inceliği ve monokrom disipliniyle kullanılır:

| Konum | Boyut | Stroke Width | Renk (Pasif → Aktif/Hover) |
| --- | --- | --- | --- |
| Activity Bar | `22px–24px` | `1.5` | `--vsc-fg-muted` → `--vsc-fg-bright` |
| Title Bar / Tab Bar / Toolbar | `15px–16px` | `1.5` | `--vsc-fg-secondary` → `--vsc-fg-bright` |
| Tree / Liste / Tab / Menu | `14px–15px` | `1.5` | `--vsc-fg-secondary` → `--vsc-fg-primary` (monokrom) |
| Chevron / Close (`×`) / Status Bar | `12px–13px` | `1.6` | `--vsc-fg-muted` → `--vsc-fg-primary` |

> Tüm dosya/sekme/menü ikonları varsayılan olarak **monokromdur**. Renk yalnızca tanılama (hata/uyarı/senkron) gibi işlevsel durumlarda kullanılır.

---

## 7. Ortak UI Bileşenleri (`src/components/ui/`)

Tüm uygulamada dağınık Tailwind sınıflarının yerini alacak tek standart primitives katmanı:

- **`VscButton`:** `26px/28px` yükseklik, `0 12px` padding, `2px` radius, `13px / 500`, **`0ms` hover**.
  - `primary`: `bg: var(--vsc-accent)`, `fg: var(--vsc-accent-fg)`.
  - `secondary`: `bg: var(--vsc-bg-subtle)`, `fg: var(--vsc-fg-primary)`, `border: 1px solid var(--vsc-border-strong)`.
  - `danger`: `bg: var(--vsc-error)`, `fg: #ffffff`.
- **`VscIconButton`:** `22px × 22px` (chrome) veya `26px × 26px` (editör/canvas), `4px` radius, şeffaf zemin → hover `var(--vsc-bg-hover)`. Aktif toggle durumunda: `bg: var(--vsc-bg-hover)`, `border: 1px solid var(--vsc-accent)`, `fg: var(--vsc-fg-bright)` *(şeffaf renkli kutu yok)*.
- **`VscInput` / `VscSelect`:** `26px/28px`, `padding: 0 8px`, `2px` radius, `bg: var(--vsc-bg-input)`, `border: 1px solid var(--vsc-border-strong)`. Focus: `border-color: var(--vsc-focus-border)`.
- **`VscCheckbox`:** `16px × 16px`, `2px` radius, `bg: var(--vsc-bg-input)`, `border: 1px solid var(--vsc-border-strong)`. İşaretli: `bg: var(--vsc-accent)`, düz keskin tik (`0ms`, zıplama yok).
- **`VscKbd`:** `font-mono`, `11px`, `padding: 1px 4px`, `2px` radius, `bg: var(--vsc-bg-subtle)`, `border: 1px solid var(--vsc-border-strong)` *(düz, 3D alt kenar yok)*.
- **`VscSectionHeader`:** `22px`, üstte `1px solid var(--vsc-border)`, solda `12px` chevron, `11px` bold UPPERCASE, sağda yalnızca hover'da beliren `20px` ikon butonları.
- **`VscTreeRow`:** `22px/26px`, `0px` radius, kenardan kenara. Hover: `var(--vsc-bg-hover)`. Odaklı seçili: `var(--vsc-bg-list-active)` + `#ffffff`. Odak dışı seçili: `var(--vsc-bg-list-inactive)`. `12px` girinti + `1px` `--vsc-tree-indent`.
- **`VscMenu` / `VscPopover`:** `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `5px` radius, `4px` padding, `var(--vsc-shadow-widget)`. Satırlar `24px`, `4px` radius; hover'da **`bg: var(--vsc-bg-list-active)` + `#ffffff`**.
- **`VscDialog`:** Örtü `rgba(0, 0, 0, 0.4)` *(blur yok)*. Kutu `bg: var(--vsc-bg-widget)`, `border: 1px solid var(--vsc-border-widget)`, `6px` radius, `max-width: 460px`, `40px` başlık şeridi, altta sağ hizalı butonlar.
- **`VscSash`:** `4px` hit-area, hover/sürüklemede `2px` `var(--vsc-accent)` çizgisi.

---

## 8. Workbench İskeleti & Uygulama Görünümleri

### 8.1. Workbench Shell
- **Title Bar (`35px`):** `var(--vsc-bg-chrome)`, altta `1px` çizgi. Sol: macOS trafik ışıkları (`72px`) + Geri/İleri (`◀ ▶`) veya Windows klasik menü. Orta: **Command Center** (`22px`, `6px` radius, `1px` border, arama ikonu + Vault adı). Sağ: 3 yerleşim anahtarı (`PanelLeft`, `PanelBottom`, `PanelRight`).
- **Activity Bar (`48px`):** `48px × 48px` düz hücreler, `0px` radius, **kutu/hap arka planı yok**. Aktif öğede sol kenarda tam boy `2px solid var(--vsc-accent)` + `--vsc-fg-bright` ikon. Altta Profil & Ayarlar.
- **Primary Side Bar & Secondary Inspector (`220px–380px`):** İkisi birebir simetrik — `35px` başlık + `22px` katlanabilir VS Code accordion bölümleri (`OPEN EDITORS`, `VAULT` / `OUTLINE`, `BACKLINKS`, `OUTGOING LINKS`, `INFO`).
- **Tab Bar (`35px`) & Breadcrumbs (`22px`):** Aktif sekmede `1px` üst `--vsc-accent` çizgi, editörle kesintisiz birleşim, sağda `1px` ayırıcı; altında `22px` breadcrumbs (`Vault › Klasör › Not`).
- **Bottom Panel (`140px–440px`):** `35px` üst şerit, `11px` UPPERCASE sekmeler (`TASKS`, `SCRATCHPAD`, `HEALTH`, `ACTIVITY`), aktif sekmede `1px` alt `--vsc-accent` çizgi.
- **Status Bar (`22px`):** En solda `0px` köşeli **Vault Indicator** bloğu (`var(--vsc-accent)` veya nötr), ortada senkron & sorun sayaçları, sağda kelime sayısı / görünüm / `UTF-8`.
- **Command Palette (`⌘P` / `⌘⇧P`):** Ekran ortasında değil **en üstten `40px` aşağıda** açılır (`600px` genişlik, `6px` radius, blur yok, dimmer yok veya `%12`). Tek satır `26px` sonuç satırları, sağda düz `VscKbd`.

### 8.2. Domain Görünümleri
- **Start Page (`StartPageView` → VS Code Welcome):** Bento kart ve alt slogan kaldırılır. Üstte sade `Kalemlique` başlığı; altta 2 sütun: solda düz link satırlarından oluşan `Start` + `Recent`, sağda sade `1px` çerçeveli `Templates` listesi *(sol vurgu şeridi yok)*.
- **Settings (`SettingsView` → VS Code Settings Editor):** Üstte tam genişlik `Search settings` inputu, solda `190px` ağaç kategorileri, sağda **kartsız** yalın ayar satırları (`Kategori: Ayar Adı`, açıklama, kompakt kontrol; değiştirilmiş ayarda sol `2px` gösterge).
- **Note Editor:** `#1f1f1f` / `#ffffff` temiz tuval. Kod bloklarında `28px` düz üst bar (dil + kopyala) ve `Dark+ / Light+` renklendirme. Source Mode'da sol satır numaraları (gutter). Callout ve tablolar düz `1px` kenarlıklı `4px` kutular. Slash/Wikilink/Mention/Tag menüleri `VscMenu`.
- **Bases (Tablo / Pano / Liste / Galeri / Takvim):** `28px` VS Code Data Grid satırları, `1px` ızgara, gölgesiz `3px` Kanban kartları, mat `2px` durum rozetleri.
- **Canvas:** İnce nokta ızgara, `4px` düz kenarlıklı kartlar, seçiliyken `1.5px` `--vsc-accent` + kare tutamaçlar, üst/alt araç çubuğu düz `VscPopover` stili.
- **Graph & Members:** Aynı workbench tokenları, `1px` çerçeveli kompakt kontroller ve satırlar.

---

## 9. Senin Karar Noktaların (Düzenleyebilirsin!)

Uygulamaya geçmeden önce aşağıdaki tercihleri istediğin gibi değiştirebilirsin (`[x]` seçili olanı gösterir):

### A. Varsayılan Tema & Renk
- **Varsayılan Tema Stili:**
  - [x] **VS Code Modern** (`#181818` / `#1f1f1f` Dark Modern & `#f8f8f8` / `#ffffff` Light Modern)
  - [ ] **Monochrome** (`#111111` / `#181818` saf siyah-beyaz)
- **Varsayılan Vurgu Rengi (Accent):**
  - [x] **VS Code Blue** (`#0078d4` / `#005fb8`)
  - [ ] **Sistem Rengi** (macOS / Windows OS accent)
  - [ ] **Monochrome** (`#e5e5e5` / `#1f1f1f`)
  - [ ] **Terracotta** (`#d96b43`)

### B. Workbench Detayları
- **Varsayılan Yoğunluk (Density):**
  - [x] **Compact (Orijinal VS Code)** — `22px` ağaç/liste satırları, `26px` input/butonlar
  - [ ] **Comfortable** — `26px` ağaç/liste satırları, `28px` input/butonlar
- **Title Bar'daki Command Center:**
  - [x] **Varsayılan Açık** (ortada Vault adı + `⌘P` arama kutusu)
  - [ ] **Varsayılan Gizli** (ayarlardan açılır)
- **Status Bar (Alt Çubuk):**
  - [x] **Varsayılan Açık** + sol köşede vurgulu **Vault Indicator** bloğu
  - [ ] **Varsayılan Açık** + tamamen nötr sol köşe
  - [ ] **Varsayılan Gizli** (`⌘⇧B` ile açılır)
- **Command Palette Konumu:**
  - [x] **Üstten Açılan (Orijinal VS Code)** — Title Bar'ın hemen altında, blur yok
  - [ ] **Ekran Ortasında** — düz koyu arka plan, blur yok

### C. Editör & Görünümler
- **Not Editörü (NoteEditor):**
  - [x] **Hibrit VS Code + Temiz Doküman** (Chrome/kod/tablo/properties tam VS Code; yazı alanında okunaklı tipografi ve blok tutamaçları korunur)
  - [ ] **Tam IDE / Minimalist Markdown** (Maksimum yoğunluk, minimum dekorasyon)
- **Start Page (Yeni Sekme):**
  - [x] **VS Code Welcome Layout** (2 sütun: solda düz Start/Recent satırları, sağda düz Templates listesi)
  - [ ] **Kompakt Arama + Hızlı Eylem Satırları**
- **Settings Görünümü:**
  - [x] **VS Code Settings Editor** (kartsız yalın satırlar, sol `2px` değiştirildi çizgisi, üst arama)
  - [ ] **Keskin Çerçeveli Kompakt Bölümler** (`2px` radiuslu grup kutuları)

### D. Özel Notların
> *(İstediğin renkleri, detayları veya ek kuralları buraya yazabilirsin.)*
>
> - 

---

## 10. Uygulama Yol Haritası (Onayın Sonrası)

1. **Faz 1 — Token & Tema Motoru:** `src/styles/vsc-tokens.css`, `src/lib/themeEngine.ts`, `terracotta.css` temizliği (`transition` / `--accent-soft` / tanımsız `--vsc-bg` temizliği).
2. **Faz 2 — Merkezi Primitives (`src/components/ui/`):** `VscButton`, `VscIconButton`, `VscInput`, `VscSelect`, `VscCheckbox`, `VscKbd`, `VscMenu`, `VscPopover`, `VscDialog`, `VscSectionHeader`, `VscSash`.
3. **Faz 3 — Workbench İskeleti:** `TitleBar`, `ActivityBar`, `SideBar`, `TabBar` + `Breadcrumbs`, `InspectorPanel`, `BottomPanel`, `StatusBar`, `CommandPalette`, `WindowMenuBar`.
4. **Faz 4 — Welcome & Settings:** `StartPageView` (VS Code Welcome) ve `SettingsView` + alt bölümleri (VS Code Settings Editor).
5. **Faz 5 — Domain Görünümleri & Modallar:** `NoteEditor`, `PropertiesBar`, `SidePeekPanel`, popup'lar, `BaseView` ailesi, `CanvasView`, `GraphView`, `MembersView` ve tüm diyaloglar.
