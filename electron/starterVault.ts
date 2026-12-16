import type { BasePropertyDef, NoteSummary, ResolvedLocale } from '../shared/types';
import { MET_MUSEUM_TOP_100 } from '../src/components/editor/metMuseumCovers';

export interface StarterFile {
  relativePath: string;
  content: string;
}

const WELCOME_NOTE_NAMES = new Set([
  'welcome',
  'introduction',
  'hoş geldiniz',
  'hoş geldin',
  'giriş',
  'başlangıç',
]);

/**
 * Picks the landing/welcome note to open automatically when a vault loads without
 * a saved tab session. Prefers root-level welcome notes over nested wiki/folder notes.
 */
export function pickDefaultWelcomeNote<
  T extends Pick<NoteSummary, 'id' | 'name' | 'folder'>,
>(notes: T[]): T | undefined {
  if (notes.length === 0) return undefined;

  const isWelcomeName = (name: string): boolean => {
    const lower = name.trim().toLowerCase();
    return (
      WELCOME_NOTE_NAMES.has(lower) ||
      lower.includes('hoş geldin') ||
      lower === 'welcome'
    );
  };

  return (
    notes.find((n) => !n.folder && isWelcomeName(n.name)) ||
    notes.find((n) => isWelcomeName(n.name)) ||
    notes.find((n) => !n.folder) ||
    notes[0]
  );
}

export function getDefaultBaseProperties(
  locale: ResolvedLocale = 'en'
): BasePropertyDef[] {
  const isTr = locale === 'tr';
  return [
    {
      key: 'status',
      label: isTr ? 'Durum' : 'Status',
      type: 'status',
      options: isTr
        ? [
            { value: 'Başlamadı', color: 'slate', group: 'not_started' },
            { value: 'Devam Ediyor', color: 'blue', group: 'in_progress' },
            { value: 'Tamamlandı', color: 'sage', group: 'finished' },
          ]
        : [
            { value: 'Not started', color: 'slate', group: 'not_started' },
            { value: 'In progress', color: 'blue', group: 'in_progress' },
            { value: 'Finished', color: 'sage', group: 'finished' },
          ],
    },
    {
      key: 'priority',
      label: isTr ? 'Öncelik' : 'Priority',
      type: 'priority',
      options: isTr
        ? [
            { value: 'Yüksek', color: 'crimson' },
            { value: 'Orta', color: 'ochre' },
            { value: 'Düşük', color: 'sage' },
          ]
        : [
            { value: 'High', color: 'crimson' },
            { value: 'Medium', color: 'ochre' },
            { value: 'Low', color: 'sage' },
          ],
    },
    {
      key: 'assignee',
      label: isTr ? 'Sorumlu' : 'Assignee',
      type: 'person',
    },
    {
      key: 'dueDate',
      label: isTr ? 'Son Tarih' : 'Due Date',
      type: 'date',
    },
    {
      key: 'done',
      label: isTr ? 'Tamamlandı' : 'Done',
      type: 'checkbox',
    },
    {
      key: 'tags',
      label: isTr ? 'Etiketler' : 'Tags',
      type: 'tags',
    },
  ];
}

export const DEFAULT_BASE_PROPERTIES: BasePropertyDef[] =
  getDefaultBaseProperties('en');

function todayIsoDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function pickRandomMetCoverUrls(count: number): string[] {
  const pool = [...MET_MUSEUM_TOP_100];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((item) => item.imageUrl);
}

function detectIsMac(override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  if (typeof process !== 'undefined' && typeof process.platform === 'string') {
    return process.platform === 'darwin';
  }
  if (typeof navigator !== 'undefined') {
    return /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
  }
  return true;
}

