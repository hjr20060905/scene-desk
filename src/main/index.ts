import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { basename, isAbsolute, join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { IPC } from '../shared/ipc'
import { formatIssues, isAbsoluteWindowsPath } from '../shared/config-schema'
import { validateConfigImport } from '../shared/config-transfer'
import { SEED_CONFIG } from '../shared/seed'
import type {
  ActionRunResult,
  BackupFolderResult,
  Bootstrap,
  ConfigImportPreviewResult,
  ConfigLoadResult,
  ConfigSaveResult,
  FileExportResult,
  LauncherConfig,
  OpenConfigResult,
  PathPickResult,
  RunEvent,
  RunResult,
  TransferSettings
} from '../shared/types'
import { ActionError, describeAction, runAction } from './actions'
import {
  ConfigError,
  ensureConfig,
  loadConfig,
  readConfig,
  safeConfigPath,
  saveConfig as persistConfig,
  toBootstrap,
  writeJsonAtomic
} from './config-store'
import { collectPathWarnings } from './path-check'
import {
  configExportName,
  promptBackupDir,
  readJsonFile,
  showOpenJsonDialog,
  showSaveJsonDialog
} from './transfer'
import { backupDirectory, hasBackupDir, transferSettings } from './preferences'

const MAX_SAVE_BYTES = 2_000_000

app.setName('Scene Desk')

// Local development / testing escape hatch: keep experiments away from the
// real `%APPDATA%\Scene Desk` config. Must run before the single-instance lock.
const isolatedUserData = process.env.SCENE_DESK_USER_DATA
if (isolatedUserData) {
  if (!isAbsolute(isolatedUserData)) {
    console.error('SCENE_DESK_USER_DATA must be an absolute path:', isolatedUserData)
  } else {
    try {
      mkdirSync(isolatedUserData, { recursive: true })
      app.setPath('userData', isolatedUserData)
    } catch (error) {
      console.error('Could not apply SCENE_DESK_USER_DATA:', error)
    }
  }
}

let mainWindow: BrowserWindow | null = null
let editorDirty = false

type PendingConfigImport = {
  config: LauncherConfig
  at: number
}

// The renderer never passes file paths. A preview caches the parsed config so
// "apply" writes exactly what the user saw, then expires after ten minutes.
let pendingConfigImport: PendingConfigImport | null = null
const PENDING_IMPORT_TTL_MS = 10 * 60 * 1000

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'Scene Desk',
    backgroundColor: '#EDF0EC',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    const window = mainWindow
    if (!editorDirty || !window) return

    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      buttons: ['取消', '放弃修改并退出'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: 'Scene Desk',
      message: '有未保存的修改',
      detail: '退出会丢失编辑器里尚未保存的改动。'
    })
    if (choice !== 1) {
      event.preventDefault()
      return
    }
    editorDirty = false
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    editorDirty = false
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function isTrustedSender(
  event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent
): boolean {
  const window = mainWindow
  if (!window || window.isDestroyed()) return false
  return event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame
}

function emitRunEvent(event: RunEvent): void {
  const window = mainWindow
  if (!window || window.isDestroyed()) return
  window.webContents.send(IPC.runEvent, event)
}

function emptyBootstrap(message: string): Bootstrap {
  return {
    scenes: [],
    tasks: [],
    configPath: safeConfigPath(),
    configError: message
  }
}

function currentBootstrap(): Bootstrap {
  const result = readConfig()
  if (!result.ok) return emptyBootstrap(result.error)
  return { ...toBootstrap(result.config), configPath: safeConfigPath() }
}

