import type { BasePropertyDef } from '../shared/types';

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

export function getStarterVaultFiles(): StarterFile[] {
  return [
    {
      relativePath: 'Hoş Geldin.md',
      content: `---
title: Kalem'e Hoş Geldin
icon: pen-line
tags: [başlangıç]
created: ${todayIsoDate()}
---

Tüm notların doğrudan bilgisayarında standart \`.md\` dosyaları olarak saklanır.

- **\`/\`** — Blok ekle (başlık, liste, görev, kod, çağrı kutusu, Base).
- **\`[[Not]]\`** — Notları birbirine bağla, **Graph View** (\`⌘G\`) ile ilişkileri gör.
- **\`#etiket\`** & **\`@\`** — Etiket, tarih veya kişi ekle.
- **Bases & Canvas** — Sol menüden klasör tabanlı veritabanı (Tablo, Pano, Takvim) veya \`.canvas\` tahtası aç.
- **Kalem Modu (\`⇧⌘D\`)** — Herhangi bir sayfanın üzerine serbestçe çiz.

**Kısayollar:** \`⌘P\` / \`⌘K\` Arama · \`⌘N\` Yeni not · \`⌘\\\` Bölünmüş görünüm · \`⌘,\` Ayarlar
`,
    },
  ];
}
