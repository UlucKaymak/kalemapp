import MiniSearch from 'minisearch';
import type { NoteSummary } from '@shared/types';

/**
 * Turkish-safe diacritic folding + lowercasing so queries like "gorev", "görev",
 * "ISTANBUL", or "istanbul" match seamlessly.
 */
export function normalizeTurkishSearchText(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

interface IndexedNoteDoc {
  id: string;
  title: string;
  name: string;
  folder: string;
  tags: string;
  excerpt: string;
}

export interface NoteSearchIndex {
  mini: MiniSearch<IndexedNoteDoc>;
  byId: Map<string, NoteSummary>;
}

/**
 * Builds an in-memory MiniSearch index for fast weighted full-text & fuzzy search
 * across Vault notes (title > filename > tags > folder > excerpt).
 */
export function buildNoteSearchIndex(notes: NoteSummary[]): NoteSearchIndex {
  const mini = new MiniSearch<IndexedNoteDoc>({
    fields: ['title', 'name', 'tags', 'folder', 'excerpt'],
    storeFields: ['id'],
    processTerm: (term) => {
      const normalized = normalizeTurkishSearchText(term);
      return normalized.length > 0 ? normalized : null;
    },
    searchOptions: {
      boost: {
        title: 4,
        name: 3,
        tags: 2.5,
        folder: 1.5,
        excerpt: 1,
      },
      prefix: true,
      fuzzy: (term) => (term.length > 3 ? 0.25 : false),
    },
  });

  const byId = new Map<string, NoteSummary>();
  const docs: IndexedNoteDoc[] = [];
  for (const n of notes) {
    if (byId.has(n.id)) continue;
    byId.set(n.id, n);
    docs.push({
      id: n.id,
      title: n.title,
      name: n.name,
      folder: n.folder,
      tags: n.tags.join(' '),
      excerpt: n.excerpt,
    });
  }

  mini.addAll(docs);
  return { mini, byId };
}

/**
 * Searches notes with relevance ranking, prefix matching, fuzzy typo tolerance,
 * and a substring fallback for mid-word fragments.
 */
export function queryNoteSearchIndex(
  index: NoteSearchIndex,
  notes: NoteSummary[],
  query: string
): NoteSummary[] {
  const trimmed = query.trim();
  if (!trimmed) return notes;

  let hits = index.mini.search(trimmed, { combineWith: 'AND' });
  if (hits.length === 0 && trimmed.includes(' ')) {
    hits = index.mini.search(trimmed, { combineWith: 'OR' });
  }

  const seen = new Set<string>();
  const results: NoteSummary[] = [];
  for (const hit of hits) {
    const note = index.byId.get(String(hit.id));
    if (note && !seen.has(note.id)) {
      seen.add(note.id);
      results.push(note);
    }
  }

  // Mid-word substring fallback (e.g. searching "link" inside "Wikilink")
  const normQ = normalizeTurkishSearchText(trimmed);
  if (normQ.length >= 2) {
    for (const n of notes) {
      if (seen.has(n.id)) continue;
      const hay = normalizeTurkishSearchText(
        `${n.title} ${n.name} ${n.folder} ${n.excerpt} ${n.tags.join(' ')}`
      );
      if (hay.includes(normQ)) {
        seen.add(n.id);
        results.push(n);
      }
    }
  }

  return results;
}
