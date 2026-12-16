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
      timestamp: number;
    }
  | {
      kind: 'delete-note';
      noteId: string;
      title: string;
      folder: string;
      content: string;
      frontmatter: NoteFrontmatter;
      timestamp: number;
    }
  | {
      kind: 'rename-note';
      beforeId: string;
      afterId: string;
      beforeTitle: string;
      afterTitle: string;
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
  private undoStack: WorkspaceUndoEntry[] = [];
  private redoStack: WorkspaceUndoEntry[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 80) {
    this.maxSize = Math.max(1, maxSize);
  }

  push(entry: WorkspaceUndoEntry): void {
    const cloned = cloneDeep(entry);
    this.undoStack.push(cloned);
    if (this.undoStack.length > this.maxSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  popUndo(): WorkspaceUndoEntry | undefined {
    const entry = this.undoStack.pop();
    if (entry) {
      this.redoStack.push(entry);
    }
    return entry;
  }

  popRedo(): WorkspaceUndoEntry | undefined {
    const entry = this.redoStack.pop();
    if (entry) {
      this.undoStack.push(entry);
    }
    return entry;
  }

  peekUndo(): WorkspaceUndoEntry | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  peekRedo(): WorkspaceUndoEntry | undefined {
    return this.redoStack[this.redoStack.length - 1];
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
