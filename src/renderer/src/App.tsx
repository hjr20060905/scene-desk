import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react'
import type {
  Bootstrap,
  ConfigImportPreviewResult,
  RunEvent,
  SceneSummary,
  TaskChoice,
  TaskSummary
} from '../../shared/types'
import { ConfigImportDialog, ConfigMenuDialog } from './ConfigTransfer'
import EditorScreen from './editor/EditorScreen'
import { ConfirmDialog } from './editor/ui'

type TaskRunStatus = 'idle' | 'running' | 'ok' | 'partial' | 'error'
type TaskRunState = { status: TaskRunStatus; message: string }
type ToastDetail = { ok: boolean; label: string; message: string }
type Toast = { kind: 'ok' | 'warning' | 'error'; message: string; details?: ToastDetail[] }
type LastRun = { taskId: string; ok: boolean; partial: boolean; message: string; at: number }
type CardStyle = CSSProperties & { '--card-accent': string }
type SceneStyle = CSSProperties & { '--scene-accent': string }
type DialogStyle = CSSProperties & { '--dialog-accent': string }

const ALL_SCENES = 'all'

export default function App(): React.JSX.Element {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeSceneId, setActiveSceneId] = useState<string>(ALL_SCENES)
  const [runStates, setRunStates] = useState<Record<string, TaskRunState>>({})
  const [lastRun, setLastRun] = useState<LastRun | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [choiceTask, setChoiceTask] = useState<TaskSummary | null>(null)
  const [editing, setEditing] = useState(false)
  const [configMenuOpen, setConfigMenuOpen] = useState(false)
  const [configPreview, setConfigPreview] = useState<ConfigImportPreviewResult | null>(null)
  const [configApplying, setConfigApplying] = useState(false)
  const [configError, setConfigError] = useState<string | null>(null)
  const [restoreConfirm, setRestoreConfirm] = useState(false)
  const [backupDir, setBackupDir] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const runningRef = useRef<Set<string>>(new Set())

  const loadBootstrap = useCallback(async (): Promise<void> => {
    const launcher = window.launcher
    if (!launcher) {
      setLoadError('预加载脚本未就绪，无法连接主进程。')
      setLoading(false)
      return
    }

    setLoading(true)
    setLoadError(null)
    setToast(null)
    try {
      const data = await launcher.getBootstrap()
      setBootstrap(data)
      setActiveSceneId((current) =>
        current === ALL_SCENES || data.scenes.some((scene) => scene.id === current)
          ? current
          : ALL_SCENES
      )
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '无法读取任务配置')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Initial load from the main process. The loading flag is set inside the
    // async IPC helper; this is an external-data fetch, not derived state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadBootstrap()
  }, [loadBootstrap])

  useEffect(() => {
    if (!configMenuOpen) return

    const launcher = window.launcher
    if (!launcher) return

    let cancelled = false
    void launcher
      .getTransferSettings()
      .then((settings) => {
        if (!cancelled) setBackupDir(settings.backupDir)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [configMenuOpen])

  useEffect(() => {
    const launcher = window.launcher
    if (!launcher) return

    return launcher.onRunEvent((event: RunEvent) => {
      const status: TaskRunStatus =
        event.status === 'started'
          ? 'running'
          : event.status === 'succeeded'
            ? 'ok'
            : event.status === 'partial'
              ? 'partial'
              : 'error'
      setRunStates((current) => ({
        ...current,
        [event.taskId]: { status, message: event.message }
      }))
    })
  }, [])

  const runTask = useCallback(async (task: TaskSummary, choiceId?: string): Promise<void> => {
    if (runningRef.current.has(task.id)) return

    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪，无法运行任务。' })
      return
    }

    runningRef.current.add(task.id)
    setToast(null)
    setRunStates((current) => ({
      ...current,
      [task.id]: { status: 'running', message: '正在启动' }
    }))

    try {
      const result = await launcher.runTask(task.id, choiceId)
      setRunStates((current) => ({
        ...current,
        [task.id]: {
          status: result.ok ? 'ok' : result.partial ? 'partial' : 'error',
          message: result.message
        }
      }))
      setLastRun({
        taskId: task.id,
        ok: result.ok,
        partial: result.partial,
        message: result.message,
        at: result.at
      })
      if (!result.ok) {
        setToast({
          kind: result.partial ? 'warning' : 'error',
          message: result.message,
          details: result.actions.map((action) => ({
            ok: action.ok,
            label: action.label,
            message: action.message
          }))
        })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '任务执行失败'
      setRunStates((current) => ({
        ...current,
        [task.id]: { status: 'error', message }
      }))
      setLastRun({ taskId: task.id, ok: false, partial: false, message, at: Date.now() })
      setToast({ kind: 'error', message })
    } finally {
      runningRef.current.delete(task.id)
    }
  }, [])

  const focusCard = useCallback((taskId: string): void => {
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(`.task-card[data-task-id="${taskId}"]`)?.focus()
    })
  }, [])

  const activateTask = useCallback(
    (task: TaskSummary): void => {
      if (runningRef.current.has(task.id)) return
      if (task.choice) {
        setChoiceTask(task)
        return
      }
      void runTask(task)
    },
    [runTask]
  )

  const chooseOption = useCallback(
    (optionId: string): void => {
      const task = choiceTask
      if (!task) return
      setChoiceTask(null)
      focusCard(task.id)
      void runTask(task, optionId)
    },
    [choiceTask, focusCard, runTask]
  )

  const cancelChoice = useCallback((): void => {
    const task = choiceTask
    if (!task) return
    setChoiceTask(null)
    setRunStates((current) => ({
      ...current,
      [task.id]: { status: 'idle', message: '已取消' }
    }))
    focusCard(task.id)
  }, [choiceTask, focusCard])

  const openConfig = useCallback(async (): Promise<void> => {
    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪。' })
      return
    }

    try {
      const result = await launcher.openConfigFolder()
      if (!result.ok) setToast({ kind: 'error', message: result.message })
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : '无法打开配置文件夹'
      })
    }
  }, [])

  const requestConfigImport = useCallback(async (): Promise<void> => {
    setConfigMenuOpen(false)
    setToast(null)
    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪。' })
      return
    }

    try {
      const result = await launcher.importConfigPreview()
      if (result.canceled) return
      if (!result.ok) {
        setToast({ kind: 'error', message: result.error ?? '导入预览失败' })
        return
      }
      setConfigError(null)
      setConfigPreview(result)
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : '导入预览失败'
      })
    }
  }, [])

  const applyConfigImport = useCallback(async (): Promise<void> => {
    const launcher = window.launcher
    if (!launcher || configApplying) return

    setConfigApplying(true)
    setConfigError(null)
    try {
      const saved = await launcher.importConfigApply()
      if (!saved.ok || !saved.config) {
        setConfigError(saved.error ?? '导入失败')
        return
      }
      const count = saved.config.tasks.length
      setConfigPreview(null)
      await loadBootstrap()
      setToast({
        kind: 'ok',
        message: saved.backupPath
          ? `已导入 ${count} 个任务，上一版配置已备份`
          : `已导入 ${count} 个任务`
      })
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : '导入失败')
    } finally {
      setConfigApplying(false)
    }
  }, [configApplying, loadBootstrap])

  const requestConfigExport = useCallback(async (): Promise<void> => {
    setConfigMenuOpen(false)
    setToast(null)
    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪。' })
      return
    }

    try {
      const result = await launcher.exportConfig()
      if (result.canceled) return
      if (!result.ok) {
        setToast({ kind: 'error', message: result.error ?? '导出失败' })
        return
      }
      setToast({ kind: 'ok', message: `已导出配置到 ${result.path}` })
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : '导出失败'
      })
    }
  }, [])

  const chooseBackupFolder = useCallback(async (): Promise<void> => {
    if (backupBusy) return

    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪。' })
      return
    }

    setBackupBusy(true)
    try {
      const result = await launcher.chooseBackupFolder()
      if (result.canceled) return
      if (result.error) {
        setToast({ kind: 'error', message: result.error })
        return
      }
      if (result.backupDir) setBackupDir(result.backupDir)
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : '无法选择文件夹'
      })
    } finally {
      setBackupBusy(false)
    }
  }, [backupBusy])

  const requestRestoreSeed = useCallback((): void => {
    setConfigMenuOpen(false)
    setToast(null)
    setRestoreConfirm(true)
  }, [])

  const restoreSeed = useCallback(async (): Promise<void> => {
    setRestoreConfirm(false)
    const launcher = window.launcher
    if (!launcher) {
      setToast({ kind: 'error', message: '预加载脚本未就绪。' })
      return
    }

    try {
      const saved = await launcher.restoreSeedConfig()
      if (!saved.ok || !saved.config) {
        setToast({ kind: 'error', message: saved.error ?? '恢复示例配置失败' })
        return
      }
      await loadBootstrap()
      setToast({
        kind: 'ok',
        message: saved.backupPath
          ? '已恢复示例配置，上一版配置已备份'
          : '已恢复示例配置'
      })
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : '恢复示例配置失败'
      })
    }
  }, [loadBootstrap])

  const scenes = useMemo(() => bootstrap?.scenes ?? [], [bootstrap])
  const tasks = useMemo(() => bootstrap?.tasks ?? [], [bootstrap])
  const visible = useMemo(
    () =>
      activeSceneId === ALL_SCENES ? tasks : tasks.filter((task) => task.sceneId === activeSceneId),
    [tasks, activeSceneId]
  )
  const activeScene =
    activeSceneId === ALL_SCENES ? null : (scenes.find((s) => s.id === activeSceneId) ?? null)
  const sceneMap = useMemo(() => new Map(scenes.map((scene) => [scene.id, scene])), [scenes])
  const shortcutMap = useMemo(() => {
    const map = new Map<string, TaskSummary>()
    for (const task of visible) {
      if (task.shortcut) map.set(task.shortcut, task)
    }
    return map
  }, [visible])
  const lastTaskTitle = lastRun
    ? (tasks.find((task) => task.id === lastRun.taskId)?.title ?? '任务')
    : ''
  const lastStatus = lastRun ? (lastRun.ok ? 'ok' : lastRun.partial ? 'partial' : 'error') : 'idle'

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (
        editing ||
        choiceTask ||
        event.defaultPrevented ||
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return
      }

      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      const task = shortcutMap.get(event.key)
      if (!task) return
      event.preventDefault()
      activateTask(task)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcutMap, activateTask, choiceTask, editing])

  const handleGridKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return

    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.task-card'))
    if (cards.length === 0) return

    const currentIndex = cards.indexOf(document.activeElement as HTMLButtonElement)
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
    const nextIndex =
      currentIndex < 0 ? 0 : (currentIndex + direction + cards.length) % cards.length
    cards[nextIndex]?.focus()
    event.preventDefault()
  }

  if (editing) {
    return (
      <EditorScreen
        onExit={() => {
          setEditing(false)
          void loadBootstrap()
        }}
      />
    )
  }

  let content: React.JSX.Element
  if (loading && !bootstrap) {
    content = (
      <div className="state-panel state-panel--loading" role="status">
        正在读取配置…
      </div>
    )
  } else if (loadError) {
    content = (
      <StatePanel
        title="无法连接主进程"
        message={loadError}
        onRetry={() => void loadBootstrap()}
        onOpenConfig={() => void openConfig()}
      />
    )
  } else if (bootstrap?.configError) {
    content = (
      <StatePanel
        title="配置读取失败"
        message={bootstrap.configError}
        configPath={bootstrap.configPath}
        onRetry={() => void loadBootstrap()}
        onOpenConfig={() => void openConfig()}
      />
    )
  } else if (visible.length === 0) {
    content = (
      <EmptyState
        onEdit={() => setEditing(true)}
        onOpenConfigMenu={() => setConfigMenuOpen(true)}
        onReload={() => void loadBootstrap()}
      />
    )
  } else {
    content = (
      <div className="task-grid" onKeyDown={handleGridKeyDown}>
        {visible.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            scene={sceneMap.get(task.sceneId)}
            state={runStates[task.id]}
            onRun={activateTask}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <h1>Scene Desk</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="button-primary" onClick={() => setEditing(true)}>
            编辑
          </button>
          <button
            type="button"
            className="button-ghost"
            onClick={() => void loadBootstrap()}
            disabled={loading}
          >
            {loading ? '读取中' : '刷新'}
          </button>
          <button
            type="button"
            className="button-ghost"
            onClick={() => {
              setToast(null)
              setConfigMenuOpen(true)
            }}
            title={bootstrap?.configPath || 'tasks.json'}
          >
            配置…
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="scene-rail">
          <div className="rail-label">情景</div>
          <nav className="scene-list" aria-label="情景">
            <SceneButton
              label="全部"
              count={tasks.length}
              accent="#146B5A"
              active={activeSceneId === ALL_SCENES}
              onClick={() => setActiveSceneId(ALL_SCENES)}
            />
            {scenes.map((scene) => (
              <SceneButton
                key={scene.id}
                label={scene.name}
                count={scene.count}
                accent={scene.accent}
                active={activeSceneId === scene.id}
                onClick={() => setActiveSceneId(scene.id)}
              />
            ))}
          </nav>
          <div className="rail-foot">
            <span className="rail-foot-dot" aria-hidden="true" />
            本地运行
          </div>
        </aside>

        <main className="workspace">
          <div className="workspace-head">
            <div>
              <h2>{activeScene?.name ?? '全部任务'}</h2>
              <p>{visible.length} 个任务</p>
            </div>
            <div className="workspace-hint">单击卡片运行</div>
          </div>
          {content}
        </main>
      </div>

      <footer className="status-bar">
        <div className="status-left" role="status">
          <span className={`status-dot status-dot--${lastStatus}`} aria-hidden="true" />
          <span className="status-message">
            {lastRun
              ? `${lastRun.ok ? '上次' : lastRun.partial ? '部分完成' : '失败'} ${lastTaskTitle} ${formatTime(lastRun.at)}`
              : '就绪'}
          </span>
        </div>
        <div className="status-hint">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 运行
          </span>
          <span>
            <kbd>1</kbd>–<kbd>9</kbd> 快捷启动
          </span>
        </div>
      </footer>

      {configMenuOpen ? (
        <ConfigMenuDialog
          configPath={bootstrap?.configPath}
          backupDir={backupDir ?? undefined}
          backupBusy={backupBusy}
          onImport={() => void requestConfigImport()}
          onExport={() => void requestConfigExport()}
          onChooseBackupFolder={() => void chooseBackupFolder()}
          onRestore={requestRestoreSeed}
          onOpenFolder={() => {
            setConfigMenuOpen(false)
            void openConfig()
          }}
          onClose={() => setConfigMenuOpen(false)}
        />
      ) : null}

      {configPreview ? (
        <ConfigImportDialog
          preview={configPreview}
          applying={configApplying}
          error={configError}
          onApply={() => void applyConfigImport()}
          onClose={() => {
            if (configApplying) return
            setConfigPreview(null)
            setConfigError(null)
          }}
        />
      ) : null}

      {restoreConfirm ? (
        <ConfirmDialog
          title="恢复示例配置"
          message="当前配置会被通用示例配置整体替换。写入前会自动备份现有配置。确定继续吗？"
          confirmLabel="恢复示例"
          danger
          onConfirm={() => void restoreSeed()}
          onCancel={() => setRestoreConfirm(false)}
        />
      ) : null}

      {toast ? <ToastView toast={toast} onClose={() => setToast(null)} /> : null}
      {choiceTask?.choice ? (
        <ChoiceDialog
          task={choiceTask}
          choice={choiceTask.choice}
          accent={sceneMap.get(choiceTask.sceneId)?.accent ?? '#146B5A'}
          onChoose={chooseOption}
          onCancel={cancelChoice}
        />
      ) : null}
      <div className="sr-only" aria-live="polite">
        {lastRun?.message ?? ''}
      </div>
    </div>
  )
}

function SceneButton({
  label,
  count,
  accent,
  active,
  onClick
}: {
  label: string
  count: number
  accent: string
  active: boolean
  onClick: () => void
}): React.JSX.Element {
  const style = { '--scene-accent': accent } as SceneStyle
  return (
    <button
      type="button"
      className={`scene-item${active ? ' is-active' : ''}`}
      style={style}
      onClick={onClick}
      aria-pressed={active}
    >
      <span className="scene-dot" aria-hidden="true" />
      <span className="scene-name">{label}</span>
      <span className="scene-count">{count}</span>
    </button>
  )
}

function TaskCard({
  task,
  scene,
  state,
  onRun
}: {
  task: TaskSummary
  scene: SceneSummary | undefined
  state: TaskRunState | undefined
  onRun: (task: TaskSummary) => void
}): React.JSX.Element {
  const status = state?.status ?? 'idle'
  const style = { '--card-accent': scene?.accent ?? '#146B5A' } as CardStyle
  const actionLabels = task.actionLabels.join(' / ') || '—'

  return (
    <button
      type="button"
      className="task-card"
      data-task-id={task.id}
      data-status={status}
      style={style}
      onClick={() => onRun(task)}
      aria-busy={status === 'running'}
      aria-disabled={status === 'running'}
    >
      <span className="card-top">
        <span className="card-group">{task.group ?? scene?.name ?? '任务'}</span>
        <span className={`status-dot status-dot--${status}`} aria-hidden="true" />
      </span>
      <span className="card-title">{task.title}</span>
      <span className="card-desc">{task.description ?? '运行这个任务'}</span>
      <span className="card-meta">
        <span>{task.actionCount} 个动作</span>
        <span className="card-summary" title={actionLabels}>
          {actionLabels}
        </span>
        {task.shortcut ? <kbd>{task.shortcut}</kbd> : null}
      </span>
      <span
        className={`card-feedback card-feedback--${status}`}
        title={state?.message}
        aria-live="polite"
      >
        {state?.message ?? ' '}
      </span>
    </button>
  )
}

function StatePanel({
  title,
  message,
  configPath,
  onRetry,
  onOpenConfig
}: {
  title: string
  message: string
  configPath?: string
  onRetry: () => void
  onOpenConfig: () => void
}): React.JSX.Element {
  return (
    <section className="state-panel state-panel--error" role="alert">
      <h2>{title}</h2>
      <p>{message}</p>
      {configPath ? <code>{configPath}</code> : null}
      <div className="state-actions">
        <button type="button" className="button-ghost" onClick={onRetry}>
          重试
        </button>
        {configPath ? (
          <button type="button" className="button-ghost" onClick={onOpenConfig}>
            打开配置文件
          </button>
        ) : null}
      </div>
    </section>
  )
}

function EmptyState({
  onEdit,
  onOpenConfigMenu,
  onReload
}: {
  onEdit: () => void
  onOpenConfigMenu: () => void
  onReload: () => void
}): React.JSX.Element {
  return (
    <section className="empty-state">
      <h2>还没有任务卡</h2>
      <p>
        任务卡把一串准备动作保存成一次点击。打开编辑器新增一张卡，或在配置管理中导入整份配置、备份当前配置。
      </p>
      <div className="state-actions">
        <button type="button" className="button-primary" onClick={onEdit}>
          打开编辑器
        </button>
        <button type="button" className="button-ghost" onClick={onOpenConfigMenu}>
          配置管理…
        </button>
        <button type="button" className="button-ghost" onClick={onReload}>
          刷新
        </button>
      </div>
    </section>
  )
}

function ToastView({ toast, onClose }: { toast: Toast; onClose: () => void }): React.JSX.Element {
  return (
    <div className={`toast toast--${toast.kind}`} role="alert">
      <div className="toast-body">
        <div className="toast-message">{toast.message}</div>
        {toast.details && toast.details.length > 0 ? (
          <ul className="toast-details">
            {toast.details.map((detail, index) => (
              <li
                key={`${detail.label}-${index}`}
                className={detail.ok ? 'toast-detail--ok' : 'toast-detail--error'}
              >
                <span className="toast-detail-mark" aria-hidden="true" />
                <span className="toast-detail-label">{detail.label}</span>
                <span className="toast-detail-text">{detail.message}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className="toast-close" onClick={onClose} aria-label="关闭提示">
        ×
      </button>
    </div>
  )
}

function ChoiceDialog({
  task,
  choice,
  accent,
  onChoose,
  onCancel
}: {
  task: TaskSummary
  choice: TaskChoice
  accent: string
  onChoose: (optionId: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const firstOptionRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    firstOptionRef.current?.focus()
  }, [])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }

    if (event.key === 'Tab') {
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
      if (buttons.length === 0) return
      const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const direction = event.shiftKey ? -1 : 1
      const nextIndex =
        currentIndex < 0 ? 0 : (currentIndex + direction + buttons.length) % buttons.length
      buttons[nextIndex]?.focus()
      event.preventDefault()
      return
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('.choice-option')
    )
    if (options.length === 0) return
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement)
    let nextIndex: number
    if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = options.length - 1
    } else {
      const direction = event.key === 'ArrowDown' ? 1 : -1
      nextIndex =
        currentIndex < 0 ? 0 : (currentIndex + direction + options.length) % options.length
    }
    options[nextIndex]?.focus()
    event.preventDefault()
  }

  const style = { '--dialog-accent': accent } as DialogStyle

  return (
    <div className="choice-backdrop" onClick={onCancel} role="presentation">
      <div
        className="choice-dialog"
        style={style}
        role="dialog"
        aria-modal="true"
        aria-labelledby="choice-dialog-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <header className="choice-head">
          <h2 id="choice-dialog-title">{task.title}</h2>
          <p>{choice.prompt}</p>
        </header>
        <div className="choice-list">
          {choice.options.map((option, index) => (
            <button
              key={option.id}
              ref={index === 0 ? firstOptionRef : undefined}
              type="button"
              className="choice-option"
              onClick={() => onChoose(option.id)}
            >
              <span className="choice-option-label">{option.label}</span>
              {option.description ? (
                <span className="choice-option-desc">{option.description}</span>
              ) : null}
            </button>
          ))}
        </div>
        <footer className="choice-foot">
          <span className="choice-hint">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> 选择
            </span>
            <span>
              <kbd>Enter</kbd> 打开
            </span>
            <span>
              <kbd>Esc</kbd> 取消
            </span>
          </span>
          <button type="button" className="button-ghost" onClick={onCancel}>
            取消
          </button>
        </footer>
      </div>
    </div>
  )
}

function formatTime(value: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(value)
}
