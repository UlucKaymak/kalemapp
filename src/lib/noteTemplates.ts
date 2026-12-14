import type {
  BaseOption,
  BasePropertyDef,
  BasePropertyType,
  FrontmatterValue,
  NoteFrontmatter,
  ResolvedLocale,
} from '@shared/types';
import { serializePageCustomProps } from '@shared/frontmatter';

export type CreatedTimeGranularity =
  | 'daily'
  | 'hourly'
  | 'hourly_slot'
  | 'weekly'
  | 'monthly'
  | 'human'
  | 'none';

export interface TemplatePropertySpec {
  key: string;
  label: string;
  type: BasePropertyType;
  defaultValue?: FrontmatterValue;
  options?: BaseOption[];
  relationTarget?: string;
}

export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  builtIn?: boolean;
  titlePattern: string;
  defaultFolder: string;
  createdFormat: CreatedTimeGranularity;
  tags: string[];
  properties: TemplatePropertySpec[];
  body: string;
  showInQuickMenu: boolean;
}

export interface NoteTemplateSettings {
  defaultTemplateId: string;
  templates: NoteTemplate[];
}

export interface RenderedTemplateNote {
  title: string;
  folder: string;
  frontmatter: NoteFrontmatter;
  content: string;
}

export const CREATED_TIME_FORMAT_OPTIONS: {
  value: CreatedTimeGranularity;
  labelTr: string;
  labelEn: string;
  badgeTr: string;
  badgeEn: string;
  example: (now: Date, locale: ResolvedLocale) => string;
}[] = [
  {
    value: 'daily',
    labelTr: 'Günlük (YYYY-AA-GG)',
    labelEn: 'Daily (YYYY-MM-DD)',
    badgeTr: 'Günlük',
    badgeEn: 'Daily',
    example: (now, locale) => formatCreatedTime('daily', now, locale) || '',
  },
  {
    value: 'hourly',
    labelTr: 'Günlük & Saatlik (YYYY-AA-GG SS:DD)',
    labelEn: 'Daily & Hourly (YYYY-MM-DD HH:mm)',
    badgeTr: 'Saatlik',
    badgeEn: 'Hourly',
    example: (now, locale) => formatCreatedTime('hourly', now, locale) || '',
  },
  {
    value: 'hourly_slot',
    labelTr: 'Saat Dilimi (YYYY-AA-GG SS:00)',
    labelEn: 'Hour Slot (YYYY-MM-DD HH:00)',
    badgeTr: 'Saat Dilimi',
    badgeEn: 'Hour Slot',
    example: (now, locale) => formatCreatedTime('hourly_slot', now, locale) || '',
  },
  {
    value: 'weekly',
    labelTr: 'Haftalık — ISO Hafta (YYYY-Wxx)',
    labelEn: 'Weekly — ISO Week (YYYY-Wxx)',
    badgeTr: 'Haftalık',
    badgeEn: 'Weekly',
    example: (now, locale) => formatCreatedTime('weekly', now, locale) || '',
  },
  {
    value: 'monthly',
    labelTr: 'Aylık (YYYY-AA)',
    labelEn: 'Monthly (YYYY-MM)',
    badgeTr: 'Aylık',
    badgeEn: 'Monthly',
    example: (now, locale) => formatCreatedTime('monthly', now, locale) || '',
  },
  {
    value: 'human',
    labelTr: 'Okunabilir Tarih (Gün, Ay, Hafta Günü)',
    labelEn: 'Readable Date (Month, Day, Weekday)',
    badgeTr: 'Uzun Tarih',
    badgeEn: 'Readable',
    example: (now, locale) => formatCreatedTime('human', now, locale) || '',
  },
  {
    value: 'none',
    labelTr: 'Otomatik Tarih Ekleme',
    labelEn: 'Do Not Set Automatically',
    badgeTr: 'Yok',
    badgeEn: 'None',
    example: (_now, locale) => (locale === 'en' ? 'Omitted' : 'Eklenmez'),
  },
];

