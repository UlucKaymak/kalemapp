import YAML from 'yaml';
import { normalizeNoteMatchKey, normalizeTagToken } from './frontmatter';
import type {
  BaseCalculationType,
  BaseConfig,
  BaseFilterGroup,
  BaseFilterRule,
  BaseNumberFormat,
  BaseOption,
  BasePropertyDef,
  BasePropertyType,
  BaseRollupCalculation,
  BaseSortRule,
  BaseViewConfig,
  BaseViewType,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  UnresolvedBaseRecord,
} from './types';

export const UNRESOLVED_BASE_RECORD_PREFIX = 'unresolved:base:';

export function isUnresolvedBaseRecordId(id?: string | null): boolean {
  return Boolean(id && id.startsWith(UNRESOLVED_BASE_RECORD_PREFIX));
}

export function unresolvedRecordToNoteSummary(rec: UnresolvedBaseRecord): NoteSummary {
  const fm: NoteFrontmatter = { ...(rec.frontmatter || {}) };
  const rawTags = fm.tags;
  const tags: string[] = Array.isArray(rawTags)
    ? rawTags.map((t) => normalizeTagToken(String(t))).filter(Boolean)
    : typeof rawTags === 'string' && rawTags.trim()
      ? [normalizeTagToken(rawTags)]
      : [];
  const title =
    (typeof fm.title === 'string' && fm.title.trim()) ||
    rec.title ||
    rec.name ||
    'New Page';
  const icon =
    rec.icon || (typeof fm.icon === 'string' ? fm.icon : undefined);
  const cover =
    rec.cover || (typeof fm.cover === 'string' ? fm.cover : undefined);

  return {
    id: rec.id,
    path: rec.id,
    folder: rec.folder || '',
    name: rec.name || title,
    title,
    icon,
    cover,
    frontmatter: { ...fm, title },
    tags,
    outgoingLinks: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    isUnresolved: true,
  };
}

export function isBaseFilePath(idOrPath?: string | null): boolean {
  return Boolean(idOrPath && idOrPath.toLowerCase().endsWith('.base'));
}

/**
 * Determines whether a status value belongs to the "finished" completion group,
 * checking explicit option.group first and falling back to multilingual keywords.
 */
export function isStatusOptionFinished(
  options: BaseOption[] | undefined,
  value: string
): boolean {
  const trimmed = String(value || '').trim();
  if (!trimmed) return false;
  const opt = options?.find(
    (o) => o.value.toLowerCase() === trimmed.toLowerCase()
  );
  if (opt?.group) return opt.group === 'finished';
  const v = trimmed.toLowerCase();
  return (
    v.includes('done') ||
    v.includes('finish') ||
    v.includes('complete') ||
    v.includes('tamam') ||
    v.includes('bitti')
  );
}

export function getBaseSourceFolder(
  base: Pick<BaseConfig, 'id' | 'sourceFolder'>
): string {
  if (typeof base.sourceFolder === 'string') return base.sourceFolder;
  return isBaseFilePath(base.id) ? '' : base.id;
}

export function noteMatchesBase(
  note: Pick<NoteSummary, 'folder'> & { name?: string; title?: string },
  base: Pick<BaseConfig, 'id' | 'sourceFolder' | 'folderPerRecord'>
): boolean {
  const target = getBaseSourceFolder(base);
  if (!target) return true;
  if (note.folder === target) return true;
  if (!note.folder.startsWith(`${target}/`)) return false;
  if (!base.folderPerRecord) return true;
  // When folderPerRecord is enabled, only the primary record note (<Record>/<Record>.md)
  // belongs to the Base; extra notes inside that folder (e.g. Design.md) stay out of Base rows.
  const lastSeg = note.folder.split('/').pop() || '';
  if (!lastSeg) return false;
  const byName = note.name ? sanitizeBaseSubfolderName(note.name) : '';
  const byTitle = note.title ? sanitizeBaseSubfolderName(note.title) : '';
  return (byName !== '' && byName === lastSeg) || (byTitle !== '' && byTitle === lastSeg);
}

export function sanitizeBaseSubfolderName(raw: string): string {
  return raw
    .replace(/^\[\[/, '')
    .replace(/\]\]$/, '')
    .split('|')[0]
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/\.md$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80);
}

export function computeMainViewFolderMoves(
  base: BaseConfig,
  allNotes: NoteSummary[],
  onlyNoteId?: string
): Array<{ noteId: string; targetFolder: string }> {
  const folderPerRecord = Boolean(base.folderPerRecord);
  if (!base.mainViewId && !folderPerRecord) return [];
  const mainView = base.mainViewId
    ? base.views.find((v) => v.id === base.mainViewId)
    : undefined;
  if (!mainView && !folderPerRecord) return [];
  const groupKey = mainView
    ? mainView.type === 'board'
      ? mainView.groupBy || base.groupBy
      : mainView.tableGroupBy
    : undefined;
  const secondaryGroupKey =
    mainView &&
    mainView.type === 'board' &&
    mainView.tableGroupBy &&
    mainView.tableGroupBy !== groupKey &&
    mainView.tableGroupBy !== FOLDER_GROUP_KEY
      ? mainView.tableGroupBy
      : undefined;
  const subItemKey = mainView?.subItemProperty;

  if (!folderPerRecord && (!groupKey || groupKey === FOLDER_GROUP_KEY) && !subItemKey) {
    return [];
  }

  const sourceFolder = getBaseSourceFolder(base);
  if (!sourceFolder) return [];

  const baseNotes = allNotes.filter((n) => noteMatchesBase(n, base));
  const noteLookup = new Map<string, NoteSummary>();
  for (const n of baseNotes) {
    noteLookup.set(n.id.toLowerCase(), n);
    noteLookup.set(n.title.trim().toLowerCase(), n);
    noteLookup.set(n.path.toLowerCase(), n);
  }

  const extractPropFolder = (note: NoteSummary, key: string): string => {
    const rawVal = note.frontmatter[key];
    const firstVal = Array.isArray(rawVal)
      ? rawVal.find((x) => x !== null && x !== undefined && String(x).trim() !== '')
      : rawVal;
    const strVal =
      firstVal !== undefined && firstVal !== null ? String(firstVal).trim() : '';
    return strVal ? sanitizeBaseSubfolderName(strVal) : '';
  };

  const resolveParentNote = (note: NoteSummary): NoteSummary | undefined => {
    if (!subItemKey) return undefined;
    const rawParent = note.frontmatter[subItemKey];
    const firstRef = Array.isArray(rawParent)
      ? rawParent.find((x) => x !== null && x !== undefined && String(x).trim() !== '')
      : rawParent;
    if (firstRef === undefined || firstRef === null) return undefined;
    const cleaned = String(firstRef)
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .trim()
      .toLowerCase();
    if (!cleaned) return undefined;
    const found = noteLookup.get(cleaned);
    return found && found.id !== note.id ? found : undefined;
  };

  const moves: Array<{ noteId: string; targetFolder: string }> = [];
  for (const note of baseNotes) {
    if (onlyNoteId && note.id !== onlyNoteId) continue;

    const segments: string[] = [sourceFolder];
    if (groupKey && groupKey !== FOLDER_GROUP_KEY) {
      const primarySeg = extractPropFolder(note, groupKey);
      if (primarySeg) segments.push(primarySeg);
    }
    if (secondaryGroupKey) {
      const secondarySeg = extractPropFolder(note, secondaryGroupKey);
      if (secondarySeg) segments.push(secondarySeg);
    }
    if (subItemKey) {
      const ancestorTitles: string[] = [];
      const visited = new Set<string>([note.id]);
      let curr: NoteSummary | undefined = resolveParentNote(note);
      while (curr && !visited.has(curr.id) && ancestorTitles.length < 4) {
        visited.add(curr.id);
        const seg = sanitizeBaseSubfolderName(curr.title || curr.id);
        if (seg) ancestorTitles.unshift(seg);
        curr = resolveParentNote(curr);
      }
      segments.push(...ancestorTitles);
    }

    if (folderPerRecord) {
      const parentPrefix = segments.join('/');
      const recSeg = sanitizeBaseSubfolderName(note.title || note.id);
      if (recSeg) {
        const alreadyInRecordFolder =
          note.folder.startsWith(`${parentPrefix}/`) &&
          note.folder !== parentPrefix &&
          !onlyNoteId;
        if (!alreadyInRecordFolder) {
          segments.push(recSeg);
        } else {
          // Keep existing subfolder path (avoid nesting extra notes inside a record folder)
          continue;
        }
      }
    }

    const targetFolder = segments.join('/');
    if (note.folder !== targetFolder) {
      moves.push({ noteId: note.id, targetFolder });
    }
  }
  return moves;
}

export const FOLDER_GROUP_KEY = '__folder';

export function getRecordSubfolderLabel(
  note: Pick<NoteSummary, 'folder'>,
  base: Pick<BaseConfig, 'id' | 'sourceFolder'>
): string {
  const src = getBaseSourceFolder(base);
  if (!src) return note.folder || '';
  if (note.folder === src) return '';
  if (note.folder.startsWith(`${src}/`)) {
    return note.folder.slice(src.length + 1);
  }
  return note.folder;
}

export interface RelationFilterOption {
  value: string;
  label: string;
  icon?: string;
}

/**
 * Resolves the valid filter options for a `relation` property on `base`:
 * - Collects all values actually assigned to `prop.key` across `base`'s own records (plus any currently selected filter values).
 * - If `prop.relationTarget` points to a specific non-empty target folder/Base, includes records from that target
 *   (excluding records inside other more-specific nested Bases and excluding `base`'s own records unless it's a self-relation),
 *   ordering already-used values first.
 * - If `prop.relationTarget` is empty or resolves to the vault root (`""`), restricts options strictly to the
 *   distinct values actually present in `prop.key` (and `selectedValues`), avoiding dumping unrelated vault notes.
 */
export function resolveRelationFilterOptions(
  base: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>,
  prop: BasePropertyDef,
  allBases: BaseConfig[],
  allNotes: NoteSummary[],
  selectedValues: string[] = []
): RelationFilterOption[] {
  const baseNotes = allNotes.filter((n) => noteMatchesBase(n, base));
  const hasExplicitTarget = Boolean(prop.relationTarget?.trim());
  const isExplicitSelf =
    hasExplicitTarget && isSelfRelationProperty(prop, base, allBases);
  const targetFolder = hasExplicitTarget
    ? resolveRelationFolder(prop.relationTarget, allBases)
    : '';

  const usedRefs: string[] = [];
  const usedSet = new Set<string>();
  const pushRef = (raw: string) => {
    const clean = raw
      .trim()
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!usedSet.has(key)) {
      usedSet.add(key);
      usedRefs.push(clean);
    }
  };

  for (const rec of baseNotes) {
    for (const v of toStringList(rec.frontmatter[prop.key])) {
      pushRef(v);
    }
  }
  for (const sel of selectedValues) {
    pushRef(sel);
  }

  const out: RelationFilterOption[] = [];
  const addedKeys = new Set<string>();
  const addNoteOption = (n: NoteSummary) => {
    const key = n.name.toLowerCase();
    if (addedKeys.has(key)) return;
    addedKeys.add(key);
    out.push({
      value: n.name,
      label: n.title || n.name,
      icon: n.icon,
    });
  };

  // 1. Always include values actually used in this Base's property (or currently selected) first
  for (const ref of usedRefs) {
    const matched = resolveRelationTargetNote(ref, allNotes, targetFolder);
    if (matched) {
      addNoteOption(matched);
    } else {
      const key = ref.toLowerCase();
      if (!addedKeys.has(key)) {
        addedKeys.add(key);
        out.push({ value: ref, label: ref });
      }
    }
  }

  // 2. If relation targets a specific non-empty folder/Base (or explicit self-relation),
  //    include its remaining target records while excluding unrelated or nested-Base records.
  if (isExplicitSelf) {
    for (const rec of baseNotes) {
      addNoteOption(rec);
    }
  } else if (targetFolder) {
    const targetBase = prop.relationTarget
      ? resolveRelationTargetBase(prop.relationTarget, allBases)
      : undefined;
    const baseSourceFolder = getBaseSourceFolder(base);
    const moreSpecificBaseFolders = allBases
      .map((b) => getBaseSourceFolder(b))
      .filter(
        (f) =>
          Boolean(f) &&
          f.toLowerCase() !== targetFolder.toLowerCase() &&
          f.toLowerCase().startsWith(`${targetFolder.toLowerCase()}/`)
      );

    for (const n of allNotes) {
      if (targetBase) {
        if (!noteMatchesBase(n, targetBase)) continue;
      } else {
        const inTarget =
          n.folder === targetFolder || n.folder.startsWith(`${targetFolder}/`);
        if (!inTarget) continue;
      }

      // Exclude records that belong to a different more-specific nested Base
      const inNestedOtherBase = moreSpecificBaseFolders.some(
        (other) => n.folder === other || n.folder.startsWith(`${other}/`)
      );
      if (inNestedOtherBase) continue;

      // Exclude current Base's own records unless targetFolder IS the current Base's folder
      if (
        baseSourceFolder &&
        baseSourceFolder.toLowerCase() !== targetFolder.toLowerCase() &&
        (n.folder === baseSourceFolder ||
          n.folder.startsWith(`${baseSourceFolder}/`))
      ) {
        continue;
      }

      addNoteOption(n);
    }
  }

  return out;
}

/**
 * Returns the candidate target notes for a `relation` property cell picker.
 * When `relationTarget` resolves to a Base, uses `noteMatchesBase` so
 * `folderPerRecord` bases only expose primary record notes (matching the Base rows).
 */
