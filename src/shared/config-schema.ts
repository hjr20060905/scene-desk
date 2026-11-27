import type {
  ChoiceAction,
  ChoiceOption,
  ClaudeAction,
  ConfigIssue,
  FolderAction,
  LauncherConfig,
  ProgramAction,
  SceneConfig,
  TaskAction,
  TaskConfig,
  UrlAction
} from './types'

/**
 * Pure config schema and validator. This module is shared by the renderer
 * (pre-save checks) and the main process (authoritative validation), so it
 * must never import Electron, Node built-ins or anything platform-specific.
 */

export const CONFIG_VERSION = 2

export const SCENE_ACCENTS = [
  '#A75D67',
  '#5F7391',
  '#146B5A',
  '#9A7B4F',
  '#6B5B8A',
  '#3E7C8A'
] as const

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
export const ACCENT_PATTERN = /^#[0-9a-fA-F]{6}$/
export const SHORTCUT_PATTERN = /^[1-9]$/

export const LIMITS = {
  scenes: 20,
  tasks: 200,
  actions: 20,
  choiceOptions: 9,
  minChoiceOptions: 2,
  taskTitle: 80,
  sceneName: 30,
  description: 300,
  group: 40,
  prompt: 80,
  optionLabel: 40,
  optionDescription: 200,
  path: 1000,
  url: 2000,
  args: 50,
  argLength: 2000
} as const

export const MAX_ISSUES = 100
export const DEFAULT_CHOICE_PROMPT = '选择一个选项'

export type ValidationResult =
  | { ok: true; config: LauncherConfig; issues: [] }
  | { ok: false; config: null; issues: ConfigIssue[] }

type Ctx = {
  issues: ConfigIssue[]
  overflowed: boolean
}

function addIssue(ctx: Ctx, path: string, message: string): void {
  if (ctx.issues.length >= MAX_ISSUES) {
    if (!ctx.overflowed) {
      ctx.overflowed = true
      ctx.issues.push({ path: '', message: `问题过多，仅显示前 ${MAX_ISSUES} 条` })
    }
    return
  }
  ctx.issues.push({ path, message })
}

/** Accepts a v1 or v2 document and upgrades the version marker. */
export function migrateConfig(raw: unknown): unknown {
  if (isRecord(raw) && raw.version === 1) {
    return { ...raw, version: CONFIG_VERSION }
  }
  return raw
}

/** Migrates then validates. Use this for anything read from disk or imported. */
export function parseConfig(raw: unknown): ValidationResult {
  return validateConfig(migrateConfig(raw))
}

export function validateConfig(raw: unknown): ValidationResult {
  const ctx: Ctx = { issues: [], overflowed: false }
  const root = readRecord(ctx, raw, '配置根对象')
  if (!root) return failure(ctx)

  if (root.version !== CONFIG_VERSION) {
    addIssue(
      ctx,
      'version',
      `配置的 version 必须是 ${CONFIG_VERSION}（version 1 会自动迁移，其余版本不支持）`
    )
  }

  const sceneIds = new Set<string>()
  const scenes = parseScenes(ctx, root.scenes, sceneIds)
  const tasks = parseTasks(ctx, root.tasks, sceneIds, sceneIds.size > 0)

  if (ctx.issues.length > 0) return failure(ctx)
  return { ok: true, config: { version: CONFIG_VERSION, scenes, tasks }, issues: [] }
}

function failure(ctx: Ctx): ValidationResult {
  return { ok: false, config: null, issues: ctx.issues }
}

function parseScenes(ctx: Ctx, raw: unknown, sceneIds: Set<string>): SceneConfig[] {
  const scenes: SceneConfig[] = []
  const rawScenes = readArray(ctx, raw, 'scenes')
  if (!rawScenes) return scenes

  if (rawScenes.length === 0) addIssue(ctx, 'scenes', 'scenes 不能为空')
  if (rawScenes.length > LIMITS.scenes) {
    addIssue(ctx, 'scenes', `scenes 不能超过 ${LIMITS.scenes} 个`)
  }

  for (const [index, value] of rawScenes.entries()) {
    const path = `scenes[${index}]`
    const scene = readRecord(ctx, value, path)
    if (!scene) continue

    const id = readId(ctx, scene.id, `${path}.id`)
    const name = readText(ctx, scene.name, `${path}.name`, LIMITS.sceneName)

    let accent: string | undefined
    if (scene.accent !== undefined) {
      const rawAccent = readText(ctx, scene.accent, `${path}.accent`, 7)
      if (rawAccent !== undefined) {
        if (ACCENT_PATTERN.test(rawAccent)) accent = rawAccent
        else addIssue(ctx, `${path}.accent`, '必须是 #RRGGBB 形式的颜色')
      }
    }

    if (id === undefined || name === undefined) continue
    if (sceneIds.has(id)) {
      addIssue(ctx, `${path}.id`, `场景 id 重复：${id}`)
      continue
    }
    sceneIds.add(id)
    scenes.push({ id, name, accent })
  }

  return scenes
}

