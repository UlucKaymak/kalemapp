import type {
  FrontmatterValue,
  NoteFrontmatter,
  ResolvedLocale,
} from '@shared/types';

export interface FrontmatterFieldDelta {
  key: string;
  /** `undefined` means the key did not exist before the edit. */
  before: FrontmatterValue | undefined;
  /** `undefined` means the key was removed/cleared by the edit. */
  after: FrontmatterValue | undefined;
}

export interface FrontmatterUndoEntry {
  noteId: string;
  noteTitle: string;
  deltas: FrontmatterFieldDelta[];
  timestamp: number;
}

/**
 * Keys managed automatically on every save (e.g. auto-author stamping) that should
 * not by themselves create a frontmatter undo entry during pure body text edits.
 */
const DEFAULT_IGNORED_KEYS = new Set(['last_edited_by']);

function cloneValue<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object') {
    return value;
  }
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

function normalizeValue(
  value: FrontmatterValue | undefined
): FrontmatterValue | undefined {
  if (value === null || value === undefined) return undefined;
  return value;
}

function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

function areValuesEqual(
  a: FrontmatterValue | undefined,
  b: FrontmatterValue | undefined
): boolean {
  const na = normalizeValue(a);
  const nb = normalizeValue(b);
  if (na === nb) return true;
  if (na === undefined || nb === undefined) return false;
  if (typeof na !== typeof nb) return false;
  if (typeof na !== 'object') return false;
  return stableStringify(na) === stableStringify(nb);
}

/**
 * Computes field-level frontmatter diffs between `before` and `after`.
 * Treats `null` and `undefined` uniformly as absent keys and ignores auto-managed
 * metadata keys (like `last_edited_by`) unless overridden.
 */
export function computeFrontmatterDeltas(
  before: NoteFrontmatter | undefined,
  after: NoteFrontmatter | undefined,
  options?: { ignoredKeys?: Iterable<string> }
): FrontmatterFieldDelta[] {
  const prev = before ?? {};
  const next = after ?? {};
  const ignored = options?.ignoredKeys
    ? new Set(options.ignoredKeys)
    : DEFAULT_IGNORED_KEYS;

  const allKeys = new Set<string>([...Object.keys(prev), ...Object.keys(next)]);
  const deltas: FrontmatterFieldDelta[] = [];

  for (const key of allKeys) {
    if (ignored.has(key)) continue;
    const prevVal = normalizeValue(prev[key]);
    const nextVal = normalizeValue(next[key]);
    if (areValuesEqual(prevVal, nextVal)) continue;
    deltas.push({
      key,
      before: cloneValue(prevVal),
      after: cloneValue(nextVal),
    });
  }

  return deltas;
}

/**
 * Applies `deltas` in either `'undo'` or `'redo'` direction on top of the note's
 * current frontmatter, preserving unrelated keys untouched.
 */
export function applyFrontmatterDeltas(
  current: NoteFrontmatter,
  deltas: FrontmatterFieldDelta[],
  direction: 'undo' | 'redo'
): NoteFrontmatter {
  const next: NoteFrontmatter = cloneValue(current ?? {});
  for (const delta of deltas) {
    const targetVal = direction === 'undo' ? delta.before : delta.after;
    if (targetVal === undefined || targetVal === null) {
      delete next[delta.key];
    } else {
      next[delta.key] = cloneValue(targetVal);
    }
  }
  return next;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'image',
  'range',
  'color',
  'hidden',
]);

/**
 * Returns true if the focused DOM element accepts native text editing (and should
 * therefore handle Cmd/Ctrl+Z natively rather than triggering frontmatter undo).
 * Checkboxes, buttons, and non-editable surfaces return false.
 */
export function isTextEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName?.toUpperCase();
  if (tag === 'TEXTAREA') {
    const ta = el as HTMLTextAreaElement;
    return !ta.readOnly && !ta.disabled;
  }
  if (tag === 'INPUT') {
    const input = el as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(type)) return false;
    return !input.readOnly && !input.disabled;
  }
  if ((el as HTMLElement).isContentEditable) {
    return true;
  }
  return false;
}

function formatDeltaValue(value: unknown, locale: ResolvedLocale): string {
  const isEn = locale === 'en';
  if (value === undefined || value === null || value === '') {
    return isEn ? 'Empty' : 'Boş';
  }
  if (typeof value === 'boolean') {
    return value ? (isEn ? 'Checked' : 'İşaretli') : isEn ? 'Unchecked' : 'İşaretsiz';
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return isEn ? 'Empty' : 'Boş';
    return value.map((v) => String(v)).join(', ');
  }
  return String(value);
}

/**
 * Formats a concise localized toast message describing a frontmatter undo/redo step.
 */
export function formatFrontmatterHistoryToast(
  entry: FrontmatterUndoEntry,
  direction: 'undo' | 'redo',
  locale: ResolvedLocale
): string {
  const isEn = locale === 'en';
  const prefix =
    direction === 'undo'
      ? isEn
        ? 'Undone'
        : 'Geri alındı'
      : isEn
        ? 'Redone'
        : 'Yinelendi';

  if (entry.deltas.length === 0) return prefix;

  // Prefer non-internal primary delta (e.g. `status` over companion `done` flag)
  const primary =
    entry.deltas.find((d) => d.key === 'status') ??
    entry.deltas.find((d) => !d.key.startsWith('_')) ??
    entry.deltas[0];

  const targetValue = direction === 'undo' ? primary.before : primary.after;
  const valStr = formatDeltaValue(targetValue, locale);
  const titleSuffix = entry.noteTitle ? ` (${entry.noteTitle})` : '';
  return `${prefix}: ${primary.key} → ${valStr}${titleSuffix}`;
}

export class FrontmatterUndoStack {
  private undoStack: FrontmatterUndoEntry[] = [];
  private redoStack: FrontmatterUndoEntry[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 50) {
    this.maxSize = Math.max(1, maxSize);
  }

  push(entry: FrontmatterUndoEntry): void {
    if (!entry.deltas || entry.deltas.length === 0) return;
    const cloned: FrontmatterUndoEntry = {
      noteId: entry.noteId,
      noteTitle: entry.noteTitle,
      timestamp: entry.timestamp,
      deltas: entry.deltas.map((d) => ({
        key: d.key,
        before: cloneValue(normalizeValue(d.before)),
        after: cloneValue(normalizeValue(d.after)),
      })),
    };
    this.undoStack.push(cloned);
    if (this.undoStack.length > this.maxSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  peekUndo(): FrontmatterUndoEntry | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  peekRedo(): FrontmatterUndoEntry | undefined {
    return this.redoStack[this.redoStack.length - 1];
  }

  popUndo(): FrontmatterUndoEntry | undefined {
    const entry = this.undoStack.pop();
    if (entry) {
      this.redoStack.push(entry);
      if (this.redoStack.length > this.maxSize) {
        this.redoStack.shift();
      }
    }
    return entry;
  }

  popRedo(): FrontmatterUndoEntry | undefined {
    const entry = this.redoStack.pop();
    if (entry) {
      this.undoStack.push(entry);
      if (this.undoStack.length > this.maxSize) {
        this.undoStack.shift();
      }
    }
    return entry;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  getCounts(): { undo: number; redo: number } {
    return {
      undo: this.undoStack.length,
      redo: this.redoStack.length,
    };
  }
}