export function getRelationTargetCandidates(
  relationTarget: string | undefined,
  allBases: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder' | 'folderPerRecord'>[],
  allNotes: NoteSummary[],
  excludeNoteId?: string
): NoteSummary[] {
  if (!relationTarget || !relationTarget.trim()) {
    return excludeNoteId ? allNotes.filter((n) => n.id !== excludeNoteId) : allNotes;
  }
  const targetBase = resolveRelationTargetBase(relationTarget, allBases);
  if (targetBase) {
    return allNotes.filter(
      (n) => n.id !== excludeNoteId && noteMatchesBase(n, targetBase)
    );
  }
  const targetFolder = resolveRelationFolder(relationTarget, allBases);
  if (!targetFolder) {
    return excludeNoteId ? allNotes.filter((n) => n.id !== excludeNoteId) : allNotes;
  }
  return allNotes.filter(
    (n) =>
      n.id !== excludeNoteId &&
      (n.folder === targetFolder || n.folder.startsWith(`${targetFolder}/`))
  );
}

export function resolveRelationFolder(
  relationTarget: string | undefined,
  bases: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>[]
): string {
  if (!relationTarget) return '';
  const lower = relationTarget.toLowerCase();
  const matched = bases.find(
    (b) =>
      b.id.toLowerCase() === lower ||
      b.id.replace(/\.base$/i, '').toLowerCase() === lower ||
      b.name.toLowerCase() === lower ||
      getBaseSourceFolder(b).toLowerCase() === lower
  );
  if (matched) return getBaseSourceFolder(matched);
  return relationTarget.replace(/\.base$/i, '');
}

export function parseBaseFileContent(raw: string): Partial<BaseConfig> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = YAML.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<BaseConfig>;
    }
    return {};
  } catch {
    try {
      return JSON.parse(trimmed) as Partial<BaseConfig>;
    } catch {
      return {};
    }
  }
}

export function parseBaseYamlStrict(
  raw: string
): { ok: true; value: Partial<BaseConfig> } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'YAML cannot be empty' };
  }
  try {
    const parsed = trimmed.startsWith('{')
      ? JSON.parse(trimmed)
      : YAML.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Root value must be a JSON/YAML object' };
    }
    return { ok: true, value: parsed as Partial<BaseConfig> };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON/YAML syntax',
    };
  }
}

