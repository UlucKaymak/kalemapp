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

**Kalemlique**'i kullandığınız için teşekkürler. <3

Tüm belgeleriniz doğrudan diskinizde \`.md\`, \`.base\` veya \`.canvas\` dosyası olarak saklanır.

## Başlamak için **Rehber** klasörüne göz atın

- [[Nasıl Kullanılır]] — Hızlı başlangıç ve temel kısayollar
- [[Kalemlique Rehberi]] — Çalışma alanı, Bases, Canvas, Kalem Modu ve Teamspaces
- [[Markdown Rehberi]] — Yazım biçimleri, bloklar ve canlı örnekler

Yeni sayfa açmak için \`${k.newNote}\`, yeni sekme için \`${k.newTab}\`, blok eklemek için \`/\` kullanabilirsiniz.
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

Bu klasör, Kalemlique'i hızlıca tanımanız için hazırlanmış küçük bir kullanım wiki'sidir. Alıştıktan sonra bu sayfaları dilediğiniz gibi düzenleyebilir veya silebilirsiniz.

## İlk Adımlar

1. **Yeni bir sayfa açın:** \`${k.newNote}\` ile anında yeni sayfa oluşturun veya \`${k.newTab}\` ile Başlangıç ekranını açıp \`1\` (Sayfa), \`2\` (Canvas) ya da \`3\` (Base) tuşuna basın.
2. **Blok ekleyin:** Herhangi bir satırda \`/\` yazarak başlık, liste, tablo, callout, toggle, sütun düzeni veya gömülü Base ekleyin.
3. **Notları birbirine bağlayın:** \`[[\` yazarak diğer notlara çift yönlü bağlantı verin; bağlantıları görmek için **Graph View** (\`${k.graph}\`) görünümünü açın.
4. **Her şeye anında ulaşın:** \`${k.quickOpen}\` veya \`${k.quickOpenAlt}\` ile notlar, başlıklar ve komutlar arasında arama yapın.

> [!tip] İpucu
> Sayfanın sağ üstündeki kaynak modu düğmesiyle istediğiniz an ham Markdown ve YAML özelliklerini doğrudan düzenleyebilirsiniz.

## Wiki Sayfaları

- [[Kalemlique Rehberi]] — Yerel öncelikli mimari, Bases, Canvas, Kalem Modu ve Ekip Çalışma Alanları
- [[Markdown Rehberi]] — Başlıklar, biçimlendirme, callout, toggle, tablo ve kod blokları
- [[Hoş Geldiniz]] — Ana açılış sayfasına dön

## Temel Kısayollar

| Kısayol | İşlev |
|---|---|
| \`${k.quickOpen}\` / \`${k.quickOpenAlt}\` | Hızlı Açıcı & Arama |
| \`${k.find}\` | Sayfa İçi Bul |
| \`${k.newNote}\` / \`${k.newTab}\` | Yeni Sayfa / Yeni Sekme |
| \`${k.sidebar}\` | Sol Kenar Çubuğunu Aç / Kapat |
| \`${k.theme}\` | Koyu / Açık Tema Değiştir |
| \`${k.back}\` / \`${k.forward}\` | Sayfa Geçmişinde Geri / İleri |
| \`${k.split}\` | Editörü Yan Yana Böl (Split View) |
| \`${k.cmdPalette}\` | Komut Paleti |
| \`${k.graph}\` | Graph View |
| \`${k.ink}\` | Kalem Modunu Aç / Kapat |
| \`${k.bottomPanel}\` | Alt Panel (Görevler, Karalama & Vault Sağlığı) |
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

**Kalemlique**, işleri fazla basite indirgemeyen; aksine çok yönlü, sizinle ve birbiriyle bağlantılı tutmak için tasarlanmış yerel öncelikli bir çalışma alanıdır. Notlarınız, veritabanlarınız ve görsel panolarınız doğrudan diskinizde yaşar.

## Yerel Dosya Yapısı

Vault klasörünüz sıradan dosyalardan oluşur ve çevrimdışı çalışırken tam performansını korur:

- **\`.md\` (Notlar):** Standart Markdown ve üst bölümde YAML özellikleri.
- **\`.base\` (Bases):** Notlarınızı yapılandırılmış görünümlerde düzenleyen yerel veritabanları.
- **\`.canvas\` (Canvas):** Açık JSON Canvas 1.0 formatında sonsuz görsel çalışma tahtaları.
- **\`_assets/\`:** Sayfalara sürükleyip bıraktığınız görseller ve dosya ekleri.

## Editör ve Bilgi Ağı

### Blok Editör

Herhangi bir satırda \`/\` yazarak başlık, callout, toggle, tablo veya gömülü Base ekleyin; sol kenardaki \`⋮⋮\` tutamacıyla blokları ve bağımsız liste maddelerini sürükleyip sıralayın, renklendirin veya dönüştürün.

### Çift Yönlü Bağlantılar, Etiketler & Bahsetmeler

- **Wikilink (\`[[Not Adı]]\`):** Otomatik olarak Geri Bağlantılar (Backlinks) oluşturur; bir notu yeniden adlandırdığınızda ona giden tüm bağlantılar vault genelinde otomatik güncellenir.
- **Etiketler & Bahsetmeler:** Satır içi \`#etiket\` kullanın ve \`@\` yazarak tarih, Base veya ekip üyesi referansları ekleyin.
- **Graph View (\`${k.graph}\`):** Tüm Vault'un veya aktif notun bağlantı haritasını etkileşimli olarak keşfedin.

## Bases, Canvas ve Kalem Modu

### Bases (\`.base\`)

Aynı klasördeki veya tüm Vault'taki notları **Tablo, Pano, Galeri, Liste ve Takvim** görünümlerinde yönetin. Filtre, sıralama, gruplama, \`Relation\`, \`Rollup\` ve formül sütunlarıyla verinizi yapılandırın; dilediğiniz Base görünümünü notların içine gömün.

### Sonsuz Canvas (\`.canvas\`)

Kartlar, yapışkan notlar, diyagram şekilleri, çerçeveler, ok bağlantıları ve canlı Vault notlarıyla fikirlerinizi sonsuz bir tahtada düzenleyin.

### Kalem Modu (\`${k.ink}\`)

Not, Base, Canvas veya Graph fark etmeksizin herhangi bir görünüm üzerinde serbest el çizimi ve fosforlu işaretleme yapın. Çizimler \`.md\` dosyalarınıza dokunmadan \`.kalem/ink/\` altında ayrı saklanır.

## Note Inspector

Yazarken sağ taraftaki **Note Inspector** panelini açık tutarak aktif sayfanızın tüm bağlamını sayfanızdan kopmadan görün:

### Bağlantılar & Mini Yerel Graph

Gelen **Geri Bağlantıları (Backlinks)**, giden bağlantıları ve etkileşimli **Mini Yerel Graph** görünümünü inceleyin; **Bağlanmamış Bahsetmeleri** tek tıkla \`[[Wikilink]]\` bağlantısına dönüştürün.

### Tıklanabilir İçindekiler (Outline)

Uzun belgelerde canlı başlık ağacı üzerinden istediğiniz bölüme anında atlayın.

### Bilgi & Ekler (Info & Assets)

Kelime sayısı, tarihler, etiketler ve sayfaya bağlı yerel \`_assets/\` dosyalarını tek bakışta takip edin.

## Ekip Çalışma Alanları (Teamspaces)

**Ayarlar → Kayıtlı Vaultlar** üzerinden mevcut bir kasayı Ekip Vault'una dönüştürebilir veya paylaşılan bir Teamspace ID ile katılabilirsiniz:

- **Gerçek Zamanlı İş Birliği:** Notları birlikte düzenleyin ve Canvas tahtalarında canlı imleçleri görün.
- **Kendi Sunucunuzu Kurun:** İsterseniz kendi Teamspace sunucunuzu barındırın, isterseniz bir Teamspace ID ile mevcut bir sunucuya bağlanın.
- **Rol Tabanlı Erişim:** \`Owner\`, \`Admin\`, \`Editor\` ve \`Viewer\` rolleriyle çalışma alanınızı kimin görüntüleyip düzenleyebileceğini kolayca yönetin.

## Çalışma Alanı Düzeni

- **Çoklu Sekme & Split View (\`${k.split}\`):** Sekmeleri yan yana bölerek iki belgeyi aynı anda inceleyin.
- **Side Peek:** Bağlantılara yan panelden hızlıca göz atın; aktif sayfanızdan kopmadan düzenleyin.
- **Alt Panel (\`${k.bottomPanel}\`):** Vault genelindeki görevler, hızlı karalama alanı ve Vault sağlığı kontrolleri her zaman elinizin altındadır.

---

Devam etmek için: [[Nasıl Kullanılır]] · [[Markdown Rehberi]]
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

Thanks for using **Kalemlique**. <3

Every document lives directly on your disk as \`.md\`, \`.base\`, or \`.canvas\` file.

## Explore the **Guide** folder to get started

- [[How to Use]] — Quick start and essential shortcuts
- [[Kalemlique Guide]] — Workspace, Bases, Canvas, Ink Mode, and Teamspaces
- [[Markdown Guide]] — Formatting syntax, blocks, and live examples

Press \`${k.newNote}\` for a new page, \`${k.newTab}\` for a new tab, type \`/\` to insert blocks.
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

This folder is a compact usage wiki designed to help you get comfortable with Kalemlique. Feel free to edit or delete these pages once you are settled in.

## First Steps

1. **Create something new:** Press \`${k.newNote}\` for a new page right away, or press \`${k.newTab}\` to open the Start Page and tap \`1\` (Page), \`2\` (Canvas), or \`3\` (Base).
2. **Insert rich blocks:** Type \`/\` on any line to insert headings, lists, tables, callouts, toggles, columns, or an embedded Base.
3. **Connect your notes:** Type \`[[\` to link any note bidirectionally, then open **Graph View** (\`${k.graph}\`) to explore your knowledge network.
4. **Jump anywhere fast:** Press \`${k.quickOpen}\` or \`${k.quickOpenAlt}\` to search across notes, headings, and commands.

> [!tip] Tip
> Use the Source Mode toggle in the top-right editor bar whenever you want to inspect or edit raw Markdown and YAML properties directly.

## Wiki Pages

- [[Kalemlique Guide]] — Local-first architecture, Bases, Canvas, Ink Mode, and Teamspaces
- [[Markdown Guide]] — Headings, formatting, callouts, toggles, tables, and code blocks
- [[Welcome]] — Back to the landing page

## Essential Shortcuts

| Shortcut | Action |
|---|---|
| \`${k.quickOpen}\` / \`${k.quickOpenAlt}\` | Quick Open & Search |
| \`${k.find}\` | Find in Page |
| \`${k.newNote}\` / \`${k.newTab}\` | New Page / New Tab |
| \`${k.sidebar}\` | Toggle Left Sidebar |
| \`${k.theme}\` | Toggle Dark / Light Mode |
| \`${k.back}\` / \`${k.forward}\` | Back / Forward in Page History |
| \`${k.split}\` | Split Editor Side by Side |
| \`${k.cmdPalette}\` | Command Palette |
| \`${k.graph}\` | Graph View |
| \`${k.ink}\` | Toggle Ink Mode |
| \`${k.bottomPanel}\` | Bottom Panel (Tasks, Scratchpad & Vault Health) |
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

**Kalemlique** is a local-first workspace built to keep things not so simple, but versatile and connected—to you, and to each other. Your notes, databases, and visual boards live directly on your disk.

## Local File Architecture

Your vault is a plain folder on disk that stays fast even completely offline:

- **Notes (\`.md\`):** Standard Markdown with YAML properties at the top.
- **Bases (\`.base\`):** Structured local databases built on top of your Markdown notes.
- **Canvas (\`.canvas\`):** Infinite visual boards stored in the open JSON Canvas 1.0 format.
- **Assets (\`_assets/\`):** Local images and file attachments dropped into your pages.

## Block Editor & Knowledge Graph

### Block Editor

Type \`/\` anywhere to insert headings, callouts, toggles, tables, or embedded Bases—and grab the left \`⋮⋮\` drag handle to reorder, color, or transform blocks and list items.

### Bidirectional Links, Tags & Mentions

- **Wikilinks (\`[[Note Name]]\`):** Automatically populate Backlinks, and renaming a note updates every link pointing to it across your vault.
- **Tags & Mentions:** Organize with inline \`#tag\` labels and type \`@\` to reference dates, Bases, or team members.
- **Graph View (\`${k.graph}\`):** Explore global or local note connections interactively.

## Bases, Canvas & Ink Mode

### Bases (\`.base\`)

Turn any folder or your entire vault into a **Table, Board, Gallery, List, or Calendar** with filters, sorting, grouping, \`Relation\`, \`Rollup\`, and formulas—or embed a live Base directly inside any note.

### Infinite Canvas (\`.canvas\`)

Arrange cards, sticky notes, shapes, frames, connectors, and live Vault notes on an infinite visual board.

### Ink Mode (\`${k.ink}\`)

Sketch and highlight over any note, Base, Canvas, or Graph view. Drawings are stored cleanly in \`.kalem/ink/\` without touching your Markdown files.

## Note Inspector

Keep the right-side **Note Inspector** open while you write to see the full context of your active page without leaving it:

### Links & Mini Local Graph

Inspect incoming **Backlinks**, **Outgoing Links**, and an interactive **Mini Local Graph**—plus spot **Unlinked Mentions** and convert them into \`[[Wikilinks]]\` with one click.

### Clickable Outline

Jump straight to any heading in long documents with a live, synced table of contents.

### Info & Assets

Track word counts, timestamps, tags, and local \`_assets/\` attachments at a glance.

## Local-First Teamspaces

Convert any vault into a Team Vault or join via Teamspace ID from **Settings → Saved Vaults**:

- **Real-Time Collaboration:** Edit notes together and see live cursors on Canvas boards.
- **Self-Hosted or Shared Servers:** Run your own Teamspace server—or connect to a team's server using a Teamspace ID.
- **Role-Based Access:** Manage who can view, edit, or administer your workspace with \`Owner\`, \`Admin\`, \`Editor\`, and \`Viewer\` roles.

## Workspace Layout

- **Tabs & Split View (\`${k.split}\`):** Open multiple documents and work side by side.
- **Side Peek:** Preview and edit linked notes in a slide-over panel without leaving your current page.
- **Bottom Panel (\`${k.bottomPanel}\`):** Keep vault-wide Tasks, Scratchpad, and Vault Health one click away.

---

Continue reading: [[How to Use]] · [[Markdown Guide]]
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

For highlighted boxes, use \`> [!note]\`, \`> [!info]\`, \`> [!tip]\`, or \`> [!warning]\`—or run \`/callout\`:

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
  ];
}
