export type ThemeMode = 'light' | 'dark';

export type AppearanceMode = 'dark' | 'light' | 'system';

export type ThemeStyleId = 'monochrome' | 'dim' | 'catppuccin';

export type LocaleSetting = 'auto' | 'tr' | 'en';
export type ResolvedLocale = 'tr' | 'en';

export type AccentColorPreset =
  | 'system'
  | 'monochrome'
  | 'terracotta'
  | 'blue'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'custom';

import type { VaultFileKind } from './fileKinds';
export type { VaultFileKind } from './fileKinds';

export type VaultKind = 'personal' | 'team';

export interface VaultProfile {
  id: string;
  name: string;
  kind: VaultKind;
  path: string;
  teamId?: string;
  /** Legacy single homepage note ID (auto-migrated to favoriteNoteIds) */
  homeNoteId?: string;
  /** Legacy pinned note IDs (auto-migrated to favoriteNoteIds) */
  pinnedNoteIds?: string[];
  /** Ordered list of favorite note IDs shown in the Explorer FAVORITES panel */
  favoriteNoteIds?: string[];
  lastOpenedAt: number;
}

export type BaseViewType = 'table' | 'board' | 'gallery' | 'list' | 'calendar';

export type BasePropertyType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'priority'
  | 'person'
  | 'date'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'phone'
  | 'files'
  | 'relation'
  | 'rollup'
  | 'formula'
  | 'created_time'
  | 'created_by'
  | 'last_edited_time'
  | 'last_edited_by'
  | 'button'
  | 'place'
  | 'id'
  | 'tags';

export type BaseNumberFormat = 'plain' | 'currency_try' | 'currency_usd' | 'percent';

export type BaseFilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'is_empty'
  | 'is_not_empty'
  | 'gt'
  | 'lt'
  | 'gte'
  | 'lte';

export type BaseNumberDisplay = 'number' | 'bar' | 'ring';

export type BaseCalculationType =
  | 'none'
  | 'count'
  | 'count_values'
  | 'count_unique'
  | 'count_empty'
  | 'count_not_empty'
  | 'percent_empty'
  | 'percent_not_empty'
  | 'sum'
  | 'avg'
  | 'median'
  | 'min'
  | 'max'
  | 'range'
  | 'count_checked'
  | 'percent_checked'
  | 'earliest_date'
  | 'latest_date'
  | 'date_range';

export type BaseStatusGroup = 'not_started' | 'in_progress' | 'finished';

export interface BaseOptionGroup {
  id: string;
  label: string;
  color?: string;
}

export interface BaseOption {
  value: string;
  color: string;
  group?: BaseStatusGroup | string;
}

export type BaseButtonActionType =
  | 'increment'
  | 'set_property'
  | 'toggle_checkbox'
  | 'open_url';

export interface BaseButtonAction {
  type: BaseButtonActionType;
  targetKey?: string;
  targetValue?: string;
  url?: string;
}

export type BaseRollupCalculation =
  | 'show_original'
  | 'show_unique'
  | 'count_all'
  | 'count_values'
  | 'count_unique'
  | 'count_empty'
  | 'count_not_empty'
  | 'percent_empty'
  | 'percent_not_empty'
  | 'count_checked'
  | 'percent_checked'
  | 'sum'
  | 'avg'
  | 'median'
  | 'min'
  | 'max'
  | 'range'
  | 'earliest_date'
  | 'latest_date'
  | 'date_range';

export interface BasePropertyDef {
  key: string;
  label: string;
  type: BasePropertyType;
  description?: string;
  options?: BaseOption[];
  optionGroups?: BaseOptionGroup[];
  numberFormat?: BaseNumberFormat;
  numberDisplay?: BaseNumberDisplay;
  progressTarget?: number;
  relationTarget?: string; // Target Base file ID / folder ID (empty = any vault note or same Base)
  multiRelation?: boolean;
  pairedRelationKey?: string; // Reciprocal relation key on target Base (or same Base) for Two-Way sync
  rollupRelationKey?: string; // Relation property key on this Base to roll up through
  rollupTargetProperty?: string; // Property key on target records to aggregate (default: 'title')
  rollupCalculation?: BaseRollupCalculation; // Aggregation mode (default: 'show_original')
  formulaExpr?: string; // e.g. "adet * fiyat"
  idPrefix?: string; // e.g. "KLM" for ID properties
  buttonLabel?: string; // Custom label for button properties
  buttonAction?: BaseButtonAction; // Configurable action when clicking button cell
  width?: number;
  wrap?: boolean;
}

export interface BaseFilterRule {
  id: string;
  property: string;
  operator: BaseFilterOperator;
  value: string;
  /** Optional multi-option values for Kalem-style multi-select filters (OR for equals/contains, NOR for not_equals/not_contains). */
  values?: string[];
}

export interface BaseFilterGroup {
  combinator: 'and' | 'or';
  rules: BaseFilterRule[];
}

export interface BaseSortRule {
  property: string;
  direction: 'asc' | 'desc';
}

