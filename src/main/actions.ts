import { spawn, type ChildProcess } from 'node:child_process'
import { statSync } from 'node:fs'
import { basename, dirname, extname, win32 } from 'node:path'
import { shell } from 'electron'
import { actionLabel } from '../shared/config-schema'
import type {
  ChoiceAction,
  ClaudeAction,
  FolderAction,
  ProgramAction,
  TaskAction,
  UrlAction
} from '../shared/types'

export class ActionError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ActionError'
    this.code = code
  }
}

export function describeAction(action: TaskAction): string {
  return actionLabel(action)
}

export async function runAction(action: TaskAction, choiceId?: string): Promise<string> {
  if (action.type === 'program') return runProgram(action)
  if (action.type === 'url') return runUrl(action)
  if (action.type === 'folder') return runFolder(action)
  if (action.type === 'claude') return runClaude(action)
  if (action.type === 'choice') return runChoice(action, choiceId)
  throw new ActionError('UNSUPPORTED_ACTION', '不支持的动作类型')
}

async function runChoice(action: ChoiceAction, choiceId?: string): Promise<string> {
  if (!choiceId) {
    throw new ActionError('CHOICE_REQUIRED', '需要先选择一个选项')
  }

  const option = action.options.find((item) => item.id === choiceId)
  if (!option) {
    throw new ActionError('CHOICE_INVALID', '选择的选项不存在')
  }

  if (option.type === 'skip') {
    return '已跳过'
  }

  if (option.type === 'program') {
    await runProgram(option)
    return `已启动 ${option.label}`
  }

  if (option.type === 'folder') {
    await runFolder(option)
    return `已打开 ${option.label}`
  }

  return runClaude(option)
}

async function runProgram(action: ProgramAction): Promise<string> {
  const exe = action.path

  if (!win32.isAbsolute(exe)) {
    throw new ActionError('PROGRAM_PATH_INVALID', `程序路径必须是绝对路径：${exe}`)
  }
  if (!exe.toLowerCase().endsWith('.exe')) {
    throw new ActionError('PROGRAM_PATH_INVALID', `目前只支持 .exe 程序：${exe}`)
  }

  let exeStats
  try {
    exeStats = statSync(exe)
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT') {
      throw new ActionError('PROGRAM_NOT_FOUND', `找不到程序：${exe}`)
    }
    if (code === 'EACCES') {
      throw new ActionError('PROGRAM_NOT_ALLOWED', `没有权限访问程序：${exe}`)
    }
    throw new ActionError('PROGRAM_NOT_FOUND', `无法访问程序：${exe}`)
  }

  if (!exeStats.isFile()) {
    throw new ActionError('PROGRAM_NOT_FOUND', `程序路径不是文件：${exe}`)
  }

  const cwd = action.cwd ?? dirname(exe)
  try {
    if (!statSync(cwd).isDirectory()) {
      throw new ActionError('WORKDIR_NOT_FOUND', `工作目录不是文件夹：${cwd}`)
    }
  } catch (error) {
    if (error instanceof ActionError) throw error
    throw new ActionError('WORKDIR_NOT_FOUND', `工作目录不存在：${cwd}`)
  }

  const args = action.args ?? []
  const env = { ...process.env }
  // Do not let a launched Electron app (VS Code, Obsidian) inherit our dev-only
  // switches if the parent environment happens to contain them.
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL

  try {
    await spawnDetached(exe, args, { cwd, env })
  } catch (error) {
    // Windows refuses CreateProcess with ERROR_ELEVATION_REQUIRED (mapped to
    // EACCES) when an exe manifests requireAdministrator. Fall back to the
    // shell so Windows can show the UAC prompt. Only safe when no args/cwd
    // are configured, because shell.openPath cannot pass them.
    if (errorCode(error) === 'EACCES' && args.length === 0 && action.cwd === undefined) {
      return launchViaShell(exe)
    }
    throw toStartError(error, exe)
  }

  return `已启动 ${basename(exe, extname(exe))}`
}

async function runUrl(action: UrlAction): Promise<string> {
  let url: URL
  try {
    url = new URL(action.url)
  } catch {
    throw new ActionError('URL_INVALID', `网址无效：${action.url}`)
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ActionError('URL_NOT_ALLOWED', `只允许打开 http/https 网址：${action.url}`)
  }
  if (url.username || url.password) {
    throw new ActionError('URL_NOT_ALLOWED', '网址不能包含用户名或密码')
  }

  try {
    await shell.openExternal(url.href)
  } catch {
    throw new ActionError('URL_OPEN_FAILED', `无法打开网页：${url.href}`)
  }

  return `已打开 ${url.hostname}`
}

