export type ThemeMode = 'light' | 'dark';

export type DatabaseViewType = 'table' | 'kanban' | 'calendar';

export type DatabasePropertyType =
  | 'status'
  | 'select'
  | 'priority'
  | 'date'
  | 'checkbox'
  | 'text'
  | 'tags';

export interface DatabaseOption {
  value: string;
  color: string;
}

export interface DatabasePropertyDef {
  key: string;
  label: string;
  type: DatabasePropertyType;
  options?: DatabaseOption[];
}

export interface DatabaseConfig {
  id: string; // relative folder path
  name: string;
  icon: string;
  description?: string;
  defaultView: DatabaseViewType;
  groupBy: string;
  dateProperty: string;
  properties: DatabasePropertyDef[];
}

export type FrontmatterValue = string | number | boolean | string[] | null | undefined;

export interface NoteFrontmatter {
  title?: string;
  icon?: string;
  cover?: string;
  tags?: string[] | string;
  status?: string;
  priority?: string;
  dueDate?: string;
  assignee?: string;
  done?: boolean;
  created?: string;
  updated?: string;
  [key: string]: FrontmatterValue;
}

export interface NoteHeading {
  level: number;
  text: string;
}

export interface NoteSummary {
  id: string; // relative POSIX path, e.g. "Projeler/Yol Haritasi.md"
  path: string;
  folder: string; // "" for root
  name: string; // filename without .md
  title: string;
  icon?: string;
  cover?: string;
  frontmatter: NoteFrontmatter;
  tags: string[];
  outgoingLinks: string[];
  headings: NoteHeading[];
  excerpt: string;
  wordCount: number;
  updatedAt: number;
  createdAt: number;
}

export interface NoteDocument extends NoteSummary {
  content: string; // Markdown body (without YAML frontmatter)
  raw: string; // Complete raw file
}

export interface BacklinkEntry {
  sourceId: string;
  sourceTitle: string;
  sourceIcon?: string;
  context: string;
}

export interface VaultTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'note';
  icon?: string;
  isDatabase?: boolean;
  children?: VaultTreeNode[];
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface VaultIndex {
  vaultPath: string;
  vaultName: string;
  tree: VaultTreeNode[];
  notes: NoteSummary[];
  databases: DatabaseConfig[];
  backlinks: Record<string, BacklinkEntry[]>;
  allTags: TagCount[];
}

export interface TerracotaAPI {
  getVaultInfo: () => Promise<{ vaultPath: string; vaultName: string }>;
  selectVaultFolder: () => Promise<VaultIndex | null>;
  scanVault: () => Promise<VaultIndex>;
  readNote: (noteId: string) => Promise<NoteDocument | null>;
  writeNote: (
    noteId: string,
    payload: { content: string; frontmatter: NoteFrontmatter }
  ) => Promise<NoteDocument>;
  writeNoteRaw: (noteId: string, raw: string) => Promise<NoteDocument>;
  createNote: (options: {
    folder?: string;
    title: string;
    content?: string;
    frontmatter?: NoteFrontmatter;
  }) => Promise<NoteDocument>;
  renameNote: (noteId: string, newTitle: string) => Promise<NoteDocument | null>;
  deleteNote: (noteId: string) => Promise<boolean>;
  createFolder: (parentFolder: string, name: string) => Promise<string>;
  deleteFolder: (folderPath: string) => Promise<boolean>;
  createDatabase: (options: {
    parentFolder?: string;
    name: string;
    icon?: string;
    description?: string;
  }) => Promise<DatabaseConfig>;
  updateDatabaseConfig: (config: DatabaseConfig) => Promise<DatabaseConfig>;
  onVaultChanged: (callback: () => void) => () => void;
}
