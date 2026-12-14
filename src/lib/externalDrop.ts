import type { ExternalImportFileEntry } from '@shared/types';

const INTERNAL_DRAG_MIMES = [
  'application/x-kalem-tree-item',
  'application/x-terracota-tab',
  'text/kalem-row-id',
];

const VAULT_DOC_EXT_RE = /\.(md|markdown|mdown|mkd|canvas|base)$/i;
const TEXT_IMPORT_EXT_RE = /\.(md|markdown|mdown|mkd|txt|canvas|base)$/i;

/**
 * Returns true if the drag event carries external OS files/folders rather than
 * an internal Kalemlique tree/tab/row drag.
 */
export function isExternalFileDrag(
  dataTransfer: DataTransfer | null | undefined
): boolean {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types || []);
  if (!types.includes('Files')) return false;
  for (const mime of INTERNAL_DRAG_MIMES) {
    if (types.includes(mime)) return false;
  }
  return true;
}

/**
 * Checks on drop whether the external payload contains a directory or a
 * Vault-native document (.md/.markdown/.canvas/.base) that should be imported
 * into the Vault rather than embedded as a binary attachment inside an editor.
 */
export function isVaultImportPreferredDrop(
  dataTransfer: DataTransfer | null | undefined
): boolean {
  if (!dataTransfer) return false;
  const items = Array.from(dataTransfer.items || []);
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = (
      item as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntry | null;
      }
    ).webkitGetAsEntry?.();
    if (entry?.isDirectory) return true;
  }
  const files = Array.from(dataTransfer.files || []);
  for (const f of files) {
    if (VAULT_DOC_EXT_RE.test(f.name)) return true;
    // On some platforms a dropped directory has empty type & size === 0 without extension
    if (!f.type && f.size === 0 && !f.name.includes('.')) return true;
  }
  return false;
}

/**
 * Resolves native filesystem paths for all dropped files/folders in Electron.
 */
export function extractNativePathsFromDrop(
  dataTransfer: DataTransfer | null | undefined,
  getPathForFile?: (file: File) => string
): string[] {
  if (!dataTransfer) return [];
  const files = Array.from(dataTransfer.files || []);
  const paths: string[] = [];
  for (const file of files) {
    let p = '';
    if (getPathForFile) {
      try {
        p = getPathForFile(file) || '';
      } catch {
        p = '';
      }
    }
    if (!p) {
      const legacy = (file as File & { path?: string }).path;
      if (typeof legacy === 'string') p = legacy;
    }
    if (p) paths.push(p);
  }
  return Array.from(new Set(paths));
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read text file'));
    reader.readAsText(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read binary file'));
    reader.readAsDataURL(file);
  });
}

async function readDirectoryEntriesAll(
  reader: FileSystemDirectoryReader
): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

/**
 * Browser-mode fallback: traverses dropped files and folders via Web FileSystemEntry API.
 */
export async function extractFallbackEntriesFromDrop(
  dataTransfer: DataTransfer | null | undefined
): Promise<ExternalImportFileEntry[]> {
  if (!dataTransfer) return [];
  const out: ExternalImportFileEntry[] = [];

  const pushFile = async (file: File, relPath: string) => {
    const cleanRel = relPath.replace(/^\/+/, '');
    if (!cleanRel) return;
    if (TEXT_IMPORT_EXT_RE.test(file.name)) {
      const textContent = await readFileAsText(file);
      out.push({ relativePath: cleanRel, textContent });
    } else {
      const base64Data = await readFileAsDataUrl(file);
      out.push({ relativePath: cleanRel, base64Data });
    }
  };

  const walkEntry = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => {
        fileEntry.file(resolve, reject);
      });
      await pushFile(file, rel);
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const children = await readDirectoryEntriesAll(dirEntry.createReader());
      for (const child of children) {
        await walkEntry(child, rel);
      }
    }
  };

  const items = Array.from(dataTransfer.items || []);
  let usedEntries = false;
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = (
      item as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntry | null;
      }
    ).webkitGetAsEntry?.();
    if (entry) {
      usedEntries = true;
      await walkEntry(entry, '');
    }
  }

  if (!usedEntries) {
    const files = Array.from(dataTransfer.files || []);
    for (const file of files) {
      await pushFile(file, file.name);
    }
  }

  return out;
}
