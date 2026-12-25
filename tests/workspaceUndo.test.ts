import { describe, expect, it } from 'vitest';
import { WorkspaceUndoStack } from '@/lib/workspaceUndo';

describe('WorkspaceUndoStack', () => {
  it('tracks unresolved base record create, frontmatter, rename, and delete per scope', () => {
    const stack = new WorkspaceUndoStack(20);
    const scope = 'base:00_Bases/Task Tracker.base';

    stack.push(
      {
        kind: 'create-note',
        noteId: 'unresolved:base:old-id',
        title: 'Task 1',
        folder: '00_Bases/Base_TaskTracker',
        content: '',
        frontmatter: { title: 'Task 1', status: 'Not started' },
        isUnresolved: true,
        timestamp: 1,
      },
      scope
    );

    stack.push(
      {
        kind: 'frontmatter',
        noteId: 'unresolved:base:old-id',
        noteTitle: 'Task 1',
        deltas: [{ key: 'priority', before: undefined, after: 'High' }],
        isUnresolved: true,
        timestamp: 2,
      },
      scope
    );

    expect(stack.canUndo(scope)).toBe(true);
    const poppedFm = stack.popUndo(scope);
    expect(poppedFm?.kind).toBe('frontmatter');
    expect(poppedFm?.kind === 'frontmatter' && poppedFm.isUnresolved).toBe(true);

    const poppedCreate = stack.popUndo(scope);
    expect(poppedCreate?.kind).toBe('create-note');

    // Simulate redo recreating the unresolved record with a new ID
    stack.remapNoteId('unresolved:base:old-id', 'unresolved:base:new-id');
    const redoneCreate = stack.popRedo(scope);
    expect(redoneCreate?.kind).toBe('create-note');
    expect(
      redoneCreate?.kind === 'create-note' ? redoneCreate.noteId : null
    ).toBe('unresolved:base:new-id');

    const redoneFm = stack.popRedo(scope);
    expect(
      redoneFm?.kind === 'frontmatter' ? redoneFm.noteId : null
    ).toBe('unresolved:base:new-id');
  });

  it('supports __global__ fallback scope for sidebar or startpage actions', () => {
    const stack = new WorkspaceUndoStack(20);
    stack.push(
      {
        kind: 'delete-note',
        noteId: 'unresolved:base:abc',
        title: 'Orphan Task',
        folder: '00_Bases/Base_TaskTracker',
        content: '',
        frontmatter: { title: 'Orphan Task' },
        isUnresolved: true,
        timestamp: 10,
      },
      '__global__'
    );

    expect(stack.canUndo('__global__')).toBe(true);
    const entry = stack.popUndo('__global__');
    expect(entry?.kind).toBe('delete-note');
    expect(stack.canRedo('__global__')).toBe(true);
  });
});