export function serializeBaseFileContent(config: BaseConfig): string {
  const payload: Record<string, unknown> = {
    name: config.name,
    icon: config.icon || 'ms:database',
  };
  if (config.cover) payload.cover = config.cover;
  if (typeof config.coverPosition === 'number' && Number.isFinite(config.coverPosition)) {
    payload.coverPosition = config.coverPosition;
  }
  if (typeof config.coverHeight === 'number' && Number.isFinite(config.coverHeight)) {
    payload.coverHeight = config.coverHeight;
  }
  if (config.description) payload.description = config.description;
  if (typeof config.sourceFolder === 'string') {
    payload.sourceFolder = config.sourceFolder;
  }
  if (config.titleLabel) payload.titleLabel = config.titleLabel;
  if (config.titleDescription) payload.titleDescription = config.titleDescription;
  if (config.activeViewId) payload.activeViewId = config.activeViewId;
  if (config.mainViewId) payload.mainViewId = config.mainViewId;
  if (config.folderPerRecord) payload.folderPerRecord = true;
  if (config.groupBy) payload.groupBy = config.groupBy;
  if (config.dateProperty) payload.dateProperty = config.dateProperty;
  if (config.googleCalendarSync && config.googleCalendarSync.calendarId) {
    payload.googleCalendarSync = config.googleCalendarSync;
  }
  if (config.recordTemplates && config.recordTemplates.length > 0) {
    payload.recordTemplates = config.recordTemplates;
  }
  if (config.unresolvedRecords && config.unresolvedRecords.length > 0) {
    payload.unresolvedRecords = config.unresolvedRecords;
  }
  payload.properties = config.properties;
  payload.views = config.views;
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function normalizeBaseConfig(
  raw: Partial<BaseConfig>,
  baseId: string,
  fallbackName: string,
  defaultProperties: BasePropertyDef[],
  opts?: {
    filePath?: string;
    defaultSourceFolder?: string;
    locale?: ResolvedLocale;
  }
): BaseConfig {
  const isTr = opts?.locale === 'tr';
  const properties = Array.isArray(raw.properties)
    ? raw.properties
    : defaultProperties;

  const groupBy =
    raw.groupBy ||
    properties.find((p) => p.type === 'status' || p.type === 'select')?.key ||
    undefined;

  const dateProperty =
    raw.dateProperty ||
    properties.find((p) => p.type === 'date')?.key ||
    undefined;

  let views: BaseViewConfig[] = [];
  if (Array.isArray(raw.views) && raw.views.length > 0) {
    views = raw.views.map((v, idx) => ({
      id: v.id || `view-${idx + 1}`,
      name: v.name || (isTr ? 'Görünüm' : 'View'),
      type: ((v.type as string) === 'kanban' ? 'board' : v.type) || 'table',
      ...(v.groupBy || groupBy ? { groupBy: v.groupBy || groupBy } : {}),
      ...(v.dateProperty || dateProperty
        ? { dateProperty: v.dateProperty || dateProperty }
        : {}),
      filters: Array.isArray(v.filters)
        ? v.filters.map((f) => {
            const cleanValues = Array.isArray(f.values)
              ? Array.from(
                  new Set(
                    f.values
                      .map((item) => String(item ?? '').trim())
                      .filter(Boolean)
                  )
                )
              : undefined;
            return {
              ...f,
              value:
                typeof f.value === 'string'
                  ? f.value
                  : cleanValues?.[0] || '',
              ...(cleanValues && cleanValues.length > 0
                ? { values: cleanValues }
                : { values: undefined }),
            };
          })
        : [],
      ...(v.advancedFilters &&
      Array.isArray(v.advancedFilters.rules) &&
      v.advancedFilters.rules.length > 0
        ? {
            advancedFilters: {
              combinator:
                v.advancedFilters.combinator === 'or' ? 'or' : ('and' as const),
              rules: v.advancedFilters.rules.map((f) => {
                const cleanValues = Array.isArray(f.values)
                  ? Array.from(
                      new Set(
                        f.values
                          .map((item) => String(item ?? '').trim())
                          .filter(Boolean)
                      )
                    )
                  : undefined;
                return {
                  ...f,
                  value:
                    typeof f.value === 'string'
                      ? f.value
                      : cleanValues?.[0] || '',
                  ...(cleanValues && cleanValues.length > 0
                    ? { values: cleanValues }
                    : { values: undefined }),
                };
              }),
            },
          }
        : {}),
      ...(Array.isArray(v.columnOrder) && v.columnOrder.length > 0
        ? {
            columnOrder: Array.from(
              new Set(
                v.columnOrder
                  .map((k) => String(k ?? '').trim())
                  .filter(Boolean)
              )
            ),
          }
        : {}),
      sorts: Array.isArray(v.sorts) ? v.sorts : [],
      hiddenProperties: Array.isArray(v.hiddenProperties) ? v.hiddenProperties : [],
      calculations: v.calculations || {},
      subItemProperty: v.subItemProperty,
      tableGroupBy: v.tableGroupBy,
      showPageIcon: v.showPageIcon ?? true,
      wrapTitle: v.wrapTitle ?? false,
      frozenColumnKey: v.frozenColumnKey ?? null,
      ...(typeof v.titleWidth === 'number' && Number.isFinite(v.titleWidth) && v.titleWidth >= 140
        ? { titleWidth: Math.round(v.titleWidth) }
        : {}),
      ...(v.hideEmptyGroups ? { hideEmptyGroups: true } : {}),
      ...(Array.isArray(v.hiddenGroups) && v.hiddenGroups.length > 0
        ? {
            hiddenGroups: Array.from(
              new Set(v.hiddenGroups.map((g) => String(g ?? '').trim()).filter(Boolean))
            ),
          }
        : {}),
      ...(v.boardCardOrder && typeof v.boardCardOrder === 'object'
        ? { boardCardOrder: v.boardCardOrder }
        : {}),
      ...(Array.isArray(v.tableRowOrder) && v.tableRowOrder.length > 0
        ? {
            tableRowOrder: Array.from(
              new Set(v.tableRowOrder.map((id) => String(id ?? '').trim()).filter(Boolean))
            ),
          }
        : {}),
      ...(v.cardPreview === 'cover' ? { cardPreview: 'cover' as const } : {}),
      ...(v.cardSize === 'small' || v.cardSize === 'medium' || v.cardSize === 'large'
        ? { cardSize: v.cardSize }
        : {}),
      ...(v.masonry === true ? { masonry: true } : {}),
      ...(v.calendarMode === 'week' || v.calendarMode === 'day'
        ? { calendarMode: v.calendarMode }
        : {}),
      ...(v.calendarStartWeekOnSunday === true
        ? { calendarStartWeekOnSunday: true }
        : {}),
      ...(v.calendarShowWeekends === false
        ? { calendarShowWeekends: false }
        : {}),
    }));
  } else {
    const legacyDefault: BaseViewType =
      raw.defaultView === 'kanban'
        ? 'board'
        : raw.defaultView || 'table';

    const sharedViewMeta = {
      ...(groupBy ? { groupBy } : {}),
      ...(dateProperty ? { dateProperty } : {}),
    };

    const defaultViewNames: Record<BaseViewType, string> = {
      table: isTr ? 'Tablo' : 'Table',
      board: isTr ? 'Pano' : 'Board',
      gallery: isTr ? 'Galeri' : 'Gallery',
      list: isTr ? 'Liste' : 'List',
      calendar: isTr ? 'Takvim' : 'Calendar',
    };

    views = [
      {
        id: `view-${legacyDefault}`,
        name: defaultViewNames[legacyDefault],
        type: legacyDefault,
        ...sharedViewMeta,
        filters: [],
        sorts:
          legacyDefault === 'table' && dateProperty
            ? [{ property: dateProperty, direction: 'asc' }]
            : [],
        hiddenProperties: [],
        calculations: {},
      },
    ];

    raw.activeViewId = raw.activeViewId || views[0].id;
  }

  const filePath = opts?.filePath || raw.filePath;
  const unresolvedRecords = Array.isArray(raw.unresolvedRecords)
    ? raw.unresolvedRecords.filter(
        (r): r is UnresolvedBaseRecord =>
          Boolean(r && typeof r === 'object' && typeof r.id === 'string')
      )
    : undefined;
  const sourceFolder =
    typeof raw.sourceFolder === 'string'
      ? raw.sourceFolder
      : opts?.defaultSourceFolder !== undefined
        ? opts.defaultSourceFolder
        : isBaseFilePath(baseId)
          ? ''
          : baseId;

  return {
    id: baseId,
    ...(filePath ? { filePath } : {}),
    sourceFolder,
    name: raw.name || fallbackName,
    icon: raw.icon || 'ms:database',
    ...(typeof raw.cover === 'string' && raw.cover.trim() ? { cover: raw.cover } : {}),
    ...(typeof raw.coverPosition === 'number' && Number.isFinite(raw.coverPosition)
      ? { coverPosition: raw.coverPosition }
      : {}),
    ...(typeof raw.coverHeight === 'number' && Number.isFinite(raw.coverHeight)
      ? { coverHeight: raw.coverHeight }
      : {}),
    description: raw.description,
    titleLabel: raw.titleLabel,
    titleDescription: raw.titleDescription,
    activeViewId: raw.activeViewId || views[0].id,
    ...(raw.mainViewId ? { mainViewId: raw.mainViewId } : {}),
    ...(raw.folderPerRecord === true ? { folderPerRecord: true } : {}),
    groupBy,
    dateProperty,
    ...(raw.googleCalendarSync &&
    typeof raw.googleCalendarSync === 'object' &&
    typeof raw.googleCalendarSync.calendarId === 'string' &&
    raw.googleCalendarSync.calendarId.trim()
      ? {
          googleCalendarSync: {
            enabled: Boolean(raw.googleCalendarSync.enabled),
            calendarId: raw.googleCalendarSync.calendarId.trim(),
            ...(raw.googleCalendarSync.calendarName
              ? { calendarName: String(raw.googleCalendarSync.calendarName) }
              : {}),
            dateProperty:
              String(raw.googleCalendarSync.dateProperty || dateProperty || 'dueDate'),
            ...(raw.googleCalendarSync.endDateProperty
              ? { endDateProperty: String(raw.googleCalendarSync.endDateProperty) }
              : {}),
            eventIdProperty:
              String(raw.googleCalendarSync.eventIdProperty || 'google_event_id'),
            ...(typeof raw.googleCalendarSync.autoSync === 'boolean'
              ? { autoSync: raw.googleCalendarSync.autoSync }
              : {}),
          },
        }
      : {}),
    properties,
    views,
    ...(unresolvedRecords && unresolvedRecords.length > 0 ? { unresolvedRecords } : {}),
  };
}

/**
 * Zero-dependency, CSP-safe recursive-descent arithmetic parser.
 * Grammar:
 *   expr   := term (('+' | '-') term)*
 *   term   := unary (('*' | '/') unary)*
 *   unary  := ('+' | '-') unary | primary
 *   primary := NUMBER | '(' expr ')'
 */
function evaluateArithmetic(input: string): number | null {
  const tokens: string[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dotCount += 1;
        if (dotCount > 1) return null;
        numStr += input[i];
        i += 1;
      }
      if (numStr === '.') return null;
      tokens.push(numStr);
      continue;
    }
    return null;
  }

  if (tokens.length === 0) return null;
  let pos = 0;

  function parseExpr(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseUnary();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseUnary();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseUnary(): number | null {
    if (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const val = parseUnary();
      if (val === null) return null;
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number | null {
    if (pos >= tokens.length) return null;
    const tok = tokens[pos];
    if (tok === '(') {
      pos += 1;
      const inner = parseExpr();
      if (inner === null || tokens[pos] !== ')') return null;
      pos += 1;
      return inner;
    }
    const parsed = Number(tok);
    if (!Number.isFinite(parsed)) return null;
    pos += 1;
    return parsed;
  }

  const result = parseExpr();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

/**
 * Safe arithmetic formula evaluator for Base `formula` properties.
 * Supports property names directly (e.g. `adet * fiyat`), `prop("key")`,
 * numbers, unary operators, parentheses, and +, -, *, /.
 * Does NOT use eval() or Function() — 100% strict-CSP compatible.
 */
export function evaluateFormula(
  expr: string | undefined,
  note: NoteSummary
): number | string {
  if (!expr || !expr.trim()) return '';

  try {
    // Replace prop("key") or prop('key') first
    let replaced = expr.replace(/prop\(\s*["']([^"']+)["']\s*\)/g, (_m, key: string) => {
      const val = Number(note.frontmatter[key] ?? 0);
      return Number.isFinite(val) ? String(val) : '0';
    });

    // Replace bare identifiers with their numeric frontmatter values
    replaced = replaced.replace(/\b([a-zA-Z_][a-zA-Z0-9_-]*)\b/g, (key) => {
      const raw = note.frontmatter[key];
      const num = Number(raw ?? 0);
      return Number.isFinite(num) ? String(num) : '0';
    });

    const result = evaluateArithmetic(replaced);
    if (result !== null) {
      return Math.round(result * 100) / 100;
    }
    return '—';
  } catch {
    return '—';
  }
}

export function formatNumberValue(
  val: number | string | null | undefined,
  format: BaseNumberFormat = 'plain'
): string {
  if (val === null || val === undefined || val === '') return '';
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return String(val);

  switch (format) {
    case 'currency_try':
      return `${num.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`;
    case 'currency_usd':
      return `$${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    case 'percent':
      return `%${num.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
    default:
      return num.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
  }
}

export function getRawPropertyValue(
  note: NoteSummary,
  propKey: string,
  propDef?: BasePropertyDef
): unknown {
  if (propKey === 'title') return note.title;
  if (propDef?.type === 'formula') {
    return evaluateFormula(propDef.formulaExpr, note);
  }
  if (propDef?.type === 'created_time') {
    return (
      note.frontmatter.created ||
      new Date(note.createdAt).toISOString().slice(0, 10)
    );
  }
  if (propDef?.type === 'last_edited_time') {
    return new Date(note.updatedAt).toISOString().slice(0, 16).replace('T', ' ');
  }
  if (propDef?.type === 'created_by') {
    const direct = note.frontmatter[propKey];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return String(direct).trim();
    }
    const fallback = note.frontmatter.created_by ?? note.frontmatter.createdBy;
    return fallback ? String(fallback).trim() : '';
  }
  if (propDef?.type === 'last_edited_by') {
    const direct = note.frontmatter[propKey];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return String(direct).trim();
    }
    const fallback =
      note.frontmatter.last_edited_by ??
      note.frontmatter.lastEditedBy ??
      note.frontmatter.created_by ??
      note.frontmatter.createdBy;
    return fallback ? String(fallback).trim() : '';
  }
  if (propDef?.type === 'id') {
    if (note.frontmatter[propKey]) return note.frontmatter[propKey];
    const prefix = (propDef.idPrefix || 'KLM').toUpperCase();
    let hash = 0;
    for (let i = 0; i < note.id.length; i++) {
      hash = (hash * 31 + note.id.charCodeAt(i)) | 0;
    }
    const num = (Math.abs(hash) % 900) + 100;
    return `${prefix}-${num}`;
  }
  if (propDef?.type === 'tags') {
    return note.tags;
  }
  return note.frontmatter[propKey];
}

export function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Returns the normalized list of selected filter values for a rule, supporting both
 * legacy single-value (`rule.value`) and multi-option (`rule.values`) filter rules.
 */
export function getFilterRuleValues(rule: BaseFilterRule): string[] {
  if (Array.isArray(rule.values) && rule.values.length > 0) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of rule.values) {
      const trimmed = String(raw ?? '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(trimmed);
      }
    }
    if (out.length > 0) return out;
  }
  const single = String(rule.value ?? '').trim();
  return single ? [single] : [];
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extractIsoDatePrefix(val: unknown): string {
  const str = String(val ?? '').trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function resolveDateFilterRange(
  rawTarget: string,
  now: Date = new Date()
): { start: string; end: string } | null {
  const t = rawTarget.trim().toLowerCase();
  if (!t) return null;
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (delta: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + delta);
    return toLocalIsoDate(d);
  };
  if (t === '@today') {
    const iso = addDays(0);
    return { start: iso, end: iso };
  }
  if (t === '@yesterday') {
    const iso = addDays(-1);
    return { start: iso, end: iso };
  }
  if (t === '@tomorrow') {
    const iso = addDays(1);
    return { start: iso, end: iso };
  }
  if (t === '@past_week') {
    return { start: addDays(-7), end: addDays(0) };
  }
  if (t === '@next_week') {
    return { start: addDays(0), end: addDays(7) };
  }
  const iso = extractIsoDatePrefix(t);
  if (iso) return { start: iso, end: iso };
  return null;
}

export function matchesFilterRule(
  note: NoteSummary,
  rule: BaseFilterRule,
  propDef?: BasePropertyDef
): boolean {
  const raw = getRawPropertyValue(note, rule.property, propDef);
  const normalizeTarget = (val: string) => {
    const lower = val.trim().toLowerCase();
    return propDef?.type === 'tags' ? lower.replace(/^#/, '') : lower;
  };
  const ruleValues = getFilterRuleValues(rule);
  const targets =
    ruleValues.length > 0
      ? ruleValues.map(normalizeTarget)
      : [normalizeTarget(rule.value || '')];

  const isEmpty =
    raw === undefined ||
    raw === null ||
    raw === '' ||
    (Array.isArray(raw) && raw.length === 0);

  if (rule.operator === 'is_empty') return isEmpty;
  if (rule.operator === 'is_not_empty') return !isEmpty;

  // Kalem behavior: an unconfigured filter pill (no value selected/typed yet)
  // does not hide records until the user chooses at least one value.
  if (ruleValues.length === 0 && propDef?.type !== 'checkbox') {
    return true;
  }

  const isDateProp =
    propDef?.type === 'date' || propDef?.type === 'created_time';

  switch (rule.operator) {
    case 'equals': {
      if (isDateProp) {
        const rawIso = extractIsoDatePrefix(raw);
        if (!rawIso) return targets.includes('');
        return targets.some((t) => {
          const range = resolveDateFilterRange(t);
          if (!range) return rawIso === t;
          return rawIso >= range.start && rawIso <= range.end;
        });
      }
      if (Array.isArray(raw)) {
        return raw.some((v) => targets.includes(String(v).toLowerCase()));
      }
      return targets.includes(String(raw ?? '').toLowerCase());
    }
    case 'not_equals': {
      if (isDateProp) {
        const rawIso = extractIsoDatePrefix(raw);
        if (!rawIso) return !targets.includes('');
        return !targets.some((t) => {
          const range = resolveDateFilterRange(t);
          if (!range) return rawIso === t;
          return rawIso >= range.start && rawIso <= range.end;
        });
      }
      if (Array.isArray(raw)) {
        return !raw.some((v) => targets.includes(String(v).toLowerCase()));
      }
      return !targets.includes(String(raw ?? '').toLowerCase());
    }
    case 'contains': {
      if (Array.isArray(raw)) {
        return raw.some((v) => {
          const itemStr = String(v).toLowerCase();
          return targets.some((t) => itemStr.includes(t));
        });
      }
      const str = String(raw ?? '').toLowerCase();
      return targets.some((t) => str.includes(t));
    }
    case 'not_contains': {
      if (Array.isArray(raw)) {
        return !raw.some((v) => {
          const itemStr = String(v).toLowerCase();
          return targets.some((t) => itemStr.includes(t));
        });
      }
      const str = String(raw ?? '').toLowerCase();
      return !targets.some((t) => str.includes(t));
    }
    case 'gt':
    case 'lt':
    case 'gte':
    case 'lte': {
      if (isDateProp) {
        const rawIso = extractIsoDatePrefix(raw);
        const range = resolveDateFilterRange(rule.value);
        if (!rawIso || !range) return false;
        if (rule.operator === 'gt') return rawIso > range.end;
        if (rule.operator === 'gte') return rawIso >= range.start;
        if (rule.operator === 'lt') return rawIso < range.start;
        return rawIso <= range.end;
      }
      if (isEmpty) return false;
      const a = Number(raw);
      const b = Number(rule.value);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      if (rule.operator === 'gt') return a > b;
      if (rule.operator === 'gte') return a >= b;
      if (rule.operator === 'lt') return a < b;
      return a <= b;
    }
    default:
      return true;
  }
}

export function matchesAdvancedFilterGroup(
  note: NoteSummary,
  group: BaseFilterGroup | undefined,
  propMap: Map<string, BasePropertyDef>
): boolean {
  if (!group || !Array.isArray(group.rules) || group.rules.length === 0) {
    return true;
  }
  if (group.combinator === 'or') {
    return group.rules.some((rule) =>
      matchesFilterRule(note, rule, propMap.get(rule.property))
    );
  }
  return group.rules.every((rule) =>
    matchesFilterRule(note, rule, propMap.get(rule.property))
  );
}

function isSortValueEmpty(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (Array.isArray(val) && val.length === 0) return true;
  return false;
}

export function applyBaseFiltersAndSorts(
  notes: NoteSummary[],
  properties: BasePropertyDef[],
  filters: BaseFilterRule[],
  sorts: BaseSortRule[],
  searchQuery: string,
  advancedFilters?: BaseFilterGroup
): NoteSummary[] {
  const propMap = new Map(properties.map((p) => [p.key, p]));
  const q = searchQuery.trim().toLowerCase();

  const filtered = notes.filter((note) => {
    if (q) {
      const hay = [
        note.title,
        note.excerpt,
        ...note.tags,
        ...Object.values(note.frontmatter).map((v) =>
          Array.isArray(v) ? v.join(' ') : String(v ?? '')
        ),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    for (const rule of filters) {
      if (!matchesFilterRule(note, rule, propMap.get(rule.property))) {
        return false;
      }
    }
    if (!matchesAdvancedFilterGroup(note, advancedFilters, propMap)) {
      return false;
    }
    return true;
  });

  if (sorts.length === 0) return filtered;

  return [...filtered].sort((a, b) => {
    for (const sort of sorts) {
      const prop = propMap.get(sort.property);
      const va = getRawPropertyValue(a, sort.property, prop);
      const vb = getRawPropertyValue(b, sort.property, prop);

      // Kalem behavior: empty values always sink to the bottom in both asc & desc
      if (prop?.type !== 'checkbox') {
        const aEmpty = isSortValueEmpty(va);
        const bEmpty = isSortValueEmpty(vb);
        if (aEmpty && bEmpty) continue;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
      }

      let cmp = 0;
      if (prop?.type === 'checkbox') {
        const ba = va === true || va === 'true' ? 1 : 0;
        const bb = vb === true || vb === 'true' ? 1 : 0;
        cmp = ba - bb;
      } else if (
        (prop?.type === 'number' || prop?.type === 'formula') &&
        Number.isFinite(Number(va)) &&
        Number.isFinite(Number(vb))
      ) {
        cmp = Number(va) - Number(vb);
      } else if (prop?.type === 'date' || prop?.type === 'created_time') {
        const da = extractIsoDatePrefix(va) || String(va ?? '');
        const db = extractIsoDatePrefix(vb) || String(vb ?? '');
        cmp = da.localeCompare(db);
      } else if (
        (prop?.type === 'status' ||
          prop?.type === 'select' ||
          prop?.type === 'priority') &&
        prop.options &&
        prop.options.length > 0
      ) {
        // Kalem behavior: sort status/select/priority by defined option order
        const sa = String(va ?? '').toLowerCase();
        const sb = String(vb ?? '').toLowerCase();
        const idxA = prop.options.findIndex((o) => o.value.toLowerCase() === sa);
        const idxB = prop.options.findIndex((o) => o.value.toLowerCase() === sb);
        if (idxA !== -1 && idxB !== -1) {
          cmp = idxA - idxB;
        } else if (idxA !== -1) {
          cmp = -1;
        } else if (idxB !== -1) {
          cmp = 1;
        } else {
          cmp = sa.localeCompare(sb, 'tr', { numeric: true, sensitivity: 'base' });
        }
      } else {
        const sa = Array.isArray(va) ? va.join(', ') : String(va ?? '');
        const sb = Array.isArray(vb) ? vb.join(', ') : String(vb ?? '');
        cmp = sa.localeCompare(sb, 'tr', { numeric: true, sensitivity: 'base' });
      }

      if (cmp !== 0) {
        return sort.direction === 'asc' ? cmp : -cmp;
      }
    }
    return 0;
  });
}

export type TableColumnItem =
  | { kind: 'title'; key: 'title' }
  | { kind: 'prop'; key: string; prop: BasePropertyDef };

/**
 * Returns the full unified column key order (including 'title' and all properties,
 * hidden or visible) so properties can be placed freely to the left or right of Title.
 */
export function resolveAllColumnOrderKeys(
  properties: BasePropertyDef[],
  columnOrder?: string[]
): string[] {
  const validPropKeys = new Set(properties.map((p) => p.key));
  const out: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(columnOrder) && columnOrder.length > 0) {
    for (const rawKey of columnOrder) {
      const k = String(rawKey || '').trim();
      if (!k || seen.has(k)) continue;
      if (k === 'title' || validPropKeys.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }

  if (!seen.has('title')) {
    out.unshift('title');
    seen.add('title');
  }

  for (const p of properties) {
    if (!seen.has(p.key)) {
      seen.add(p.key);
      out.push(p.key);
    }
  }

  return out;
}

/**
 * Resolves the ordered list of visible table columns (Title + visible properties)
 * honoring `view.columnOrder` so properties can appear to the left of Title.
 */
export function resolveTableColumnOrder(
  properties: BasePropertyDef[],
  hiddenProperties: string[],
  columnOrder?: string[]
): TableColumnItem[] {
  const hiddenSet = new Set(hiddenProperties);
  const propMap = new Map(properties.map((p) => [p.key, p]));
  const orderedKeys = resolveAllColumnOrderKeys(properties, columnOrder);
  const items: TableColumnItem[] = [];

  for (const key of orderedKeys) {
    if (key === 'title') {
      items.push({ kind: 'title', key: 'title' });
      continue;
    }
    if (hiddenSet.has(key)) continue;
    const prop = propMap.get(key);
    if (prop) {
      items.push({ kind: 'prop', key: prop.key, prop });
    }
  }

  return items;
}

/**
 * Moves `fromKey` (either 'title' or any property key) before or after `toKey`
 * inside the unified column order list.
 */
export function reorderTableColumnOrder(
  properties: BasePropertyDef[],
  columnOrder: string[] | undefined,
  fromKey: string,
  toKey: string,
  placeAfter = false
): string[] {
  const keys = resolveAllColumnOrderKeys(properties, columnOrder);
  if (!fromKey || !toKey || fromKey === toKey) return keys;
  const fromIdx = keys.indexOf(fromKey);
  const toIdx = keys.indexOf(toKey);
  if (fromIdx === -1 || toIdx === -1) return keys;

  const next = [...keys];
  const [moved] = next.splice(fromIdx, 1);
  let insertIdx = next.indexOf(toKey);
  if (insertIdx === -1) return keys;
  if (placeAfter) insertIdx += 1;
  next.splice(insertIdx, 0, moved);
  return next;
}

function isRawValueEmpty(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v) && v.length === 0) return true;
  return false;
}

export function computeColumnCalculation(
  notes: NoteSummary[],
  prop: BasePropertyDef,
  calc: BaseCalculationType
): string {
  if (!calc || calc === 'none') return '';

  if (calc === 'count') {
    return `${notes.length}`;
  }

  const rawValues = notes.map((n) => getRawPropertyValue(n, prop.key, prop));
  const nonEmptyValues = rawValues.filter((v) => !isRawValueEmpty(v));
  const emptyCount = notes.length - nonEmptyValues.length;

  if (calc === 'count_values') {
    const totalValues = rawValues.reduce<number>((acc, v) => {
      if (isRawValueEmpty(v)) return acc;
      if (Array.isArray(v)) return acc + v.length;
      return acc + 1;
    }, 0);
    return `${totalValues}`;
  }

  if (calc === 'count_not_empty') {
    return `${nonEmptyValues.length}`;
  }

  if (calc === 'count_empty') {
    return `${emptyCount}`;
  }

  if (calc === 'count_unique') {
    const uniq = new Set<string>();
    for (const v of nonEmptyValues) {
      if (Array.isArray(v)) {
        for (const item of v) {
          const s = String(item).trim().toLowerCase();
          if (s) uniq.add(s);
        }
      } else {
        const s = String(v).trim().toLowerCase();
        if (s) uniq.add(s);
      }
    }
    return `${uniq.size}`;
  }

  if (calc === 'percent_empty') {
    if (notes.length === 0) return '%0';
    return `%${Math.round((emptyCount / notes.length) * 100)}`;
  }

  if (calc === 'percent_not_empty') {
    if (notes.length === 0) return '%0';
    return `%${Math.round((nonEmptyValues.length / notes.length) * 100)}`;
  }

  if (calc === 'count_checked') {
    const checked = rawValues.filter((v) => Boolean(v) === true).length;
    return `${checked}`;
  }

  if (calc === 'percent_checked') {
    if (notes.length === 0) return '%0';
    const checked = rawValues.filter((v) => Boolean(v) === true).length;
    return `%${Math.round((checked / notes.length) * 100)}`;
  }

  if (
    calc === 'earliest_date' ||
    calc === 'latest_date' ||
    calc === 'date_range'
  ) {
    const dates = nonEmptyValues
      .map((v) => {
        const s = String(v).trim();
        const ms = Date.parse(s);
        return Number.isFinite(ms) ? { s: s.slice(0, 10), ms } : null;
      })
      .filter((d): d is { s: string; ms: number } => d !== null)
      .sort((a, b) => a.ms - b.ms);
    if (dates.length === 0) return '—';
    if (calc === 'earliest_date') return dates[0].s;
    if (calc === 'latest_date') return dates[dates.length - 1].s;
    const diffDays = Math.round(
      (dates[dates.length - 1].ms - dates[0].ms) / (1000 * 60 * 60 * 24)
    );
    return `${diffDays} gün`;
  }

  const nums = nonEmptyValues
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (nums.length === 0) return '—';

  const fmt = prop.numberFormat || 'plain';
  if (calc === 'sum') {
    return formatNumberValue(
      nums.reduce((acc, n) => acc + n, 0),
      fmt
    );
  }
  if (calc === 'avg') {
    return formatNumberValue(
      nums.reduce((acc, n) => acc + n, 0) / nums.length,
      fmt
    );
  }
  if (calc === 'median') {
    const mid = Math.floor(nums.length / 2);
    const med =
      nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    return formatNumberValue(med, fmt);
  }
  if (calc === 'min') {
    return formatNumberValue(nums[0], fmt);
  }
  if (calc === 'max') {
    return formatNumberValue(nums[nums.length - 1], fmt);
  }
  if (calc === 'range') {
    return formatNumberValue(nums[nums.length - 1] - nums[0], fmt);
  }
  return '';
}

// ============================================================================
// Hierarchical Sub-Items Engine for Base Table Views
// ============================================================================

const CHILDREN_PROP_RE =
  /(?:^|[\s_-])(sub[\s_-]?(?:task|item|page|note)s?|alt[\s_-]?(?:g[oö]rev(?:ler)?|[oö][gğ]e(?:ler)?|sayfa(?:lar)?|not(?:lar)?)|child(?:ren)?)(?:$|[\s_-])/i;

const PARENT_PROP_RE =
  /(?:^|[\s_-])(parent(?:[\s_-]?(?:task|item|page|note))?|[uü]st[\s_-]?(?:g[oö]rev|[oö][gğ]e|sayfa|not)|ana[\s_-]?(?:g[oö]rev|[oö][gğ]e))(?:$|[\s_-])/i;

export type SubItemDirection = 'parent' | 'children';

export interface ResolvedSubItemConfig {
  enabled: boolean;
  /** The primary property key saved on the view (e.g. 'parent_task' or 'sub_task') */
  primaryKey?: string;
  /** Property on child record that references its parent (e.g. 'parent_task') */
  parentKey?: string;
  /** Property on parent record that references its children (e.g. 'sub_task') */
  childrenKey?: string;
  /** Candidate relation properties on this Base that can drive sub-item hierarchy */
  availableProps: BasePropertyDef[];
}

export interface BaseHierarchyResult {
  rootRecords: NoteSummary[];
  childrenByParent: Map<string, NoteSummary[]>;
  descendantCountById: Map<string, number>;
  parentByChildId: Map<string, string>;
  /** Filtered-out intermediate bridge ancestors kept to preserve visible ancestor→descendant chains */
  dimmedIds: Set<string>;
}

export function inferSubItemDirection(
  prop: Pick<BasePropertyDef, 'key' | 'label'>
): SubItemDirection {
  const hay = `${prop.key} ${prop.label}`;
  if (CHILDREN_PROP_RE.test(hay)) return 'children';
  return 'parent';
}

export function isSelfRelationProperty(
  prop: BasePropertyDef,
  base: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>,
  allBases: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>[] = []
): boolean {
  if (prop.type !== 'relation') return false;
  if (!prop.relationTarget || !prop.relationTarget.trim()) return true;
  const baseFolder = getBaseSourceFolder(base).toLowerCase();
  const baseIdLower = base.id.toLowerCase();
  const baseIdNoExt = baseIdLower.replace(/\.base$/i, '');
  const baseNameLower = base.name.toLowerCase();
  const targetLower = prop.relationTarget.trim().toLowerCase();
  const targetNoExt = targetLower.replace(/\.base$/i, '');
  if (
    targetLower === baseIdLower ||
    targetNoExt === baseIdNoExt ||
    targetLower === baseNameLower ||
    (baseFolder && targetNoExt === baseFolder)
  ) {
    return true;
  }
  const resolvedFolder = resolveRelationFolder(prop.relationTarget, allBases).toLowerCase();
  return Boolean(baseFolder && resolvedFolder === baseFolder);
}

/**
 * Resolves effective sub-item hierarchy configuration for a Base Table view:
 * - `view.subItemProperty === ''`: explicitly disabled by the user.
 * - `view.subItemProperty === '<key>'`: explicitly enabled using `<key>` (paired with its
 *   companion parent/children self-relation if both exist on the Base).
 * - `view.subItemProperty === undefined`: auto-enables when the Base defines recognized
 *   parent/sub-item self-relations (e.g. `parent_task` / `sub_task`) or another view configures one.
 */
export function resolveSubItemConfig(
  base: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder' | 'properties' | 'views'>,
  view: Pick<BaseViewConfig, 'subItemProperty'>,
  allBases: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>[] = []
): ResolvedSubItemConfig {
  const selfRelations = base.properties.filter((p) =>
    isSelfRelationProperty(p, base, allBases)
  );
  const allRelations = base.properties.filter((p) => p.type === 'relation');
  const availableProps = selfRelations.length > 0 ? selfRelations : allRelations;

  // Explicit opt-out (`subItemProperty: ""`)
  if (view.subItemProperty === '') {
    return { enabled: false, availableProps };
  }

  const recognizedParent = selfRelations.find((p) =>
    PARENT_PROP_RE.test(`${p.key} ${p.label}`)
  );
  const recognizedChildren = selfRelations.find((p) =>
    CHILDREN_PROP_RE.test(`${p.key} ${p.label}`)
  );

  let explicitKey = view.subItemProperty?.trim() || '';

  // Auto-detect when not explicitly configured on the view
  if (!explicitKey) {
    const viewFallback = base.views?.find(
      (v) => v.subItemProperty && v.subItemProperty.trim() !== ''
    )?.subItemProperty;
    if (viewFallback && base.properties.some((p) => p.key === viewFallback)) {
      explicitKey = viewFallback;
    } else if (recognizedParent) {
      explicitKey = recognizedParent.key;
    } else if (recognizedChildren) {
      explicitKey = recognizedChildren.key;
    }
  }

  if (!explicitKey) {
    return { enabled: false, availableProps };
  }

  const primaryProp = base.properties.find((p) => p.key === explicitKey);
  if (!primaryProp) {
    // Allow legacy custom frontmatter key even if not in properties list
    return {
      enabled: true,
      primaryKey: explicitKey,
      parentKey: explicitKey,
      availableProps,
    };
  }

  const direction = inferSubItemDirection(primaryProp);
  let parentKey: string | undefined;
  let childrenKey: string | undefined;

  if (direction === 'children') {
    childrenKey = primaryProp.key;
    if (recognizedParent && recognizedParent.key !== primaryProp.key) {
      parentKey = recognizedParent.key;
    }
  } else {
    parentKey = primaryProp.key;
    if (recognizedChildren && recognizedChildren.key !== primaryProp.key) {
      childrenKey = recognizedChildren.key;
    }
  }

  return {
    enabled: true,
    primaryKey: primaryProp.key,
    parentKey,
    childrenKey,
    availableProps,
  };
}

function extractRelationRefs(rawVal: unknown): string[] {
  const list = toStringList(rawVal);
  return list
    .map((item) => {
      const stripped = item
        .trim()
        .replace(/^\[\[/, '')
        .replace(/\]\]$/, '')
        .split('|')[0]
        .trim();
      return normalizeNoteMatchKey(stripped);
    })
    .filter(Boolean);
}

/**
 * Builds a cycle-safe, multi-level parent/child tree for Base Table Views.
 * - Combines both `parentKey` (child -> parent) and `childrenKey` (parent -> children) edges.
 * - Preserves filtered-out intermediate ancestors as `dimmedIds` when a visible ancestor
 *   and a visible descendant are linked through them (matching Kalem's sub-item behavior).
 */
export function buildBaseHierarchy(
  records: NoteSummary[],
  allBaseNotes: NoteSummary[] | undefined,
  subConfig: Pick<ResolvedSubItemConfig, 'enabled' | 'parentKey' | 'childrenKey'>
): BaseHierarchyResult {
  const empty: BaseHierarchyResult = {
    rootRecords: records,
    childrenByParent: new Map(),
    descendantCountById: new Map(),
    parentByChildId: new Map(),
    dimmedIds: new Set(),
  };

  if (!subConfig.enabled || (!subConfig.parentKey && !subConfig.childrenKey)) {
    return empty;
  }

  const pool =
    allBaseNotes && allBaseNotes.length >= records.length ? allBaseNotes : records;

  const byId = new Map<string, NoteSummary>();
  const byIdKey = new Map<string, NoteSummary>();
  const byNameKey = new Map<string, NoteSummary>();
  const byTitleKey = new Map<string, NoteSummary>();
  const registerLookup = (n: NoteSummary) => {
    byId.set(n.id, n);
    const idKey = normalizeNoteMatchKey(n.id);
    const nameKey = normalizeNoteMatchKey(n.name);
    const titleKey = normalizeNoteMatchKey(n.title);
    if (idKey && !byIdKey.has(idKey)) byIdKey.set(idKey, n);
    if (nameKey && !byNameKey.has(nameKey)) byNameKey.set(nameKey, n);
    if (titleKey && !byTitleKey.has(titleKey)) byTitleKey.set(titleKey, n);
  };
  const resolveRef = (ref: string): NoteSummary | undefined =>
    byIdKey.get(ref) || byNameKey.get(ref) || byTitleKey.get(ref);
  // Register visible records first so duplicate names prefer records in the active view
  for (const r of records) registerLookup(r);
  for (const n of pool) registerLookup(n);

  const fullParentOf = new Map<string, string>();
  const wouldCreateCycle = (childId: string, parentId: string): boolean => {
    if (childId === parentId) return true;
    let curr: string | undefined = parentId;
    const seen = new Set<string>([childId]);
    while (curr) {
      if (seen.has(curr)) return true;
      seen.add(curr);
      curr = fullParentOf.get(curr);
    }
    return false;
  };

  const attachEdge = (childId: string, parentId: string) => {
    if (fullParentOf.has(childId)) return;
    if (wouldCreateCycle(childId, parentId)) return;
    fullParentOf.set(childId, parentId);
  };

  // Pass 1: child -> parent edges via `parentKey`
  if (subConfig.parentKey) {
    const pKey = subConfig.parentKey;
    for (const note of pool) {
      const refs = extractRelationRefs(note.frontmatter[pKey]);
      for (const ref of refs) {
        const parent = resolveRef(ref);
        if (parent && parent.id !== note.id) {
          attachEdge(note.id, parent.id);
          break;
        }
      }
    }
  }

  // Pass 2: parent -> children edges via `childrenKey` (fills in any links not already attached)
  if (subConfig.childrenKey) {
    const cKey = subConfig.childrenKey;
    for (const note of pool) {
      const refs = extractRelationRefs(note.frontmatter[cKey]);
      for (const ref of refs) {
        const child = resolveRef(ref);
        if (child && child.id !== note.id) {
          attachEdge(child.id, note.id);
        }
      }
    }
  }

  const visibleIdSet = new Set(records.map((r) => r.id));
  const includedIds = new Set<string>(visibleIdSet);
  const dimmedIds = new Set<string>();

  // Preserve filtered-out intermediate bridge ancestors between a visible ancestor and visible descendant
  for (const rec of records) {
    const chain: string[] = [];
    let curr = fullParentOf.get(rec.id);
    const guard = new Set<string>([rec.id]);
    let highestVisibleIdx = -1;

    while (curr && !guard.has(curr)) {
      guard.add(curr);
      chain.push(curr);
      if (visibleIdSet.has(curr)) {
        highestVisibleIdx = chain.length - 1;
      }
      curr = fullParentOf.get(curr);
    }

    if (highestVisibleIdx > 0) {
      for (let i = 0; i < highestVisibleIdx; i += 1) {
        const bridgeId = chain[i];
        if (!visibleIdSet.has(bridgeId) && byId.has(bridgeId)) {
          includedIds.add(bridgeId);
          dimmedIds.add(bridgeId);
        }
      }
    }
  }

  // Order included nodes: visible records first (in their sorted order), then bridge nodes
  const visibleOrder = new Map<string, number>();
  records.forEach((r, idx) => visibleOrder.set(r.id, idx));

  const orderedNodes: NoteSummary[] = [...records];
  for (const bridgeId of dimmedIds) {
    const node = byId.get(bridgeId);
    if (node) orderedNodes.push(node);
  }

  const childrenByParent = new Map<string, NoteSummary[]>();
  const parentByChildId = new Map<string, string>();
  const rootRecords: NoteSummary[] = [];

  for (const node of orderedNodes) {
    const parentId = fullParentOf.get(node.id);
    if (parentId && includedIds.has(parentId)) {
      const list = childrenByParent.get(parentId) || [];
      list.push(node);
      childrenByParent.set(parentId, list);
      parentByChildId.set(node.id, parentId);
    } else {
      rootRecords.push(node);
    }
  }

  // Keep dimmed bridge siblings stably positioned near their earliest visible descendant
  const minVisibleOrderMemo = new Map<string, number>();
  const getMinOrder = (id: string, stack = new Set<string>()): number => {
    const cached = minVisibleOrderMemo.get(id);
    if (cached !== undefined) return cached;
    if (stack.has(id)) return Number.MAX_SAFE_INTEGER;
    stack.add(id);
    let best = visibleOrder.get(id) ?? Number.MAX_SAFE_INTEGER;
    for (const ch of childrenByParent.get(id) || []) {
      const childMin = getMinOrder(ch.id, stack);
      if (childMin < best) best = childMin;
    }
    minVisibleOrderMemo.set(id, best);
    return best;
  };

  if (dimmedIds.size > 0) {
    for (const [, list] of childrenByParent) {
      list.sort((a, b) => getMinOrder(a.id) - getMinOrder(b.id));
    }
  }

  const descendantCountById = new Map<string, number>();
  const countDesc = (id: string, stack = new Set<string>()): number => {
    const cached = descendantCountById.get(id);
    if (cached !== undefined) return cached;
    if (stack.has(id)) return 0;
    stack.add(id);
    let total = 0;
    for (const ch of childrenByParent.get(id) || []) {
      total += 1 + countDesc(ch.id, stack);
    }
    descendantCountById.set(id, total);
    return total;
  };
  for (const node of orderedNodes) {
    countDesc(node.id);
  }

  return {
    rootRecords,
    childrenByParent,
    descendantCountById,
    parentByChildId,
    dimmedIds,
  };
}

/**
 * Flattens a list of root records and all of their nested descendants (excluding dimmed bridges)
 * for accurate group counts and column footer calculations.
 */
export function collectSubtreeRecords(
  roots: NoteSummary[],
  childrenByParent: Map<string, NoteSummary[]>,
  dimmedIds?: Set<string>
): NoteSummary[] {
  const out: NoteSummary[] = [];
  const seen = new Set<string>();
  const visit = (rec: NoteSummary) => {
    if (seen.has(rec.id)) return;
    seen.add(rec.id);
    if (!dimmedIds || !dimmedIds.has(rec.id)) {
      out.push(rec);
    }
    for (const ch of childrenByParent.get(rec.id) || []) {
      visit(ch);
    }
  };
  for (const r of roots) visit(r);
  return out;
}

export interface SubItemProgress {
  done: number;
  total: number;
  hasCompletionProp: boolean;
}

/**
 * Computes direct (or recursive) subtask completion progress for a parent record
 * using the Base's `status` (finished group) or `checkbox` property.
 */
export function computeSubItemProgress(
  children: NoteSummary[],
  base: Pick<BaseConfig, 'properties'>
): SubItemProgress {
  if (children.length === 0) {
    return { done: 0, total: 0, hasCompletionProp: false };
  }
  const statusProp = base.properties.find((p) => p.type === 'status');
  const checkProp = base.properties.find(
    (p) => p.type === 'checkbox' && (p.key === 'done' || p.key === 'completed' || true)
  );
  if (!statusProp && !checkProp) {
    return { done: 0, total: children.length, hasCompletionProp: false };
  }

  let done = 0;
  for (const child of children) {
    if (statusProp) {
      const rawStatus = String(child.frontmatter[statusProp.key] || '').trim();
      if (rawStatus && isStatusFinished(rawStatus, statusProp)) {
        done += 1;
        continue;
      }
    }
    if (checkProp && Boolean(child.frontmatter[checkProp.key]) === true) {
      done += 1;
    }
  }
  return { done, total: children.length, hasCompletionProp: true };
}

/**
 * Checks whether `draggedId` can be nested under `targetParentId` without creating a cycle.
 */
export function canReparentRecord(
  draggedId: string,
  targetParentId: string,
  parentByChildId: Map<string, string>
): boolean {
  if (!draggedId || !targetParentId || draggedId === targetParentId) return false;
  let curr: string | undefined = targetParentId;
  const seen = new Set<string>();
  while (curr) {
    if (curr === draggedId) return false;
    if (seen.has(curr)) return false;
    seen.add(curr);
    curr = parentByChildId.get(curr);
  }
  return true;
}

/**
 * Picks the default initial value for a `status` property when creating a new record
 * (always prefers a `not_started` option instead of accidentally picking `Done`).
 */
export function pickDefaultStatusValue(prop: BasePropertyDef): string | undefined {
  if (!prop.options || prop.options.length === 0) return undefined;
  const notStarted = prop.options.find((o) => {
    if (o.group) return o.group === 'not_started';
    const v = o.value.toLowerCase();
    return (
      v.includes('not started') ||
      v.includes('başlamadı') ||
      v.includes('todo') ||
      v.includes('to do') ||
      v.includes('backlog') ||
      v.includes('yapılacak')
    );
  });
  if (notStarted) return notStarted.value;
  const nonFinished = prop.options.find((o) => !isStatusFinished(o.value, prop));
  return nonFinished?.value ?? prop.options[0].value;
}

// ============================================================================
// Two-Way Relation Sync & Real Kalem Rollup Engine
// ============================================================================

export function resolveRelationTargetBase<
  T extends Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>,
>(relationTarget: string | undefined, allBases: T[]): T | undefined {
  if (!relationTarget || !relationTarget.trim()) return undefined;
  const lower = relationTarget.trim().toLowerCase();
  const noExt = lower.replace(/\.base$/i, '');
  return allBases.find((b) => {
    const idLower = b.id.toLowerCase();
    const idNoExt = idLower.replace(/\.base$/i, '');
    const folderLower = getBaseSourceFolder(b).toLowerCase();
    return (
      idLower === lower ||
      idNoExt === noExt ||
      b.name.toLowerCase() === lower ||
      (folderLower !== '' && folderLower === noExt)
    );
  });
}

export function hasNoteNameCollision(
  targetNote: Pick<NoteSummary, 'id' | 'name' | 'title'>,
  pool: Pick<NoteSummary, 'id' | 'name' | 'title'>[] = []
): boolean {
  const targetNameKey = normalizeNoteMatchKey(targetNote.name);
  const targetTitleKey = normalizeNoteMatchKey(targetNote.title);
  return pool.some((n) => {
    if (n.id === targetNote.id) return false;
    const nNameKey = normalizeNoteMatchKey(n.name);
    const nTitleKey = normalizeNoteMatchKey(n.title);
    return (
      (targetNameKey !== '' && (nNameKey === targetNameKey || nTitleKey === targetNameKey)) ||
      (targetTitleKey !== '' && (nNameKey === targetTitleKey || nTitleKey === targetTitleKey))
    );
  });
}

/**
 * Returns a relation reference string for `targetNote`.
 * Uses `targetNote.name` when unique for human readability, and falls back to
 * `targetNote.id` (full path) whenever another note shares the same name or title.
 */
export function getNoteRelationRef(
  targetNote: Pick<NoteSummary, 'id' | 'name' | 'title'>,
  pool: Pick<NoteSummary, 'id' | 'name' | 'title'>[] = []
): string {
  return hasNoteNameCollision(targetNote, pool) ? targetNote.id : targetNote.name;
}

export function resolveRelationTargetNote(
  rawRef: string,
  allNotes: NoteSummary[],
  targetFolder?: string
): NoteSummary | undefined {
  const refKey = normalizeNoteMatchKey(
    rawRef
      .trim()
      .replace(/^\[\[/, '')
      .replace(/\]\]$/, '')
      .split('|')[0]
      .trim()
  );
  if (!refKey) return undefined;

  const findInList = (notes: NoteSummary[]): NoteSummary | undefined =>
    notes.find((n) => normalizeNoteMatchKey(n.id) === refKey) ||
    notes.find((n) => normalizeNoteMatchKey(n.name) === refKey) ||
    notes.find((n) => normalizeNoteMatchKey(n.title) === refKey);

  if (targetFolder) {
    const inTarget = findInList(
      allNotes.filter(
        (n) => n.folder === targetFolder || n.folder.startsWith(`${targetFolder}/`)
      )
    );
    if (inTarget) return inTarget;
  }
  return findInList(allNotes);
}

export function resolveLinkedNotes(
  note: NoteSummary,
  relationProp: BasePropertyDef,
  allBases: Pick<BaseConfig, 'id' | 'name' | 'sourceFolder'>[],
  allNotes: NoteSummary[]
): NoteSummary[] {
  const rawList = toStringList(note.frontmatter[relationProp.key]);
  if (rawList.length === 0) return [];
  const targetFolder = relationProp.relationTarget
    ? resolveRelationFolder(relationProp.relationTarget, allBases)
    : '';
  const resolved: NoteSummary[] = [];
  const seen = new Set<string>();
  for (const ref of rawList) {
    const match = resolveRelationTargetNote(ref, allNotes, targetFolder);
    if (match && match.id !== note.id && !seen.has(match.id)) {
      seen.add(match.id);
      resolved.push(match);
    }
  }
  return resolved;
}

export interface PairedRelationTarget {
  targetBase: BaseConfig;
  pairedProp: BasePropertyDef;
}

/**
 * Finds the reciprocal relation property for Two-Way sync:
 * 1. Explicit `prop.pairedRelationKey` on the target Base (or same Base for self-relations)
 * 2. Automatic pairing for recognized self-relations (`parent_task` <-> `sub_task`) on the same Base
 */
export function findPairedRelation(
  sourceBase: BaseConfig,
  prop: BasePropertyDef,
  allBases: BaseConfig[]
): PairedRelationTarget | null {
  if (prop.type !== 'relation') return null;

  const isSelf = isSelfRelationProperty(prop, sourceBase, allBases);
  const targetBase = isSelf
    ? sourceBase
    : resolveRelationTargetBase(prop.relationTarget, allBases);
  if (!targetBase) return null;

  if (prop.pairedRelationKey) {
    const explicit = targetBase.properties.find(
      (p) => p.type === 'relation' && p.key === prop.pairedRelationKey
    );
    if (explicit && !(isSelf && explicit.key === prop.key)) {
      return { targetBase, pairedProp: explicit };
    }
  }

  // Also check if target Base has a property explicitly pointing back to this property
  const reverseExplicit = targetBase.properties.find(
    (p) =>
      p.type === 'relation' &&
      p.pairedRelationKey === prop.key &&
      !(isSelf && p.key === prop.key) &&
      (isSelf
        ? isSelfRelationProperty(p, sourceBase, allBases)
        : resolveRelationTargetBase(p.relationTarget, allBases)?.id === sourceBase.id)
  );
  if (reverseExplicit) {
    return { targetBase, pairedProp: reverseExplicit };
  }

  // Automatic pairing for paired self-relations (e.g. `parent_task` <-> `sub_task`)
  if (isSelf) {
    const dir = inferSubItemDirection(prop);
    const companion = sourceBase.properties.find(
      (p) =>
        p.key !== prop.key &&
        isSelfRelationProperty(p, sourceBase, allBases) &&
        ((dir === 'parent' && CHILDREN_PROP_RE.test(`${p.key} ${p.label}`)) ||
          (dir === 'children' && PARENT_PROP_RE.test(`${p.key} ${p.label}`)))
    );
    if (companion) {
      return { targetBase: sourceBase, pairedProp: companion };
    }
  }

  return null;
}

export interface TwoWayRelationSyncPatch {
  noteId: string;
  patch: Partial<NoteFrontmatter>;
}

/**
 * Computes reciprocal frontmatter patches on target notes whenever a record's
 * relation frontmatter values change (additions & removals).
 */
export function computeTwoWayRelationSyncPatches(
  sourceNote: Pick<NoteSummary, 'id' | 'name' | 'title' | 'folder'>,
  prevFrontmatter: NoteFrontmatter,
  nextFrontmatter: NoteFrontmatter,
  allBases: BaseConfig[],
  allNotes: NoteSummary[]
): TwoWayRelationSyncPatch[] {
  const sourceBase = allBases.find(
    (b) => getBaseSourceFolder(b) === sourceNote.folder
  );
  if (!sourceBase) return [];

  const patchesByNoteId = new Map<string, Partial<NoteFrontmatter>>();

  const queueUpdate = (
    targetNote: NoteSummary,
    pairedProp: BasePropertyDef,
    action: 'add' | 'remove'
  ) => {
    const pending = patchesByNoteId.get(targetNote.id) || {};
    const currentRaw =
      pairedProp.key in pending
        ? pending[pairedProp.key]
        : targetNote.frontmatter[pairedProp.key];
    const currentList = toStringList(currentRaw);
    const sourceIdKey = normalizeNoteMatchKey(sourceNote.id);
    const sourceHasCollision = hasNoteNameCollision(sourceNote, allNotes);
    const sourceKeys = sourceHasCollision
      ? new Set([sourceIdKey])
      : new Set([
          normalizeNoteMatchKey(sourceNote.name),
          normalizeNoteMatchKey(sourceNote.title),
          sourceIdKey,
        ]);
    const refToWrite = getNoteRelationRef(sourceNote, allNotes);

    const alreadyLinked = currentList.some((v) =>
      sourceKeys.has(normalizeNoteMatchKey(v))
    );
    const isMulti = Boolean(pairedProp.multiRelation) || Array.isArray(currentRaw) || currentList.length > 1;

    if (action === 'add') {
      if (alreadyLinked) return;
      const nextList = isMulti ? [...currentList, refToWrite] : [refToWrite];
      pending[pairedProp.key] = isMulti ? nextList : nextList[0];
      patchesByNoteId.set(targetNote.id, pending);
    } else {
      if (!alreadyLinked) return;
      const filtered = currentList.filter(
        (v) => !sourceKeys.has(normalizeNoteMatchKey(v))
      );
      if (filtered.length === 0) {
        pending[pairedProp.key] = null;
      } else {
        pending[pairedProp.key] = isMulti ? filtered : filtered[0];
      }
      patchesByNoteId.set(targetNote.id, pending);
    }
  };

  for (const prop of sourceBase.properties) {
    if (prop.type !== 'relation') continue;
    const paired = findPairedRelation(sourceBase, prop, allBases);
    if (!paired) continue;

    const prevRefs = toStringList(prevFrontmatter[prop.key]);
    const nextRefs = toStringList(nextFrontmatter[prop.key]);

    const targetFolder = getBaseSourceFolder(paired.targetBase);
    const prevIds = new Map<string, NoteSummary>();
    for (const ref of prevRefs) {
      const m = resolveRelationTargetNote(ref, allNotes, targetFolder);
      if (m && m.id !== sourceNote.id) prevIds.set(m.id, m);
    }
    const nextIds = new Map<string, NoteSummary>();
    for (const ref of nextRefs) {
      const m = resolveRelationTargetNote(ref, allNotes, targetFolder);
      if (m && m.id !== sourceNote.id) nextIds.set(m.id, m);
    }

    for (const [id, targetNote] of nextIds) {
      if (!prevIds.has(id)) {
        queueUpdate(targetNote, paired.pairedProp, 'add');
      }
    }
    for (const [id, targetNote] of prevIds) {
      if (!nextIds.has(id)) {
        queueUpdate(targetNote, paired.pairedProp, 'remove');
      }
    }
  }

  return Array.from(patchesByNoteId.entries()).map(([noteId, patch]) => ({
    noteId,
    patch,
  }));
}

export interface RollupResult {
  kind: 'values' | 'percent' | 'scalar' | 'empty';
  display: string;
  values?: string[];
  numeric?: number;
  targetProp?: BasePropertyDef;
}

function isStatusFinished(value: string, propDef?: BasePropertyDef): boolean {
  const opt = propDef?.options?.find(
    (o) => o.value.toLowerCase() === value.toLowerCase()
  );
  if (opt?.group) return opt.group === 'finished';
  const v = value.toLowerCase();
  return (
    v.includes('done') ||
    v.includes('finish') ||
    v.includes('complete') ||
    v.includes('tamam') ||
    v.includes('bitti')
  );
}

/**
 * Evaluates a Kalem-style Rollup property across linked records from a Relation column.
 */
export function evaluateRollup(
  note: NoteSummary,
  prop: BasePropertyDef,
  base: BaseConfig | undefined,
  allBases: BaseConfig[],
  allNotes: NoteSummary[]
): RollupResult {
  const relProp =
    base?.properties.find(
      (p) => p.type === 'relation' && p.key === prop.rollupRelationKey
    ) ||
    base?.properties.find((p) => p.type === 'relation');

  if (!relProp) {
    return { kind: 'empty', display: '' };
  }

  const linkedNotes = resolveLinkedNotes(note, relProp, allBases, allNotes);
  const calc: BaseRollupCalculation = prop.rollupCalculation || 'show_original';
  const targetPropKey = prop.rollupTargetProperty || 'title';

  const targetBase = isSelfRelationProperty(relProp, base || { id: '', name: '', sourceFolder: '' }, allBases)
    ? base
    : resolveRelationTargetBase(relProp.relationTarget, allBases);
  const targetPropDef =
    targetPropKey === 'title'
      ? undefined
      : targetBase?.properties.find((p) => p.key === targetPropKey);

  if (calc === 'count_all') {
    return {
      kind: 'scalar',
      display: String(linkedNotes.length),
      numeric: linkedNotes.length,
      targetProp: targetPropDef,
    };
  }

  if (linkedNotes.length === 0) {
    if (calc === 'percent_checked' || calc === 'percent_empty' || calc === 'percent_not_empty') {
      return { kind: 'percent', display: '%0', numeric: 0, targetProp: targetPropDef };
    }
    if (calc === 'count_checked' || calc === 'count_values' || calc === 'count_unique' || calc === 'count_empty' || calc === 'count_not_empty') {
      return { kind: 'scalar', display: '0', numeric: 0, targetProp: targetPropDef };
    }
    return { kind: 'empty', display: '', targetProp: targetPropDef };
  }

  const rawValues = linkedNotes.map((n) =>
    getRawPropertyValue(n, targetPropKey, targetPropDef)
  );
  const nonEmptyValues = rawValues.filter((v) => !isRawValueEmpty(v));
  const flatStrings: string[] = [];
  for (const v of nonEmptyValues) {
    if (Array.isArray(v)) {
      for (const item of v) {
        const s = String(item).trim();
        if (s) flatStrings.push(s);
      }
    } else if (typeof v === 'boolean') {
      flatStrings.push(v ? '✓' : '—');
    } else {
      const s = String(v).trim();
      if (s) flatStrings.push(s);
    }
  }

  if (calc === 'show_original') {
    return {
      kind: flatStrings.length > 0 ? 'values' : 'empty',
      display: flatStrings.join(', '),
      values: flatStrings,
      targetProp: targetPropDef,
    };
  }

  if (calc === 'show_unique') {
    const uniq: string[] = [];
    const seen = new Set<string>();
    for (const s of flatStrings) {
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        uniq.push(s);
      }
    }
    return {
      kind: uniq.length > 0 ? 'values' : 'empty',
      display: uniq.join(', '),
      values: uniq,
      targetProp: targetPropDef,
    };
  }

  if (calc === 'count_checked' || calc === 'percent_checked') {
    const checkedCount = rawValues.filter((v) => {
      if (typeof v === 'boolean') return v === true;
      if (targetPropDef?.type === 'status' && typeof v === 'string') {
        return isStatusFinished(v, targetPropDef);
      }
      return String(v).toLowerCase() === 'true';
    }).length;
    if (calc === 'count_checked') {
      return {
        kind: 'scalar',
        display: `${checkedCount}/${linkedNotes.length}`,
        numeric: checkedCount,
        targetProp: targetPropDef,
      };
    }
    const pct = Math.round((checkedCount / linkedNotes.length) * 100);
    return {
      kind: 'percent',
      display: `%${pct}`,
      numeric: pct,
      targetProp: targetPropDef,
    };
  }

  // Delegate standard aggregations to computeColumnCalculation
  const syntheticProp: BasePropertyDef = targetPropDef || {
    key: targetPropKey,
    label: targetPropKey,
    type: targetPropKey === 'title' ? 'text' : 'text',
  };
  const computed = computeColumnCalculation(
    linkedNotes,
    syntheticProp,
    calc as BaseCalculationType
  );
  const numeric = Number(computed.replace(/[^0-9.-]/g, ''));
  const isPct = calc === 'percent_empty' || calc === 'percent_not_empty';
  return {
    kind: computed && computed !== '—' ? (isPct ? 'percent' : 'scalar') : 'empty',
    display: computed === '—' ? '' : computed,
    numeric: Number.isFinite(numeric) ? numeric : undefined,
    targetProp: targetPropDef,
  };
}

/**
 * Renames an option inside a property's options list.
 * If another option already has `newValue`, merges cleanly without duplicates.
 */
export function renameOptionInList(
  options: BaseOption[],
  oldValue: string,
  rawNewValue: string
): { nextOptions: BaseOption[]; newValue: string; renamed: boolean } {
  const newValue = rawNewValue.trim();
  if (!newValue || newValue === oldValue) {
    return { nextOptions: options, newValue: oldValue, renamed: false };
  }
  const hasOld = options.some((o) => o.value === oldValue);
  if (!hasOld) {
    return { nextOptions: options, newValue: oldValue, renamed: false };
  }
  const duplicateTarget = options.some(
    (o) => o.value !== oldValue && o.value === newValue
  );
  const nextOptions = duplicateTarget
    ? options.filter((o) => o.value !== oldValue)
    : options.map((o) => (o.value === oldValue ? { ...o, value: newValue } : o));
  return { nextOptions, newValue, renamed: true };
}

/**
 * Updates a BaseConfig when an option is renamed: updates the property's options list
 * as well as any view filters or collapsedGroups referencing the old option value.
 */
export function renameOptionInBaseConfig(
  base: BaseConfig,
  propKey: string,
  nextOptions: BaseOption[],
  oldValue: string,
  newValue: string
): BaseConfig {
  return {
    ...base,
    properties: base.properties.map((p) =>
      p.key === propKey ? { ...p, options: nextOptions } : p
    ),
    views: base.views.map((view) => {
      const remapFilter = (f: BaseFilterRule): BaseFilterRule => {
        if (f.property !== propKey) return f;
        const nextSingle = f.value === oldValue ? newValue : f.value;
        const hasValues = Array.isArray(f.values) && f.values.length > 0;
        if (!hasValues) {
          return nextSingle !== f.value ? { ...f, value: nextSingle } : f;
        }
        const mappedValues = Array.from(
          new Set(f.values!.map((v) => (v === oldValue ? newValue : v)))
        );
        return {
          ...f,
          value: mappedValues[0] || '',
          values: mappedValues,
        };
      };
      return {
        ...view,
        filters: view.filters.map(remapFilter),
        ...(view.advancedFilters
          ? {
              advancedFilters: {
                ...view.advancedFilters,
                rules: view.advancedFilters.rules.map(remapFilter),
              },
            }
          : {}),
      };
    }),
  };
}

/**
 * Computes frontmatter patches for all notes referencing `oldValue` in `propKey`,
 * supporting both single-value (select/status/priority) and array (multi_select) properties.
 */
export function computeOptionRenameNotePatches(
  notes: NoteSummary[],
  propKey: string,
  propType: BasePropertyType,
  oldValue: string,
  newValue: string
): { noteId: string; patch: Partial<NoteFrontmatter> }[] {
  const trimmed = newValue.trim();
  if (!trimmed || trimmed === oldValue) return [];

  const patches: { noteId: string; patch: Partial<NoteFrontmatter> }[] = [];
  for (const n of notes) {
    const raw = n.frontmatter[propKey];
    if (propType === 'multi_select') {
      if (Array.isArray(raw)) {
        if (!raw.some((item) => String(item) === oldValue)) continue;
        const seen = new Set<string>();
        const nextArr: string[] = [];
        for (const item of raw) {
          const str = String(item);
          const replaced = str === oldValue ? trimmed : str;
          if (!seen.has(replaced)) {
            seen.add(replaced);
            nextArr.push(replaced);
          }
        }
        patches.push({ noteId: n.id, patch: { [propKey]: nextArr } });
      } else if (typeof raw === 'string' && raw.trim() === oldValue) {
        patches.push({ noteId: n.id, patch: { [propKey]: [trimmed] } });
      }
    } else if (propType === 'tags') {
      const targetKey = 'tags';
      const raw = n.frontmatter[targetKey];
      const existing = toStringList(raw);
      const oldClean = normalizeTagToken(oldValue);
      const newClean = normalizeTagToken(trimmed);
      if (!oldClean || !newClean) continue;
      if (!existing.some((item) => normalizeTagToken(item).toLowerCase() === oldClean.toLowerCase())) continue;
      const seen = new Set<string>();
      const nextArr: string[] = [];
      for (const item of existing) {
        const cleanItem = normalizeTagToken(item);
        const replaced =
          cleanItem.toLowerCase() === oldClean.toLowerCase() ? newClean : cleanItem;
        if (!replaced) continue;
        const key = replaced.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          nextArr.push(replaced);
        }
      }
      patches.push({ noteId: n.id, patch: { [targetKey]: nextArr } });
    } else if (typeof raw === 'string' && raw === oldValue) {
      patches.push({ noteId: n.id, patch: { [propKey]: trimmed } });
    }
  }
  return patches;
}

const READONLY_FILTER_PROP_TYPES = new Set<BasePropertyType>([
  'formula',
  'rollup',
  'created_time',
  'last_edited_time',
  'created_by',
  'last_edited_by',
  'button',
  'id',
]);

export interface NewRecordFromFiltersResult {
  title: string;
  frontmatter: NoteFrontmatter;
}

function resolveChoiceOptionValue(
  rawValue: string,
  options: BaseOption[] | undefined,
  operator: 'equals' | 'contains'
): string {
  const trimmed = rawValue.trim();
  if (!trimmed || !options || options.length === 0) return trimmed;
  const lower = trimmed.toLowerCase();
  const exact = options.find((o) => o.value.toLowerCase() === lower);
  if (exact) return exact.value;
  if (operator === 'contains') {
    const partial = options.find((o) => o.value.toLowerCase().includes(lower));
    if (partial) return partial.value;
  }
  return trimmed;
}

function violatesNegativeStringRules(
  candidate: string,
  rules: BaseFilterRule[]
): boolean {
  const lower = candidate.toLowerCase();
  for (const r of rules) {
    if (r.operator !== 'not_equals' && r.operator !== 'not_contains') continue;
    const targets = getFilterRuleValues(r).map((v) => v.toLowerCase());
    const effective = targets.length > 0 ? targets : [r.value.trim().toLowerCase()];
    for (const target of effective) {
      if (r.operator === 'not_equals' && lower === target) return true;
      if (r.operator === 'not_contains' && target && lower.includes(target)) return true;
    }
  }
  return false;
}

/**
 * Computes initial `title` and `frontmatter` for a newly created Base record so that it
 * automatically satisfies the active view's filters (Kalem-style filter-aware record creation).
 *
 * Precedence:
 * 1. Base property defaults (`status` -> not_started default, `checkbox` -> false)
 * 2. Active view filters (grouped by property so multi-rule combinations work together)
 * 3. Explicit caller overrides (e.g. Board column, Table/List group, Calendar day, Sub-item parent)
 */
export function buildNewRecordFromFilters(
  properties: BasePropertyDef[],
  filters: BaseFilterRule[],
  overrides: Partial<NoteFrontmatter> = {},
  customTitle?: string,
  fallbackTitle = 'New Page',
  advancedFilters?: BaseFilterGroup
): NewRecordFromFiltersResult {
  const propMap = new Map(properties.map((p) => [p.key, p]));
  const frontmatter: NoteFrontmatter = {};

  // 1. Base property defaults
  for (const prop of properties) {
    if (prop.type === 'status') {
      const defStatus = pickDefaultStatusValue(prop);
      if (defStatus) frontmatter[prop.key] = defStatus;
    } else if (prop.type === 'checkbox') {
      frontmatter[prop.key] = false;
    }
  }

  // Group rules by property key while preserving order.
  // For an advanced filter group: include all rules if combinator === 'and', or the first rule if 'or'.
  const effectiveRules: BaseFilterRule[] = [...filters];
  if (advancedFilters && advancedFilters.rules.length > 0) {
    if (advancedFilters.combinator === 'or') {
      effectiveRules.push(advancedFilters.rules[0]);
    } else {
      effectiveRules.push(...advancedFilters.rules);
    }
  }

  const rulesByProp = new Map<string, BaseFilterRule[]>();
  for (const rule of effectiveRules) {
    if (!rule.property) continue;
    const list = rulesByProp.get(rule.property) || [];
    list.push(rule);
    rulesByProp.set(rule.property, list);
  }

  // 2. Apply active view filters
  let derivedTitle = customTitle?.trim() || '';

  const titleRules = rulesByProp.get('title');
  if (!derivedTitle && titleRules && titleRules.length > 0) {
    const equalsRule = [...titleRules]
      .reverse()
      .find((r) => r.operator === 'equals' && r.value.trim() !== '');
    if (equalsRule) {
      derivedTitle = equalsRule.value.trim();
    } else {
      for (const r of titleRules) {
        if (r.operator === 'contains' && r.value.trim() !== '') {
          const val = r.value.trim();
          if (!derivedTitle) {
            derivedTitle = val;
          } else if (!derivedTitle.toLowerCase().includes(val.toLowerCase())) {
            derivedTitle = `${derivedTitle} ${val}`;
          }
        }
      }
    }

    if (!derivedTitle) {
      const candidates = [fallbackTitle, 'Untitled', 'Page', 'Item'];
      const valid = candidates.find(
        (c) => !violatesNegativeStringRules(c, titleRules)
      );
      derivedTitle = valid || fallbackTitle;
    }
  }

  for (const [propKey, rules] of rulesByProp.entries()) {
    if (propKey === 'title') continue;
    const prop = propMap.get(propKey);
    if (prop && READONLY_FILTER_PROP_TYPES.has(prop.type)) continue;

    // `tags` property reads from `note.tags` which is parsed from `frontmatter.tags`
    const targetKey = prop?.type === 'tags' ? 'tags' : propKey;

    if (rules.some((r) => r.operator === 'is_empty')) {
      delete frontmatter[targetKey];
      continue;
    }

    const hasIsNotEmpty = rules.some((r) => r.operator === 'is_not_empty');

    if (prop?.type === 'checkbox') {
      for (const r of rules) {
        if (r.operator === 'equals') {
          const v = r.value.trim().toLowerCase();
          frontmatter[targetKey] = !(v === 'false' || v === '0' || v === '');
        } else if (r.operator === 'not_equals') {
          const v = r.value.trim().toLowerCase();
          frontmatter[targetKey] = v === 'false' || v === '0' || v === '';
        }
      }
      continue;
    }

    if (
      prop?.type === 'multi_select' ||
      prop?.type === 'tags' ||
      (prop?.type === 'relation' && prop.multiRelation) ||
      prop?.type === 'files'
    ) {
      const collected: string[] = [];
      const seen = new Set<string>();
      for (const r of rules) {
        if (r.operator === 'equals' || r.operator === 'contains') {
          const op = r.operator;
          const vals = getFilterRuleValues(r);
          if (vals.length === 0) continue;
          const pickedRaw =
            vals.find((candidate) => {
              const cleaned =
                prop.type === 'tags'
                  ? candidate.replace(/^#/, '').trim()
                  : prop.type === 'multi_select'
                    ? resolveChoiceOptionValue(candidate, prop.options, op)
                    : candidate;
              return cleaned && !violatesNegativeStringRules(cleaned, rules);
            }) || vals[0];
          let val = pickedRaw.trim();
          if (prop.type === 'tags') {
            val = val.replace(/^#/, '').trim();
          } else if (prop.type === 'multi_select') {
            val = resolveChoiceOptionValue(val, prop.options, op);
          }
          if (!val) continue;
          const lower = val.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            collected.push(val);
          }
        }
      }
      if (collected.length > 0) {
        frontmatter[targetKey] = collected;
      } else if (hasIsNotEmpty && prop.options && prop.options.length > 0) {
        const picked = prop.options.find(
          (o) => !violatesNegativeStringRules(o.value, rules)
        );
        if (picked) frontmatter[targetKey] = [picked.value];
      }
      continue;
    }

    if (prop?.type === 'number') {
      const eqRule = [...rules]
        .reverse()
        .find((r) => r.operator === 'equals' && r.value.trim() !== '');
      if (eqRule) {
        const parsed = Number(eqRule.value.trim());
        if (Number.isFinite(parsed)) {
          frontmatter[targetKey] = parsed;
          continue;
        }
      }

      let maxGt: number | null = null;
      let minLt: number | null = null;
      for (const r of rules) {
        if (r.value.trim() === '') continue;
        const n = Number(r.value.trim());
        if (!Number.isFinite(n)) continue;
        if (r.operator === 'gt') {
          maxGt = maxGt === null ? n : Math.max(maxGt, n);
        } else if (r.operator === 'lt') {
          minLt = minLt === null ? n : Math.min(minLt, n);
        }
      }

      if (maxGt !== null && minLt !== null) {
        if (maxGt < minLt) {
          const nextInt = Math.floor(maxGt) + 1;
          frontmatter[targetKey] =
            nextInt < minLt
              ? nextInt
              : Math.round(((maxGt + minLt) / 2) * 100) / 100;
        }
      } else if (maxGt !== null) {
        frontmatter[targetKey] = Math.floor(maxGt) + 1;
      } else if (minLt !== null) {
        frontmatter[targetKey] = Math.ceil(minLt) - 1;
      } else if (hasIsNotEmpty) {
        const zeroExcluded = rules.some(
          (r) => r.operator === 'not_equals' && Number(r.value.trim()) === 0
        );
        frontmatter[targetKey] = zeroExcluded ? 1 : 0;
      }
      continue;
    }

    if (
      prop?.type === 'status' ||
      prop?.type === 'select' ||
      prop?.type === 'priority' ||
      prop?.type === 'person'
    ) {
      const posRule = [...rules]
        .reverse()
        .find(
          (r) =>
            (r.operator === 'equals' || r.operator === 'contains') &&
            getFilterRuleValues(r).length > 0
        );
      if (posRule) {
        const candidates = getFilterRuleValues(posRule).map((v) =>
          resolveChoiceOptionValue(
            v,
            prop.options,
            posRule.operator as 'equals' | 'contains'
          )
        );
        const nonViolating = candidates.filter(
          (c) => !violatesNegativeStringRules(c, rules)
        );
        const preferred =
          prop.type === 'status'
            ? nonViolating.find((c) => !isStatusFinished(c, prop)) ||
              nonViolating[0] ||
              candidates[0]
            : nonViolating[0] || candidates[0];
        if (preferred) {
          frontmatter[targetKey] = preferred;
        }
        continue;
      }

      const currentVal =
        typeof frontmatter[targetKey] === 'string'
          ? String(frontmatter[targetKey])
          : '';
      const currentViolates =
        currentVal !== '' && violatesNegativeStringRules(currentVal, rules);

      if (currentViolates || (!currentVal && hasIsNotEmpty)) {
        const opts = prop.options || [];
        const nonViolating = opts.filter(
          (o) => !violatesNegativeStringRules(o.value, rules)
        );
        if (nonViolating.length > 0) {
          const preferred =
            prop.type === 'status'
              ? nonViolating.find((o) => !isStatusFinished(o.value, prop)) ||
                nonViolating[0]
              : nonViolating[0];
          frontmatter[targetKey] = preferred.value;
        } else if (currentViolates) {
          delete frontmatter[targetKey];
        }
      }
      continue;
    }

    if (prop?.type === 'date') {
      const posRule = [...rules]
        .reverse()
        .find(
          (r) =>
            (r.operator === 'equals' ||
              r.operator === 'contains' ||
              r.operator === 'gte' ||
              r.operator === 'lte') &&
            r.value.trim() !== ''
        );
      if (posRule) {
        const resolved = resolveDateFilterRange(posRule.value);
        frontmatter[targetKey] = resolved ? resolved.start : posRule.value.trim();
      } else if (hasIsNotEmpty) {
        frontmatter[targetKey] = toLocalIsoDate(new Date());
      }
      continue;
    }

    if (prop?.type === 'relation') {
      const collected: string[] = [];
      const seen = new Set<string>();
      for (const r of rules) {
        if (r.operator === 'equals' || r.operator === 'contains') {
          const vals = getFilterRuleValues(r);
          if (vals.length === 0) continue;
          const picked =
            vals.find((v) => !violatesNegativeStringRules(v, rules)) || vals[0];
          const val = picked.trim();
          const lower = val.toLowerCase();
          if (val && !seen.has(lower)) {
            seen.add(lower);
            collected.push(val);
          }
        }
      }
      if (collected.length === 1) {
        frontmatter[targetKey] = collected[0];
      } else if (collected.length > 1) {
        frontmatter[targetKey] = collected;
      }
      continue;
    }

    // Generic text / url / email / phone / place / unknown property
    const eqRule = [...rules]
      .reverse()
      .find((r) => r.operator === 'equals' && r.value.trim() !== '');
    if (eqRule) {
      frontmatter[targetKey] = eqRule.value.trim();
    } else {
      let combined = '';
      for (const r of rules) {
        if (r.operator === 'contains' && r.value.trim() !== '') {
          const val = r.value.trim();
          if (!combined) {
            combined = val;
          } else if (!combined.toLowerCase().includes(val.toLowerCase())) {
            combined = `${combined} ${val}`;
          }
        }
      }
      if (combined) {
        frontmatter[targetKey] = combined;
      }
    }
  }

  // 3. Merge explicit caller overrides (Board column, Table/List group, Calendar date, Sub-item parent)
  for (const [key, val] of Object.entries(overrides)) {
    if (val === undefined) continue;
    if (val === null) {
      delete frontmatter[key];
      continue;
    }
    const existing = frontmatter[key];
    if (Array.isArray(val) && Array.isArray(existing)) {
      const merged = [...existing];
      const seen = new Set(merged.map((v) => String(v).toLowerCase()));
      for (const item of val) {
        const str = String(item).trim();
        if (str && !seen.has(str.toLowerCase())) {
          seen.add(str.toLowerCase());
          merged.push(str);
        }
      }
      frontmatter[key] = merged;
    } else {
      frontmatter[key] = val;
    }
  }

  return {
    title: derivedTitle || fallbackTitle,
    frontmatter,
  };
}

const BASE_OPTION_COLOR_CYCLE = [
  'blue',
  'ochre',
  'slate',
  'crimson',
  'plum',
  'terracotta',
  'sage',
  'pink',
  'brown',
];

function deterministicOptionColor(value: string): string {
  const clean = normalizeTagToken(value).toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  }
  return BASE_OPTION_COLOR_CYCLE[Math.abs(hash) % BASE_OPTION_COLOR_CYCLE.length];
}

export interface PropertyTypeConversionResult {
  nextProp: BasePropertyDef;
  notePatches: { noteId: string; patch: Partial<NoteFrontmatter> }[];
}

/**
 * Converts a Base property definition to `nextType` and computes frontmatter patches
 * for affected notes (e.g. converting `select` / `multi_select` values into `tags`,
 * or `tags` / `multi_select` into `select`).
 */
export function computePropertyTypeConversion(
  prop: BasePropertyDef,
  nextType: BasePropertyType,
  notes: NoteSummary[]
): PropertyTypeConversionResult {
  const nextProp: BasePropertyDef = {
    ...prop,
    type: nextType,
  };
  const notePatches: { noteId: string; patch: Partial<NoteFrontmatter> }[] = [];

  if (nextType === prop.type) {
    return { nextProp, notePatches };
  }

  // 1. Converting any choice/text property -> `tags`
  if (nextType === 'tags') {
    if (prop.options && prop.options.length > 0) {
      const seenOpts = new Set<string>();
      const normalizedOpts: BaseOption[] = [];
      for (const opt of prop.options) {
        const cleanVal = normalizeTagToken(opt.value);
        if (!cleanVal) continue;
        const lower = cleanVal.toLowerCase();
        if (seenOpts.has(lower)) continue;
        seenOpts.add(lower);
        normalizedOpts.push({ value: cleanVal, color: opt.color });
      }
      nextProp.options = normalizedOpts;
    }

    for (const n of notes) {
      const rawSource = n.frontmatter[prop.key];
      const sourceVals = toStringList(rawSource)
        .map(normalizeTagToken)
        .filter(Boolean);
      const existingTags = toStringList(n.frontmatter.tags)
        .map(normalizeTagToken)
        .filter(Boolean);

      if (prop.key === 'tags') {
        // Normalize existing frontmatter.tags to clean array if needed
        const seen = new Set<string>();
        const cleaned: string[] = [];
        for (const t of existingTags) {
          const lower = t.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            cleaned.push(t);
          }
        }
        const prevArr = Array.isArray(rawSource)
          ? rawSource.map(String)
          : typeof rawSource === 'string'
            ? [rawSource]
            : [];
        if (
          cleaned.length !== prevArr.length ||
          cleaned.some((v, idx) => v !== prevArr[idx])
        ) {
          notePatches.push({
            noteId: n.id,
            patch: { tags: cleaned },
          });
        }
        continue;
      }

      if (sourceVals.length === 0 && rawSource === undefined) continue;

      const patch: Partial<NoteFrontmatter> = {};
      if (sourceVals.length > 0) {
        const seen = new Set<string>();
        const merged: string[] = [];
        for (const t of [...existingTags, ...sourceVals]) {
          const lower = t.toLowerCase();
          if (!seen.has(lower)) {
            seen.add(lower);
            merged.push(t);
          }
        }
        patch.tags = merged;
      }
      if (rawSource !== undefined) {
        patch[prop.key] = null;
      }
      if (Object.keys(patch).length > 0) {
        notePatches.push({ noteId: n.id, patch });
      }
    }

    return { nextProp, notePatches };
  }

  // 2. Converting `tags` -> `multi_select` or `select`
  if (prop.type === 'tags' && (nextType === 'multi_select' || nextType === 'select')) {
    const mergedOpts: BaseOption[] = [...(prop.options || [])];
    const seenOpts = new Set(mergedOpts.map((o) => o.value.toLowerCase()));

    for (const n of notes) {
      const noteTags = (n.tags || []).map(normalizeTagToken).filter(Boolean);
      for (const t of noteTags) {
        const lower = t.toLowerCase();
        if (!seenOpts.has(lower)) {
          seenOpts.add(lower);
          mergedOpts.push({ value: t, color: deterministicOptionColor(t) });
        }
      }

      if (nextType === 'multi_select') {
        if (prop.key !== 'tags' && noteTags.length > 0 && n.frontmatter[prop.key] === undefined) {
          notePatches.push({ noteId: n.id, patch: { [prop.key]: noteTags } });
        }
      } else {
        // nextType === 'select'
        const first = noteTags[0] ?? null;
        if (first !== null || n.frontmatter[prop.key] !== undefined) {
          if (n.frontmatter[prop.key] !== first) {
            notePatches.push({ noteId: n.id, patch: { [prop.key]: first } });
          }
        }
      }
    }

    if (mergedOpts.length > 0) {
      nextProp.options = mergedOpts;
    }
    return { nextProp, notePatches };
  }

  // 3. Converting `select` <-> `multi_select`
  if (prop.type === 'select' && nextType === 'multi_select') {
    for (const n of notes) {
      const raw = n.frontmatter[prop.key];
      if (typeof raw === 'string' && raw.trim()) {
        notePatches.push({ noteId: n.id, patch: { [prop.key]: [raw.trim()] } });
      }
    }
    return { nextProp, notePatches };
  }

  if (prop.type === 'multi_select' && nextType === 'select') {
    for (const n of notes) {
      const raw = n.frontmatter[prop.key];
      if (Array.isArray(raw)) {
        const list = toStringList(raw);
        notePatches.push({
          noteId: n.id,
          patch: { [prop.key]: list[0] ?? null },
        });
      }
    }
    return { nextProp, notePatches };
  }

  return { nextProp, notePatches };
}

