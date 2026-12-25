import type {
  DatabaseConfig,
  NoteFrontmatter,
  ResolvedLocale,
} from '@shared/types';
import type { FrontmatterFieldDelta } from './frontmatterUndo';
import { formatFrontmatterHistoryToast } from './frontmatterUndo';

export type WorkspaceUndoEntry =
  | {
      kind: 'frontmatter';
      noteId: string;
      noteTitle: string;
      deltas: FrontmatterFieldDelta[];
      isUnresolved?: boolean;
      timestamp: number;
    }
  | {
      kind: 'base-config';
      baseId: string;
      baseName: string;
      before: DatabaseConfig;
      after: DatabaseConfig;
      timestamp: number;
    }
  | {
      kind: 'create-note';
      noteId: string;
      title: string;
      folder: string;
      content: string;
      frontmatter: NoteFrontmatter;
      isUnresolved?: boolean;
      timestamp: number;
    }
  | {
      kind: 'delete-note';
      noteId: string;
      title: string;
      folder: string;
      content: string;
      frontmatter: NoteFrontmatter;
      isUnresolved?: boolean;
      timestamp: number;
    }
  | {
      kind: 'rename-note';
      beforeId: string;
      afterId: string;
      beforeTitle: string;
      afterTitle: string;
      isUnresolved?: boolean;
      timestamp: number;
    }
  | {
      kind: 'move-note';
      beforeId: string;
      afterId: string;
      title: string;
      beforeFolder: string;
      afterFolder: string;
      timestamp: number;
    };

function cloneDeep<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

export class WorkspaceUndoStack {
  private scopes = new Map<
    string,
    { undoStack: WorkspaceUndoEntry[]; redoStack: WorkspaceUndoEntry[] }
  >();
  private readonly maxSize: number;

  constructor(maxSize = 80) {
    this.maxSize = Math.max(1, maxSize);
  }

  private getScope(scopeKey = '__global__') {
    let bucket = this.scopes.get(scopeKey);
    if (!bucket) {
      bucket = { undoStack: [], redoStack: [] };
      this.scopes.set(scopeKey, bucket);
    }
    return bucket;
  }

  push(entry: WorkspaceUndoEntry, scopeKey = '__global__'): void {
    const bucket = this.getScope(scopeKey);
    const cloned = cloneDeep(entry);
    bucket.undoStack.push(cloned);
    if (bucket.undoStack.length > this.maxSize) {
      bucket.undoStack.shift();
    }
    bucket.redoStack = [];
  }

  popUndo(scopeKey = '__global__'): WorkspaceUndoEntry | undefined {
    const bucket = this.scopes.get(scopeKey);
    if (!bucket) return undefined;
    const entry = bucket.undoStack.pop();
    if (entry) {
      bucket.redoStack.push(entry);
    }
    return entry;
  }

  popRedo(scopeKey = '__global__'): WorkspaceUndoEntry | undefined {
    const bucket = this.scopes.get(scopeKey);
    if (!bucket) return undefined;
    const entry = bucket.redoStack.pop();
    if (entry) {
      bucket.undoStack.push(entry);
    }
    return entry;
  }

  peekUndo(scopeKey = '__global__'): WorkspaceUndoEntry | undefined {
    const bucket = this.scopes.get(scopeKey);
    if (!bucket) return undefined;
    return bucket.undoStack[bucket.undoStack.length - 1];
  }

  peekRedo(scopeKey = '__global__'): WorkspaceUndoEntry | undefined {
    const bucket = this.scopes.get(scopeKey);
    if (!bucket) return undefined;
    return bucket.redoStack[bucket.redoStack.length - 1];
  }

  canUndo(scopeKey = '__global__'): boolean {
    const bucket = this.scopes.get(scopeKey);
    return Boolean(bucket && bucket.undoStack.length > 0);
  }

  canRedo(scopeKey = '__global__'): boolean {
    const bucket = this.scopes.get(scopeKey);
    return Boolean(bucket && bucket.redoStack.length > 0);
  }

  renameScope(oldScopeKey: string, newScopeKey: string): void {
    if (!oldScopeKey || !newScopeKey || oldScopeKey === newScopeKey) return;
    const existing = this.scopes.get(oldScopeKey);
    if (!existing) return;
    this.scopes.set(newScopeKey, existing);
    this.scopes.delete(oldScopeKey);
  }

  remapNoteId(oldNoteId: string, newNoteId: string): void {
    if (!oldNoteId || !newNoteId || oldNoteId === newNoteId) return;
    const updateEntry = (entry: WorkspaceUndoEntry) => {
      if (
        (entry.kind === 'frontmatter' ||
          entry.kind === 'create-note' ||
          entry.kind === 'delete-note') &&
        entry.noteId === oldNoteId
      ) {
        entry.noteId = newNoteId;
      } else if (entry.kind === 'rename-note' || entry.kind === 'move-note') {
        if (entry.beforeId === oldNoteId) entry.beforeId = newNoteId;
        if (entry.afterId === oldNoteId) entry.afterId = newNoteId;
      }
    };
    for (const bucket of this.scopes.values()) {
      bucket.undoStack.forEach(updateEntry);
      bucket.redoStack.forEach(updateEntry);
    }
  }

  clear(): void {
    this.scopes.clear();
  }
}

export function formatWorkspaceHistoryToast(
  entry: WorkspaceUndoEntry,
  direction: 'undo' | 'redo',
  locale: ResolvedLocale
): string {
  const isEn = locale === 'en';
  const verb = direction === 'undo' ? (isEn ? 'Undid' : 'Geri alındı') : isEn ? 'Redid' : 'Yinelendi';

  if (entry.kind === 'frontmatter') {
    return formatFrontmatterHistoryToast(entry, direction, locale);
  }
  if (entry.kind === 'base-config') {
    return `${verb}: ${entry.baseName} ${isEn ? 'Base settings' : 'Base değişikliği'}`;
  }
  if (entry.kind === 'create-note') {
    const action =
      direction === 'undo'
        ? isEn
          ? `Removed "${entry.title}"`
          : `"${entry.title}" silindi`
        : isEn
          ? `Recreated "${entry.title}"`
          : `"${entry.title}" yeniden oluşturuldu`;
    return `${verb}: ${action}`;
  }
  if (entry.kind === 'delete-note') {
    const action =
      direction === 'undo'
        ? isEn
          ? `Restored "${entry.title}"`
          : `"${entry.title}" geri yüklendi`
        : isEn
          ? `Deleted "${entry.title}"`
          : `"${entry.title}" silindi`;
    return `${verb}: ${action}`;
  }
  if (entry.kind === 'rename-note') {
    return `${verb}: "${entry.beforeTitle}" ↔ "${entry.afterTitle}"`;
  }
  if (entry.kind === 'move-note') {
    return `${verb}: ${entry.title} (${entry.beforeFolder || '/'} ↔ ${entry.afterFolder || '/'})`;
  }
  return verb;
}
