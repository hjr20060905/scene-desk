import { app } from 'electron'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import { actionLabel, formatIssues, parseConfig, sceneAccent } from '../shared/config-schema'
import { SEED_CONFIG } from '../shared/seed'
import type {
  ChoiceAction,
  ConfigIssue,
  LauncherConfig,
  SceneSummary,
  TaskSummary
} from '../shared/types'
import { collectPathWarnings } from './path-check'

const MAX_BACKUPS = 5
const BACKUP_PATTERN = /^tasks-\d{8}-\d{6}-\d{3}(?:-\d+)?\.json$/

export class ConfigError extends Error {
  readonly issues: ConfigIssue[]

  constructor(message: string, issues: ConfigIssue[] = []) {
    super(message)
    this.name = 'ConfigError'
    this.issues = issues
  }
}

export type ConfigRead =
  | { ok: true; config: LauncherConfig; issues: [] }
  | { ok: false; config: null; issues: ConfigIssue[]; error: string }

export function configPath(): string {
  return join(app.getPath('userData'), 'tasks.json')
}

export function safeConfigPath(): string {
  try {
    return configPath()
  } catch {
    return ''
  }
}

export function backupsDir(): string {
  return join(dirname(configPath()), 'backups')
}

export function ensureConfig(): string {
  const path = configPath()
  if (existsSync(path)) return path

  try {
    mkdirSync(dirname(path), { recursive: true })
    atomicWrite(path, serialize(SEED_CONFIG))
  } catch (error) {
    throw new ConfigError(`无法创建配置文件：${messageOf(error)}`)
  }

  return path
}

/** Reads and validates the on-disk config without throwing. */
export function readConfig(): ConfigRead {
  let path: string
  try {
    path = ensureConfig()
  } catch (error) {
    return readFailure([], messageOf(error))
  }

  let text: string
  try {
    text = stripBom(readFileSync(path, 'utf8'))
  } catch (error) {
    return readFailure([], `无法读取配置文件：${messageOf(error)}`)
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    return readFailure([], `配置文件不是有效的 JSON：${messageOf(error)}`)
  }

  const result = parseConfig(raw)
  if (!result.ok) {
    return { ok: false, config: null, issues: result.issues, error: formatIssues(result.issues) }
  }

  return { ok: true, config: result.config, issues: [] }
}

/** Authoritative load for actions; throws ConfigError on any problem. */
export function loadConfig(): LauncherConfig {
  const result = readConfig()
  if (!result.ok) throw new ConfigError(result.error, result.issues)
  return result.config
}

/**
 * Validates and persists a config submitted by the renderer. The previous
 * file is copied into `backups/` first, then the new content replaces
 * `tasks.json` atomically (temp file + rename).
 */
export async function saveConfig(raw: unknown): Promise<{
  config: LauncherConfig
  backupPath?: string
  warnings: ConfigIssue[]
}> {
  const result = parseConfig(raw)
  if (!result.ok) throw new ConfigError(formatIssues(result.issues), result.issues)

  const warnings = await collectPathWarnings(result.config)

  const path = configPath()
  mkdirSync(dirname(path), { recursive: true })

  let backupPath: string | undefined
  if (existsSync(path)) backupPath = backupCurrent(path)

  atomicWrite(path, serialize(result.config))
  return { config: result.config, backupPath, warnings }
}

/** Writes exported JSON with the same atomic temp-file + rename path. */
export function writeJsonAtomic(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  atomicWrite(path, `${JSON.stringify(data, null, 2)}\n`)
}

export function listBackups(): string[] {
  const dir = backupsDir()
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => BACKUP_PATTERN.test(name))
    .sort()
    .reverse()
    .map((name) => join(dir, name))
}

export function toBootstrap(config: LauncherConfig): {
  scenes: SceneSummary[]
  tasks: TaskSummary[]
} {
  const counts = new Map<string, number>()
  for (const task of config.tasks) {
    counts.set(task.sceneId, (counts.get(task.sceneId) ?? 0) + 1)
  }

  return {
    scenes: config.scenes.map((scene, index) => ({
      id: scene.id,
      name: scene.name,
      accent: sceneAccent(scene, index),
      count: counts.get(scene.id) ?? 0
    })),
    tasks: config.tasks.map((task) => {
      const choiceAction = task.actions.find(
        (action): action is ChoiceAction => action.type === 'choice'
      )
      return {
        id: task.id,
        title: task.title,
        description: task.description,
        sceneId: task.sceneId,
        group: task.group,
        shortcut: task.shortcut,
        actionCount: task.actions.length,
        actionLabels: task.actions.map((action) => actionLabel(action)),
        choice: choiceAction
          ? {
              prompt: choiceAction.prompt,
              options: choiceAction.options.map((option) => ({
                id: option.id,
                label: option.label,
                description: option.description
              }))
            }
          : undefined
      }
    })
  }
}

function backupCurrent(source: string): string {
  const dir = backupsDir()
  mkdirSync(dir, { recursive: true })

  const stamp = backupStamp()
  let target = join(dir, `tasks-${stamp}.json`)
  let suffix = 1
  while (existsSync(target)) {
    target = join(dir, `tasks-${stamp}-${suffix}.json`)
    suffix += 1
  }

  copyFileSync(source, target)
  pruneBackups(dir)
  return target
}

function pruneBackups(dir: string): void {
  const backups = readdirSync(dir)
    .filter((name) => BACKUP_PATTERN.test(name))
    .sort()
    .reverse()

  for (const name of backups.slice(MAX_BACKUPS)) {
    try {
      unlinkSync(join(dir, name))
    } catch {
      // A stale backup that cannot be removed should not block saving.
    }
  }
}

function backupStamp(date = new Date()): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
  return [
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`,
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
    pad(date.getMilliseconds(), 3)
  ].join('-')
}

function atomicWrite(path: string, text: string): void {
  const temp = `${path}.tmp-${process.pid}-${Date.now()}`
  try {
    writeFileSync(temp, text, 'utf8')
    renameSync(temp, path)
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {
      // Best-effort cleanup; the original write error is more useful.
    }
    throw error
  }
}

function serialize(config: LauncherConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function readFailure(issues: ConfigIssue[], error: string): ConfigRead {
  return { ok: false, config: null, issues, error }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