function parseTasks(
  ctx: Ctx,
  raw: unknown,
  sceneIds: Set<string>,
  sceneIdsKnown: boolean
): TaskConfig[] {
  const tasks: TaskConfig[] = []
  const rawTasks = readArray(ctx, raw, 'tasks')
  if (!rawTasks) return tasks

  if (rawTasks.length > LIMITS.tasks) {
    addIssue(ctx, 'tasks', `tasks 不能超过 ${LIMITS.tasks} 个`)
  }

  const taskIds = new Set<string>()
  const shortcuts = new Set<string>()

  for (const [index, value] of rawTasks.entries()) {
    const path = `tasks[${index}]`
    const task = readRecord(ctx, value, path)
    if (!task) continue

    const id = readId(ctx, task.id, `${path}.id`)
    const title = readText(ctx, task.title, `${path}.title`, LIMITS.taskTitle)
    const sceneId = readId(ctx, task.sceneId, `${path}.sceneId`)

    if (id !== undefined) {
      if (taskIds.has(id)) addIssue(ctx, `${path}.id`, `任务 id 重复：${id}`)
      else taskIds.add(id)
    }
    if (sceneId !== undefined && sceneIdsKnown && !sceneIds.has(sceneId)) {
      addIssue(ctx, `${path}.sceneId`, `引用了不存在的场景：${sceneId}`)
    }

    const description =
      task.description === undefined
        ? undefined
        : readText(ctx, task.description, `${path}.description`, LIMITS.description)
    const group =
      task.group === undefined
        ? undefined
        : readText(ctx, task.group, `${path}.group`, LIMITS.group)

    let shortcut: string | undefined
    if (task.shortcut !== undefined) {
      shortcut = readShortcut(ctx, task.shortcut, `${path}.shortcut`)
      if (shortcut !== undefined) {
        if (shortcuts.has(shortcut)) addIssue(ctx, `${path}.shortcut`, `快捷键重复：${shortcut}`)
        else shortcuts.add(shortcut)
      }
    }

    const actions = parseActions(ctx, task.actions, path)
    if (actions.length > 1 && actions.filter((action) => action.type === 'choice').length > 1) {
      addIssue(ctx, `${path}.actions`, '每个任务最多只能有一个 choice 动作')
    }

    if (id === undefined || title === undefined || sceneId === undefined) continue
    tasks.push({ id, title, description, sceneId, group, shortcut, actions })
  }

  return tasks
}

function parseActions(ctx: Ctx, raw: unknown, taskPath: string): TaskAction[] {
  const path = `${taskPath}.actions`
  const rawActions = readArray(ctx, raw, path)
  if (!rawActions) return []

  if (rawActions.length === 0) addIssue(ctx, path, '任务至少需要一个动作')
  if (rawActions.length > LIMITS.actions) {
    addIssue(ctx, path, `任务的动作不能超过 ${LIMITS.actions} 个`)
  }

  const actions: TaskAction[] = []
  for (const [index, value] of rawActions.entries()) {
    const action = parseAction(ctx, value, `${path}[${index}]`)
    if (action) actions.push(action)
  }
  return actions
}

function parseAction(ctx: Ctx, raw: unknown, path: string): TaskAction | undefined {
  const action = readRecord(ctx, raw, path)
  if (!action) return undefined

  if (action.type === 'program') return parseProgram(ctx, action, path)
  if (action.type === 'url') return parseUrl(ctx, action, path)
  if (action.type === 'folder') return parseFolder(ctx, action, path)
  if (action.type === 'claude') return parseClaude(ctx, action, path)
  if (action.type === 'choice') return parseChoice(ctx, action, path)

  addIssue(ctx, `${path}.type`, '只支持 "program" / "url" / "folder" / "claude" / "choice"')
  return undefined
}