function registerIpc(): void {
  ipcMain.handle(IPC.getBootstrap, (event): Bootstrap => {
    if (!isTrustedSender(event)) return emptyBootstrap('请求来源不可信')
    return currentBootstrap()
  })

  ipcMain.handle(IPC.getConfig, (event): ConfigLoadResult => {
    if (!isTrustedSender(event)) {
      return {
        ok: false,
        config: null,
        configPath: safeConfigPath(),
        error: '请求来源不可信',
        issues: []
      }
    }
    return { ...readConfig(), configPath: safeConfigPath() }
  })

  ipcMain.handle(
    IPC.saveConfig,
    async (event, rawConfig: unknown): Promise<ConfigSaveResult> => {
      if (!isTrustedSender(event)) {
        return { ok: false, config: null, issues: [], warnings: [], error: '请求来源不可信' }
      }

      const size = serializedSize(rawConfig)
      if (size === undefined) {
        return { ok: false, config: null, issues: [], warnings: [], error: '配置无法序列化' }
      }
      if (size > MAX_SAVE_BYTES) {
        return { ok: false, config: null, issues: [], warnings: [], error: '配置过大，无法保存' }
      }

      try {
        const saved = await persistConfig(rawConfig)
        return {
          ok: true,
          config: saved.config,
          issues: [],
          warnings: saved.warnings,
          backupPath: saved.backupPath
        }
      } catch (error) {
        if (error instanceof ConfigError) {
          return {
            ok: false,
            config: null,
            issues: error.issues,
            warnings: [],
            error: error.message
          }
        }
        return { ok: false, config: null, issues: [], warnings: [], error: userMessage(error) }
      }
    }
  )

  ipcMain.handle(
    IPC.runTask,
    async (event, rawTaskId: unknown, rawChoiceId: unknown): Promise<RunResult> => {
      if (!isTrustedSender(event)) {
        return result('', false, false, 'UNAUTHORIZED', '请求来源不可信')
      }
      if (typeof rawTaskId !== 'string' || rawTaskId.length === 0 || rawTaskId.length > 128) {
        return result('', false, false, 'INVALID_REQUEST', '任务 ID 无效')
      }

      const taskId = rawTaskId
      let choiceId: string | undefined
      if (rawChoiceId !== undefined) {
        if (typeof rawChoiceId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(rawChoiceId)) {
          return result(taskId, false, false, 'INVALID_REQUEST', '选项无效')
        }
        choiceId = rawChoiceId
      }

      let config
      try {
        config = loadConfig()
      } catch (error) {
        return result(taskId, false, false, 'CONFIG_INVALID', userMessage(error))
      }

      const task = config.tasks.find((item) => item.id === taskId)
      if (!task) {
        return result(taskId, false, false, 'TASK_NOT_FOUND', `找不到任务：${taskId}`)
      }

      const requiresChoice = task.actions.some((action) => action.type === 'choice')
      if (requiresChoice && !choiceId) {
        return result(taskId, false, false, 'CHOICE_REQUIRED', '需要先选择一个选项')
      }
      if (!requiresChoice && choiceId) {
        return result(taskId, false, false, 'INVALID_REQUEST', '任务不需要选择')
      }

      const totalActions = task.actions.length
      emitRunEvent({
        taskId,
        status: 'started',
        message: totalActions === 1 ? '正在启动' : `正在执行 ${totalActions} 个动作`,
        at: Date.now()
      })

      const actions: ActionRunResult[] = []
      for (const [actionIndex, action] of task.actions.entries()) {
        const label = describeAction(action)
        try {
          const message = await runAction(action, choiceId)
          actions.push({ actionIndex, type: action.type, label, ok: true, message })
        } catch (error) {
          const code = error instanceof ActionError ? error.code : 'ACTION_FAILED'
          actions.push({
            actionIndex,
            type: action.type,
            label,
            ok: false,
            message: userMessage(error),
            code
          })
        }
      }

      const succeeded = actions.filter((action) => action.ok).length
      const failed = actions.length - succeeded
      const partial = succeeded > 0 && failed > 0
      const ok = failed === 0
      const message = ok
        ? actions.length === 1
          ? actions[0].message
          : `已完成 ${actions.length} 个动作`
        : partial
          ? `部分完成：${succeeded} 成功，${failed} 失败`
          : actions.length === 1
            ? actions[0].message
            : `执行失败：${failed} 个动作未完成`
      const code = ok
        ? undefined
        : partial
          ? 'PARTIAL_FAILURE'
          : (actions.find((action) => !action.ok)?.code ?? 'ACTION_FAILED')
      const status = ok ? 'succeeded' : partial ? 'partial' : 'failed'

      emitRunEvent({ taskId, status, message, at: Date.now() })
      return result(taskId, ok, partial, code, message, actions)
    }
  )

  ipcMain.on(IPC.editorDirty, (event, value: unknown): void => {
    if (!isTrustedSender(event)) return
    editorDirty = value === true
  })

  ipcMain.handle(IPC.openConfigFolder, (event): OpenConfigResult => {
    if (!isTrustedSender(event)) {
      return { ok: false, message: '请求来源不可信' }
    }
    try {
      shell.showItemInFolder(ensureConfig())
      return { ok: true, message: '已打开配置文件夹' }
    } catch (error) {
      return { ok: false, message: userMessage(error) }
    }
  })

  ipcMain.handle(
    IPC.pickExecutable,
    async (event, rawDefaultPath: unknown): Promise<PathPickResult> => {
      if (!isTrustedSender(event) || !mainWindow) return { canceled: true }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择程序',
        defaultPath: dialogDefaultPath(rawDefaultPath),
        properties: ['openFile'],
        filters: [{ name: 'Windows 可执行文件', extensions: ['exe'] }]
      })
      return pickResult(result)
    }
  )

  ipcMain.handle(
    IPC.pickFolder,
    async (event, rawDefaultPath: unknown): Promise<PathPickResult> => {
      if (!isTrustedSender(event) || !mainWindow) return { canceled: true }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择文件夹',
        defaultPath: dialogDefaultPath(rawDefaultPath),
        properties: ['openDirectory']
      })
      return pickResult(result)
    }
  )

  ipcMain.handle(
    IPC.importConfigPreview,
    async (event): Promise<ConfigImportPreviewResult> => {
      if (!isTrustedSender(event) || !mainWindow) {
        return { canceled: true, ok: false, warnings: [], issues: [], error: '请求来源不可信' }
      }

      const path = await showOpenJsonDialog(
        mainWindow,
        '导入整份配置',
        backupDirectory()
      )
      if (!path) return { canceled: true, ok: false, warnings: [], issues: [] }

      const fileName = basename(path)
      const read = readJsonFile(path)
      if (!read.ok) {
        return { canceled: false, ok: false, fileName, warnings: [], issues: [], error: read.error }
      }

      const result = validateConfigImport(read.value)
      if (!result.ok || !result.config || !result.summary) {
        return {
          canceled: false,
          ok: false,
          fileName,
          warnings: [],
          issues: result.issues,
          error: formatIssues(result.issues) || '配置校验失败'
        }
      }

      const warnings = await collectPathWarnings(result.config)
      pendingConfigImport = { config: result.config, at: Date.now() }
      return {
        canceled: false,
        ok: true,
        fileName,
        config: result.config,
        summary: result.summary,
        warnings,
        issues: []
      }
    }
  )

  ipcMain.handle(IPC.importConfigApply, async (event): Promise<ConfigSaveResult> => {
    if (!isTrustedSender(event)) return failedSave('请求来源不可信')

    const pending = pendingConfigImport
    if (!pending || Date.now() - pending.at > PENDING_IMPORT_TTL_MS) {
      pendingConfigImport = null
      return failedSave('导入预览已过期，请重新选择文件')
    }

    try {
      const saved = await persistConfig(pending.config)
      pendingConfigImport = null
      return {
        ok: true,
        config: saved.config,
        issues: [],
        warnings: saved.warnings,
        backupPath: saved.backupPath
      }
    } catch (error) {
      return saveFailure(error)
    }
  })

  ipcMain.handle(IPC.exportConfig, async (event): Promise<FileExportResult> => {
    if (!isTrustedSender(event) || !mainWindow) {
      return { canceled: true, ok: false, error: '请求来源不可信' }
    }

    const loaded = readConfig()
    if (!loaded.ok) {
      return { canceled: false, ok: false, error: `当前配置无法导出：${loaded.error}` }
    }

    // First export asks for a default folder; later exports open there.
    let directory = backupDirectory()
    if (!hasBackupDir()) {
      const chosen = await promptBackupDir(mainWindow)
      if (!chosen) return { canceled: true, ok: false }
      directory = chosen
    }

    const path = await showSaveJsonDialog(
      mainWindow,
      '导出整份配置',
      configExportName(),
      directory
    )
    if (!path) return { canceled: true, ok: false }

    try {
      writeJsonAtomic(path, loaded.config)
      return { canceled: false, ok: true, path }
    } catch (error) {
      return { canceled: false, ok: false, error: `无法写入文件：${userMessage(error)}` }
    }
  })

  ipcMain.handle(IPC.restoreSeedConfig, async (event): Promise<ConfigSaveResult> => {
    if (!isTrustedSender(event)) return failedSave('请求来源不可信')

    try {
      const saved = await persistConfig(SEED_CONFIG)
      pendingConfigImport = null
      return {
        ok: true,
        config: saved.config,
        issues: [],
        warnings: saved.warnings,
        backupPath: saved.backupPath
      }
    } catch (error) {
      return saveFailure(error)
    }
  })

  ipcMain.handle(IPC.getTransferSettings, (event): TransferSettings => {
    if (!isTrustedSender(event)) return { backupDir: '', isDefault: true }
    return transferSettings()
  })

  ipcMain.handle(
    IPC.chooseBackupFolder,
    async (event): Promise<BackupFolderResult> => {
      if (!isTrustedSender(event) || !mainWindow) {
        return { canceled: true, error: '请求来源不可信' }
      }

      try {
        const dir = await promptBackupDir(mainWindow)
        if (!dir) return { canceled: true }
        return { canceled: false, backupDir: dir }
      } catch (error) {
        return { canceled: false, error: userMessage(error) }
      }
    }
  )
}