/**
 * Prunes deleted record IDs from a view's persisted `boardCardOrder` and `tableRowOrder`.
 * Any ID not present in `validIds` is removed so deleted files never linger in Base configs.
 */
export function pruneDeletedRecordIdsFromView(
  view: BaseViewConfig,
  validIds: Set<string>
): { view: BaseViewConfig; changed: boolean } {
  let changed = false;
  let nextView = view;

  if (view.boardCardOrder && typeof view.boardCardOrder === 'object') {
    const nextOrder: Record<string, string[]> = {};
    for (const [groupKey, ids] of Object.entries(view.boardCardOrder)) {
      if (!Array.isArray(ids)) {
        changed = true;
        continue;
      }
      const filtered = ids.filter((id) => validIds.has(id));
      if (filtered.length !== ids.length) {
        changed = true;
      }
      if (filtered.length > 0) {
        nextOrder[groupKey] = filtered;
      } else if (ids.length > 0) {
        changed = true;
      }
    }
    if (changed) {
      nextView = {
        ...nextView,
        boardCardOrder: Object.keys(nextOrder).length > 0 ? nextOrder : undefined,
      };
    }
  }

  if (Array.isArray(view.tableRowOrder) && view.tableRowOrder.length > 0) {
    const filteredRows = view.tableRowOrder.filter((id) => validIds.has(id));
    if (filteredRows.length !== view.tableRowOrder.length) {
      changed = true;
      nextView = {
        ...nextView,
        tableRowOrder: filteredRows.length > 0 ? filteredRows : undefined,
      };
    }
  }

  return { view: nextView, changed };
}