function parseProgram(
  ctx: Ctx,
  action: Record<string, unknown>,
  path: string
): ProgramAction | undefined {
  const programPath = readPath(ctx, action.path, `${path}.path`)
  if (programPath !== undefined && !programPath.toLowerCase().endsWith('.exe')) {
    addIssue(ctx, `${path}.path`, '目前只支持 .exe 程序')
  }

  const args = parseArgs(ctx, action.args, `${path}.args`)
  const cwd =
    action.cwd === undefined ? undefined : readPath(ctx, action.cwd, `${path}.cwd`)

  if (programPath === undefined) return undefined
  return { type: 'program', path: programPath, args, cwd }
}

function parseArgs(ctx: Ctx, raw: unknown, path: string): string[] | undefined {
  if (raw === undefined) return undefined
  const rawArgs = readArray(ctx, raw, path)
  if (!rawArgs) return undefined

  if (rawArgs.length > LIMITS.args) addIssue(ctx, path, `参数不能超过 ${LIMITS.args} 个`)
  const args: string[] = []
  for (const [index, value] of rawArgs.entries()) {
    const arg = readText(ctx, value, `${path}[${index}]`, LIMITS.argLength)
    if (arg !== undefined) args.push(arg)
  }
  return args
}

function parseUrl(ctx: Ctx, action: Record<string, unknown>, path: string): UrlAction | undefined {
  const rawUrl = readText(ctx, action.url, `${path}.url`, LIMITS.url)
  if (rawUrl === undefined) return undefined

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    addIssue(ctx, `${path}.url`, '不是有效网址')
    return undefined
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    addIssue(ctx, `${path}.url`, '只支持 http/https')
  }
  if (parsed.username || parsed.password) {
    addIssue(ctx, `${path}.url`, '不能包含用户名或密码')
  }
  if (!parsed.hostname) addIssue(ctx, `${path}.url`, '缺少域名')

  return { type: 'url', url: parsed.href }
}

function parseFolder(
  ctx: Ctx,
  action: Record<string, unknown>,
  path: string
): FolderAction | undefined {
  const folderPath = readPath(ctx, action.path, `${path}.path`)
  if (folderPath === undefined) return undefined
  return { type: 'folder', path: folderPath }
}

function parseClaude(
  ctx: Ctx,
  action: Record<string, unknown>,
  path: string
): ClaudeAction | undefined {
  const projectDir = readPath(ctx, action.projectDir, `${path}.projectDir`)
  const openFolder =
    action.openFolder === undefined
      ? undefined
      : readBoolean(ctx, action.openFolder, `${path}.openFolder`)

  if (projectDir === undefined) return undefined
  return { type: 'claude', projectDir, openFolder }
}

function parseChoice(
  ctx: Ctx,
  action: Record<string, unknown>,
  path: string
): ChoiceAction | undefined {
  const prompt =
    action.prompt === undefined
      ? DEFAULT_CHOICE_PROMPT
      : readText(ctx, action.prompt, `${path}.prompt`, LIMITS.prompt)

  const rawOptions = readArray(ctx, action.options, `${path}.options`)
  if (!rawOptions) return undefined

  if (rawOptions.length < LIMITS.minChoiceOptions || rawOptions.length > LIMITS.choiceOptions) {
    addIssue(
      ctx,
      `${path}.options`,
      `需要 ${LIMITS.minChoiceOptions}–${LIMITS.choiceOptions} 个选项`
    )
  }

  const options: ChoiceOption[] = []
  const optionIds = new Set<string>()
  for (const [index, value] of rawOptions.entries()) {
    const option = parseChoiceOption(ctx, value, `${path}.options[${index}]`)
    if (!option) continue
    if (optionIds.has(option.id)) {
      addIssue(ctx, `${path}.options[${index}].id`, `选项 id 重复：${option.id}`)
      continue
    }
    optionIds.add(option.id)
    options.push(option)
  }

  return { type: 'choice', prompt: prompt ?? DEFAULT_CHOICE_PROMPT, options }
}

