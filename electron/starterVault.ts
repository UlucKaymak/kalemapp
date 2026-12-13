import type { BaseConfig, BasePropertyDef } from '../shared/types';

export interface StarterFile {
  relativePath: string;
  content: string;
}

export const DEFAULT_BASE_PROPERTIES: BasePropertyDef[] = [
  {
    key: 'status',
    label: 'Status',
    type: 'status',
    options: [
      { value: 'Not started', color: 'slate', group: 'not_started' },
      { value: 'In progress', color: 'blue', group: 'in_progress' },
      { value: 'Finished', color: 'sage', group: 'finished' },
    ],
  },
  {
    key: 'priority',
    label: 'Öncelik',
    type: 'priority',
    options: [
      { value: 'Yüksek', color: 'crimson' },
      { value: 'Orta', color: 'ochre' },
      { value: 'Düşük', color: 'sage' },
    ],
  },
  {
    key: 'project',
    label: 'Proje',
    type: 'relation',
    relationTarget: 'Projeler',
  },
  {
    key: 'parentTask',
    label: 'Üst Görev',
    type: 'relation',
    relationTarget: 'Görevler',
  },
  {
    key: 'assignee',
    label: 'Sorumlu',
    type: 'person',
  },
  {
    key: 'dueDate',
    label: 'Deadline',
    type: 'date',
  },
  {
    key: 'hours',
    label: 'Efor (Saat)',
    type: 'number',
    numberFormat: 'plain',
  },
  {
    key: 'done',
    label: 'Bitti',
    type: 'checkbox',
  },
  {
    key: 'tags',
    label: 'Etiketler',
    type: 'tags',
  },
];

export const DEFAULT_TASKS_BASE: BaseConfig = {
  id: 'Görevler',
  name: 'Görev Takibi',
  icon: 'brain',
  description:
    'Obsidian Bases mantığıyla çalışan canlı görev tabanı. Her satır gerçek bir .md notudur; Relation, Alt Görev, Filtre, Formül ve 5 görünüm destekler.',
  activeViewId: 'view-board',
  groupBy: 'status',
  dateProperty: 'dueDate',
  properties: DEFAULT_BASE_PROPERTIES,
  views: [
    {
      id: 'view-table',
      name: 'Tüm Görevler',
      type: 'table',
      groupBy: 'status',
      dateProperty: 'dueDate',
      filters: [],
      sorts: [{ property: 'dueDate', direction: 'asc' }],
      hiddenProperties: ['parentTask'],
      calculations: {
        hours: 'sum',
        done: 'percent_checked',
      },
      subItemProperty: 'parentTask',
    },
    {
      id: 'view-board',
      name: 'Kanban Panosu',
      type: 'board',
      groupBy: 'status',
      dateProperty: 'dueDate',
      filters: [],
      sorts: [],
      hiddenProperties: ['parentTask', 'done'],
      calculations: {},
    },
    {
      id: 'view-list',
      name: 'Öncelikli Liste',
      type: 'list',
      groupBy: 'priority',
      dateProperty: 'dueDate',
      filters: [{ id: 'f-1', property: 'status', operator: 'not_equals', value: 'Tamamlandı' }],
      sorts: [{ property: 'priority', direction: 'desc' }],
      hiddenProperties: [],
      calculations: {},
    },
    {
      id: 'view-calendar',
      name: 'Takvim',
      type: 'calendar',
      groupBy: 'status',
      dateProperty: 'dueDate',
      filters: [],
      sorts: [],
      hiddenProperties: [],
      calculations: {},
    },
  ],
};