export interface BaseViewConfig {
  id: string;
  name: string;
  type: BaseViewType;
  groupBy?: string;
  tableGroupBy?: string;
  dateProperty?: string;
  filters: BaseFilterRule[];
  /** Optional Kalem-style Advanced Filter group supporting AND / OR combinator */
  advancedFilters?: BaseFilterGroup;
  sorts: BaseSortRule[];
  hiddenProperties: string[];
  /** Unified column order including 'title' and property keys (allows placing properties left of Title) */
  columnOrder?: string[];
  calculations: Record<string, BaseCalculationType>;
  subItemProperty?: string;
  showPageIcon?: boolean;
  wrapTitle?: boolean;
  frozenColumnKey?: string | null;
  /** Persisted width (px) for the Title column in Table view */
  titleWidth?: number;
  /** Hide empty option columns/groups in Board and Grouped Table views */
  hideEmptyGroups?: boolean;
  /** Specific group/column values explicitly hidden in Board view */
  hiddenGroups?: string[];
  /** Manual card ordering per Kanban column value */
  boardCardOrder?: Record<string, string[]>;
  /** Manual row ordering in Table view */
  tableRowOrder?: string[];
  /** Card cover preview mode in Board / Gallery view */
  cardPreview?: 'none' | 'cover';
  /** Card size in Gallery view */
  cardSize?: 'small' | 'medium' | 'large';
  /** Masonry layout (natural image heights) in Gallery view */
  masonry?: boolean;
  /** Calendar display mode */
  calendarMode?: 'month' | 'week' | 'day';
  /** Start calendar week on Sunday instead of Monday */
  calendarStartWeekOnSunday?: boolean;
  /** Show weekend columns in Month/Week calendar view (default: true) */
  calendarShowWeekends?: boolean;
}

export interface BaseRecordTemplate {
  id: string;
  name: string;
  icon?: string;
  frontmatter?: Partial<NoteFrontmatter>;
  content?: string;
}

export interface BaseConfig {
  id: string; // relative .base file path (e.g. "Projeler.base") or legacy folder path
  filePath?: string; // relative .base file path when stored as a .base file
  sourceFolder?: string; // folder containing .md records ("" = entire vault)
  systemKind?: 'members'; // vault-managed system Base (e.g. .kalem/members.base)
  name: string;
  icon: string;
  cover?: string;
  coverPosition?: number;
  coverHeight?: number;
  description?: string;
  titleLabel?: string;
  titleDescription?: string;
  activeViewId?: string;
  /** Optional view ID whose grouping automatically drives the subfolder structure on disk */
  mainViewId?: string;
  /** When true, each record is stored inside its own subfolder (<sourceFolder>/<Record>/<Record>.md) */
  folderPerRecord?: boolean;
  // Legacy single-view fields preserved for smooth migration
  defaultView?: BaseViewType | 'kanban';
  groupBy?: string;
  dateProperty?: string;
  googleCalendarSync?: BaseGoogleCalendarSyncConfig;
  properties: BasePropertyDef[];
  views: BaseViewConfig[];
  /** Optional reusable page templates for new records in this Base */
  recordTemplates?: BaseRecordTemplate[];
  /** Unresolved records (without a .md file on disk yet) stored inside this .base file */
  unresolvedRecords?: UnresolvedBaseRecord[];
}

export interface BaseGoogleCalendarSyncConfig {
  enabled: boolean;
  calendarId: string;
  calendarName?: string;
  dateProperty: string;
  endDateProperty?: string;
  eventIdProperty?: string;
  autoSync?: boolean;
  syncDirection?: 'push' | 'two-way';
}

export interface GoogleCalendarConnectionStatus {
  connected: boolean;
  email?: string;
  hasCustomClientId?: boolean;
  hasDefaultClientId?: boolean;
  clientId?: string;
  lastError?: string;
}

export interface GoogleCalendarInfo {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  calendarId: string;
  summary: string;
  description?: string;
  start: string;
  end?: string;
  allDay: boolean;
  updated?: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  htmlLink?: string;
  location?: string;
  recurringEventId?: string;
}

export interface GoogleCalendarEventInput {
  summary: string;
  description?: string;
  start: string;
  end?: string;
  allDay?: boolean;
  location?: string;
}

export interface GoogleCalendarSyncMeta {
  enabled?: boolean;
  lastSyncedAt?: string;
  calendarId?: string;
  calendarName?: string;
  dateProperty?: string;
  endDateProperty?: string;
  autoSync?: boolean;
  onlyMyTasks?: boolean;
  assigneeProperty?: string;
  syncDirection?: 'push' | 'two-way';
}

export interface GoogleCalendarSyncResult {
  ok: boolean;
  pulledCreated: number;
  pulledUpdated: number;
  pulledCancelled: number;
  pushedCreated: number;
  pushedUpdated: number;
  syncedAt: string;
  error?: string;
}

export interface GoogleDriveConnectionStatus {
  connected: boolean;
  email?: string;
  lastError?: string;
}

export interface GoogleSharedDriveInfo {
  id: string;
  name: string;
}

export interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size?: number;
  modifiedTime?: string;
  webViewLink?: string;
  driveId?: string;
}

export interface GoogleDriveDownloadedFile {
  kind: 'markdown' | 'binary';
  fileName: string;
  mimeType: string;
  content?: string;
  base64Data?: string;
}

// Type aliases for backward compatibility
export type DatabaseViewType = BaseViewType;
export type DatabasePropertyType = BasePropertyType;
export type DatabaseOption = BaseOption;
export type DatabasePropertyDef = BasePropertyDef;
export type DatabaseConfig = BaseConfig;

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
  created_by?: string;
  last_edited_by?: string;
  [key: string]: FrontmatterValue;
}

export interface NoteHeading {
  level: number;
  text: string;
}

export interface NoteSummary {
  id: string; // relative POSIX path, e.g. "Görevler/Blok Editör.md"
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
  /** True when the record has no .md file on disk yet (stored in .base or .kalem/base-records.json) */
  isUnresolved?: boolean;
}

