import { stat } from 'node:fs/promises'
import type { ConfigIssue, LauncherConfig, TaskAction } from '../shared/types'

const MAX_WARNINGS = 50

type TargetKind = 'file' | 'folder'

/**
 * Non-blocking path checks for save-time hints. Missing paths are warnings,
 * never validation errors: external drives and folders created later are
 * legitimate. The action engine still re-checks at run time.
 */
export async function collectPathWarnings(config: LauncherConfig): Promise<ConfigIssue[]> {
  const warnings: ConfigIssue[] = []

  for (const [taskIndex, task] of config.tasks.entries()) {
    if (warnings.length >= MAX_WARNINGS) break

    for (const [actionIndex, action] of task.actions.entries()) {
      const base = `tasks[${taskIndex}].actions[${actionIndex}]`
      await checkAction(action, base, warnings)
      if (warnings.length >= MAX_WARNINGS) break
    }
  }

  return warnings
}

async function checkAction(
  action: TaskAction,
  base: string,
  warnings: ConfigIssue[]
): Promise<void> {
  if (action.type === 'program') {
    await checkPath(`${base}.path`, action.path, 'file', '程序', warnings)
    return
  }
  if (action.type === 'folder') {
    await checkPath(`${base}.path`, action.path, 'folder', '文件夹', warnings)
    return
  }
  if (action.type === 'claude') {
    await checkPath(`${base}.projectDir`, action.projectDir, 'folder', '项目文件夹', warnings)
    return
  }
  if (action.type !== 'choice') return

  for (const [optionIndex, option] of action.options.entries()) {
    const optionBase = `${base}.options[${optionIndex}]`
    if (option.type === 'program') {
      await checkPath(`${optionBase}.path`, option.path, 'file', '程序', warnings)
    } else if (option.type === 'folder') {
      await checkPath(`${optionBase}.path`, option.path, 'folder', '文件夹', warnings)
    } else if (option.type === 'claude') {
      await checkPath(`${optionBase}.projectDir`, option.projectDir, 'folder', '项目文件夹', warnings)
    }
    if (warnings.length >= MAX_WARNINGS) return
  }
}

async function checkPath(
  path: string,
  target: string,
  kind: TargetKind,
  label: string,
  warnings: ConfigIssue[]
): Promise<void> {
  if (warnings.length >= MAX_WARNINGS) return

  try {
    const stats = await stat(target)
    const matches = kind === 'file' ? stats.isFile() : stats.isDirectory()
    if (!matches) {
      warnings.push({ path, message: `路径不是${label}：${target}` })
    }
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT') {
      warnings.push({ path, message: `找不到${label}：${target}` })
    } else {
      warnings.push({ path, message: `无法访问${label}：${target}` })
    }
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}