export const DEFAULT_PROJECTS_BASE: BaseConfig = {
  id: 'Projeler',
  name: 'Projeler',
  icon: 'gamepad',
  description: 'Tüm projelerin durumu, bağlantıları ve bütçe hesapları (Multi-select, URL, Formül).',
  activeViewId: 'proj-gallery',
  groupBy: 'stage',
  dateProperty: 'created',
  properties: [
    {
      key: 'stage',
      label: 'Aşama',
      type: 'multi_select',
      options: [
        { value: 'Geliştirmede', color: 'sage' },
        { value: 'Playtest', color: 'slate' },
        { value: 'Demo', color: 'ochre' },
        { value: 'Alpha', color: 'plum' },
        { value: 'Yayınlandı', color: 'terracotta' },
      ],
    },
    {
      key: 'lead',
      label: 'Lider',
      type: 'person',
    },
    {
      key: 'link',
      label: 'Bağlantı (URL)',
      type: 'url',
    },
    {
      key: 'adet',
      label: 'Sprint',
      type: 'number',
      numberFormat: 'plain',
    },
    {
      key: 'fiyat',
      label: 'Sprint Maliyeti',
      type: 'number',
      numberFormat: 'currency_try',
    },
    {
      key: 'toplam',
      label: 'Toplam (Formül)',
      type: 'formula',
      formulaExpr: 'adet * fiyat',
      numberFormat: 'currency_try',
    },
  ],
  views: [
    {
      id: 'proj-gallery',
      name: 'Galeri',
      type: 'gallery',
      filters: [],
      sorts: [],
      hiddenProperties: ['adet', 'fiyat'],
      calculations: {},
    },
    {
      id: 'proj-table',
      name: 'Tablo & Bütçe',
      type: 'table',
      filters: [],
      sorts: [],
      hiddenProperties: [],
      calculations: {
        adet: 'sum',
        toplam: 'sum',
      },
    },
  ],
};

export const DEFAULT_MEMBERS_BASE: BaseConfig = {
  id: 'Üyeler',
  name: 'Ekip Üyeleri',
  icon: 'users',
  description:
    'Yerel Vault ekip dizini. Buradaki her not sayfalarda @mention ve Base Person sütunlarında otomatik görünür.',
  activeViewId: 'members-gallery',
  groupBy: 'role',
  properties: [
    { key: 'handle', label: 'Handle (@)', type: 'text' },
    {
      key: 'role',
      label: 'Rol',
      type: 'select',
      options: [
        { value: 'Lead Dev', color: 'terracotta' },
        { value: 'Game Design', color: 'ochre' },
        { value: 'Art & UI', color: 'plum' },
        { value: 'Business', color: 'sage' },
      ],
    },
    { key: 'color', label: 'Renk', type: 'text' },
  ],
  views: [
    {
      id: 'members-gallery',
      name: 'Galeri',
      type: 'gallery',
      filters: [],
      sorts: [],
      hiddenProperties: ['color'],
      calculations: {},
    },
    {
      id: 'members-table',
      name: 'Tablo',
      type: 'table',
      filters: [],
      sorts: [],
      hiddenProperties: [],
      calculations: {},
    },
  ],
};