export function pruneDeletedRecordIdsFromBase(
  base: BaseConfig,
  validIds: Set<string>
): { base: BaseConfig; changed: boolean } {
  let changed = false;
  const nextViews = base.views.map((v) => {
    const res = pruneDeletedRecordIdsFromView(v, validIds);
    if (res.changed) changed = true;
    return res.view;
  });
  return changed ? { base: { ...base, views: nextViews }, changed: true } : { base, changed: false };
}

export function remapRecordIdInView(
  view: BaseViewConfig,
  oldId: string,
  newId: string
): { view: BaseViewConfig; changed: boolean } {
  if (!oldId || !newId || oldId === newId) return { view, changed: false };
  let changed = false;
  let nextView = view;

  if (view.boardCardOrder && typeof view.boardCardOrder === 'object') {
    const nextOrder: Record<string, string[]> = {};
    for (const [groupKey, ids] of Object.entries(view.boardCardOrder)) {
      if (!Array.isArray(ids)) continue;
      let colChanged = false;
      const mapped = ids.map((id) => {
        if (id === oldId) {
          colChanged = true;
          return newId;
        }
        return id;
      });
      if (colChanged) changed = true;
      nextOrder[groupKey] = Array.from(new Set(mapped));
    }
    if (changed) {
      nextView = { ...nextView, boardCardOrder: nextOrder };
    }
  }

  if (Array.isArray(view.tableRowOrder) && view.tableRowOrder.length > 0) {
    let rowChanged = false;
    const mappedRows = view.tableRowOrder.map((id) => {
      if (id === oldId) {
        rowChanged = true;
        return newId;
      }
      return id;
    });
    if (rowChanged) {
      changed = true;
      nextView = { ...nextView, tableRowOrder: Array.from(new Set(mappedRows)) };
    }
  }

  return { view: nextView, changed };
}

