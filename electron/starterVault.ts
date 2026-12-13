import type { BasePropertyDef, ResolvedLocale } from '../shared/types';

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

function todayIsoDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getStarterVaultFiles(locale: ResolvedLocale = 'en'): StarterFile[] {
  const created = todayIsoDate();

  if (locale === 'tr') {
    return [
      {
        relativePath: 'Giriş.md',
        content: `---
title: Giriş
icon: pen-line
created: ${created}
---

Lokal öncelikli Markdown editörü. Tüm notlar doğrudan diskte standart \`.md\` dosyaları olarak saklanır.

- **\`/\`** — Blok ekleme: başlık, liste, kod, çağrı kutusu ve gömülü Base.
- **\`[[Not]]\`** — Çift yönlü bağlantılar ve **Graph View** (\`⌘G\`).
- **\`#etiket\` · \`@\`** — Etiket, tarih ve kişi referansları.
- **Bases & Canvas** — \`.base\` veritabanı dosyaları (Tablo, Pano, Takvim) ve \`.canvas\` çalışma tahtaları.
- **Kalem Modu (\`⇧⌘D\`)** — Herhangi bir belge veya görünüm üzerinde serbest çizim.

**Kısayollar:** \`⌘P\` / \`⌘K\` Arama · \`⌘N\` Yeni not · \`⌘\\\` Bölünmüş görünüm · \`⌘,\` Ayarlar
`,
      },
    ];
  }

  return [
    {
      relativePath: 'Introduction.md',
      content: `---
title: Introduction
icon: pen-line
created: ${created}
---

Local-first Markdown editor. Every note is stored directly on disk as a plain \`.md\` file.

- **\`/\`** — Insert blocks: headings, lists, code, callouts, and embedded bases.
- **\`[[Note]]\`** — Bidirectional links and **Graph View** (\`⌘G\`).
- **\`#tag\` · \`@\`** — Tags, dates, and references.
- **Bases & Canvas** — \`.base\` database files (Table, Board, Calendar) and \`.canvas\` boards.
- **Ink Mode (\`⇧⌘D\`)** — Freehand annotation over any document or view.

**Shortcuts:** \`⌘P\` / \`⌘K\` Search · \`⌘N\` New note · \`⌘\\\` Split view · \`⌘,\` Settings
`,
    },
  ];
}