function failedSave(message: string): ConfigSaveResult {
  return { ok: false, config: null, issues: [], warnings: [], error: message }
}

function saveFailure(error: unknown): ConfigSaveResult {
  if (error instanceof ConfigError) {
    return {
      ok: false,
      config: null,
      issues: error.issues,
      warnings: [],
      error: error.message
    }
  }
  return failedSave(userMessage(error))
}

function pickResult(result: Electron.OpenDialogReturnValue): PathPickResult {
  if (result.canceled || result.filePaths.length === 0) return { canceled: true }
  return { canceled: false, path: result.filePaths[0] }
}

function dialogDefaultPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const value = raw.trim()
  if (value.length === 0 || value.length > 1000) return undefined
  if (!isAbsoluteWindowsPath(value)) return undefined
  return value
}

function serializedSize(raw: unknown): number | undefined {
  try {
    return JSON.stringify(raw)?.length
  } catch {
    return undefined
  }
}

function result(
  taskId: string,
  ok: boolean,
  partial: boolean,
  code: string | undefined,
  message: string,
  actions: ActionRunResult[] = []
): RunResult {
  return { taskId, ok, partial, code, message, at: Date.now(), actions }
}

function userMessage(error: unknown): string {
  if (error instanceof ConfigError || error instanceof ActionError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '操作失败'
}

type LaunchAction = 'open' | 'close' | 'toggle'

function launchActionFrom(argv: string[]): LaunchAction {
  if (argv.includes('--close') || argv.includes('--quit')) return 'close'
  if (argv.includes('--toggle')) return 'toggle'
  return 'open'
}

function focusMainWindow(): void {
  const window = mainWindow
  if (!window || window.isDestroyed()) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function toggleMainWindow(): void {
  const window = mainWindow
  if (!window || window.isDestroyed()) return
  if (window.isVisible() && !window.isMinimized()) {
    app.quit()
    return
  }
  focusMainWindow()
}

const launchAction = launchActionFrom(process.argv)

if (!app.requestSingleInstanceLock()) {
  // Another instance is running and has been notified via `second-instance`.
  app.quit()
} else if (launchAction === 'close') {
  // Close requested while nothing is running: exit without opening a window.
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    const action = launchActionFrom(argv)
    if (action === 'close') {
      app.quit()
      return
    }
    if (action === 'toggle') {
      toggleMainWindow()
      return
    }
    focusMainWindow()
  })

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.scenedesk.app')
    Menu.setApplicationMenu(null)

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false)
    })
    session.defaultSession.setPermissionCheckHandler(() => false)

    app.on('web-contents-created', (_, contents) => {
      contents.setWindowOpenHandler(() => ({ action: 'deny' }))
      contents.on('will-navigate', (event) => {
        event.preventDefault()
      })
      contents.on('will-attach-webview', (event) => {
        event.preventDefault()
      })
    })

    try {
      ensureConfig()
    } catch (error) {
      console.error('Could not prepare tasks.json:', error)
    }

    registerIpc()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
