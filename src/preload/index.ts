import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import type {
  BackupFolderResult,
  Bootstrap,
  ConfigImportPreviewResult,
  ConfigLoadResult,
  ConfigSaveResult,
  FileExportResult,
  LauncherApi,
  LauncherConfig,
  OpenConfigResult,
  PathPickResult,
  RunEvent,
  RunResult,
  TransferSettings
} from '../shared/types'

const api: LauncherApi = {
  getBootstrap: (): Promise<Bootstrap> => ipcRenderer.invoke(IPC.getBootstrap),
  getConfig: (): Promise<ConfigLoadResult> => ipcRenderer.invoke(IPC.getConfig),
  saveConfig: (config: LauncherConfig): Promise<ConfigSaveResult> =>
    ipcRenderer.invoke(IPC.saveConfig, config),
  runTask: (taskId: string, choiceId?: string): Promise<RunResult> =>
    ipcRenderer.invoke(IPC.runTask, taskId, choiceId),
  openConfigFolder: (): Promise<OpenConfigResult> => ipcRenderer.invoke(IPC.openConfigFolder),
  pickExecutable: (defaultPath?: string): Promise<PathPickResult> =>
    ipcRenderer.invoke(IPC.pickExecutable, defaultPath),
  pickFolder: (defaultPath?: string): Promise<PathPickResult> =>
    ipcRenderer.invoke(IPC.pickFolder, defaultPath),
  importConfigPreview: (): Promise<ConfigImportPreviewResult> =>
    ipcRenderer.invoke(IPC.importConfigPreview),
  importConfigApply: (): Promise<ConfigSaveResult> =>
    ipcRenderer.invoke(IPC.importConfigApply),
  exportConfig: (): Promise<FileExportResult> => ipcRenderer.invoke(IPC.exportConfig),
  restoreSeedConfig: (): Promise<ConfigSaveResult> =>
    ipcRenderer.invoke(IPC.restoreSeedConfig),
  getTransferSettings: (): Promise<TransferSettings> =>
    ipcRenderer.invoke(IPC.getTransferSettings),
  chooseBackupFolder: (): Promise<BackupFolderResult> =>
    ipcRenderer.invoke(IPC.chooseBackupFolder),
  setEditorDirty: (dirty: boolean): void => {
    ipcRenderer.send(IPC.editorDirty, dirty)
  },
  onRunEvent: (callback: (event: RunEvent) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, event: RunEvent): void => callback(event)
    ipcRenderer.on(IPC.runEvent, listener)
    return () => {
      ipcRenderer.removeListener(IPC.runEvent, listener)
    }
  }
}

contextBridge.exposeInMainWorld('launcher', Object.freeze(api))