export interface UnresolvedBaseRecord {
  id: string;
  baseId?: string;
  folder: string;
  name: string;
  title: string;
  icon?: string;
  cover?: string;
  frontmatter: NoteFrontmatter;
  createdAt: number;
  updatedAt: number;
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

export interface UnlinkedMentionEntry {
  sourceId: string;
  sourceTitle: string;
  sourceIcon?: string;
  context: string;
}

export interface VaultTaskEntry {
  id: string; // `${sourceId}:${lineIndex}`
  sourceId: string;
  sourceTitle: string;
  sourceIcon?: string;
  lineIndex: number;
  text: string;
  checked: boolean;
  updatedAt: number;
}

export interface NoteAssetRef {
  path: string; // relative POSIX path like "_assets/foo.png"
  label: string;
  kind: 'image' | 'file';
}

export interface MissingAssetEntry {
  id: string;
  sourceId: string;
  sourceTitle: string;
  assetPath: string;
}

export type CanvasNodeType = 'text' | 'file' | 'group' | 'shape' | 'link' | 'image';
export type CanvasEdgeSide = 'top' | 'right' | 'bottom' | 'left';
export type CanvasShapeKind = 'rect' | 'rounded' | 'diamond' | 'pill' | 'circle';
export type CanvasColorCode = 'default' | '1' | '2' | '3' | '4' | '5' | '6';

export interface ImageCropRect {
  x: number; // left % (0..100)
  y: number; // top % (0..100)
  w: number; // width % (1..100)
  h: number; // height % (1..100)
}

export type CanvasLayoutMode = 'flex' | 'grid';

export type CanvasFlexJustify =
  | 'start'
  | 'center'
  | 'end'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';

export interface CanvasGroupLayout {
  mode?: CanvasLayoutMode;
  direction: 'vertical' | 'horizontal';
  gap: number;
  padding: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  align: 'start' | 'center' | 'end' | 'stretch';
  justify?: CanvasFlexJustify;
  wrap?: boolean;
  reverse?: boolean;
  columns?: number;
  columnGap?: number;
  rowGap?: number;
  fitFrame?: boolean;
  autoSizeItems?: boolean;
}

export type CanvasPrototypeTrigger = 'click' | 'hover' | 'press';
export type CanvasPrototypeAction = 'navigate' | 'overlay' | 'back' | 'url';
export type CanvasPrototypeAnimation =
  | 'instant'
  | 'dissolve'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up';

export interface CanvasPrototypeInteraction {
  id: string;
  trigger: CanvasPrototypeTrigger;
  action: CanvasPrototypeAction;
  targetNodeId?: string;
  animation?: CanvasPrototypeAnimation;
  url?: string;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColorCode | string;
  // text / sticky / shape
  text?: string;
  sticky?: boolean;
  shape?: CanvasShapeKind;
  // file (JSON Canvas 1.0 embedded Vault note)
  file?: string;
  // link & image
  url?: string;
  src?: string;
  crop?: ImageCropRect;
  caption?: string;
  // group (Canvas Frame / Group)
  label?: string;
  // layer & auto-layout metadata
  hidden?: boolean;
  locked?: boolean;
  layout?: CanvasGroupLayout;
  // Penpot Flex Element (child inside a layout Frame)
  layoutPosition?: 'static' | 'absolute';
  layoutWidth?: 'fix' | 'fill' | 'hug';
  layoutHeight?: 'fix' | 'fill' | 'hug';
  layoutAlignSelf?: 'auto' | 'start' | 'center' | 'end';
  layoutMargin?: {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
  };
  // Penpot-style prototyping
  isFlowStart?: boolean;
  interactions?: CanvasPrototypeInteraction[];
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: CanvasEdgeSide;
  fromEnd?: 'none' | 'arrow';
  toNode: string;
  toSide?: CanvasEdgeSide;
  toEnd?: 'none' | 'arrow';
  color?: CanvasColorCode | string;
  label?: string;
  dashed?: boolean;
}

export type InkToolKind = 'pen' | 'highlighter' | 'eraser';

export interface InkStrokeAnchor {
  /** 'block' anchors a stroke to a DOM block (Note paragraph/header/properties or Base record/card) */
  kind: 'block';
  /** Stable identifier within the document: 'note:header', 'note:properties', 'pm:<idx>', 'base:item:<id>' */
  key: string;
  /** Normalized tag + leading text snippet (up to 40 chars) for reflow matching across edits */
  textPrefix?: string;
  /** Original block index (disambiguates identical text blocks & serves as fallback) */
  index?: number;
  /** If true, hide the stroke when its exact anchor key is absent (e.g. a filtered-out Base record) */
  strictPresence?: boolean;
  /** Anchor box in draw-time stored coordinate space */
  origLeft: number;
  origTop: number;
  refWidth: number;
  refHeight: number;
}

export interface CanvasStroke {
  id: string;
  color: string;
  width: number;
  points: [number, number][];
  tool?: 'pen' | 'highlighter';
  opacity?: number;
  pressures?: number[];
  straight?: boolean;
  anchor?: InkStrokeAnchor;
}

export interface InkDocument {
  version: 1;
  docKey: string;
  strokes: CanvasStroke[];
  updatedAt: number;
}

export interface CanvasData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  strokes?: CanvasStroke[];
}

export interface CanvasSummary {
  id: string; // relative POSIX path, e.g. "Mimari.canvas"
  path: string;
  folder: string;
  name: string; // filename without .canvas
  nodeCount: number;
  edgeCount: number;
  updatedAt: number;
  searchText?: string;
}

export interface CanvasDocument extends CanvasSummary {
  data: CanvasData;
}

export interface VaultTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'note' | 'canvas' | 'base' | 'file';
  icon?: string;
  fileExt?: string;
  fileKind?: VaultFileKind;
  fileSize?: number;
  isBase?: boolean;
  /** @deprecated use isBase */
  isDatabase?: boolean;
  children?: VaultTreeNode[];
}

export interface TagCount {
  tag: string;
  count: number;
}

export type MemberPermissionRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type MemberStatus = 'active' | 'invited' | 'pending' | 'removed' | 'archived';

