import { contextBridge, ipcRenderer } from 'electron';
import type { TerracotaAPI } from '../shared/types';

const api: TerracotaAPI = {
  getVaultInfo: () => ipcRenderer.invoke('vault:get-info'),
  selectVaultFolder: () => ipcRenderer.invoke('vault:select-folder'),
  scanVault: () => ipcRenderer.invoke('vault:scan'),
  readNote: (noteId) => ipcRenderer.invoke('note:read', noteId),
  writeNote: (noteId, payload) => ipcRenderer.invoke('note:write', noteId, payload),
  writeNoteRaw: (noteId, raw) => ipcRenderer.invoke('note:write-raw', noteId, raw),
  createNote: (options) => ipcRenderer.invoke('note:create', options),
  renameNote: (noteId, newTitle) => ipcRenderer.invoke('note:rename', noteId, newTitle),
  deleteNote: (noteId) => ipcRenderer.invoke('note:delete', noteId),
  createFolder: (parentFolder, name) =>
    ipcRenderer.invoke('folder:create', parentFolder, name),
  deleteFolder: (folderPath) => ipcRenderer.invoke('folder:delete', folderPath),
  createDatabase: (options) => ipcRenderer.invoke('db:create', options),
  updateDatabaseConfig: (config) => ipcRenderer.invoke('db:update-config', config),
  onVaultChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('vault:changed', listener);
    return () => {
      ipcRenderer.removeListener('vault:changed', listener);
    };
  },
};

contextBridge.exposeInMainWorld('terracota', api);
