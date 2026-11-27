export type SceneConfig = {
  id: string
  name: string
  accent?: string
}

export type ProgramAction = {
  type: 'program'
  path: string
  args?: string[]
  cwd?: string
}

export type UrlAction = {
  type: 'url'
  url: string
}

export type FolderAction = {
  type: 'folder'
  path: string
}

export type ClaudeAction = {
  type: 'claude'
  projectDir: string
  openFolder?: boolean
}

export type ChoiceOptionProgram = {
  id: string
  label: string
  description?: string
  type: 'program'
  path: string
  args?: string[]
  cwd?: string
}

export type ChoiceOptionClaude = {
  id: string
  label: string
  description?: string
  type: 'claude'
  projectDir: string
  openFolder?: boolean
}

export type ChoiceOptionFolder = {
  id: string
  label: string
  description?: string
  type: 'folder'
  path: string
}

export type ChoiceOptionSkip = {
  id: string
  label: string
  description?: string
  type: 'skip'
}

export type ChoiceOption =
  | ChoiceOptionProgram
  | ChoiceOptionClaude
  | ChoiceOptionFolder
  | ChoiceOptionSkip

export type ChoiceAction = {
  type: 'choice'
  prompt: string
  options: ChoiceOption[]
}

export type TaskAction = ProgramAction | UrlAction | FolderAction | ClaudeAction | ChoiceAction

export type TaskConfig = {
  id: string
  title: string
  description?: string
  sceneId: string
  group?: string
  shortcut?: string
  actions: TaskAction[]
}

export type LauncherConfig = {
  version: 2
  scenes: SceneConfig[]
  tasks: TaskConfig[]
}

export type SceneSummary = {
  id: string
  name: string
  accent: string
  count: number
}

export type TaskChoiceOption = {
  id: string
  label: string
  description?: string
}

export type TaskChoice = {
  prompt: string
  options: TaskChoiceOption[]
}

export type TaskSummary = {
  id: string
  title: string
  description?: string
  sceneId: string
  group?: string
  shortcut?: string
  actionCount: number
  actionLabels: string[]
  choice?: TaskChoice
}

export type Bootstrap = {
  scenes: SceneSummary[]
  tasks: TaskSummary[]
  configPath: string
  configError?: string
}

export type ConfigIssue = {
  path: string
  message: string
}

export type ConfigLoadResult = {
  ok: boolean
  config: LauncherConfig | null
  configPath: string
  error?: string
  issues: ConfigIssue[]
}

export type ConfigSaveResult = {
  ok: boolean
  config: LauncherConfig | null
  backupPath?: string
  error?: string
  issues: ConfigIssue[]
  warnings: ConfigIssue[]
}

export type ConfigSummary = {
  scenes: number
  tasks: number
  actions: number
  choiceOptions: number
  paths: string[]
  taskTitles: string[]
  sceneNames: string[]
}

export type ConfigImportPreviewResult = {
  canceled: boolean
  ok: boolean
  fileName?: string
  config?: LauncherConfig
  summary?: ConfigSummary
  warnings: ConfigIssue[]
  issues: ConfigIssue[]
  error?: string
}

export type FileExportResult = {
  canceled: boolean
  ok: boolean
  path?: string
  error?: string
}

export type TransferSettings = {
  /** Folder used as the starting point for import/export dialogs. */
  backupDir: string
  /** True when no valid folder has been chosen and the documents folder is used. */
  isDefault: boolean
}

export type BackupFolderResult = {
  canceled: boolean
  backupDir?: string
  error?: string
}

export type PathPickResult = {
  canceled: boolean
  path?: string
}

export type RunStatus = 'started' | 'succeeded' | 'partial' | 'failed'

export type RunEvent = {
  taskId: string
  status: RunStatus
  message: string
  at: number
}

export type ActionRunResult = {
  actionIndex: number
  type: TaskAction['type']
  label: string
  ok: boolean
  message: string
  code?: string
}

export type RunResult = {
  taskId: string
  ok: boolean
  partial: boolean
  message: string
  code?: string
  at: number
  actions: ActionRunResult[]
}

export type OpenConfigResult = {
  ok: boolean
  message: string
}

export type LauncherApi = {
  getBootstrap(): Promise<Bootstrap>
  getConfig(): Promise<ConfigLoadResult>
  saveConfig(config: LauncherConfig): Promise<ConfigSaveResult>
  runTask(taskId: string, choiceId?: string): Promise<RunResult>
  openConfigFolder(): Promise<OpenConfigResult>
  pickExecutable(defaultPath?: string): Promise<PathPickResult>
  pickFolder(defaultPath?: string): Promise<PathPickResult>
  importConfigPreview(): Promise<ConfigImportPreviewResult>
  importConfigApply(): Promise<ConfigSaveResult>
  exportConfig(): Promise<FileExportResult>
  restoreSeedConfig(): Promise<ConfigSaveResult>
  getTransferSettings(): Promise<TransferSettings>
  chooseBackupFolder(): Promise<BackupFolderResult>
  setEditorDirty(dirty: boolean): void
  onRunEvent(callback: (event: RunEvent) => void): () => void
}