async function runFolder(action: FolderAction): Promise<string> {
  const folder = action.path

  if (!win32.isAbsolute(folder)) {
    throw new ActionError('FOLDER_PATH_INVALID', `文件夹路径必须是绝对路径：${folder}`)
  }

  try {
    if (!statSync(folder).isDirectory()) {
      throw new ActionError('FOLDER_NOT_FOUND', `路径不是文件夹：${folder}`)
    }
  } catch (error) {
    if (error instanceof ActionError) throw error
    throw new ActionError('FOLDER_NOT_FOUND', `找不到文件夹：${folder}`)
  }

  const error = await shell.openPath(folder)
  if (error) {
    throw new ActionError('FOLDER_OPEN_FAILED', `无法打开文件夹：${folder}`)
  }

  return `已打开 ${basename(folder) || folder}`
}

async function runClaude(action: ClaudeAction): Promise<string> {
  const dir = action.projectDir

  if (!win32.isAbsolute(dir)) {
    throw new ActionError('PROJECT_DIR_INVALID', `项目路径必须是绝对路径：${dir}`)
  }

  try {
    if (!statSync(dir).isDirectory()) {
      throw new ActionError('PROJECT_DIR_NOT_FOUND', `项目路径不是文件夹：${dir}`)
    }
  } catch (error) {
    if (error instanceof ActionError) throw error
    throw new ActionError('PROJECT_DIR_NOT_FOUND', `找不到项目文件夹：${dir}`)
  }

  if (!findOnPath('claude.cmd') && !findOnPath('claude.exe')) {
    throw new ActionError('CLAUDE_NOT_FOUND', 'PATH 中找不到 claude 命令，请确认已安装 Claude Code')
  }

  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL

  // Scene Desk may itself be started from inside a Claude Code session (for
  // example during development). Strip the parent session's markers so the new
  // terminal starts a normal, persisted Claude Code session.
  delete env.CLAUDECODE
  delete env.CLAUDE_PID
  delete env.CLAUDE_CODE_CHILD_SESSION
  delete env.CLAUDE_CODE_SESSION_ID
  delete env.CLAUDE_CODE_SESSION_ATTENDED
  delete env.CLAUDE_CODE_ENTRYPOINT
  delete env.CLAUDE_CODE_MESSAGING_SOCKET
  delete env.CLAUDE_CODE_MESSAGING_TOKEN
  delete env.CLAUDE_CODE_CHILD_NOTES_DIR
  delete env.CLAUDE_CODE_SSE_PORT

  const name = basename(dir) || dir

  let message: string
  try {
    await spawnDetached('wt.exe', ['-d', dir, 'cmd.exe', '/k', 'claude'], { env })
    message = `已在 ${name} 启动 Claude Code`
  } catch {
    try {
      await spawnDetached('cmd.exe', ['/k', 'claude'], { cwd: dir, env })
    } catch {
      throw new ActionError(
        'TERMINAL_START_FAILED',
        '无法启动终端（Windows Terminal 和命令提示符都不可用）'
      )
    }
    message = `已在 ${name} 启动 Claude Code（Windows Terminal 不可用，已回退到命令提示符）`
  }

  if (!action.openFolder) return message

  try {
    await runFolder({ type: 'folder', path: dir })
  } catch (error) {
    throw new ActionError(
      'FOLDER_OPEN_FAILED',
      `${message}，但打开文件夹失败：${errorMessageOf(error)}`
    )
  }

  return `${message}，并已打开文件夹`
}

function findOnPath(fileName: string): string | undefined {
  const pathValue = process.env.PATH ?? ''
  for (const rawDir of pathValue.split(';')) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1')
    if (!dir) continue
    const candidate = win32.join(dir, fileName)
    try {
      if (statSync(candidate).isFile()) return candidate
    } catch {
      // Missing or unreadable PATH entries are expected; keep looking.
    }
  }
  return undefined
}

function spawnDetached(
  exe: string,
  args: string[],
  options: { cwd?: string; env: NodeJS.ProcessEnv }
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let child: ChildProcess
    try {
      child = spawn(exe, args, {
        cwd: options.cwd,
        env: options.env,
        shell: false,
        detached: true,
        stdio: 'ignore'
      })
    } catch (error) {
      reject(error)
      return
    }

    let settled = false
    child.once('spawn', () => {
      settled = true
      child.unref()
      resolve()
    })
    child.once('error', (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

async function launchViaShell(exe: string): Promise<string> {
  const name = basename(exe, extname(exe))
  const errorMessage = await shell.openPath(exe).catch((error: unknown) =>
    error instanceof Error ? error.message : '启动失败'
  )

  if (errorMessage) {
    throw new ActionError(
      'PROGRAM_ELEVATION_FAILED',
      `启动需要管理员权限，UAC 被取消或启动失败：${exe}`
    )
  }

  return `已请求启动 ${name}（如需管理员权限，请在 UAC 中允许）`
}

function toStartError(error: unknown, exe: string): ActionError {
  const code = errorCode(error)
  if (code === 'ENOENT') return new ActionError('PROGRAM_NOT_FOUND', `找不到程序：${exe}`)
  if (code === 'EACCES') return new ActionError('PROGRAM_NOT_ALLOWED', `没有权限启动：${exe}`)
  return new ActionError('PROGRAM_START_FAILED', `启动失败：${exe}`)
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === 'string' ? code : undefined
  }
  return undefined
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
