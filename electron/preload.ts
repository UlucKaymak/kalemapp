import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  ExternalOpenTarget,
  KalemAPI,
  TeamspaceSyncStatus,
  TeamspaceYjsIncomingEvent,
  UpdateProgressEvent,
  VaultProfile,
} from '../shared/types';

const api: KalemAPI = {
  platform: process.platform,
  hasTitleBarOverlay: process.platform === 'win32',
  setTitleBarOverlay: (options) =>
    ipcRenderer.invoke('window:set-titlebar-overlay', options),
  setAppIcon: (pngDataUrl, options) =>
    ipcRenderer.invoke('app:set-icon', pngDataUrl, options),
  resetOsAppIcon: () => ipcRenderer.invoke('app:reset-os-icon'),
  runWindowMenuCommand: (command) =>
    ipcRenderer.invoke('window:menu-command', command),
  getVaultInfo: () => ipcRenderer.invoke('vault:get-info'),
  getVaultProfiles: () => ipcRenderer.invoke('vault:get-profiles'),
  openVaultProfile: (vaultPath) => ipcRenderer.invoke('vault:open-profile', vaultPath),
  updateVaultProfile: (payload) => ipcRenderer.invoke('vault:update-profile', payload),
  removeVaultProfile: (vaultPath, options) =>
    ipcRenderer.invoke('vault:remove-profile', vaultPath, options),
  pickFolderPath: () => ipcRenderer.invoke('vault:pick-folder-path'),
  selectVaultFolder: () => ipcRenderer.invoke('vault:select-folder'),
  scanVault: (options) => ipcRenderer.invoke('vault:scan', options),
  readNote: (noteId) => ipcRenderer.invoke('note:read', noteId),
  writeNote: (noteId, payload) => ipcRenderer.invoke('note:write', noteId, payload),
  writeNoteRaw: (noteId, raw) => ipcRenderer.invoke('note:write-raw', noteId, raw),
  createNote: (options) => ipcRenderer.invoke('note:create', options),
  renameNote: (noteId, newTitle) => ipcRenderer.invoke('note:rename', noteId, newTitle),
  moveNote: (noteId, targetFolder) =>
    ipcRenderer.invoke('note:move', noteId, targetFolder),
  deleteNote: (noteId) => ipcRenderer.invoke('note:delete', noteId),
  createUnresolvedBaseRecord: (payload) =>
    ipcRenderer.invoke('base-record:create-unresolved', payload),
  updateUnresolvedBaseRecord: (recordId, patch) =>
    ipcRenderer.invoke('base-record:update-unresolved', recordId, patch),
  deleteUnresolvedBaseRecord: (recordId) =>
    ipcRenderer.invoke('base-record:delete-unresolved', recordId),
  materializeBaseRecord: (recordId) =>
    ipcRenderer.invoke('base-record:materialize', recordId),
  createFolder: (parentFolder, name) =>
    ipcRenderer.invoke('folder:create', parentFolder, name),
  renameFolder: (folderPath, newName) =>
    ipcRenderer.invoke('folder:rename', folderPath, newName),
  moveFolder: (folderPath, targetFolder) =>
    ipcRenderer.invoke('folder:move', folderPath, targetFolder),
  deleteFolder: (folderPath) => ipcRenderer.invoke('folder:delete', folderPath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  importExternalPaths: (sourcePaths, targetFolder) =>
    ipcRenderer.invoke('vault:import-external', sourcePaths, targetFolder),
  importDocuments: (kind) => ipcRenderer.invoke('vault:import-documents', kind),
  revealInFileManager: (relativePath) =>
    ipcRenderer.invoke('fs:reveal', relativePath),
  readTextFile: (relativePath) =>
    ipcRenderer.invoke('file:read-text', relativePath),
  readBinaryFile: (relativePath) =>
    ipcRenderer.invoke('file:read-binary', relativePath),
  writeTextFile: (relativePath, content) =>
    ipcRenderer.invoke('file:write-text', relativePath, content),
  renameVaultFile: (relativePath, newName) =>
    ipcRenderer.invoke('file:rename', relativePath, newName),
  moveVaultFile: (relativePath, targetFolder) =>
    ipcRenderer.invoke('file:move', relativePath, targetFolder),
  deleteVaultFile: (relativePath) =>
    ipcRenderer.invoke('file:delete', relativePath),
  createDatabase: (options) => ipcRenderer.invoke('db:create', options),
  updateDatabaseConfig: (config) => ipcRenderer.invoke('db:update-config', config),
  renameDatabase: (baseId, newName) => ipcRenderer.invoke('db:rename', baseId, newName),
  moveDatabase: (baseId, targetFolder) =>
    ipcRenderer.invoke('db:move', baseId, targetFolder),
  deleteDatabase: (baseId) => ipcRenderer.invoke('db:delete', baseId),
  readCanvas: (canvasId) => ipcRenderer.invoke('canvas:read', canvasId),
  writeCanvas: (canvasId, data) => ipcRenderer.invoke('canvas:write', canvasId, data),
  createCanvas: (options) => ipcRenderer.invoke('canvas:create', options),
  renameCanvas: (canvasId, newName) => ipcRenderer.invoke('canvas:rename', canvasId, newName),
  moveCanvas: (canvasId, targetFolder) =>
    ipcRenderer.invoke('canvas:move', canvasId, targetFolder),
  deleteCanvas: (canvasId) => ipcRenderer.invoke('canvas:delete', canvasId),
  readInk: (docKey) => ipcRenderer.invoke('ink:read', docKey),
  writeInk: (docKey, strokes) => ipcRenderer.invoke('ink:write', docKey, strokes),
  readActionButtons: () => ipcRenderer.invoke('buttons:read'),
  writeActionButtons: (buttons) => ipcRenderer.invoke('buttons:write', buttons),
  getUserProfile: () => ipcRenderer.invoke('user:get-profile'),
  saveUserProfile: (payload) => ipcRenderer.invoke('user:save-profile', payload),
  pickUserAvatar: () => ipcRenderer.invoke('user:pick-avatar'),
  getDeviceIdentity: () => ipcRenderer.invoke('identity:get-info'),
  exportRecoveryKey: () => ipcRenderer.invoke('identity:export-recovery-key'),
  importRecoveryKey: (recoveryKey) =>
    ipcRenderer.invoke('identity:import-recovery-key', recoveryKey),
  setDefaultHomeserver: (url) =>
    ipcRenderer.invoke('identity:set-default-homeserver', url),
  publishTeamspace: (options) =>
    ipcRenderer.invoke('teamspace:publish', options),
  joinTeamspaceById: (input, inviteCode) =>
    ipcRenderer.invoke('teamspace:join-by-id', input, inviteCode),
  createTeamspaceInvite: (options) =>
    ipcRenderer.invoke('teamspace:create-invite', options),
  listTeamspaceInvites: () => ipcRenderer.invoke('teamspace:list-invites'),
  revokeTeamspaceInvite: (code) =>
    ipcRenderer.invoke('teamspace:revoke-invite', code),
  updateTeamspaceSettings: (patch) =>
    ipcRenderer.invoke('teamspace:update-settings', patch),
  leaveTeamspace: () => ipcRenderer.invoke('teamspace:leave'),
  deleteTeamspace: (options) =>
    ipcRenderer.invoke('teamspace:delete-remote', options),
  addTeamspaceMemberById: (userId, permission) =>
    ipcRenderer.invoke('teamspace:add-member-by-id', userId, permission),
  listPendingTeamspaceInvites: () =>
    ipcRenderer.invoke('teamspace:list-pending-invites'),
  declineTeamspaceInvite: (spaceId) =>
    ipcRenderer.invoke('teamspace:decline-invite', spaceId),
  syncTeamspaceNow: () => ipcRenderer.invoke('teamspace:sync-now'),
  getTeamspaceSyncStatus: () => ipcRenderer.invoke('teamspace:sync-status'),
  setTeamspacePresence: (activeNoteId) =>
    ipcRenderer.invoke('teamspace:set-presence', activeNoteId),
  sendTeamspaceYjs: (message) =>
    ipcRenderer.invoke('teamspace:yjs-send', message),
  onTeamspaceYjsEvent: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: TeamspaceYjsIncomingEvent
    ) => callback(payload);
    ipcRenderer.on('teamspace:yjs-event', listener);
    return () => {
      ipcRenderer.removeListener('teamspace:yjs-event', listener);
    };
  },
  onTeamspaceStatusChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      status: TeamspaceSyncStatus
    ) => callback(status);
    ipcRenderer.on('teamspace:status-changed', listener);
    return () => {
      ipcRenderer.removeListener('teamspace:status-changed', listener);
    };
  },
  getAuthState: () => ipcRenderer.invoke('auth:get-state'),
  setAuthApiUrl: (url) => ipcRenderer.invoke('auth:set-api-url', url),
  requestAuthOtp: (email, locale) =>
    ipcRenderer.invoke('auth:request-otp', email, locale),
  verifyAuthOtp: (email, code) =>
    ipcRenderer.invoke('auth:verify-otp', email, code),
  updateAuthProfile: (payload) =>
    ipcRenderer.invoke('auth:update-profile', payload),
  checkAuthUsername: (username) =>
    ipcRenderer.invoke('auth:check-username', username),
  logoutAuth: () => ipcRenderer.invoke('auth:logout'),
  acceptCloudInvite: (token) =>
    ipcRenderer.invoke('auth:accept-cloud-invite', token),
  getTeamConfig: () => ipcRenderer.invoke('team:get-config'),
  saveTeamConfig: (patch) => ipcRenderer.invoke('team:save-config', patch),
  listMembers: (vaultPath) => ipcRenderer.invoke('team:list-members', vaultPath),
  createMember: (payload) => ipcRenderer.invoke('team:create-member', payload),
  inviteMember: (payload) => ipcRenderer.invoke('team:invite-member', payload),
  acceptInvite: (inviteToken) => ipcRenderer.invoke('team:accept-invite', inviteToken),
  updateMember: (payload) => ipcRenderer.invoke('team:update-member', payload),
  deleteMember: (memberId, vaultPath) =>
    ipcRenderer.invoke('team:delete-member', memberId, vaultPath),
  requestJoinTeam: () => ipcRenderer.invoke('team:request-join'),
  saveMembersBase: (config) => ipcRenderer.invoke('team:save-members-base', config),
  saveAsset: (payload) => ipcRenderer.invoke('asset:save', payload),
  cleanupUnusedAssets: () => ipcRenderer.invoke('vault:cleanup-assets'),
  pickAssetFile: (options) => ipcRenderer.invoke('asset:pick', options),
  openAsset: (relativePath) => ipcRenderer.invoke('asset:open', relativePath),
  fetchLinkPreview: (url) => ipcRenderer.invoke('link:fetch-preview', url),
  resolveAssetUrl: (relativePath) => {
    if (!relativePath) return '';
    if (/^(https?:|data:|blob:|kalem-asset:|terracota-asset:)/i.test(relativePath)) {
      return relativePath;
    }
    return `kalem-asset://vault/${encodeURI(relativePath.replace(/^\/+/, ''))}`;
  },
  isSecretStorageAvailable: () => ipcRenderer.invoke('secrets:available'),
  setSecret: (key, value) => ipcRenderer.invoke('secrets:set', key, value),
  getSecret: (key) => ipcRenderer.invoke('secrets:get', key),
  deleteSecret: (key) => ipcRenderer.invoke('secrets:delete', key),
  getSystemAccentColor: () => ipcRenderer.invoke('system:accent-color'),
  showEmojiPanel: () => ipcRenderer.invoke('system:show-emoji-panel'),
  setAppLocale: (locale) => ipcRenderer.invoke('app:set-locale', locale),
  getUserDataPath: () => ipcRenderer.invoke('app:get-user-data-path'),
  openUserDataFolder: () => ipcRenderer.invoke('app:open-user-data-folder'),
  openFileDialog: () => ipcRenderer.invoke('app:open-file-dialog'),
  consumePendingOpenTargets: () =>
    ipcRenderer.invoke('app:consume-pending-open-targets'),
  onOpenTarget: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      target: ExternalOpenTarget
    ) => callback(target);
    ipcRenderer.on('app:open-target', listener);
    return () => {
      ipcRenderer.removeListener('app:open-target', listener);
    };
  },
  getAppBuildInfo: () => ipcRenderer.invoke('app:get-build-info'),
  checkForUpdates: (channel) => ipcRenderer.invoke('updater:check', channel),
  applyUpdate: (options) => ipcRenderer.invoke('updater:apply', options),
  relaunchApp: () => ipcRenderer.invoke('updater:relaunch'),
  openExternalUrl: (url) => ipcRenderer.invoke('app:open-external-url', url),
  onUpdateProgress: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: UpdateProgressEvent
    ) => callback(progress);
    ipcRenderer.on('updater:progress', listener);
    return () => {
      ipcRenderer.removeListener('updater:progress', listener);
    };
  },
  onSystemAccentColorChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, hex: string) =>
      callback(hex);
    ipcRenderer.on('system:accent-changed', listener);
    return () => {
      ipcRenderer.removeListener('system:accent-changed', listener);
    };
  },
  onMenuAction: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) =>
      callback(action);
    ipcRenderer.on('menu:action', listener);
    return () => {
      ipcRenderer.removeListener('menu:action', listener);
    };
  },
  onVaultProfilesChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      profiles: VaultProfile[]
    ) => callback(profiles);
    ipcRenderer.on('vault:profiles-changed', listener);
    return () => {
      ipcRenderer.removeListener('vault:profiles-changed', listener);
    };
  },
  onVaultChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      changedPaths?: string[]
    ) => callback(changedPaths);
    ipcRenderer.on('vault:changed', listener);
    return () => {
      ipcRenderer.removeListener('vault:changed', listener);
    };
  },
  googleCalendar: {
    getStatus: () => ipcRenderer.invoke('gcal:status'),
    saveClientConfig: (config) =>
      ipcRenderer.invoke('gcal:save-client-config', config),
    connect: () => ipcRenderer.invoke('gcal:connect'),
    disconnect: () => ipcRenderer.invoke('gcal:disconnect'),
    listCalendars: () => ipcRenderer.invoke('gcal:list-calendars'),
    createCalendar: (params) =>
      ipcRenderer.invoke('gcal:create-calendar', params),
    ensureVaultCalendar: (params) =>
      ipcRenderer.invoke('gcal:ensure-vault-calendar', params),
    listEvents: (params) => ipcRenderer.invoke('gcal:list-events', params),
    createEvent: (params) => ipcRenderer.invoke('gcal:create-event', params),
    updateEvent: (params) => ipcRenderer.invoke('gcal:update-event', params),
    deleteEvent: (params) => ipcRenderer.invoke('gcal:delete-event', params),
    getSyncMeta: (baseId) => ipcRenderer.invoke('gcal:get-sync-meta', baseId),
    setSyncMeta: (baseId, meta) =>
      ipcRenderer.invoke('gcal:set-sync-meta', baseId, meta),
  },
  googleDrive: {
    getStatus: () => ipcRenderer.invoke('gdrive:status'),
    connect: () => ipcRenderer.invoke('gdrive:connect'),
    disconnect: () => ipcRenderer.invoke('gdrive:disconnect'),
    listSharedDrives: () => ipcRenderer.invoke('gdrive:list-drives'),
    listFiles: (params) => ipcRenderer.invoke('gdrive:list-files', params),
    downloadFile: (params) => ipcRenderer.invoke('gdrive:download-file', params),
  },
};

contextBridge.exposeInMainWorld('kalem', api);
contextBridge.exposeInMainWorld('terracota', api);