export interface LocalUserProfile {
  userId: string; // immutable global id, e.g. "usr_..."
  username: string; // @handle, e.g. "uluc"
  displayName: string;
  email?: string;
  title?: string;
  color: string;
  avatar?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SaveUserProfilePayload {
  displayName: string;
  username?: string;
  email?: string;
  title?: string;
  color?: string;
  avatar?: string;
}

export type GranularPermissionKey =
  | 'content.read'
  | 'content.write'
  | 'content.delete'
  | 'ink.draw'
  | 'base.edit'
  | 'canvas.edit'
  | 'members.view'
  | 'members.manage'
  | 'members.permissions'
  | 'members.approveJoin'
  | 'team.settings';

export interface CustomTeamRole {
  id: string;
  name: string;
  description?: string;
  color?: string;
  basePermission: Exclude<MemberPermissionRole, 'owner'>;
  permissions: Partial<Record<GranularPermissionKey, boolean>>;
  createdAt: number;
  updatedAt: number;
}

export interface MemberProfile {
  id: string; // stable immutable vault membership id, e.g. "mem_..."
  userId?: string; // linked immutable global userId ("usr_...")
  handle: string; // lowercase handle without @, e.g. "uluc"
  name: string;
  permission: MemberPermissionRole;
  /** Optional custom role ID defined in TeamConfig.customRoles (overrides role preset defaults) */
  customRoleId?: string;
  /** Discord-like per-area permission overrides (true = allow, false = deny, undefined = inherit from role) */
  permissionOverrides?: Partial<Record<GranularPermissionKey, boolean>>;
  role?: string; // job title / department
  email?: string;
  color: string;
  avatar?: string; // relative asset path or URL
  icon?: string;
  status: MemberStatus;
  joinedAt: number;
  inviteToken?: string;
  invitedBy?: string;
  invitedAt?: number;
  emailDelivery?: 'cloudflare-email' | 'resend' | 'dev-preview' | 'local';
  noteId?: string; // optional linked markdown profile note
  customFields?: Record<string, FrontmatterValue>; // user-added custom columns in Members Base
}

export interface AuthUser {
  userId: string;
  email: string;
  username: string;
  displayName: string;
  color: string;
  avatar?: string;
  emailVerified: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CloudVaultInvite {
  id: string;
  token: string;
  vaultId: string;
  vaultName: string;
  email: string;
  permission: MemberPermissionRole;
  invitedByUserId: string;
  invitedByName: string;
  message?: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: number;
  createdAt: number;
  acceptedAt?: number;
}

export interface AuthState {
  authenticated: boolean;
  user: AuthUser | null;
  apiUrl: string;
  pendingInvites: CloudVaultInvite[];
  offline?: boolean;
}

export interface AuthOtpRequestResult {
  ok: boolean;
  expiresInSeconds?: number;
  delivery?: 'cloudflare-email' | 'resend' | 'dev-preview';
  devOtp?: string;
  error?: string;
}

export interface AuthVerifyResult {
  ok: boolean;
  user?: AuthUser;
  isNewUser?: boolean;
  pendingInvites?: CloudVaultInvite[];
  error?: string;
}

export interface AuthUsernameCheckResult {
  ok: boolean;
  available: boolean;
  normalized?: string;
  reason?: string;
  error?: string;
}

export interface AuthProfileUpdatePayload {
  displayName?: string;
  username?: string;
  color?: string;
  avatar?: string;
}

export interface AuthProfileUpdateResult {
  ok: boolean;
  user?: AuthUser;
  error?: string;
  code?: string;
}

export interface MembersFile {
  version: 1;
  members: MemberProfile[];
  updatedAt: number;
}

export interface TeamConfig {
  version: 1;
  enabled: boolean;
  teamName?: string;
  /** @deprecated Legacy folder for markdown member notes; members now live in .kalem/members.json */
  membersFolder?: string;
  autoAuthorMetadata: boolean;
  /** Matrix-style serverless Teamspace ID, e.g. "!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev" */
  spaceId?: string;
  /** Resolved Homeserver API URL for this Teamspace */
  homeserverUrl?: string;
  /** How new users may join via Space ID */
  joinPolicy?: 'invite_only' | 'request_approval' | 'open';
  /** Custom permission-preset roles created within this Teamspace */
  customRoles?: CustomTeamRole[];
  /** Set when Owner closes the Teamspace; server deletes once all members leave */
  closedAt?: number | null;
  /** Last synced monotonic revision in Durable Object */
  lastSyncedRev?: number;
  lastSyncedAt?: number;
  updatedAt: number;
}

export interface DeviceIdentityInfo {
  userId: string;
  discriminator: string;
  publicKey: string;
  defaultHomeserver: string;
  keychainProtected: boolean;
  connectedHosts: string[];
  recoveryWordCount?: 12 | 24;
}

export interface ServerlessTeamspaceSummary {
  spaceId: string;
  localId: string;
  name: string;
  ownerUserId: string;
  joinPolicy: 'invite_only' | 'request_approval' | 'open';
  myPermission: MemberPermissionRole;
  myStatus: MemberStatus;
  closedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface TeamspaceInviteCodeResult {
  ok: boolean;
  code?: string;
  spaceId?: string;
  permission?: MemberPermissionRole;
  maxUses?: number;
  expiresAt?: number;
  joinLink?: string;
  appJoinLink?: string;
  error?: string;
}

export interface TeamspaceInviteInfo {
  code: string;
  spaceId: string;
  permission: MemberPermissionRole;
  maxUses: number;
  uses: number;
  expiresAt: number;
  createdAt: number;
  joinLink: string;
  appJoinLink?: string;
}

export interface TeamspacePeer {
  userId: string;
  displayName: string;
  color: string;
  activeNoteId?: string;
}

export interface TeamspaceSyncStatus {
  connected: boolean;
  wsConnected?: boolean;
  spaceId?: string;
  host?: string;
  rev: number;
  syncing: boolean;
  lastSyncedAt?: number;
  conflictCount?: number;
  peers?: TeamspacePeer[];
  closed?: boolean;
  error?: string;
}

export interface JoinTeamspaceResult {
  ok: boolean;
  status?: 'active' | 'pending';
  space?: ServerlessTeamspaceSummary;
  vaultIndex?: VaultIndex | null;
  vaultPath?: string;
  error?: string;
}

export interface InviteMemberPayload {
  email: string;
  permission?: MemberPermissionRole;
  name?: string;
  message?: string;
  vaultPath?: string;
}

export interface CreateMemberPayload {
  name: string;
  userId?: string;
  handle?: string;
  permission?: MemberPermissionRole;
  customRoleId?: string;
  permissionOverrides?: Partial<Record<GranularPermissionKey, boolean>>;
  role?: string;
  email?: string;
  color?: string;
  avatar?: string;
  status?: MemberStatus;
  noteId?: string;
  customFields?: Record<string, FrontmatterValue>;
  vaultPath?: string;
}

export interface UpdateMemberPayload {
  id: string;
  userId?: string;
  name?: string;
  handle?: string;
  permission?: MemberPermissionRole;
  customRoleId?: string;
  permissionOverrides?: Partial<Record<GranularPermissionKey, boolean>>;
  role?: string;
  email?: string;
  color?: string;
  avatar?: string;
  status?: MemberStatus;
  noteId?: string;
  customFields?: Record<string, FrontmatterValue>;
  vaultPath?: string;
}

export interface MentionEntry {
  id: string; // unique key `${sourceId}:${handle}:${lineIndex}`
  handle: string;
  sourceId: string;
  sourceTitle: string;
  sourceIcon?: string;
  context: string;
  updatedAt: number;
}

export interface VaultIndex {
  vaultPath: string;
  vaultName: string;
  tree: VaultTreeNode[];
  notes: NoteSummary[];
  canvases: CanvasSummary[];
  bases: BaseConfig[];
  /** @deprecated alias of bases */
  databases: BaseConfig[];
  members: MemberProfile[];
  teamConfig?: TeamConfig;
  membersBase?: BaseConfig;
  mentions: Record<string, MentionEntry[]>; // keyed by lowercase handle
  backlinks: Record<string, BacklinkEntry[]>;
  unlinkedMentions?: Record<string, UnlinkedMentionEntry[]>;
  tasks?: VaultTaskEntry[];
  missingAssets?: MissingAssetEntry[];
  allTags: TagCount[];
}

export interface ExternalOpenTarget {
  kind: 'note' | 'canvas' | 'base' | 'vault' | 'teamspace-join';
  id: string;
  vaultSwitched?: boolean;
  externalPath?: string;
  joinUrl?: string;
  spaceId?: string;
  inviteCode?: string;
}

export interface EmbeddedBuildMeta {
  version: string;
  commitHash: string;
  shortHash: string;
  branch: string;
  commitDate: string;
  commitMessage: string;
  dirty: boolean;
  repoOwner: string;
  repoName: string;
  repoUrl: string;
  buildTime: string;
}

export type UpdateChannel = 'stable' | 'beta' | 'dev';

export interface AppBuildInfo extends EmbeddedBuildMeta {
  updateMode: 'git' | 'release';
  canUseDevChannel: boolean;
  defaultChannel: UpdateChannel;
  isPackaged: boolean;
}

export interface GitHubCommitSummary {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface GitHubReleaseAsset {
  name: string;
  downloadUrl: string;
  apiUrl?: string;
  size: number;
}

export interface GitHubReleaseInfo {
  tagName: string;
  name: string;
  prerelease: boolean;
  targetCommitish?: string;
  publishedAt: string;
  htmlUrl: string;
  notes: string;
  assets: GitHubReleaseAsset[];
  recommendedAsset?: GitHubReleaseAsset | null;
}

export type UpdateCheckStatus =
  | 'up-to-date'
  | 'update-available'
  | 'ahead'
  | 'diverged'
  | 'no-release'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  channel: UpdateChannel;
  mode: 'git' | 'release';
  repoUrl: string;
  branch: string;
  current: AppBuildInfo;
  latestCommit?: GitHubCommitSummary | null;
  latestRelease?: GitHubReleaseInfo | null;
  behindBy: number;
  aheadBy: number;
  incomingCommits: GitHubCommitSummary[];
  checkedAt: number;
  error?: string;
}

export type UpdateApplyStage =
  | 'idle'
  | 'checking'
  | 'stashing'
  | 'fetching'
  | 'pulling'
  | 'extracting'
  | 'installing'
  | 'building'
  | 'downloading'
  | 'restarting'
  | 'ready'
  | 'error';

export interface UpdateProgressEvent {
  stage: UpdateApplyStage;
  message: string;
  percent?: number;
  log?: string;
}

export interface UpdateApplyOptions {
  channel?: UpdateChannel;
  stashLocalChanges?: boolean;
  assetUrl?: string;
  assetApiUrl?: string;
  assetName?: string;
  targetVersion?: string;
  /** If true, download the installer only without swapping in place */
  manualDownloadOnly?: boolean;
}

export interface UpdateApplyResult {
  ok: boolean;
  mode: 'git' | 'release';
  requiresRestart?: boolean;
  installedInPlace?: boolean;
  autoRestarting?: boolean;
  installedVersion?: string;
  previousCommit?: string;
  newCommit?: string;
  newShortHash?: string;
  stashed?: boolean;
  downloadedFilePath?: string;
  openedReleaseUrl?: boolean;
  error?: string;
  logs: string[];
}

export interface TitleBarOverlayConfig {
  color: string;
  symbolColor: string;
  height?: number;
}

export type WindowMenuCommand =
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'paste-plain'
  | 'delete'
  | 'select-all'
  | 'reveal-vault'
  | 'reset-zoom'
  | 'zoom-in'
  | 'zoom-out'
  | 'toggle-fullscreen'
  | 'reload'
  | 'toggle-devtools'
  | 'minimize'
  | 'toggle-maximize'
  | 'close'
  | 'quit';

export type TeamspaceYjsOutgoingMessage =
  | { type: 'yjs:join'; path: string; baseHash?: string }
  | { type: 'yjs:leave'; path: string }
  | { type: 'yjs:seed'; path: string; baseHash: string; state: string }
  | { type: 'yjs:update'; path: string; update: string }
  | { type: 'yjs:awareness'; path: string; update: string };

export type TeamspaceYjsIncomingEvent =
  | { type: 'yjs:sync'; path: string; state: string; baseHash?: string }
  | { type: 'yjs:seed-needed'; path: string; baseHash?: string }
  | { type: 'yjs:update'; path: string; update: string; actorUserId?: string }
  | { type: 'yjs:awareness'; path: string; update: string; userId?: string }
  | { type: 'yjs:peer-left'; path: string; userId: string }
  | { type: 'yjs:ws-reconnected' };

export interface ExternalImportResult {
  importedNotes: string[];
  importedCanvases: string[];
  importedBases: string[];
  importedFolders: string[];
  importedAssets: string[];
  skippedCount: number;
  firstOpenedTarget?: {
    kind: 'note' | 'canvas' | 'base' | 'file';
    id: string;
  };
}

export interface ExternalImportFileEntry {
  relativePath: string;
  textContent?: string;
  base64Data?: string;
}

export interface KalemAPI {
  platform: string;
  hasTitleBarOverlay?: boolean;
  setTitleBarOverlay?: (options: TitleBarOverlayConfig) => Promise<void>;
  setAppIcon?: (
    pngDataUrl: string,
    options?: { syncOsBundle?: boolean }
  ) => Promise<boolean>;
  resetOsAppIcon?: () => Promise<boolean>;
  runWindowMenuCommand?: (command: WindowMenuCommand) => Promise<boolean>;
  getVaultInfo: () => Promise<{ vaultPath: string; vaultName: string; vaultKind: VaultKind }>;
  getVaultProfiles: () => Promise<VaultProfile[]>;
  openVaultProfile: (vaultPath: string) => Promise<VaultIndex | null>;
  updateVaultProfile?: (payload: {
    path: string;
    newPath?: string;
    name?: string;
    kind?: VaultKind;
    favoriteNoteIds?: string[];
  }) => Promise<VaultProfile[]>;
  removeVaultProfile?: (
    vaultPath: string,
    options?: { deleteFromDisk?: boolean }
  ) => Promise<VaultProfile[]>;
  pickFolderPath?: () => Promise<string | null>;
  selectVaultFolder: () => Promise<VaultIndex | null>;
  scanVault: (options?: { showHiddenFolders?: boolean }) => Promise<VaultIndex>;
  readNote: (noteId: string) => Promise<NoteDocument | null>;
  writeNote: (
    noteId: string,
    payload: { content: string; frontmatter: NoteFrontmatter; source?: 'yjs' }
  ) => Promise<NoteDocument>;
  writeNoteRaw: (noteId: string, raw: string) => Promise<NoteDocument>;
  createNote: (options: {
    folder?: string;
    title: string;
    content?: string;
    frontmatter?: NoteFrontmatter;
  }) => Promise<NoteDocument>;
  renameNote: (noteId: string, newTitle: string) => Promise<NoteDocument | null>;
  moveNote: (noteId: string, targetFolder: string) => Promise<NoteDocument | null>;
  deleteNote: (noteId: string) => Promise<boolean>;
  createUnresolvedBaseRecord?: (payload: {
    folder: string;
    title: string;
    frontmatter?: NoteFrontmatter;
    baseId?: string;
    icon?: string;
    cover?: string;
  }) => Promise<NoteSummary>;
  updateUnresolvedBaseRecord?: (
    recordId: string,
    patch: {
      title?: string;
      folder?: string;
      icon?: string;
      cover?: string;
      frontmatter?: NoteFrontmatter;
      mergeFrontmatter?: boolean;
    }
  ) => Promise<NoteSummary | null>;
  deleteUnresolvedBaseRecord?: (recordId: string) => Promise<boolean>;
  materializeBaseRecord?: (recordId: string) => Promise<NoteDocument | null>;
  createFolder: (parentFolder: string, name: string) => Promise<string>;
  renameFolder: (
    folderPath: string,
    newName: string
  ) => Promise<{ oldPath: string; newPath: string } | null>;
  moveFolder?: (
    folderPath: string,
    targetFolder: string
  ) => Promise<{ oldPath: string; newPath: string } | null>;
  deleteFolder: (folderPath: string) => Promise<boolean>;
  getPathForFile?: (file: File) => string;
  importExternalPaths?: (
    sourcePaths: string[],
    targetFolder?: string
  ) => Promise<ExternalImportResult>;
  importExternalFiles?: (
    files: ExternalImportFileEntry[],
    targetFolder?: string
  ) => Promise<ExternalImportResult>;
  importDocuments?: (
    kind: 'csv' | 'pdf' | 'markdown' | 'html' | 'docx'
  ) => Promise<{
    canceled?: boolean;
    createdNoteIds: string[];
    createdBaseIds: string[];
    errors: string[];
  }>;
  revealInFileManager: (relativePath: string) => Promise<boolean>;
  readTextFile?: (
    relativePath: string
  ) => Promise<{ content: string; size: number; updatedAt: number } | null>;
  readBinaryFile?: (relativePath: string) => Promise<Uint8Array | null>;
  writeTextFile?: (relativePath: string, content: string) => Promise<boolean>;
  renameVaultFile?: (
    relativePath: string,
    newName: string
  ) => Promise<{ oldPath: string; newPath: string } | null>;
  moveVaultFile?: (
    relativePath: string,
    targetFolder: string
  ) => Promise<{ oldPath: string; newPath: string } | null>;
  deleteVaultFile?: (relativePath: string) => Promise<boolean>;
  createDatabase: (options: {
    parentFolder?: string;
    name: string;
    icon?: string;
    description?: string;
    sourceFolder?: string;
    properties?: BasePropertyDef[];
  }) => Promise<BaseConfig>;
  updateDatabaseConfig: (config: BaseConfig) => Promise<BaseConfig>;
  renameDatabase?: (baseId: string, newName: string) => Promise<BaseConfig | null>;
  moveDatabase?: (baseId: string, targetFolder: string) => Promise<BaseConfig | null>;
  deleteDatabase?: (baseId: string) => Promise<boolean>;
  readCanvas: (canvasId: string) => Promise<CanvasDocument | null>;
  writeCanvas: (canvasId: string, data: CanvasData) => Promise<CanvasDocument>;
  createCanvas: (options: {
    folder?: string;
    name: string;
    initialData?: CanvasData;
  }) => Promise<CanvasDocument>;
  renameCanvas: (canvasId: string, newName: string) => Promise<CanvasDocument | null>;
  moveCanvas?: (canvasId: string, targetFolder: string) => Promise<CanvasDocument | null>;
  deleteCanvas: (canvasId: string) => Promise<boolean>;
  readInk: (docKey: string) => Promise<InkDocument | null>;
  writeInk: (docKey: string, strokes: CanvasStroke[]) => Promise<InkDocument>;
  readActionButtons?: () => Promise<unknown[]>;
  writeActionButtons?: (buttons: unknown[]) => Promise<boolean>;
  getUserProfile?: () => Promise<LocalUserProfile | null>;
  saveUserProfile?: (payload: SaveUserProfilePayload) => Promise<LocalUserProfile>;
  pickUserAvatar?: () => Promise<string | null>;
  getDeviceIdentity?: () => Promise<DeviceIdentityInfo>;
  exportRecoveryKey?: () => Promise<string | null>;
  importRecoveryKey?: (
    recoveryKey: string
  ) => Promise<{
    ok: boolean;
    profile?: LocalUserProfile;
    identity?: DeviceIdentityInfo;
    error?: string;
  }>;
  setDefaultHomeserver?: (
    url: string
  ) => Promise<{ ok: boolean; url: string; error?: string }>;
  publishTeamspace?: (options?: {
    name?: string;
    homeserverUrl?: string;
    joinPolicy?: 'invite_only' | 'request_approval' | 'open';
  }) => Promise<{
    ok: boolean;
    space?: ServerlessTeamspaceSummary;
    teamConfig?: TeamConfig;
    error?: string;
  }>;
  joinTeamspaceById?: (
    input: string,
    inviteCode?: string
  ) => Promise<JoinTeamspaceResult>;
  createTeamspaceInvite?: (options?: {
    permission?: MemberPermissionRole;
    maxUses?: number;
  }) => Promise<TeamspaceInviteCodeResult>;
  listTeamspaceInvites?: () => Promise<{
    ok: boolean;
    invites: TeamspaceInviteInfo[];
    error?: string;
  }>;
  revokeTeamspaceInvite?: (
    code: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateTeamspaceSettings?: (patch: {
    name?: string;
    joinPolicy?: 'invite_only' | 'request_approval' | 'open';
  }) => Promise<{
    ok: boolean;
    space?: ServerlessTeamspaceSummary;
    teamConfig?: TeamConfig;
    error?: string;
  }>;
  leaveTeamspace?: () => Promise<{ ok: boolean; error?: string }>;
  deleteTeamspace?: (options?: {
    deleteLocalFolder?: boolean;
  }) => Promise<{ ok: boolean; switchedVault?: VaultIndex | null; error?: string }>;
  addTeamspaceMemberById?: (
    userId: string,
    permission?: MemberPermissionRole
  ) => Promise<{ ok: boolean; error?: string }>;
  listPendingTeamspaceInvites?: () => Promise<ServerlessTeamspaceSummary[]>;
  declineTeamspaceInvite?: (
    spaceId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  syncTeamspaceNow?: () => Promise<TeamspaceSyncStatus>;
  getTeamspaceSyncStatus?: () => Promise<TeamspaceSyncStatus>;
  setTeamspacePresence?: (activeNoteId?: string) => Promise<void>;
  sendTeamspaceYjs?: (message: TeamspaceYjsOutgoingMessage) => Promise<boolean>;
  onTeamspaceYjsEvent?: (
    callback: (event: TeamspaceYjsIncomingEvent) => void
  ) => () => void;
  onTeamspaceStatusChanged?: (
    callback: (status: TeamspaceSyncStatus) => void
  ) => () => void;
  getAuthState?: () => Promise<AuthState>;
  setAuthApiUrl?: (
    url: string
  ) => Promise<{ ok: boolean; apiUrl: string; error?: string }>;
  requestAuthOtp?: (
    email: string,
    locale?: ResolvedLocale
  ) => Promise<AuthOtpRequestResult>;
  verifyAuthOtp?: (email: string, code: string) => Promise<AuthVerifyResult>;
  updateAuthProfile?: (
    payload: AuthProfileUpdatePayload
  ) => Promise<AuthProfileUpdateResult>;
  checkAuthUsername?: (username: string) => Promise<AuthUsernameCheckResult>;
  logoutAuth?: () => Promise<boolean>;
  acceptCloudInvite?: (
    token: string
  ) => Promise<{
    ok: boolean;
    invite?: CloudVaultInvite;
    member?: MemberProfile | null;
    error?: string;
  }>;
  getTeamConfig?: () => Promise<TeamConfig>;
  saveTeamConfig?: (patch: Partial<TeamConfig>) => Promise<TeamConfig>;
  listMembers?: (vaultPath?: string) => Promise<MemberProfile[]>;
  createMember?: (payload: CreateMemberPayload) => Promise<MemberProfile>;
  inviteMember?: (payload: InviteMemberPayload) => Promise<MemberProfile>;
  acceptInvite?: (inviteToken?: string) => Promise<MemberProfile | null>;
  updateMember?: (payload: UpdateMemberPayload) => Promise<MemberProfile | null>;
  deleteMember?: (memberId: string, vaultPath?: string) => Promise<boolean>;
  requestJoinTeam?: () => Promise<MemberProfile>;
  saveMembersBase?: (config: BaseConfig) => Promise<BaseConfig>;
  saveAsset: (payload: {
    fileName: string;
    base64Data: string;
    contextPath?: string;
  }) => Promise<{ relativePath: string; fileName: string; url: string }>;
  cleanupUnusedAssets?: () => Promise<{ deletedCount: number; freedBytes: number }>;
  pickAssetFile: (options?: {
    kind?: AssetPickKind;
  }) => Promise<{ relativePath: string; fileName: string; url: string } | null>;
  openAsset: (relativePath: string) => Promise<boolean>;
  resolveAssetUrl: (relativePath: string) => string;
  fetchLinkPreview?: (url: string) => Promise<LinkPreviewData>;
  isSecretStorageAvailable: () => Promise<boolean>;
  setSecret: (key: string, value: string) => Promise<boolean>;
  getSecret: (key: string) => Promise<string | null>;
  deleteSecret: (key: string) => Promise<boolean>;
  getSystemAccentColor: () => Promise<string | null>;
  showEmojiPanel?: () => Promise<boolean>;
  onSystemAccentColorChanged: (callback: (hex: string) => void) => () => void;
  setAppLocale?: (locale: ResolvedLocale) => Promise<void>;
  getUserDataPath?: () => Promise<string | null>;
  openUserDataFolder?: () => Promise<boolean>;
  openFileDialog?: () => Promise<ExternalOpenTarget | null>;
  consumePendingOpenTargets?: () => Promise<ExternalOpenTarget[]>;
  onOpenTarget?: (callback: (target: ExternalOpenTarget) => void) => () => void;
  getAppBuildInfo?: () => Promise<AppBuildInfo>;
  checkForUpdates?: (channel?: UpdateChannel) => Promise<UpdateCheckResult>;
  applyUpdate?: (options?: UpdateApplyOptions) => Promise<UpdateApplyResult>;
  relaunchApp?: () => Promise<void>;
  openExternalUrl?: (url: string) => Promise<boolean>;
  onUpdateProgress?: (callback: (progress: UpdateProgressEvent) => void) => () => void;
  onMenuAction?: (callback: (action: string) => void) => () => void;
  onVaultProfilesChanged?: (
    callback: (profiles: VaultProfile[]) => void
  ) => () => void;
  onVaultChanged: (callback: (changedPaths?: string[]) => void) => () => void;
  googleCalendar?: {
    getStatus: () => Promise<GoogleCalendarConnectionStatus>;
    saveClientConfig: (config: {
      clientId: string;
      clientSecret?: string;
    }) => Promise<GoogleCalendarConnectionStatus>;
    connect: () => Promise<GoogleCalendarConnectionStatus>;
    disconnect: () => Promise<GoogleCalendarConnectionStatus>;
    listCalendars: () => Promise<GoogleCalendarInfo[]>;
    createCalendar: (params: {
      summary: string;
      description?: string;
    }) => Promise<GoogleCalendarInfo>;
    ensureVaultCalendar: (params: {
      vaultName: string;
    }) => Promise<GoogleCalendarInfo>;
    listEvents: (params: {
      calendarId: string;
      timeMin?: string;
      timeMax?: string;
    }) => Promise<GoogleCalendarEvent[]>;
    createEvent: (params: {
      calendarId: string;
      event: GoogleCalendarEventInput;
    }) => Promise<GoogleCalendarEvent>;
    updateEvent: (params: {
      calendarId: string;
      eventId: string;
      event: Partial<GoogleCalendarEventInput>;
    }) => Promise<GoogleCalendarEvent>;
    deleteEvent: (params: {
      calendarId: string;
      eventId: string;
    }) => Promise<boolean>;
    getSyncMeta: (baseId: string) => Promise<GoogleCalendarSyncMeta>;
    setSyncMeta: (
      baseId: string,
      meta: GoogleCalendarSyncMeta
    ) => Promise<GoogleCalendarSyncMeta>;
  };
  googleDrive?: {
    getStatus: () => Promise<GoogleDriveConnectionStatus>;
    connect: () => Promise<GoogleDriveConnectionStatus>;
    disconnect: () => Promise<GoogleDriveConnectionStatus>;
    listSharedDrives: () => Promise<GoogleSharedDriveInfo[]>;
    listFiles: (params: {
      driveId?: string;
      folderId?: string;
      sharedWithMe?: boolean;
      query?: string;
    }) => Promise<GoogleDriveFileItem[]>;
    downloadFile: (params: {
      fileId: string;
      fileName: string;
      mimeType: string;
    }) => Promise<GoogleDriveDownloadedFile>;
  };
}

export interface LinkPreviewData {
  url: string;
  title: string;
  description?: string;
  image?: string;
  favicon?: string;
  siteName?: string;
}

export type AssetPickKind = 'image' | 'media' | 'pdf' | 'any';

/** @deprecated Use KalemAPI */
export type TerracotaAPI = KalemAPI;