// Keep legacy export name for smooth imports
export const DEFAULT_PROJECTS_DB = DEFAULT_TASKS_BASE;

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getStarterVaultFiles(): StarterFile[] {
  return [
    {
      relativePath: 'Hoş Geldin.md',
      content: `---
title: Terracota'ya Hoş Geldin
icon: layers
cover: terracotta
tags: [başlangıç, rehber, terracota]
created: ${offsetDate(0)}
---

Terracota, **VS Code** tarzı hızlı çalışma alanı kabuğu, **Obsidian** tarzı yerel Markdown Vault + **Bases** + Graph View felsefesi ve **Notion** kalitesinde sayfa deneyimini bir araya getirir.

> [!tip] Hızlı İpucu
> Sayfa içinde \`/\` yazarak blok veya gömülü Base (\`/base\`) ekleyebilir, \`@\` yazarak ekip arkadaşlarını (@[Uluç](member:uluc)) veya tarihleri (@[${offsetDate(0)}](date:${offsetDate(0)})) etiketleyebilir, \`[[\` ile çift yönlü not bağlayabilirsin.

## Aktif Projeler (Gömülü Base)

\`\`\`terracota-base
source: Projeler
view: proj-gallery
\`\`\`

## Temel Yetenekler

- [x] **Yerel Markdown Vault:** Tüm notların standart \`.md\` dosyaları ve YAML Properties olarak diske kaydedilir.
- [x] **Obsidian Bases Motoru:** Sol menüdeki **Projeler**, **Görev Takibi** ve **Ekip Üyeleri** tabanlarına göz at — Tablo, Pano (Kanban), Galeri, Liste ve Takvim görünümleri, Relation, Alt Görev, Filtre, Sıralama ve Formüller canlı çalışır!
- [x] **Yerel @Mention & Inbox:** @[Uluç](member:uluc) ve @[Sasete](member:sasete) gibi ekip üyelerini etiketle; sol Activity Bar'daki **@** sekmesinden sana gelen mention ve görevleri takip et.
- [x] **Çift Yönlü Bağlantılar:** [[Bilgi Ağı Felsefesi]] ve [[Tasarım Sistemi]] sayfalarını birbirine bağla, Graph View'da gör.

<details>
<summary>Klavye Kısayolları</summary>

- **Cmd/Ctrl + K veya P:** Hızlı Arama & Komut Paleti
- **Cmd/Ctrl + B:** Sol Gezgin Panelini Aç/Kapat
- **Cmd/Ctrl + N:** Yeni Sayfa Oluştur
- **Cmd/Ctrl + W:** Aktif Sekmeyi Kapat
- **Cmd/Ctrl + G:** Graph View Aç

</details>

#başlangıç #terracota
`,
    },
    {
      relativePath: 'Üyeler/.terracota-base.json',
      content: JSON.stringify(DEFAULT_MEMBERS_BASE, null, 2),
    },
    {
      relativePath: 'Üyeler/Uluç.md',
      content: `---
title: Uluç
icon: user
cover: terracotta
type: member
handle: uluc
role: Lead Dev
color: terracotta
tags: [ekip]
created: ${offsetDate(-12)}
---

Terracota ve oyun sistemleri mimarisi.
`,
    },
    {
      relativePath: 'Üyeler/Sasete.md',
      content: `---
title: Sasete
icon: palette
cover: desert
type: member
handle: sasete
role: Art & UI
color: plum
tags: [ekip]
created: ${offsetDate(-12)}
---

Görsel tasarım, karakter çizimleri ve UI akışları.
`,
    },
    {
      relativePath: 'Üyeler/OgiWan.md',
      content: `---
title: OgiWan
icon: gamepad
cover: sage
type: member
handle: ogiwan
role: Game Design
color: ochre
tags: [ekip]
created: ${offsetDate(-12)}
---

Oyun tasarımı, dengeleme ve playtest süreçleri.
`,
    },
    {
      relativePath: 'Üyeler/Osm.md',
      content: `---
title: Osm
icon: coins
cover: mediterranean
type: member
handle: osm
role: Business
color: sage
tags: [ekip]
created: ${offsetDate(-12)}
---

İş geliştirme, pazarlama ve Steam yayın süreçleri.
`,
    },
    {
      relativePath: 'Bilgi Ağı Felsefesi.md',
      content: `---
title: Bilgi Ağı Felsefesi
icon: network
cover: kiln
tags: [felsefe, zettelkasten, obsidian]
created: ${offsetDate(-2)}
---

Klasik hiyerarşik klasörler notları tek bir kutuya hapseder. Terracota'da hem düzenli klasörler ve **Bases** tabanlarını hem de organik \`[[Wikilink]]\` bağlantılarını birlikte kullanırsın.

> [!note] İki Dünyanın Birleşimi
> Bir not hem **Görev Takibi** Base'inde bir Kanban kartı olabilir, hem de [[Hoş Geldin]] ve [[Tasarım Sistemi]] ile bağlantılı bir bilgi düğümü olarak Graph View'da parlayabilir.

İlgili notlar: [[Tasarım Sistemi]], [[Blok Editör Mimari]].

#zettelkasten #bilgi-yönetimi
`,
    },
    {
      relativePath: 'Tasarım Sistemi.md',
      content: `---
title: Terracotta Tasarım Sistemi
icon: palette
cover: desert
tags: [tasarım, tema, ui]
created: ${offsetDate(-1)}
---

VS Code'un üretken çoklu sekme + kenar çubuğu kabuğu, Notion'ın sade ve odaklanmış sayfa tipografisiyle buluşur.

İlgili notlar: [[Hoş Geldin]], [[Bilgi Ağı Felsefesi]], [[Graph View Fizik Motoru]].

#tasarım #terracota
`,
    },
    {
      relativePath: 'Günlükler/Günlük Not.md',
      content: `---
title: Günlük Not
icon: sun
cover: sage
tags: [günlük, odak]
dueDate: ${offsetDate(0)}
created: ${offsetDate(0)}
---

Bugünün odak noktalarını ve hızlı fikirleri burada topla.

- [x] Terracota çalışma alanını kur
- [ ] [[Blok Editör Mimari]] notundaki görevleri gözden geçir
- [ ] [[Graph View Fizik Motoru]] ayarlarını test et

#günlük #odak
`,
    },
    {
      relativePath: 'Projeler/.terracota-base.json',
      content: JSON.stringify(DEFAULT_PROJECTS_BASE, null, 2),
    },
    {
      relativePath: 'Projeler/Terracota Core.md',
      content: `---
title: Terracota Core
icon: layers
cover: terracotta
stage: [Geliştirmede, Playtest]
lead: Uluç
link: https://github.com/
adet: 4
fiyat: 12000
tags: [ürün, çekirdek]
created: ${offsetDate(-10)}
---

Terracota masaüstü uygulamasının çekirdek geliştirme projesi. İlgili görevler **Görev Takibi** Base'inde bu projeye bağlıdır.

Bağlantılar: [[Hoş Geldin]], [[Tasarım Sistemi]]
`,
    },
    {
      relativePath: 'Projeler/Kardiya Prototip.md',
      content: `---
title: Kardiya Prototip
icon: heart
cover: kiln
stage: [Geliştirmede, Demo]
lead: Uluç
link: https://store.steampowered.com/
adet: 6
fiyat: 15000
tags: [oyun, prototip]
created: ${offsetDate(-6)}
---

Oyun tasarım dokümanı, playtest geri bildirimleri ve sprint hedefleri.

Bağlantılar: [[Bilgi Ağı Felsefesi]]
`,
    },
    {
      relativePath: 'Görevler/.terracota-base.json',
      content: JSON.stringify(DEFAULT_TASKS_BASE, null, 2),
    },
    {
      relativePath: 'Görevler/Blok Editör Mimari.md',
      content: `---
title: Blok Editör Mimari
icon: pen-line
status: Tamamlandı
priority: Yüksek
project: Terracota Core
assignee: Uluç
dueDate: ${offsetDate(-1)}
hours: 8
done: true
tags: [editör, tiptap, markdown]
created: ${offsetDate(-5)}
---

Notion tarzı hibrit blok editör, sol kenar \`⋮⋮\` tutamacı ve seçim balonuyla birlikte temiz Markdown dosyalarına yazar.

İlgili: [[Hoş Geldin]], [[Tasarım Sistemi]]
`,
    },
    {
      relativePath: 'Görevler/Graph View Fizik Motoru.md',
      content: `---
title: Graph View Fizik Motoru
icon: sparkles
status: Devam Ediyor
priority: Yüksek
project: Terracota Core
assignee: Uluç
dueDate: ${offsetDate(2)}
hours: 6
done: false
tags: [graph, canvas]
created: ${offsetDate(-3)}
---

HTML5 Canvas üzerinde 60fps çalışan force-directed bilgi ağı görselleştirmesi.

Bağlantılar: [[Bilgi Ağı Felsefesi]], [[Tasarım Sistemi]]
`,
    },
    {
      relativePath: 'Görevler/Obsidian Bases Motoru.md',
      content: `---
title: Obsidian Bases Motoru
icon: database
status: İncelemede
priority: Yüksek
project: Terracota Core
assignee: Uluç
dueDate: ${offsetDate(3)}
hours: 10
done: false
tags: [bases, kanban, takvim]
created: ${offsetDate(-2)}
---

Dinamik özellik tipleri (Multi-select, Relation, Formula, URL, Person), kayıtlı görünümler ve sütun hesaplamaları.

Bağlantılar: [[Hoş Geldin]], [[Blok Editör Mimari]]
`,
    },
    {
      relativePath: 'Görevler/Alt Görev — Formül Hesaplayıcı.md',
      content: `---
title: Formül Hesaplayıcı Testi
icon: calculator
status: Devam Ediyor
priority: Orta
project: Terracota Core
parentTask: Obsidian Bases Motoru
assignee: Uluç
dueDate: ${offsetDate(4)}
hours: 3
done: false
tags: [bases, formül]
created: ${offsetDate(-1)}
---

\`Obsidian Bases Motoru\` görevine bağlı bir alt görev örneği. Tablo görünümünde üst görevin altında açılıp kapanabilir!
`,
    },
    {
      relativePath: 'Görevler/Playtest Geri Bildirim Analizi.md',
      content: `---
title: Playtest Geri Bildirim Analizi
icon: gamepad
status: Planlandı
priority: Orta
project: Kardiya Prototip
assignee: Uluç
dueDate: ${offsetDate(6)}
hours: 5
done: false
tags: [playtest, kardiya]
created: ${offsetDate(0)}
---

Oyuncu testlerinden gelen denge ve arayüz notlarını sınıflandır.
`,
    },
  ];
}
