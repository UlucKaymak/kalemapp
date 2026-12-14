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

**Kalemlique**, veri egemenliğini merkeze alan **yerel öncelikli iş birliği çalışma alanıdır (Local-First Collaborative Workspace)**. Tüm belgeler doğrudan diskinizde standart \`.md\`, \`.base\` ve \`.canvas\` dosyaları olarak saklanır.

- **Local-First Teamspaces** — Ayarlar → Kayıtlı Vaultlar üzerinden bir kasayı Ekip Vault'una dönüştürün veya Teamspace ID ile bağlanın; Yjs CRDT canlı düzenleme, Ed25519 kriptografik kimlik ve rol bazlı yetkilendirme (RBAC) ile ekibinizle eşzamanlı çalışın.
- \`/\` — Blok ekleme: başlık, bağımsız liste, kod bloğu, çağrı kutusu ve gömülü Base.
- \`[[Not]]\` — Çift yönlü bağlantılar ve etkileşimli **Graph View** (\`⌘G\`).
- \`#etiket\` ve \`@\` — Etiketler, tarihler ve ekip üyesi bahsetmeleri.
- **Bases & Canvas** — Yapılandırılmış \`.base\` veritabanları (Tablo, Pano, Galeri, Liste, Takvim) ve canlı imleç destekli sonsuz \`.canvas\` tahtaları.
- **Kalem Modu** (\`⇧⌘D\`) — Belge dosyalarını kirletmeden her görünüm üzerinde serbest çizim ve işaretleme.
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

**Kalemlique** is a **Local-First Collaborative Workspace** built for data sovereignty. Every document lives directly on your disk as a standard \`.md\`, \`.base\`, or \`.canvas\` file.

- **Local-First Teamspaces** — Convert any vault to a Team Vault or join via Teamspace ID in Settings → Saved Vaults for real-time Yjs CRDT collaboration, Ed25519 cryptographic identity, and role-based access control (RBAC).
- \`/\` — Insert blocks: headings, independent lists, code blocks, callouts, and embedded bases.
- \`[[Note]]\` — Bidirectional links and interactive **Graph View** (\`⌘G\`).
- \`#tag\` and \`@\` — Tags, dates, and team member mentions.
- **Bases & Canvas** — Structured \`.base\` databases (Table, Board, Gallery, List, Calendar) and infinite \`.canvas\` boards with live multi-user cursors.
- **Ink Mode** (\`⇧⌘D\`) — Freehand annotation over any view without modifying your Markdown files.
`,
    },
  ];
}
