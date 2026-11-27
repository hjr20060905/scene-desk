import { app } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { isAbsoluteWindowsPath } from '../shared/config-schema'
import type { TransferSettings } from '../shared/types'
import { writeJsonAtomic } from './config-store'

/**
 * Small main-process preferences file, separate from tasks.json. It only
 * stores the folder used as the default location for config import/export.
 */

export function preferencesPath(): string {
  return join(app.getPath('userData'), 'preferences.json')
}

export function readBackupDir(): string | undefined {
  try {
    const raw: unknown = JSON.parse(readFileSync(preferencesPath(), 'utf8'))
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
    const value = (raw as { backupDir?: unknown }).backupDir
    if (typeof value !== 'string') return undefined
    const dir = value.trim()
    if (dir.length === 0 || dir.length > 1000) return undefined
    return isAbsoluteWindowsPath(dir) ? dir : undefined
  } catch {
    return undefined
  }
}

export function hasBackupDir(): boolean {
  const dir = readBackupDir()
  return dir !== undefined && isDirectory(dir)
}

export function backupDirectory(): string {
  const configured = readBackupDir()
  if (configured && isDirectory(configured)) return configured
  return documentsDirectory()
}

export function transferSettings(): TransferSettings {
  return {
    backupDir: backupDirectory(),
    isDefault: !hasBackupDir()
  }
}

export function saveBackupDir(dir: string): void {
  const value = dir.trim()
  if (!isAbsoluteWindowsPath(value)) {
    throw new Error('备份文件夹必须是绝对路径')
  }
  writeJsonAtomic(preferencesPath(), { backupDir: value })
}

function documentsDirectory(): string {
  try {
    return app.getPath('documents')
  } catch {
    return app.getPath('userData')
  }
}

function isDirectory(path: string): boolean {
  if (!existsSync(path)) return false
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}
