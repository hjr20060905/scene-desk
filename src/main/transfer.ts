import { dialog, type BrowserWindow } from 'electron'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { backupDirectory, saveBackupDir } from './preferences'

/** Same ceiling as saving a config; imports are plain JSON and never run. */
export const MAX_IMPORT_BYTES = 2_000_000

export type JsonReadResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string }

export function readJsonFile(path: string): JsonReadResult {
  let size: number
  try {
    size = statSync(path).size
  } catch (error) {
    return { ok: false, error: `无法读取文件：${messageOf(error)}` }
  }

  if (size > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `文件过大（${formatBytes(size)}），上限为 2 MB`
    }
  }

  let text: string
  try {
    text = stripBom(readFileSync(path, 'utf8'))
  } catch (error) {
    return { ok: false, error: `无法读取文件：${messageOf(error)}` }
  }

  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    return { ok: false, error: `文件不是有效的 JSON：${messageOf(error)}` }
  }
}

export async function showOpenJsonDialog(
  window: BrowserWindow,
  title: string,
  defaultPath?: string
): Promise<string | null> {
  const result = await dialog.showOpenDialog(window, {
    title,
    defaultPath,
    properties: ['openFile'],
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
}

export async function showSaveJsonDialog(
  window: BrowserWindow,
  title: string,
  defaultName: string,
  directory: string
): Promise<string | null> {
  const result = await dialog.showSaveDialog(window, {
    title,
    defaultPath: join(directory, defaultFileName(defaultName)),
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  })
  if (result.canceled || !result.filePath) return null

  return result.filePath.toLowerCase().endsWith('.json')
    ? result.filePath
    : `${result.filePath}.json`
}

/**
 * Folder picker used on first export and from the config menu. The renderer
 * never supplies a path; the chosen folder is persisted in preferences.json.
 */
export async function promptBackupDir(window: BrowserWindow): Promise<string | null> {
  const result = await dialog.showOpenDialog(window, {
    title: '选择配置备份的默认文件夹',
    buttonLabel: '设为默认文件夹',
    defaultPath: backupDirectory(),
    properties: ['openDirectory', 'createDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null

  const dir = result.filePaths[0]
  saveBackupDir(dir)
  return dir
}

export function configExportName(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  return `scene-desk-config-${stamp}.json`
}

function defaultFileName(name: string): string {
  const safe = safeFileStem(name) || 'scene-desk'
  return safe.toLowerCase().endsWith('.json') ? safe : `${safe}.json`
}

function safeFileStem(value: string): string {
  const withoutControls = Array.from(value)
    .map((char) => (char.charCodeAt(0) < 32 ? '-' : char))
    .join('')
  return withoutControls
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