function parseChoiceOption(
  ctx: Ctx,
  raw: unknown,
  path: string
): ChoiceOption | undefined {
  const option = readRecord(ctx, raw, path)
  if (!option) return undefined

  const id = readId(ctx, option.id, `${path}.id`)
  const label = readText(ctx, option.label, `${path}.label`, LIMITS.optionLabel)
  const description =
    option.description === undefined
      ? undefined
      : readText(ctx, option.description, `${path}.description`, LIMITS.optionDescription)

  if (id === undefined || label === undefined) return undefined
  const base = { id, label, description }

  if (option.type === 'program') {
    const parsed = parseProgram(ctx, option, path)
    return parsed ? { ...base, ...parsed } : undefined
  }
  if (option.type === 'folder') {
    const parsed = parseFolder(ctx, option, path)
    return parsed ? { ...base, ...parsed } : undefined
  }
  if (option.type === 'claude') {
    const parsed = parseClaude(ctx, option, path)
    return parsed ? { ...base, ...parsed } : undefined
  }
  if (option.type === 'skip') {
    return { ...base, type: 'skip' }
  }

  addIssue(ctx, `${path}.type`, '只支持 "program" / "folder" / "claude" / "skip"')
  return undefined
}

/** Windows-only absolute path check that is safe to run in the renderer. */
export function isAbsoluteWindowsPath(value: string): boolean {
  if (value.includes('\0')) return false
  if (/^[a-zA-Z]:[\\/]/.test(value)) return true
  // UNC path: \\server\share or //server/share
  return /^[\\/]{2}[^\\/\s]+[\\/][^\\/\s]+/.test(value)
}

export function actionLabel(action: TaskAction): string {
  if (action.type === 'program') return basename(action.path, true)
  if (action.type === 'folder') return basename(action.path) || action.path
  if (action.type === 'claude') return 'Claude Code'
  if (action.type === 'choice') return action.prompt
  try {
    return new URL(action.url).hostname
  } catch {
    return action.url
  }
}

export function sceneAccent(scene: SceneConfig, index: number): string {
  return scene.accent ?? SCENE_ACCENTS[index % SCENE_ACCENTS.length]
}

export function formatIssues(issues: ConfigIssue[]): string {
  return issues
    .map((issue) => (issue.path ? `${issue.path}：${issue.message}` : issue.message))
    .join('\n')
}

function basename(path: string, stripExtension = false): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  const base = index >= 0 ? trimmed.slice(index + 1) : trimmed
  if (!stripExtension) return base
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(0, dot) : base
}

function readRecord(ctx: Ctx, value: unknown, path: string): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    addIssue(ctx, path, '必须是对象')
    return undefined
  }
  return value
}

function readArray(ctx: Ctx, value: unknown, path: string): unknown[] | undefined {
  if (!Array.isArray(value)) {
    addIssue(ctx, path, '必须是数组')
    return undefined
  }
  return value
}

function readText(
  ctx: Ctx,
  value: unknown,
  path: string,
  maxLength: number
): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    addIssue(ctx, path, '必须是非空字符串')
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed.length > maxLength) {
    addIssue(ctx, path, `不能超过 ${maxLength} 个字符`)
    return undefined
  }
  return trimmed
}

function readId(ctx: Ctx, value: unknown, path: string): string | undefined {
  const id = readText(ctx, value, path, 64)
  if (id === undefined) return undefined
  if (!ID_PATTERN.test(id)) {
    addIssue(ctx, path, '只能使用小写字母、数字和连字符')
    return undefined
  }
  return id
}

function readShortcut(ctx: Ctx, value: unknown, path: string): string | undefined {
  const shortcut = readText(ctx, value, path, 1)
  if (shortcut === undefined) return undefined
  if (!SHORTCUT_PATTERN.test(shortcut)) {
    addIssue(ctx, path, '只能是单个数字 1–9')
    return undefined
  }
  return shortcut
}

function readPath(ctx: Ctx, value: unknown, path: string): string | undefined {
  const result = readText(ctx, value, path, LIMITS.path)
  if (result === undefined) return undefined
  if (result.includes('\0')) {
    addIssue(ctx, path, '包含非法字符')
    return undefined
  }
  if (!isAbsoluteWindowsPath(result)) {
    addIssue(ctx, path, '必须是绝对路径')
    return undefined
  }
  return result
}

function readBoolean(ctx: Ctx, value: unknown, path: string): boolean | undefined {
  if (typeof value !== 'boolean') {
    addIssue(ctx, path, '必须是布尔值')
    return undefined
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
