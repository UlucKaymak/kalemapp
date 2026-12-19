import React, { createContext, useContext } from 'react';
import type {
  AssetPickKind,
  BaseConfig,
  CanvasSummary,
  LinkPreviewData,
  MemberProfile,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import type { EffectiveVaultIdentity } from '@shared/permissions';
import type { InkToolSettings } from '@/lib/inkEngine';

export interface TeamspaceCollabContext {
  spaceId: string;
  userId: string;
  displayName: string;
  color: string;
}

export interface WorkspaceContextValue {
  bases: BaseConfig[];
  canvases?: CanvasSummary[];
  membersBase?: BaseConfig;
  notes: NoteSummary[];
  folders?: string[];
  members: MemberProfile[];
  currentUserHandle: string;
  readOnly?: boolean;
  vaultIdentity?: EffectiveVaultIdentity;
  teamspaceCollab?: TeamspaceCollabContext | null;
  onOpenNote: (noteId: string) => void;
  onPeekNote: (noteId: string) => void;
  onRenameNote?: (noteId: string, newTitle: string) => Promise<void>;
  onDuplicateNote?: (
    noteId: string,
    options?: { openTab?: boolean }
  ) => Promise<void>;
  onDeleteNote?: (noteId: string) => Promise<void> | void;
  onOpenBase: (baseId: string) => void;
  onOpenCanvas?: (canvasId: string) => void;
  onOpenMembers?: (highlightMemberId?: string) => void;
  onEditMemberPermissions?: (memberId: string) => void;
  onOpenMemberPage?: (
    memberRef: string,
    opts?: { peek?: boolean; fallbackLabel?: string }
  ) => Promise<void>;
  favoriteNoteIds?: string[];
  onToggleFavoriteNote?: (noteId: string) => void;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onUpdateMemberFrontmatter?: (
    memberId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onSaveMembersBase?: (config: BaseConfig) => Promise<void>;
  onCreateRecord: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter,
    options?: { openPeek?: boolean }
  ) => Promise<NoteSummary | void>;
  onUpdateBaseConfig: (config: BaseConfig) => Promise<void>;
  onCreateBase: (options: {
    name: string;
    icon?: string;
  }) => Promise<BaseConfig>;
  resolveAssetUrl: (relativePath: string) => string;
  openAsset: (relativePath: string) => Promise<boolean>;
  openFile?: (file: { path: string; name: string }) => void;
  pickAssetFile: (options?: {
    kind?: AssetPickKind;
  }) => Promise<{ relativePath: string; fileName: string; url: string } | null>;
  fetchLinkPreview: (url: string) => Promise<LinkPreviewData>;
  saveAsset: (payload: {
    fileName: string;
    base64Data: string;
    contextPath?: string;
  }) => Promise<{ relativePath: string; fileName: string; url: string }>;
  showEmojiPanel: () => Promise<boolean>;
  inkSettings: InkToolSettings;
  updateInkSettings: (patch: Partial<InkToolSettings>) => void;
  reportInkStrokeCount: (docKey: string, count: number) => void;
  inkOverlayEnabled?: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{
  value: WorkspaceContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