export const TEMPLATE_VARIABLE_CHIPS: {
  token: string;
  labelTr: string;
  labelEn: string;
}[] = [
  { token: '{{date}}', labelTr: 'Tarih', labelEn: 'Date' },
  { token: '{{time}}', labelTr: 'Saat', labelEn: 'Time' },
  { token: '{{hour}}', labelTr: 'Saat Dilimi', labelEn: 'Hour' },
  { token: '{{datetime}}', labelTr: 'Tarih + Saat', labelEn: 'Date & Time' },
  { token: '{{week}}', labelTr: 'ISO Hafta', labelEn: 'ISO Week' },
  { token: '{{weekday}}', labelTr: 'Hafta Günü', labelEn: 'Weekday' },
  { token: '{{month}}', labelTr: 'Ay', labelEn: 'Month' },
  { token: '{{tomorrow}}', labelTr: 'Yarın', labelEn: 'Tomorrow' },
  { token: '{{next_week}}', labelTr: 'Gelecek Hafta', labelEn: 'Next Week' },
];

export const TEMPLATE_NATIVE_PROPERTY_TYPES: {
  value: BasePropertyType;
  labelTr: string;
  labelEn: string;
}[] = [
  { value: 'text', labelTr: 'Metin', labelEn: 'Text' },
  { value: 'status', labelTr: 'Durum', labelEn: 'Status' },
  { value: 'priority', labelTr: 'Öncelik', labelEn: 'Priority' },
  { value: 'select', labelTr: 'Seçim', labelEn: 'Select' },
  { value: 'multi_select', labelTr: 'Çoklu Seçim', labelEn: 'Multi-select' },
  { value: 'date', labelTr: 'Tarih', labelEn: 'Date' },
  { value: 'checkbox', labelTr: 'Onay Kutusu', labelEn: 'Checkbox' },
  { value: 'number', labelTr: 'Sayı', labelEn: 'Number' },
  { value: 'person', labelTr: 'Kişi', labelEn: 'Person' },
  { value: 'url', labelTr: 'URL / Bağlantı', labelEn: 'URL' },
  { value: 'relation', labelTr: 'İlişki (Base)', labelEn: 'Relation (Base)' },
];

const STORAGE_KEY = 'kalem_note_templates_v1';

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TR_WEEKDAYS = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
];

const EN_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getIsoWeekParts(date: Date): { year: number; week: number; label: string } {
  // Compute ISO-8601 week number in local calendar date
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const year = target.getUTCFullYear();
  return {
    year,
    week,
    label: `${year}-W${pad2(week)}`,
  };
}