export function remapRecordIdInBase(
  base: BaseConfig,
  oldId: string,
  newId: string
): { base: BaseConfig; changed: boolean } {
  let changed = false;
  const nextViews = base.views.map((v) => {
    const res = remapRecordIdInView(v, oldId, newId);
    if (res.changed) changed = true;
    return res.view;
  });
  return changed ? { base: { ...base, views: nextViews }, changed: true } : { base, changed: false };
}

/**
 * Finds the best matching .base config for a given baseId or target folder.
 */
export function findMatchingBaseForUnresolvedRecord<
  T extends Pick<BaseConfig, 'id' | 'filePath' | 'sourceFolder' | 'systemKind'>,
>(bases: T[], folder: string, baseId?: string): T | undefined {
  const fileBases = bases.filter(
    (b) => b.systemKind !== 'members' && Boolean(b.filePath || isBaseFilePath(b.id))
  );
  if (baseId) {
    const byId = fileBases.find((b) => b.id === baseId || b.filePath === baseId);
    if (byId) return byId;
  }
  const cleanFolder = (folder || '').replace(/^\/+|\/+$/g, '');
  const exact = fileBases.find((b) => getBaseSourceFolder(b) === cleanFolder);
  if (exact) return exact;
  if (cleanFolder) {
    let best: T | undefined;
    let bestLen = -1;
    for (const b of fileBases) {
      const src = getBaseSourceFolder(b);
      if (src && cleanFolder.startsWith(`${src}/`) && src.length > bestLen) {
        best = b;
        bestLen = src.length;
      }
    }
    if (best) return best;
  }
  return fileBases.find((b) => getBaseSourceFolder(b) === '');
}
