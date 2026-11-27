import type {
  ChoiceAction,
  ChoiceOption,
  LauncherConfig,
  SceneConfig,
  TaskAction,
  TaskConfig
} from '../../../shared/types'

export const ACTION_TYPES: Array<{ value: TaskAction['type']; label: string }> = [
  { value: 'program', label: '程序' },
  { value: 'url', label: '网址' },
  { value: 'folder', label: '文件夹' },
  { value: 'claude', label: 'Claude Code' },
  { value: 'choice', label: '选择' }
]

export const OPTION_TYPES: Array<{ value: ChoiceOption['type']; label: string }> = [
  { value: 'program', label: '程序' },
  { value: 'folder', label: '文件夹' },
  { value: 'claude', label: 'Claude Code' },
  { value: 'skip', label: '跳过' }
]

export function actionTypeLabel(type: TaskAction['type']): string {
  return ACTION_TYPES.find((item) => item.value === type)?.label ?? type
}

export function optionTypeLabel(type: ChoiceOption['type']): string {
  return OPTION_TYPES.find((item) => item.value === type)?.label ?? type
}

export function uniqueId(prefix: string, used: Set<string>): string {
  for (let index = 1; index <= 9999; index += 1) {
    const id = `${prefix}-${index}`
    if (!used.has(id)) return id
  }
  return `${prefix}-${Date.now()}`
}

export function createScene(scenes: SceneConfig[]): SceneConfig {
  return {
    id: uniqueId('scene', new Set(scenes.map((scene) => scene.id))),
    name: '新情景'
  }
}

export function createTask(config: LauncherConfig, sceneId: string): TaskConfig {
  return {
    id: uniqueId(
      'task',
      new Set(config.tasks.map((task) => task.id))
    ),
    title: '新任务',
    sceneId,
    actions: [{ type: 'url', url: 'https://example.com/' }]
  }
}

export function duplicateTask(task: TaskConfig, tasks: TaskConfig[]): TaskConfig {
  const copy = JSON.parse(JSON.stringify(task)) as TaskConfig
  copy.id = uniqueId(
    'task',
    new Set(tasks.map((item) => item.id))
  )
  copy.title = `${task.title} 副本`
  delete copy.shortcut
  return copy
}

/** Swaps a task with the previous/next task inside the current filter. */
export function moveTask(
  config: LauncherConfig,
  taskId: string,
  direction: -1 | 1,
  sceneId: string
): LauncherConfig {
  const visible = config.tasks.filter((task) => sceneId === 'all' || task.sceneId === sceneId)
  const position = visible.findIndex((task) => task.id === taskId)
  const neighbour = visible[position + direction]
  if (position < 0 || !neighbour) return config

  const from = config.tasks.findIndex((task) => task.id === taskId)
  const to = config.tasks.findIndex((task) => task.id === neighbour.id)
  if (from < 0 || to < 0) return config

  const tasks = [...config.tasks]
  ;[tasks[from], tasks[to]] = [tasks[to], tasks[from]]
  return { ...config, tasks }
}

export function newAction(type: TaskAction['type']): TaskAction {
  if (type === 'program') return { type: 'program', path: '' }
  if (type === 'url') return { type: 'url', url: 'https://example.com/' }
  if (type === 'folder') return { type: 'folder', path: '' }
  if (type === 'claude') return { type: 'claude', projectDir: '' }
  return newChoiceAction()
}

export function newChoiceAction(): ChoiceAction {
  return {
    type: 'choice',
    prompt: '选择一个选项',
    options: [
      { id: 'option-1', label: '选项 1', type: 'skip' },
      { id: 'option-2', label: '选项 2', type: 'skip' }
    ]
  }
}

export function newChoiceOption(options: ChoiceOption[]): ChoiceOption {
  const id = uniqueId(
    'option',
    new Set(options.map((option) => option.id))
  )
  return { id, label: `选项 ${options.length + 1}`, type: 'skip' }
}

export function convertChoiceOption(
  option: ChoiceOption,
  type: ChoiceOption['type']
): ChoiceOption {
  if (option.type === type) return option
  const base = { id: option.id, label: option.label, description: option.description }
  const currentPath = optionPath(option)

  if (type === 'program') return { ...base, type: 'program', path: currentPath }
  if (type === 'folder') return { ...base, type: 'folder', path: currentPath }
  if (type === 'claude') return { ...base, type: 'claude', projectDir: currentPath }
  return { ...base, type: 'skip' }
}

function optionPath(option: ChoiceOption): string {
  if (option.type === 'program' || option.type === 'folder') return option.path
  if (option.type === 'claude') return option.projectDir
  return ''
}