export function formatCreatedTime(
  granularity: CreatedTimeGranularity,
  now: Date = new Date(),
  locale: ResolvedLocale = 'en'
): string | null {
  switch (granularity) {
    case 'none':
      return null;
    case 'daily':
      return toIsoDate(now);
    case 'hourly':
      return `${toIsoDate(now)} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    case 'hourly_slot':
      return `${toIsoDate(now)} ${pad2(now.getHours())}:00`;
    case 'weekly':
      return getIsoWeekParts(now).label;
    case 'monthly':
      return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    case 'human': {
      const weekday =
        locale === 'en' ? EN_WEEKDAYS[now.getDay()] : TR_WEEKDAYS[now.getDay()];
      if (locale === 'en') {
        return `${EN_MONTHS[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}, ${weekday}`;
      }
      return `${now.getDate()} ${TR_MONTHS[now.getMonth()]} ${now.getFullYear()}, ${weekday}`;
    }
  }
}

export function buildTemplateTokenMap(
  now: Date = new Date(),
  locale: ResolvedLocale = 'en',
  createdFormat: CreatedTimeGranularity = 'daily'
): Record<string, string> {
  const isoWeek = getIsoWeekParts(now);
  const tomorrow = new Date(now.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(now.getTime());
  nextWeek.setDate(nextWeek.getDate() + 7);

  const date = toIsoDate(now);
  const time = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const hour = `${pad2(now.getHours())}:00`;
  const datetime = `${date} ${time}`;
  const weekday =
    locale === 'en' ? EN_WEEKDAYS[now.getDay()] : TR_WEEKDAYS[now.getDay()];
  const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const year = String(now.getFullYear());
  const humanDate = formatCreatedTime('human', now, locale) || date;
  const created = formatCreatedTime(createdFormat, now, locale) || date;

  return {
    date,
    tomorrow: toIsoDate(tomorrow),
    next_week: toIsoDate(nextWeek),
    time,
    hour,
    datetime,
    week: isoWeek.label,
    week_number: String(isoWeek.week),
    month,
    year,
    weekday,
    human_date: humanDate,
    created,
  };
}

export function interpolateTemplateText(
  text: string,
  tokens: Record<string, string>
): string {
  if (!text) return '';
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    const k = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(tokens, k) ? tokens[k] : full;
  });
}

export function createBuiltInNoteTemplates(locale: ResolvedLocale = 'en'): NoteTemplate[] {
  const isEn = locale === 'en';

  return [
    {
      id: 'blank',
      name: isEn ? 'Blank Note' : 'Boş Not',
      description: isEn
        ? 'Minimal clean page with configurable created date.'
        : 'Özelleştirilebilir oluşturulma zamanlı sade not sayfası.',
      icon: 'ms:description',
      builtIn: true,
      titlePattern: 'New Page',
      defaultFolder: '',
      createdFormat: 'daily',
      tags: [],
      properties: [],
      body: '',
      showInQuickMenu: false,
    },
    {
      id: 'weekly-meeting',
      name: isEn ? 'Weekly Meeting Note' : 'Haftalık Toplantı Notu',
      description: isEn
        ? 'ISO-week timestamped meeting agenda with status, participants, decisions, and action items.'
        : 'ISO hafta formatlı tarih, katılımcı, durum, kararlar ve aksiyon maddeleri içeren toplantı şablonu.',
      icon: 'ms:groups',
      builtIn: true,
      titlePattern: isEn
        ? '{{week}} Weekly Meeting'
        : '{{week}} Haftalık Toplantı',
      defaultFolder: isEn ? 'Meetings' : 'Toplantılar',
      createdFormat: 'weekly',
      tags: isEn ? ['meeting', 'weekly'] : ['toplantı', 'haftalık'],
      properties: [
        {
          key: 'meetingDate',
          label: isEn ? 'Meeting Date' : 'Toplantı Tarihi',
          type: 'date',
          defaultValue: '{{date}}',
        },
        {
          key: 'status',
          label: isEn ? 'Status' : 'Durum',
          type: 'status',
          defaultValue: isEn ? 'Planned' : 'Planlandı',
          options: isEn
            ? [
                { value: 'Planned', color: 'slate', group: 'not_started' },
                { value: 'In Progress', color: 'blue', group: 'in_progress' },
                { value: 'Completed', color: 'sage', group: 'finished' },
              ]
            : [
                { value: 'Planlandı', color: 'slate', group: 'not_started' },
                { value: 'Devam Ediyor', color: 'blue', group: 'in_progress' },
                { value: 'Tamamlandı', color: 'sage', group: 'finished' },
              ],
        },
        {
          key: 'participants',
          label: isEn ? 'Participants' : 'Katılımcılar',
          type: 'person',
          defaultValue: '',
        },
        {
          key: 'nextReview',
          label: isEn ? 'Next Meeting' : 'Sonraki Toplantı',
          type: 'date',
          defaultValue: '{{next_week}}',
        },
      ],
      body: isEn
        ? `## Agenda

- [ ] Review last week's progress
- [ ] Key blockers & decisions
- [ ] Priorities for {{week}}

> [!note] Key Decisions
> Summarize agreed decisions here.

## Action Items

- [ ] Assign owner and due date

## Notes for Next Week

- 
`
        : `## Gündem

- [ ] Geçen haftanın değerlendirmesi
- [ ] Kritik engeller ve karar konuları
- [ ] {{week}} öncelikleri

> [!note] Alınan Kararlar
> Toplantıda netleşen kararları burada özetle.

## Aksiyon Maddeleri

- [ ] Sorumlu kişi ve teslim tarihi belirle

## Sonraki Hafta İçin Notlar

- 
`,
      showInQuickMenu: true,
    },
    {
      id: 'quick-note',
      name: isEn ? 'Quick Note' : 'Anlık Not',
      description: isEn
        ? 'Minute-stamped rapid capture note with category, source link, and processed checkbox.'
        : 'Günlük ve saatlik zaman damgalı, kategori, kaynak bağlantısı ve işlendi onay kutulu hızlı yakalama notu.',
      icon: 'ms:bolt',
      builtIn: true,
      titlePattern: isEn
        ? 'Quick Note — {{datetime}}'
        : 'Anlık Not — {{datetime}}',
      defaultFolder: '',
      createdFormat: 'hourly',
      tags: isEn ? ['quick-note', 'inbox'] : ['anlık-not', 'inbox'],
      properties: [
        {
          key: 'category',
          label: isEn ? 'Category' : 'Kategori',
          type: 'select',
          defaultValue: isEn ? 'Idea' : 'Fikir',
          options: isEn
            ? [
                { value: 'Idea', color: 'amber' },
                { value: 'Quote', color: 'plum' },
                { value: 'Reference', color: 'blue' },
                { value: 'Snippet', color: 'sage' },
              ]
            : [
                { value: 'Fikir', color: 'amber' },
                { value: 'Alıntı', color: 'plum' },
                { value: 'Referans', color: 'blue' },
                { value: 'Not Parçası', color: 'sage' },
              ],
        },
        {
          key: 'sourceUrl',
          label: isEn ? 'Source' : 'Kaynak',
          type: 'url',
          defaultValue: '',
        },
        {
          key: 'processed',
          label: isEn ? 'Processed' : 'İşlendi',
          type: 'checkbox',
          defaultValue: false,
        },
      ],
      body: isEn
        ? `> [!tip] Captured at {{datetime}}

`
        : `> [!tip] {{datetime}} tarihinde yakalandı

`,
      showInQuickMenu: true,
    },
    {
      id: 'reminder',
      name: isEn ? 'Reminder' : 'Hatırlatma',
      description: isEn
        ? 'Action-oriented reminder with due date, priority pill, and completion checkbox.'
        : 'Hedef tarih, öncelik seviyesi ve tamamlandı kutusu ile takip edilebilir hatırlatma notu.',
      icon: 'ms:alarm',
      builtIn: true,
      titlePattern: isEn
        ? 'Reminder — {{date}} {{time}}'
        : 'Hatırlatma — {{date}} {{time}}',
      defaultFolder: isEn ? 'Reminders' : 'Hatırlatmalar',
      createdFormat: 'hourly',
      tags: isEn ? ['reminder'] : ['hatırlatma'],
      properties: [
        {
          key: 'remindAt',
          label: isEn ? 'Remind Date' : 'Hatırlatma Tarihi',
          type: 'date',
          defaultValue: '{{tomorrow}}',
        },
        {
          key: 'priority',
          label: isEn ? 'Priority' : 'Öncelik',
          type: 'priority',
          defaultValue: isEn ? 'High' : 'Yüksek',
          options: isEn
            ? [
                { value: 'High', color: 'crimson' },
                { value: 'Medium', color: 'ochre' },
                { value: 'Low', color: 'sage' },
              ]
            : [
                { value: 'Yüksek', color: 'crimson' },
                { value: 'Orta', color: 'ochre' },
                { value: 'Düşük', color: 'sage' },
              ],
        },
        {
          key: 'done',
          label: isEn ? 'Completed' : 'Tamamlandı',
          type: 'checkbox',
          defaultValue: false,
        },
      ],
      body: isEn
        ? `> [!warning] Reminder
> What needs to happen by {{tomorrow}}?

## Checklist

- [ ] 
`
        : `> [!warning] Hatırlatma
> {{tomorrow}} tarihine kadar yapılması gereken ne?

## Yapılacaklar

- [ ] 
`,
      showInQuickMenu: true,
    },
    {
      id: 'daily-note',
      name: isEn ? 'Daily Note' : 'Günlük Not',
      description: isEn
        ? 'Daily journal with weekday title, ISO week reference, energy selector, and end-of-day toggle.'
        : 'Günlük tarih & hafta günü başlığı, ISO hafta bilgisi, enerji seçimi ve gün sonu değerlendirmesi.',
      icon: 'ms:today',
      builtIn: true,
      titlePattern: '{{date}} ({{weekday}})',
      defaultFolder: isEn ? 'Daily' : 'Günlük',
      createdFormat: 'daily',
      tags: isEn ? ['daily'] : ['günlük'],
      properties: [
        {
          key: 'week',
          label: isEn ? 'Week' : 'Hafta',
          type: 'text',
          defaultValue: '{{week}}',
        },
        {
          key: 'energy',
          label: isEn ? 'Energy' : 'Enerji',
          type: 'select',
          defaultValue: isEn ? 'Balanced' : 'Dengeli',
          options: isEn
            ? [
                { value: 'High', color: 'sage' },
                { value: 'Balanced', color: 'blue' },
                { value: 'Low', color: 'slate' },
              ]
            : [
                { value: 'Yüksek', color: 'sage' },
                { value: 'Dengeli', color: 'blue' },
                { value: 'Düşük', color: 'slate' },
              ],
        },
        {
          key: 'focus',
          label: isEn ? 'Main Focus' : 'Ana Odak',
          type: 'text',
          defaultValue: '',
        },
      ],
      body: isEn
        ? `## Top 3 Priorities

- [ ] 
- [ ] 
- [ ] 

## Log

- **{{time}}** — 

<details>
<summary>End-of-Day Reflection</summary>

- What went well today?
- What carries over to {{tomorrow}}?

</details>
`
        : `## Bugünün 3 Odağı

- [ ] 
- [ ] 
- [ ] 

## Gün İçi Kayıtlar

- **{{time}}** — 

<details>
<summary>Gün Sonu Değerlendirmesi</summary>

- Bugün neler iyi gitti?
- {{tomorrow}} gününe ne aktarılıyor?

</details>
`,
      showInQuickMenu: true,
    },
    {
      id: 'hourly-focus',
      name: isEn ? 'Hourly Focus Log' : 'Saatlik Odak Kaydı',
      description: isEn
        ? 'Hour-slot stamped focus session with duration (minutes), status, and session outcome.'
        : 'Saat dilimi damgalı (SS:00) çalışma oturumu, süre (dk), durum ve çıktı kaydı.',
      icon: 'ms:schedule',
      builtIn: true,
      titlePattern: isEn
        ? 'Focus Session — {{date}} {{hour}}'
        : 'Odak Oturumu — {{date}} {{hour}}',
      defaultFolder: '',
      createdFormat: 'hourly_slot',
      tags: isEn ? ['focus', 'log'] : ['odak', 'log'],
      properties: [
        {
          key: 'durationMin',
          label: isEn ? 'Duration (min)' : 'Süre (dk)',
          type: 'number',
          defaultValue: 60,
        },
        {
          key: 'status',
          label: isEn ? 'Status' : 'Durum',
          type: 'status',
          defaultValue: isEn ? 'In Focus' : 'Odakta',
          options: isEn
            ? [
                { value: 'Planned', color: 'slate', group: 'not_started' },
                { value: 'In Focus', color: 'blue', group: 'in_progress' },
                { value: 'Done', color: 'sage', group: 'finished' },
              ]
            : [
                { value: 'Planlandı', color: 'slate', group: 'not_started' },
                { value: 'Odakta', color: 'blue', group: 'in_progress' },
                { value: 'Tamamlandı', color: 'sage', group: 'finished' },
              ],
        },
        {
          key: 'done',
          label: isEn ? 'Completed' : 'Tamamlandı',
          type: 'checkbox',
          defaultValue: false,
        },
      ],
      body: isEn
        ? `## Session Goal ({{hour}})

- [ ] 

## Progress & Outcome

- 
`
        : `## Oturum Hedefi ({{hour}})

- [ ] 

## İlerleme ve Çıktı

- 
`,
      showInQuickMenu: true,
    },
  ];
}

export function getDefaultTemplateSettings(
  locale: ResolvedLocale = 'en'
): NoteTemplateSettings {
  return {
    defaultTemplateId: 'blank',
    templates: createBuiltInNoteTemplates(locale),
  };
}

const VALID_CREATED_FORMATS = new Set<CreatedTimeGranularity>([
  'daily',
  'hourly',
  'hourly_slot',
  'weekly',
  'monthly',
  'human',
  'none',
]);

function sanitizeTemplate(raw: unknown): NoteTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
  if (!id || !name) return null;

  const createdFormat: CreatedTimeGranularity =
    typeof obj.createdFormat === 'string' &&
    VALID_CREATED_FORMATS.has(obj.createdFormat as CreatedTimeGranularity)
      ? (obj.createdFormat as CreatedTimeGranularity)
      : 'daily';

  const tags = Array.isArray(obj.tags)
    ? Array.from(
        new Set(
          obj.tags
            .map((t) => String(t).trim().replace(/^#/, ''))
            .filter(Boolean)
        )
      )
    : [];

  const properties: TemplatePropertySpec[] = Array.isArray(obj.properties)
    ? obj.properties
        .filter(
          (p): p is TemplatePropertySpec =>
            Boolean(p) &&
            typeof p === 'object' &&
            typeof (p as TemplatePropertySpec).key === 'string' &&
            Boolean((p as TemplatePropertySpec).key.trim()) &&
            typeof (p as TemplatePropertySpec).label === 'string' &&
            typeof (p as TemplatePropertySpec).type === 'string'
        )
        .map((p) => ({
          key: p.key.trim(),
          label: p.label.trim() || p.key.trim(),
          type: p.type,
          ...(p.defaultValue !== undefined ? { defaultValue: p.defaultValue } : {}),
          ...(Array.isArray(p.options) ? { options: p.options } : {}),
          ...(p.relationTarget ? { relationTarget: p.relationTarget } : {}),
        }))
    : [];

  return {
    id,
    name,
    description: typeof obj.description === 'string' ? obj.description : '',
    icon:
      typeof obj.icon === 'string' && obj.icon.trim()
        ? obj.icon.trim()
        : 'ms:description',
    builtIn: Boolean(obj.builtIn),
    titlePattern:
      typeof obj.titlePattern === 'string' && obj.titlePattern.trim()
        ? obj.titlePattern
        : name,
    defaultFolder:
      typeof obj.defaultFolder === 'string'
        ? obj.defaultFolder.trim().replace(/^\/+|\/+$/g, '')
        : '',
    createdFormat,
    tags,
    properties,
    body: typeof obj.body === 'string' ? obj.body : '',
    showInQuickMenu: obj.showInQuickMenu !== false,
  };
}

export function sanitizeNoteTemplateSettings(
  raw: unknown,
  locale: ResolvedLocale = 'en'
): NoteTemplateSettings {
  const defaults = getDefaultTemplateSettings(locale);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const rawList = Array.isArray(obj.templates) ? obj.templates : [];
  const parsed = rawList
    .map(sanitizeTemplate)
    .filter((t): t is NoteTemplate => Boolean(t));

  if (parsed.length === 0) return defaults;

  // Ensure blank template always exists and migrates legacy default title patterns to "New Page"
  const blankIdx = parsed.findIndex((t) => t.id === 'blank');
  if (blankIdx === -1) {
    parsed.unshift(defaults.templates[0]);
  } else if (
    parsed[blankIdx].builtIn &&
    (parsed[blankIdx].titlePattern === 'Untitled' ||
      parsed[blankIdx].titlePattern === 'Adsız')
  ) {
    parsed[blankIdx] = { ...parsed[blankIdx], titlePattern: 'New Page' };
  }

  const defaultTemplateId =
    typeof obj.defaultTemplateId === 'string' &&
    parsed.some((t) => t.id === obj.defaultTemplateId)
      ? obj.defaultTemplateId
      : parsed[0].id;

  return {
    defaultTemplateId,
    templates: parsed,
  };
}

export function loadNoteTemplateSettings(
  locale: ResolvedLocale = 'en'
): NoteTemplateSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultTemplateSettings(locale);
    return sanitizeNoteTemplateSettings(JSON.parse(raw), locale);
  } catch {
    return getDefaultTemplateSettings(locale);
  }
}

export function saveNoteTemplateSettings(settings: NoteTemplateSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function renderNoteTemplate(
  template: NoteTemplate,
  options?: {
    now?: Date;
    locale?: ResolvedLocale;
    folderOverride?: string;
    titleOverride?: string;
    extraFrontmatter?: NoteFrontmatter;
  }
): RenderedTemplateNote {
  const now = options?.now ?? new Date();
  const locale = options?.locale ?? 'en';
  const tokens = buildTemplateTokenMap(now, locale, template.createdFormat);

  const interpolatedTitle = interpolateTemplateText(
    template.titlePattern || template.name,
    tokens
  ).trim();
  const title =
    options?.titleOverride?.trim() ||
    interpolatedTitle ||
    'New Page';

  const folder =
    options?.folderOverride !== undefined
      ? options.folderOverride.trim().replace(/^\/+|\/+$/g, '')
      : interpolateTemplateText(template.defaultFolder || '', tokens)
          .trim()
          .replace(/^\/+|\/+$/g, '');

  const frontmatter: NoteFrontmatter = {};

  if (template.icon && template.icon !== 'ms:description') {
    frontmatter.icon = template.icon;
  }

  const createdVal = formatCreatedTime(template.createdFormat, now, locale);
  if (createdVal) {
    frontmatter.created = createdVal;
  } else if (template.createdFormat === 'none') {
    frontmatter.created = '';
  }

  const resolvedTags = Array.from(
    new Set(
      template.tags
        .map((tag) => interpolateTemplateText(tag, tokens).trim().replace(/^#/, ''))
        .filter(Boolean)
    )
  );
  if (resolvedTags.length > 0) {
    frontmatter.tags = resolvedTags;
  }

  // Convert template native properties into Kalem page custom properties (_props) + initial values
  const customDefs: BasePropertyDef[] = [];
  const shouldExposeCreatedProp =
    Boolean(createdVal) &&
    !template.properties.some((p) => p.key === 'created') &&
    (template.id !== 'blank' ||
      template.createdFormat !== 'daily' ||
      template.properties.length > 0);

  if (shouldExposeCreatedProp) {
    customDefs.push({
      key: 'created',
      label: locale === 'en' ? 'Created' : 'Oluşturulma',
      type: 'created_time',
    });
  }

  for (const spec of template.properties) {
    customDefs.push({
      key: spec.key,
      label: spec.label,
      type: spec.type,
      ...(spec.options && spec.options.length > 0 ? { options: spec.options } : {}),
      ...(spec.relationTarget ? { relationTarget: spec.relationTarget } : {}),
    });
  }

  if (customDefs.length > 0) {
    const serialized = serializePageCustomProps(customDefs);
    if (serialized) {
      frontmatter._props = serialized;
    }

    for (const spec of template.properties) {
      if (spec.defaultValue === undefined || spec.defaultValue === null) continue;
      if (typeof spec.defaultValue === 'string') {
        const resolved = interpolateTemplateText(spec.defaultValue, tokens);
        if (resolved !== '') {
          frontmatter[spec.key] = resolved;
        }
      } else if (Array.isArray(spec.defaultValue)) {
        const resolvedArr = spec.defaultValue
          .map((item) => interpolateTemplateText(String(item), tokens).trim())
          .filter(Boolean);
        if (resolvedArr.length > 0) {
          frontmatter[spec.key] = resolvedArr;
        }
      } else {
        frontmatter[spec.key] = spec.defaultValue;
      }
    }
  }

  if (options?.extraFrontmatter) {
    Object.assign(frontmatter, options.extraFrontmatter);
  }

  const content = interpolateTemplateText(template.body || '', tokens);

  return {
    title,
    folder,
    frontmatter,
    content,
  };
}