export function getStarterVaultFiles(
  locale: ResolvedLocale = 'en',
  options?: { isMac?: boolean }
): StarterFile[] {
  const created = todayIsoDate();
  const covers = pickRandomMetCoverUrls(4);
  const isMac = detectIsMac(options?.isMac);
  const k = {
    newNote: isMac ? '⌘N' : 'Ctrl+N',
    newTab: isMac ? '⌘T' : 'Ctrl+T',
    graph: isMac ? '⌘G' : 'Ctrl+G',
    quickOpen: isMac ? '⌘K' : 'Ctrl+K',
    quickOpenAlt: isMac ? '⌘P' : 'Ctrl+P',
    find: isMac ? '⌘F' : 'Ctrl+F',
    sidebar: isMac ? '⌘\\' : 'Ctrl+\\',
    theme: isMac ? '⇧⌘L' : 'Ctrl+Shift+L',
    back: isMac ? '⌘[' : 'Ctrl+[',
    forward: isMac ? '⌘]' : 'Ctrl+]',
    split: isMac ? '⌘⌥\\' : 'Ctrl+Alt+\\',
    cmdPalette: isMac ? '⇧⌘P' : 'Ctrl+Shift+P',
    ink: isMac ? '⇧⌘D' : 'Ctrl+Shift+D',
    bottomPanel: isMac ? '⌘J' : 'Ctrl+J',
    settings: isMac ? '⌘,' : 'Ctrl+,',
  };

  if (locale === 'tr') {
    return [
      {
        relativePath: 'Hoş Geldiniz.md',
        content: `---
title: Hoş Geldiniz
icon: pen-line
cover: ${covers[0]}
created: ${created}
coverPosition: 50
---

Kalemlique'e hoş geldin!

Buradaki her şey doğrudan kendi diskinde yaşar: notların \`.md\`, veritabanların \`.base\`, çalışma tahtaların \`.canvas\`. İnternet olmasa da her şey tam hızında çalışır.

## Nereden başlamalı?

- [[Nasıl Kullanılır]] — Temel kısayollar ve ilk adımlar
- [[Kalemlique Rehberi]] — Tüm özelliklere kısa bir bakış
- [[Markdown Rehberi]] — Yazım biçimleri ve canlı örnekler
- **[[Rehber.base|Rehber Base]]** — Rehber sayfalarını tablo ve galeri olarak gör
- **[[Genel Bakış.canvas|Genel Bakış Canvas]]** — Çalışma alanının görsel haritası

Hızlı ipucu: \`${k.newNote}\` yeni sayfa açar, \`${k.newTab}\` yeni sekme açar, \`/\` ise blok menüsünü çağırır.
`,
      },
      {
        relativePath: 'Rehber/Nasıl Kullanılır.md',
        content: `---
title: Nasıl Kullanılır
icon: compass
cover: ${covers[1]}
created: ${created}
coverPosition: 50
---

Burayı küçük bir başlangıç notu gibi düşünebilirsin. Alıştıktan sonra bu sayfaları gönlünce düzenleyebilir veya silebilirsin.

## İlk 4 adım

1. **Bir şey başlat:** \`${k.newNote}\` ile hemen yeni not aç. İstersen \`${k.newTab}\` ile Başlangıç ekranını açıp \`1\` (Sayfa), \`2\` (Canvas) ya da \`3\` (Base) seçebilirsin.
2. **Bloklarla yaz:** Herhangi bir satırda \`/\` yazarak başlık, tablo, callout, toggle, sütun veya gömülü Base ekle.
3. **Notları bağla:** \`[[\` ile başka bir sayfaya bağlan. Tüm bağlantıları görmek için **Graph View**'ı (\`${k.graph}\`) aç.
4. **Anında bul:** \`${k.quickOpen}\` veya \`${k.quickOpenAlt}\` ile notlar, başlıklar ve komutlar arasında ara.

> [!tip] Kaynak Modu
> Sağ üstteki kaynak modu düğmesiyle istediğin an ham Markdown ve YAML özelliklerini doğrudan düzenleyebilirsin.

## Sık kullanılan kısayollar

| Kısayol | Ne yapar? |
|---|---|
| \`${k.quickOpen}\` / \`${k.quickOpenAlt}\` | Hızlı Açıcı & Arama |
| \`${k.find}\` | Sayfa İçi Bul |
| \`${k.newNote}\` / \`${k.newTab}\` | Yeni Sayfa / Yeni Sekme |
| \`${k.sidebar}\` | Sol Kenar Çubuğu |
| \`${k.theme}\` | Koyu / Açık Tema |
| \`${k.back}\` / \`${k.forward}\` | Geçmişte Geri / İleri |
| \`${k.split}\` | Yan Yana Böl (Split View) |
| \`${k.cmdPalette}\` | Komut Paleti |
| \`${k.graph}\` | Graph View |
| \`${k.ink}\` | Kalem Modu |
| \`${k.bottomPanel}\` | Alt Panel (Görevler, Karalama & Sağlık) |
| \`${k.settings}\` | Ayarlar |
`,
      },
      {
        relativePath: 'Rehber/Kalemlique Rehberi.md',
        content: `---
title: Kalemlique Rehberi
icon: sparkles
cover: ${covers[2]}
created: ${created}
coverPosition: 50
---

**Kalemlique**, notlarını, veritabanlarını ve görsel panolarını tek bir klasörde birbirine bağlayan yerel öncelikli bir çalışma alanıdır.

- **Notlar (\`.md\`):** \`/\` ile blok ekle, \`⋮⋮\` tutamacıyla sürükle-bırak, \`[[\` ile sayfaları birbirine bağla. Bir notun adını değiştirdiğinde ona giden tüm bağlantılar otomatik güncellenir.
- **Etiketler & Bahsetmeler:** \`#etiket\` ile grupla, \`@\` ile tarih, Base veya ekip üyesi ekle.
- **Bases (\`.base\`):** Klasörleri veya tüm Vault'u **Tablo, Pano, Galeri, Liste ve Takvim** görünümlerine çevir. Filtre, sıralama, \`Relation\`, \`Rollup\` ve formüller kullan; Base'leri notların içine göm.
- **Sonsuz Canvas (\`.canvas\`):** Kartlar, yapışkan notlar, şekiller, çerçeveler, oklar ve canlı Vault notlarıyla serbestçe çalış.
- **Kalem Modu (\`${k.ink}\`):** Not, Base, Canvas veya Graph üzerinde çizim yap ve fosforlu kalemle işaretle. Dijital kalem basınca duyarlı çalışır; fareyle \`Alt + Scroll\` (veya \`[\` / \`]\`) ile kalınlığı değiştirebilirsin. Çizimler \`.kalem/ink/\` altında ayrı saklanır.
- **Graph & Note Inspector:** Sağdaki panelde Geri Bağlantıları (Backlinks), Mini Yerel Graph'ı, tıklanabilir İçindekiler'i (Outline) ve yerel \`_assets/\` eklerini gör.
- **Teamspaces:** Ayarlar → **Vaults & Teamspaces** üzerinden kasayı ekibe aç veya davet koduyla katıl. E-postasız Ed25519 kimliği, \`Owner / Admin / Editor / Viewer\` ve özel roller, tekil yetki anahtarları, gerçek zamanlı düzenleme ve canlı imleçlerle çalış. \`Private/\` klasörün her zaman sadece sende kalır.
- **Çalışma Düzeni:** Çoklu sekme, **Split View** (\`${k.split}\`), bağlantılar için **Side Peek** ve **Alt Panel** (\`${k.bottomPanel}\`) ile görevlerini ve karalamalarını elinin altında tut.

Devam: [[Nasıl Kullanılır]] · [[Markdown Rehberi]]
`,
      },
      {
        relativePath: 'Rehber/Markdown Rehberi.md',
        content: `---
title: Markdown Rehberi
icon: book-open
cover: ${covers[3]}
created: ${created}
coverPosition: 50
---

Markdown, sade düz metin kullanarak zengin biçimli belgeler yazmanızı sağlayan evrensel bir yazım biçimidir. Kalemlique'te yazdığınız her şey standart \`.md\` dosyası olarak kaydedilir; dilerseniz sağ üstten **Kaynak Modu**'na geçerek ham Markdown metnini görebilirsiniz.

## Başlıklar

Satır başına \`#\` ekleyerek başlık seviyeleri oluşturabilirsiniz:

\`\`\`markdown
# Başlık 1
## Başlık 2
### Başlık 3
\`\`\`

## Metin Biçimlendirme

| Yazım | Görünüm |
|---|---|
| \`**Kalın metin**\` | **Kalın metin** |
| \`*İtalik metin*\` | *İtalik metin* |
| \`~~Üstü çizili~~\` | ~~Üstü çizili~~ |
| \`==Vurgulu metin==\` | ==Vurgulu metin== |
| \`\` \`satır içi kod\` \`\` | \`satır içi kod\` |
| \`[Bağlantı](https://example.com)\` | [Bağlantı](https://example.com) |

## Listeler ve Görevler

\`-\` ile madde listesi, \`1.\` ile numaralı liste, \`- [ ]\` ile işaretlenebilir görev listesi oluşturabilirsiniz. \`Tab\` ve \`Shift+Tab\` ile girinti düzeyini değiştirebilirsiniz.

\`\`\`markdown
- Madde işaretli öğe
  - Alt madde
1. İlk adım
2. İkinci adım
- [ ] Yapılacak görev
- [x] Tamamlanan görev
\`\`\`

## Alıntı ve Callout Kutuları

Satır başına \`>\` ekleyerek alıntı bloğu oluşturabilirsiniz:

> İyi yapılandırılmış notlar, gelecekteki kendinize bırakılmış en temiz haritadır.

Vurgulu kutular için \`> [!note]\`, \`> [!info]\`, \`> [!tip]\` veya \`> [!warning]\` sözdizimini ya da \`/callout\` komutunu kullanabilirsiniz:

> [!tip] Callout Örneği
> Önemli notları, uyarıları veya kısa özetleri belirgin kutular içinde toplayabilirsiniz.

## Katlanabilir Bölüm (Toggle)

Uzun detayları gizlemek için \`/toggle\` (veya \`>>\`) komutunu kullanabilirsiniz:

<details>
<summary>Örnek katlanabilir bölümü açmak için tıklayın</summary>

Toggle bloklarının içine paragraflar, listeler veya kod parçaları yerleştirebilirsiniz.

</details>

## Kod Blokları

Üç ters tırnak ve dil adıyla sözdizimi renklendirmeli kod blokları ekleyebilirsiniz:

\`\`\`ts
function selamla(ad: string): string {
  return \`Merhaba, \${ad}!\`;
}
\`\`\`

## Kalemlique'e Özel Kısayollar

- **Wikilink:** \`[[Sayfa Adı]]\` veya özel etiketle \`[[Sayfa Adı|Görünen Metin]]\` (örnek: [[Kalemlique Rehberi|Kalemlique'i Keşfedin]]).
- **Etiketler:** Metin içinde \`#etiket\` yazarak notlarınızı kategorize edin.
- **Bahsetmeler:** \`@\` yazarak tarih, Base veya ekip üyesi ekleyin.
- **Özellikler (YAML Frontmatter):** Sayfa başlığının altındaki özellikler panelinden eklediğiniz alanlar dosyanın en üstünde standart YAML olarak saklanır.

---

Devam etmek için: [[Nasıl Kullanılır]] · [[Kalemlique Rehberi]]
`,
      },
      {
        relativePath: 'Rehber/For LLM Models.md',
        content: `---
title: For LLM Models
icon: cpu
created: ${created}
audience: llm-agents
read_only: true
---

# Kalemlique — LLM Agent Vault & File Specification

> **Purpose:** Machine-readable reference for LLMs and coding agents reading or generating files inside a Kalemlique Vault.

## 1. Vault File Types & Locations
- **Markdown Notes (\`*.md\`):** UTF-8 Markdown with optional YAML frontmatter at top.
- **Bases (\`*.base\`):** Structured database config in YAML or JSON. Queries notes from \`sourceFolder\` (or \`""\` for whole vault).
- **Canvas (\`*.canvas\`):** Infinite 2D board in JSON Canvas 1.0 superset (\`{ "nodes": [], "edges": [], "strokes": [] }\`).
- **Assets (\`_assets/\`):** Binary attachments referenced via relative POSIX paths.
- **System Metadata (\`.kalem/\`):** Internal app state (\`team.json\`, \`members.json\`, \`ink/\`). Do NOT edit manually unless instructed.
- **Private Folder (\`Private/\`):** Always excluded from Teamspace remote sync; stays local-only.

## 2. Markdown Note Contract (\`*.md\`)
\`\`\`yaml
---
title: Page Title
icon: pen-line
created: YYYY-MM-DD
tags: [tag1, tag2]
---
\`\`\`
- **Wikilinks:** \`[[Page Name]]\` or \`[[Page Name|Display Label]]\`.
- **Embeds:** \`![[Note Name]]\`, \`![[BaseName.base]]\`, or \`![[Board.canvas]]\`.
- **Tags & Mentions:** Inline \`#tag\`, \`@YYYY-MM-DD\`, \`@handle\`.
- **Callouts:** \`> [!note]\`, \`> [!tip]\`, \`> [!info]\`, \`> [!warning]\`.

## 3. Base Config Contract (\`*.base\`)
\`\`\`json
{
  "name": "Base Name",
  "icon": "ms:database",
  "sourceFolder": "FolderName",
  "views": [
    { "id": "table-1", "name": "Table", "type": "table", "filters": [], "sorts": [] },
    { "id": "board-1", "name": "Board", "type": "board", "groupBy": "status", "filters": [], "sorts": [] }
  ]
}
\`\`\`
- Supported \`view.type\`: \`"table" | "board" | "gallery" | "list" | "calendar"\`.
- Supported \`property.type\`: \`"text" | "number" | "select" | "multi_select" | "status" | "priority" | "date" | "checkbox" | "person" | "url" | "email" | "relation" | "rollup" | "formula" | "tags"\`.

## 4. Canvas Contract (\`*.canvas\`)
- Valid UTF-8 JSON (no comments, no trailing commas).
- **Node types:** \`"text"\` (add \`"sticky": true\` for sticky note), \`"shape"\` (\`"rect" | "rounded" | "diamond" | "pill" | "circle"\`), \`"group"\` (place frames first in \`nodes[]\`), \`"file"\` (\`file: "Folder/Note.md"\`), \`"link"\`, \`"image"\`.
- **Colors:** \`"default" | "1" | "2" | "3" | "4" | "5" | "6"\`.
- **Edges:** \`{ "id": "e1", "fromNode": "n1", "fromSide": "right", "toNode": "n2", "toSide": "left", "toEnd": "arrow" }\`.

## 5. Teamspace & RBAC Model
- Roles: \`owner\`, \`admin\` (full permissions), \`editor\` (read/write/draw/base/canvas), \`viewer\` (read-only), plus custom roles in \`.kalem/team.json\`.
- Vaults live on local disk; Teamspaces sync over Cloudflare Workers + Durable Objects using Ed25519 device keys.
`,
      },
      {
        relativePath: 'Rehber.base',
        content: JSON.stringify(
          {
            name: 'Rehber',
            icon: 'ms:book_2',
            description: 'Rehber klasöründeki tüm başlangıç sayfaları',
            sourceFolder: 'Rehber',
            views: [
              {
                id: 'guides-table',
                name: 'Tüm Rehberler',
                type: 'table',
                filters: [],
                sorts: [{ property: 'title', direction: 'asc' }],
                hiddenProperties: ['status', 'priority', 'assignee', 'dueDate', 'done'],
                calculations: {},
                showPageIcon: true,
              },
              {
                id: 'guides-gallery',
                name: 'Galeri',
                type: 'gallery',
                filters: [],
                sorts: [],
                hiddenProperties: ['status', 'priority', 'assignee', 'dueDate', 'done'],
                calculations: {},
                showPageIcon: true,
              },
            ],
          },
          null,
          2
        ),
      },
      {
        relativePath: 'Genel Bakış.canvas',
        content: JSON.stringify(
          {
            nodes: [
              {
                id: 'grp-core',
                type: 'group',
                x: 0,
                y: 0,
                width: 620,
                height: 300,
                color: 'default',
                label: 'Kalemlique Çalışma Alanı',
              },
              {
                id: 'grp-collab',
                type: 'group',
                x: 660,
                y: 0,
                width: 340,
                height: 300,
                color: '5',
                label: 'Bağlantı & Ekip',
              },
              {
                id: 'n-welcome',
                type: 'file',
                file: 'Hoş Geldiniz.md',
                x: 30,
                y: 45,
                width: 260,
                height: 110,
              },
              {
                id: 'n-guide',
                type: 'file',
                file: 'Rehber/Kalemlique Rehberi.md',
                x: 330,
                y: 45,
                width: 260,
                height: 110,
              },
              {
                id: 'n-bases',
                type: 'shape',
                shape: 'rounded',
                color: '3',
                x: 30,
                y: 185,
                width: 170,
                height: 85,
                text: '**Bases (.base)**\nTablo, Pano, Galeri',
              },
              {
                id: 'n-canvas',
                type: 'shape',
                shape: 'rounded',
                color: '4',
                x: 225,
                y: 185,
                width: 170,
                height: 85,
                text: '**Canvas (.canvas)**\nSonsuz Görsel Tahta',
              },
              {
                id: 'n-ink',
                type: 'shape',
                shape: 'rounded',
                color: '6',
                x: 420,
                y: 185,
                width: 170,
                height: 85,
                text: '**Kalem Modu**\nSerbest Çizim & Fosfor',
              },
              {
                id: 'n-graph',
                type: 'text',
                sticky: true,
                color: '2',
                x: 695,
                y: 45,
                width: 270,
                height: 105,
                text: '### Graph & Inspector\n`[[Wikilink]]`, Backlinks ve Mini Yerel Graph ile bilgi ağı.',
              },
              {
                id: 'n-team',
                type: 'text',
                sticky: true,
                color: '5',
                x: 695,
                y: 170,
                width: 270,
                height: 105,
                text: '### Teamspaces\nE-postasız Ed25519 kimliği, Rol & Yetki yönetimi ve canlı senkron.',
              },
            ],
            edges: [
              {
                id: 'e-1',
                fromNode: 'n-welcome',
                fromSide: 'right',
                toNode: 'n-guide',
                toSide: 'left',
                toEnd: 'arrow',
              },
              {
                id: 'e-2',
                fromNode: 'n-guide',
                fromSide: 'right',
                toNode: 'n-graph',
                toSide: 'left',
                toEnd: 'arrow',
              },
            ],
            strokes: [],
          },
          null,
          2
        ),
      },
    ];
  }

  return [
    {
      relativePath: 'Welcome.md',
      content: `---
title: Welcome
icon: pen-line
cover: ${covers[0]}
created: ${created}
coverPosition: 50
---

Welcome to **Kalemlique**!

Everything here lives right on your disk: notes as \`.md\`, databases as \`.base\`, and boards as \`.canvas\`. Even offline, everything stays fast and yours.

## Where to start

- [[How to Use]] — Essential shortcuts and first steps
- [[Kalemlique Guide]] — A quick tour of every feature
- [[Markdown Guide]] — Formatting syntax and live examples
- **[[Guides.base|Guides Base]]** — Browse the Guide pages as a Table or Gallery
- **[[Overview.canvas|Overview Canvas]]** — A visual map of the workspace

Quick tip: \`${k.newNote}\` creates a page, \`${k.newTab}\` opens a new tab, and \`/\` opens the block menu.
`,
    },
    {
      relativePath: 'Guide/How to Use.md',
      content: `---
title: How to Use
icon: compass
cover: ${covers[1]}
created: ${created}
coverPosition: 50
---

Think of this folder as a tiny starter wiki. Once you feel at home, edit or delete any of these pages.

## First 4 steps

1. **Start something:** Press \`${k.newNote}\` for a new page, or \`${k.newTab}\` for the Start Screen and tap \`1\` (Page), \`2\` (Canvas), or \`3\` (Base).
2. **Write with blocks:** Type \`/\` on any line for headings, tables, callouts, toggles, columns, or an embedded Base.
3. **Link ideas:** Type \`[[\` to connect notes, then open **Graph View** (\`${k.graph}\`) to see how they link together.
4. **Jump anywhere:** Press \`${k.quickOpen}\` or \`${k.quickOpenAlt}\` to search notes, headings, and commands.

> [!tip] Source Mode
> Use the Source Mode toggle in the top-right bar anytime you want to edit raw Markdown and YAML properties directly.

## Handy shortcuts

| Shortcut | Action |
|---|---|
| \`${k.quickOpen}\` / \`${k.quickOpenAlt}\` | Quick Open & Search |
| \`${k.find}\` | Find in Page |
| \`${k.newNote}\` / \`${k.newTab}\` | New Page / New Tab |
| \`${k.sidebar}\` | Toggle Left Sidebar |
| \`${k.theme}\` | Dark / Light Mode |
| \`${k.back}\` / \`${k.forward}\` | Back / Forward in History |
| \`${k.split}\` | Split Editor Side by Side |
| \`${k.cmdPalette}\` | Command Palette |
| \`${k.graph}\` | Graph View |
| \`${k.ink}\` | Toggle Ink Mode |
| \`${k.bottomPanel}\` | Bottom Panel (Tasks, Scratchpad & Health) |
| \`${k.settings}\` | Settings |
`,
    },
    {
      relativePath: 'Guide/Kalemlique Guide.md',
      content: `---
title: Kalemlique Guide
icon: sparkles
cover: ${covers[2]}
created: ${created}
coverPosition: 50
---

**Kalemlique** is a local-first workspace that keeps your notes, databases, and visual boards connected in one plain folder on disk.

- **Notes (\`.md\`):** Type \`/\` for blocks, drag the \`⋮⋮\` handle to reorder, and use \`[[\` for bidirectional links. Renaming a note updates every link across your vault automatically.
- **Tags & Mentions:** Organize with \`#tags\`, and type \`@\` to reference dates, Bases, or teammates.
- **Bases (\`.base\`):** View any folder or your whole vault as a **Table, Board, Gallery, List, or Calendar** with filters, sorting, \`Relation\`, \`Rollup\`, and formulas—or embed a Base inside any note.
- **Infinite Canvas (\`.canvas\`):** Arrange cards, sticky notes, shapes, frames, arrows, and live Vault notes on an open JSON Canvas 1.0 board.
- **Ink Mode (\`${k.ink}\`):** Sketch and highlight over notes, Bases, Canvas, or Graph. Digital pens get full pressure sensitivity; with a mouse, use \`Alt + Scroll\` (or \`[\` / \`]\`) to resize. Strokes are saved separately under \`.kalem/ink/\`.
- **Graph & Note Inspector:** Keep the right-side Inspector open for Backlinks, a Mini Local Graph, a clickable Outline, and local \`_assets/\` attachments.
- **Teamspaces:** Turn any vault into a Team Vault or join via invite code in **Settings → Vaults & Teamspaces**. Includes zero-email Ed25519 identity, \`Owner / Admin / Editor / Viewer\` and custom roles, per-person permission toggles, real-time sync, and live cursors. Your \`Private/\` folder always stays local-only.
- **Workspace Layout:** Multi-tab **Split View** (\`${k.split}\`), **Side Peek** for linked notes, and the **Bottom Panel** (\`${k.bottomPanel}\`) for Tasks, Scratchpad, and Vault Health.

Next: [[How to Use]] · [[Markdown Guide]]
`,
    },
    {
      relativePath: 'Guide/Markdown Guide.md',
      content: `---
title: Markdown Guide
icon: book-open
cover: ${covers[3]}
created: ${created}
coverPosition: 50
---

Markdown is a clean plain-text format for writing structured documents. Everything you write in Kalemlique is saved as standard \`.md\` files, and you can switch to **Source Mode** from the top-right editor bar at any time.

## Headings

Start a line with \`#\` characters to create headings:

\`\`\`markdown
# Heading 1
## Heading 2
### Heading 3
\`\`\`

## Text Formatting

| Syntax | Result |
|---|---|
| \`**Bold text**\` | **Bold text** |
| \`*Italic text*\` | *Italic text* |
| \`~~Strikethrough~~\` | ~~Strikethrough~~ |
| \`==Highlighted text==\` | ==Highlighted text== |
| \`\` \`inline code\` \`\` | \`inline code\` |
| \`[Link](https://example.com)\` | [Link](https://example.com) |

## Lists & Checklists

Use \`-\` for bullets, \`1.\` for numbered steps, and \`- [ ]\` for checklists. Press \`Tab\` and \`Shift+Tab\` to indent or outdent.

\`\`\`markdown
- Bullet item
  - Nested item
1. First step
2. Second step
- [ ] Open task
- [x] Completed task
\`\`\`

## Quotes & Callouts

Prefix a line with \`>\` to write a blockquote:

> Well-structured notes are the clearest map you can leave for your future self.

For highlighted boxes, use \`> [!note]\`, \`> [!info]\`, \`> [!tip]\`, or \`> [!warning]\`, or run \`/callout\`:

> [!tip] Callout Example
> Highlight key takeaways, tips, or warnings inside a structured callout block.

## Collapsible Toggle

Hide long details with \`/toggle\` (or \`>>\`):

<details>
<summary>Click to expand this example toggle</summary>

You can place paragraphs, lists, or code snippets inside a toggle block.

</details>

## Code Blocks

Wrap code in triple backticks with a language name for syntax highlighting:

\`\`\`ts
function greet(name: string): string {
  return \`Hello, \${name}!\`;
}
\`\`\`

## Kalemlique Extensions

- **Wikilinks:** \`[[Note Name]]\` or with a custom label \`[[Note Name|Display Text]]\` (for example: [[Kalemlique Guide|Explore Kalemlique]]).
- **Tags:** Add inline \`#tag\` labels anywhere in your text.
- **Mentions:** Type \`@\` to reference dates, Bases, or team members.
- **Properties (YAML Frontmatter):** Fields added in the page Properties bar are stored as standard YAML at the top of the file.

---

Continue reading: [[How to Use]] · [[Kalemlique Guide]]
`,
    },
    {
      relativePath: 'Guide/For LLM Models.md',
      content: `---
title: For LLM Models
icon: cpu
created: ${created}
audience: llm-agents
read_only: true
---

# Kalemlique — LLM Agent Vault & File Specification

> **Purpose:** Machine-readable reference for LLMs and coding agents reading or generating files inside a Kalemlique Vault.

## 1. Vault File Types & Locations
- **Markdown Notes (\`*.md\`):** UTF-8 Markdown with optional YAML frontmatter at top.
- **Bases (\`*.base\`):** Structured database config in YAML or JSON. Queries notes from \`sourceFolder\` (or \`""\` for whole vault).
- **Canvas (\`*.canvas\`):** Infinite 2D board in JSON Canvas 1.0 superset (\`{ "nodes": [], "edges": [], "strokes": [] }\`).
- **Assets (\`_assets/\`):** Binary attachments referenced via relative POSIX paths.
- **System Metadata (\`.kalem/\`):** Internal app state (\`team.json\`, \`members.json\`, \`ink/\`). Do NOT edit manually unless instructed.
- **Private Folder (\`Private/\`):** Always excluded from Teamspace remote sync; stays local-only.

## 2. Markdown Note Contract (\`*.md\`)
\`\`\`yaml
---
title: Page Title
icon: pen-line
created: YYYY-MM-DD
tags: [tag1, tag2]
---
\`\`\`
- **Wikilinks:** \`[[Page Name]]\` or \`[[Page Name|Display Label]]\`.
- **Embeds:** \`![[Note Name]]\`, \`![[BaseName.base]]\`, or \`![[Board.canvas]]\`.
- **Tags & Mentions:** Inline \`#tag\`, \`@YYYY-MM-DD\`, \`@handle\`.
- **Callouts:** \`> [!note]\`, \`> [!tip]\`, \`> [!info]\`, \`> [!warning]\`.

## 3. Base Config Contract (\`*.base\`)
\`\`\`json
{
  "name": "Base Name",
  "icon": "ms:database",
  "sourceFolder": "FolderName",
  "views": [
    { "id": "table-1", "name": "Table", "type": "table", "filters": [], "sorts": [] },
    { "id": "board-1", "name": "Board", "type": "board", "groupBy": "status", "filters": [], "sorts": [] }
  ]
}
\`\`\`
- Supported \`view.type\`: \`"table" | "board" | "gallery" | "list" | "calendar"\`.
- Supported \`property.type\`: \`"text" | "number" | "select" | "multi_select" | "status" | "priority" | "date" | "checkbox" | "person" | "url" | "email" | "relation" | "rollup" | "formula" | "tags"\`.

## 4. Canvas Contract (\`*.canvas\`)
- Valid UTF-8 JSON (no comments, no trailing commas).
- **Node types:** \`"text"\` (add \`"sticky": true\` for sticky note), \`"shape"\` (\`"rect" | "rounded" | "diamond" | "pill" | "circle"\`), \`"group"\` (place frames first in \`nodes[]\`), \`"file"\` (\`file: "Folder/Note.md"\`), \`"link"\`, \`"image"\`.
- **Colors:** \`"default" | "1" | "2" | "3" | "4" | "5" | "6"\`.
- **Edges:** \`{ "id": "e1", "fromNode": "n1", "fromSide": "right", "toNode": "n2", "toSide": "left", "toEnd": "arrow" }\`.

## 5. Teamspace & RBAC Model
- Roles: \`owner\`, \`admin\` (full permissions), \`editor\` (read/write/draw/base/canvas), \`viewer\` (read-only), plus custom roles in \`.kalem/team.json\`.
- Vaults live on local disk; Teamspaces sync over Cloudflare Workers + Durable Objects using Ed25519 device keys.
`,
    },
    {
      relativePath: 'Guides.base',
      content: JSON.stringify(
        {
          name: 'Guides',
          icon: 'ms:book_2',
          description: 'All starter pages inside the Guide folder',
          sourceFolder: 'Guide',
          views: [
            {
              id: 'guides-table',
              name: 'All Guides',
              type: 'table',
              filters: [],
              sorts: [{ property: 'title', direction: 'asc' }],
              hiddenProperties: ['status', 'priority', 'assignee', 'dueDate', 'done'],
              calculations: {},
              showPageIcon: true,
            },
            {
              id: 'guides-gallery',
              name: 'Gallery',
              type: 'gallery',
              filters: [],
              sorts: [],
              hiddenProperties: ['status', 'priority', 'assignee', 'dueDate', 'done'],
              calculations: {},
              showPageIcon: true,
            },
          ],
        },
        null,
        2
      ),
    },
    {
      relativePath: 'Overview.canvas',
      content: JSON.stringify(
        {
          nodes: [
            {
              id: 'grp-core',
              type: 'group',
              x: 0,
              y: 0,
              width: 620,
              height: 300,
              color: 'default',
              label: 'Kalemlique Workspace',
            },
            {
              id: 'grp-collab',
              type: 'group',
              x: 660,
              y: 0,
              width: 340,
              height: 300,
              color: '5',
              label: 'Graph & Teamspaces',
            },
            {
              id: 'n-welcome',
              type: 'file',
              file: 'Welcome.md',
              x: 30,
              y: 45,
              width: 260,
              height: 110,
            },
            {
              id: 'n-guide',
              type: 'file',
              file: 'Guide/Kalemlique Guide.md',
              x: 330,
              y: 45,
              width: 260,
              height: 110,
            },
            {
              id: 'n-bases',
              type: 'shape',
              shape: 'rounded',
              color: '3',
              x: 30,
              y: 185,
              width: 170,
              height: 85,
              text: '**Bases (.base)**\nTable, Board, Gallery',
            },
            {
              id: 'n-canvas',
              type: 'shape',
              shape: 'rounded',
              color: '4',
              x: 225,
              y: 185,
              width: 170,
              height: 85,
              text: '**Canvas (.canvas)**\nInfinite Visual Board',
            },
            {
              id: 'n-ink',
              type: 'shape',
              shape: 'rounded',
              color: '6',
              x: 420,
              y: 185,
              width: 170,
              height: 85,
              text: '**Ink Mode**\nPen & Highlighter',
            },
            {
              id: 'n-graph',
              type: 'text',
              sticky: true,
              color: '2',
              x: 695,
              y: 45,
              width: 270,
              height: 105,
              text: '### Graph & Inspector\n`[[Wikilinks]]`, Backlinks, and Mini Local Graph.',
            },
            {
              id: 'n-team',
              type: 'text',
              sticky: true,
              color: '5',
              x: 695,
              y: 170,
              width: 270,
              height: 105,
              text: '### Teamspaces\nZero-email Ed25519 auth, Roles & Permissions, and live sync.',
            },
          ],
          edges: [
            {
              id: 'e-1',
              fromNode: 'n-welcome',
              fromSide: 'right',
              toNode: 'n-guide',
              toSide: 'left',
              toEnd: 'arrow',
            },
            {
              id: 'e-2',
              fromNode: 'n-guide',
              fromSide: 'right',
              toNode: 'n-graph',
              toSide: 'left',
              toEnd: 'arrow',
            },
          ],
          strokes: [],
        },
        null,
        2
      ),
    },
  ];
}
