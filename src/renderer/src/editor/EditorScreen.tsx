import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import type {
  ConfigIssue,
  LauncherConfig,
  SceneConfig,
  TaskConfig
} from '../../../shared/types'
import {
  actionLabel,
  formatIssues,
  parseConfig,
  sceneAccent,
  validateConfig
} from '../../../shared/config-schema'
import { createTask, duplicateTask, moveTask } from './draft'
import { SceneManager } from './SceneManager'
import { TaskDialog } from './TaskDialog'
import { ConfirmDialog, IssueList, Modal } from './ui'

type Notice = { kind: 'ok' | 'error'; text: string }
type CardStyle = CSSProperties & { '--card-accent': string }
type SceneStyle = CSSProperties & { '--scene-accent': string }

const ALL_SCENES = 'all'
const EMPTY_SCENES: SceneConfig[] = []
const EMPTY_TASKS: TaskConfig[] = []

export default function EditorScreen({ onExit }: { onExit: () => void }): React.JSX.Element {
  const [draft, setDraft] = useState<LauncherConfig | null>(null)
  const [baseline, setBaseline] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadIssues, setLoadIssues] = useState<ConfigIssue[]>([])
  const [saving, setSaving] = useState(false)
  const [showIssues, setShowIssues] = useState(false)
  const [warnings, setWarnings] = useState<ConfigIssue[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [activeSceneId, setActiveSceneId] = useState<string>(ALL_SCENES)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [focusPath, setFocusPath] = useState<string | null>(null)
  const [scenesOpen, setScenesOpen] = useState(false)
  const [jsonOpen, setJsonOpen] = useState(false)
  const [confirm, setConfirm] = useState<'exit' | 'reload' | null>(null)

  const load = useCallback(async (): Promise<void> => {
    const launcher = window.launcher
    if (!launcher) {
      setLoadError('预加载脚本未就绪，无法读取配置。')
      setLoading(false)
      return
    }

    setLoading(true)
    setLoadError(null)
    setLoadIssues([])
    try {
      const result = await launcher.getConfig()
      if (!result.ok || !result.config) {
        setLoadError(result.error ?? '配置读取失败')
        setLoadIssues(result.issues)
        setDraft(null)
        return
      }
      setDraft(result.config)
      setBaseline(JSON.stringify(result.config))
      setShowIssues(false)
      setWarnings([])
      setNotice(null)
      setActiveSceneId((current) =>
        current === ALL_SCENES || result.config?.scenes.some((scene) => scene.id === current)
          ? current
          : ALL_SCENES
      )
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '配置读取失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // External data fetch on mount; the loading flag lives in the async helper.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const update = useCallback((updater: (current: LauncherConfig) => LauncherConfig): void => {
    setDraft((current) => (current ? updater(current) : current))
    setNotice(null)
    setWarnings([])
  }, [])

  const dirty = draft !== null && JSON.stringify(draft) !== baseline

  useEffect(() => {
    const launcher = window.launcher
    if (!launcher) return
    launcher.setEditorDirty(dirty)
    return () => launcher.setEditorDirty(false)
  }, [dirty])

  const validation = useMemo(() => (draft ? validateConfig(draft) : null), [draft])
  const issues = useMemo(() => {
    if (!showIssues || !validation || validation.ok) return []
    return validation.issues
  }, [showIssues, validation])

  const scenes = draft?.scenes ?? EMPTY_SCENES
  const tasks = draft?.tasks ?? EMPTY_TASKS
  const visibleTasks = useMemo(
    () =>
      activeSceneId === ALL_SCENES
        ? tasks
        : tasks.filter((task) => task.sceneId === activeSceneId),
    [tasks, activeSceneId]
  )
  const activeScene =
    activeSceneId === ALL_SCENES ? null : (scenes.find((scene) => scene.id === activeSceneId) ?? null)

  const issueCountByTask = useMemo(() => {
    const counts = new Map<number, number>()
    for (const issue of issues) {
      const match = /^tasks\[(\d+)\]/.exec(issue.path)
      if (!match) continue
      const index = Number(match[1])
      counts.set(index, (counts.get(index) ?? 0) + 1)
    }
    return counts
  }, [issues])

  const editingTaskIndex =
    editingTaskId === null ? -1 : tasks.findIndex((task) => task.id === editingTaskId)
  const editingTask = editingTaskIndex >= 0 ? tasks[editingTaskIndex] : null

  const save = useCallback(async (): Promise<boolean> => {
    if (!draft) return false
    if (!dirty) {
      setShowIssues(false)
      setNotice({ kind: 'ok', text: '没有需要保存的修改' })
      return true
    }
    if (!window.launcher) {
      setNotice({ kind: 'error', text: '预加载脚本未就绪，无法保存。' })
      return false
    }

    const result = validateConfig(draft)
    if (!result.ok) {
      setShowIssues(true)
      setWarnings([])
      setNotice({ kind: 'error', text: `有 ${result.issues.length} 处需要修正` })
      return false
    }

    setSaving(true)
    try {
      const saved = await window.launcher.saveConfig(draft)
      if (!saved.ok || !saved.config) {
        setShowIssues(true)
        setWarnings([])
        setNotice({ kind: 'error', text: saved.error ?? '保存失败' })
        return false
      }
      setDraft(saved.config)
      setBaseline(JSON.stringify(saved.config))
      setShowIssues(false)
      setWarnings(saved.warnings)
      setNotice({
        kind: 'ok',
        text: saved.backupPath ? '已保存，上一版配置已备份' : '已保存'
      })
      return true
    } catch (error) {
      setWarnings([])
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : '保存失败'
      })
      return false
    } finally {
      setSaving(false)
    }
  }, [draft, dirty])

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [save])

  const requestExit = (): void => {
    if (dirty) setConfirm('exit')
    else onExit()
  }

  const requestReload = (): void => {
    if (dirty) setConfirm('reload')
    else void load()
  }

  const addScene = (scene: SceneConfig): void => {
    update((current) => ({ ...current, scenes: [...current.scenes, scene] }))
    setActiveSceneId(scene.id)
  }

  const renameScene = (id: string, name: string): void => {
    update((current) => ({
      ...current,
      scenes: current.scenes.map((scene) => (scene.id === id ? { ...scene, name } : scene))
    }))
  }

  const accentScene = (id: string, accent: string | undefined): void => {
    update((current) => ({
      ...current,
      scenes: current.scenes.map((scene) =>
        scene.id === id ? { ...scene, accent } : scene
      )
    }))
  }

  const moveScene = (id: string, direction: -1 | 1): void => {
    update((current) => {
      const index = current.scenes.findIndex((scene) => scene.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= current.scenes.length) return current
      const nextScenes = [...current.scenes]
      ;[nextScenes[index], nextScenes[target]] = [nextScenes[target], nextScenes[index]]
      return { ...current, scenes: nextScenes }
    })
  }

  const deleteScene = (id: string): void => {
    if (!draft || draft.scenes.length <= 1) return
    if (draft.tasks.some((task) => task.sceneId === id)) return
    update((current) => ({ ...current, scenes: current.scenes.filter((scene) => scene.id !== id) }))
    if (activeSceneId === id) setActiveSceneId(ALL_SCENES)
  }

  const addTask = (): void => {
    if (!draft) return
    const sceneId =
      activeSceneId !== ALL_SCENES && scenes.some((scene) => scene.id === activeSceneId)
        ? activeSceneId
        : scenes[0]?.id
    if (!sceneId) {
      setScenesOpen(true)
      setNotice({ kind: 'error', text: '请先创建一个情景。' })
      return
    }
    const task = createTask(draft, sceneId)
    update((current) => ({ ...current, tasks: [...current.tasks, task] }))
    setEditingTaskId(task.id)
    setFocusPath(null)
  }

  const updateTask = (taskId: string, next: TaskConfig): void => {
    update((current) => ({
      ...current,
      tasks: current.tasks.map((task) => (task.id === taskId ? next : task))
    }))
  }

  const deleteTask = (taskId: string): void => {
    update((current) => ({ ...current, tasks: current.tasks.filter((task) => task.id !== taskId) }))
    setEditingTaskId(null)
    setFocusPath(null)
  }

  const copyTask = (taskId: string): void => {
    if (!draft) return
    const index = draft.tasks.findIndex((task) => task.id === taskId)
    const task = draft.tasks[index]
    if (!task) return
    const copy = duplicateTask(task, draft.tasks)
    update((current) => {
      const currentIndex = current.tasks.findIndex((item) => item.id === taskId)
      if (currentIndex < 0) return current
      const nextTasks = [...current.tasks]
      nextTasks.splice(currentIndex + 1, 0, copy)
      return { ...current, tasks: nextTasks }
    })
    setEditingTaskId(copy.id)
  }

  const shiftTask = (taskId: string, direction: -1 | 1): void => {
    update((current) => moveTask(current, taskId, direction, activeSceneId))
  }

  const focusIssue = (issue: ConfigIssue): void => {
    if (!draft) return
    const match = /^tasks\[(\d+)\]/.exec(issue.path)
    if (match) {
      const task = draft.tasks[Number(match[1])]
      if (task) {
        setEditingTaskId(task.id)
        setFocusPath(issue.path)
      }
      return
    }
    if (issue.path.startsWith('scenes')) {
      setScenesOpen(true)
      setNotice({ kind: 'error', text: formatIssues([issue]) })
      return
    }
    setNotice({ kind: 'error', text: formatIssues([issue]) })
  }

  const applyJson = (config: LauncherConfig): void => {
    setDraft(config)
    setShowIssues(false)
    setNotice({ kind: 'ok', text: '已应用到草稿，点击保存才会写入磁盘。' })
    setJsonOpen(false)
  }

  let content: React.JSX.Element
  if (loading && !draft) {
    content = (
      <div className="state-panel state-panel--loading" role="status">
        正在读取配置…
      </div>
    )
  } else if (loadError) {
    content = (
      <section className="state-panel state-panel--error" role="alert">
        <h2>配置读取失败</h2>
        <p>{loadError}</p>
        {loadIssues.length > 0 ? <IssueList issues={loadIssues} onSelect={() => undefined} /> : null}
        <div className="state-actions">
          <button type="button" className="button-ghost" onClick={() => void load()}>
            重试
          </button>
          <button
            type="button"
            className="button-ghost"
            onClick={() => void window.launcher?.openConfigFolder()}
          >
            打开配置文件夹
          </button>
          <button type="button" className="button-ghost" onClick={onExit}>
            返回看板
          </button>
        </div>
      </section>
    )
  } else if (draft && tasks.length === 0) {
    content = (
      <section className="empty-state">
        <h2>还没有任务卡片</h2>
        <p>一张任务卡就是一条动作链。先建一张卡，再把程序、文件夹、网址和选择动作排好顺序。</p>
        <div className="state-actions">
          <button type="button" className="button-primary" onClick={addTask}>
            新增第一张卡
          </button>
          <button type="button" className="button-ghost" onClick={() => setScenesOpen(true)}>
            管理情景
          </button>
        </div>
      </section>
    )
  } else if (draft && visibleTasks.length === 0) {
    content = (
      <section className="empty-state">
        <h2>这个情景还没有任务</h2>
        <p>新任务会默认放进当前情景，之后可以在任务编辑里调整。</p>
        <div className="state-actions">
          <button type="button" className="button-primary" onClick={addTask}>
            新增任务
          </button>
          <button type="button" className="button-ghost" onClick={() => setActiveSceneId(ALL_SCENES)}>
            查看全部任务
          </button>
        </div>
      </section>
    )
  } else if (draft) {
    content = (
      <div className="task-grid">
        {visibleTasks.map((task, visibleIndex) => {
          const taskIndex = tasks.findIndex((item) => item.id === task.id)
          const scene = scenes.find((item) => item.id === task.sceneId)
          const sceneIndex = scenes.findIndex((item) => item.id === task.sceneId)
          const style = {
            '--card-accent': scene ? sceneAccent(scene, Math.max(sceneIndex, 0)) : '#146B5A'
          } as CardStyle
          const issueCount = issueCountByTask.get(taskIndex) ?? 0

          return (
            <div
              key={task.id}
              className={`edit-card${issueCount > 0 ? ' edit-card--invalid' : ''}`}
              style={style}
              data-task-id={task.id}
            >
              <button
                type="button"
                className="edit-card-body"
                onClick={() => {
                  setEditingTaskId(task.id)
                  setFocusPath(null)
                }}
              >
                <span className="card-top">
                  <span className="card-group">{task.group ?? scene?.name ?? '任务'}</span>
                  {issueCount > 0 ? (
                    <span className="issue-badge">{issueCount}</span>
                  ) : (
                    <span className="status-dot" aria-hidden="true" />
                  )}
                </span>
                <span className="card-title">{task.title.trim() || '未命名任务'}</span>
                <span className="card-desc">{task.description ?? '点击编辑这张任务卡'}</span>
                <span className="card-meta">
                  <span>{task.actions.length} 个动作</span>
                  <span className="card-summary" title={task.actions.map(actionLabel).join(' / ')}>
                    {task.actions.map(actionLabel).join(' / ') || '—'}
                  </span>
                  {task.shortcut ? <kbd>{task.shortcut}</kbd> : null}
                </span>
              </button>
              <div className="edit-card-tools">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => shiftTask(task.id, -1)}
                  disabled={visibleIndex === 0}
                  aria-label="上移任务"
                  title="上移"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => shiftTask(task.id, 1)}
                  disabled={visibleIndex === visibleTasks.length - 1}
                  aria-label="下移任务"
                  title="下移"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => copyTask(task.id)}
                  aria-label="复制任务"
                  title="复制任务"
                >
                  ⧉
                </button>
              </div>
            </div>
          )
        })}
      </div>
    )
  } else {
    content = <div className="state-panel state-panel--loading">配置为空</div>
  }

  return (
    <div className="app-shell">
      <header className="app-header editor-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <h1>Scene Desk</h1>
          <span className="mode-badge">编辑模式</span>
          {dirty ? <span className="dirty-indicator">未保存</span> : null}
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="button-ghost"
            onClick={() => setJsonOpen(true)}
            disabled={!draft}
          >
            以 JSON 编辑
          </button>
          <button
            type="button"
            className="button-ghost"
            onClick={requestReload}
            disabled={saving}
          >
            重新读取
          </button>
          <button
            type="button"
            className="button-primary"
            onClick={() => void save()}
            disabled={!draft || !dirty || saving}
          >
            {saving ? '保存中…' : '保存'}
          </button>
          <button type="button" className="button-ghost" onClick={requestExit}>
            返回看板
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="scene-rail editor-rail">
          <div className="rail-label">情景</div>
          <nav className="scene-list" aria-label="情景">
            <button
              type="button"
              className={`scene-item${activeSceneId === ALL_SCENES ? ' is-active' : ''}`}
              style={{ '--scene-accent': '#146B5A' } as SceneStyle}
              onClick={() => setActiveSceneId(ALL_SCENES)}
              aria-pressed={activeSceneId === ALL_SCENES}
            >
              <span className="scene-dot" aria-hidden="true" />
              <span className="scene-name">全部</span>
              <span className="scene-count">{tasks.length}</span>
            </button>
            {scenes.map((scene, index) => {
              const count = tasks.filter((task) => task.sceneId === scene.id).length
              return (
                <button
                  key={scene.id}
                  type="button"
                  className={`scene-item${activeSceneId === scene.id ? ' is-active' : ''}`}
                  style={{ '--scene-accent': sceneAccent(scene, index) } as SceneStyle}
                  onClick={() => setActiveSceneId(scene.id)}
                  aria-pressed={activeSceneId === scene.id}
                >
                  <span className="scene-dot" aria-hidden="true" />
                  <span className="scene-name">{scene.name || '未命名情景'}</span>
                  <span className="scene-count">{count}</span>
                </button>
              )
            })}
          </nav>
          <button type="button" className="rail-manage" onClick={() => setScenesOpen(true)}>
            管理情景…
          </button>
          <div className="rail-foot">
            <span className="rail-foot-dot" aria-hidden="true" />
            修改先存草稿
          </div>
        </aside>

        <main className="workspace editor-workspace">
          <div className="workspace-head">
            <div>
              <h2>{activeScene?.name || '全部任务'}</h2>
              <p>
                {visibleTasks.length} 个任务
                {dirty ? ' · 当前修改尚未保存' : ' · 已与磁盘同步'}
              </p>
            </div>
            <div className="workspace-head-actions">
              <button type="button" className="button-primary" onClick={addTask}>
                + 新增任务
              </button>
            </div>
          </div>

          {notice ? (
            <div className={`editor-notice editor-notice--${notice.kind}`} role="status">
              <span>{notice.text}</span>
              <button
                type="button"
                className="icon-button"
                onClick={() => setNotice(null)}
                aria-label="关闭提示"
              >
                ×
              </button>
            </div>
          ) : null}

          {issues.length > 0 ? <IssueList issues={issues} onSelect={focusIssue} /> : null}

          {warnings.length > 0 ? (
            <IssueList
              issues={warnings}
              title={`已保存，但 ${warnings.length} 个路径当前不存在`}
              variant="warning"
              onSelect={focusIssue}
            />
          ) : null}

          {content}
        </main>
      </div>

      <footer className="status-bar">
        <div className="status-left">
          <span className={`status-dot status-dot--${dirty ? 'partial' : 'ok'}`} aria-hidden="true" />
          <span className="status-message">
            {dirty ? '有未保存的修改' : '草稿与磁盘一致'}
          </span>
        </div>
        <div className="status-hint">
          <span>
            <kbd>Ctrl</kbd>+<kbd>S</kbd> 保存
          </span>
          <span>单击卡片编辑</span>
        </div>
      </footer>

      {editingTask && draft ? (
        <TaskDialog
          key={editingTask.id}
          task={editingTask}
          taskIndex={editingTaskIndex}
          tasks={tasks}
          scenes={scenes}
          issues={issues}
          focusPath={focusPath}
          onChange={(next) => updateTask(editingTask.id, next)}
          onDelete={() => deleteTask(editingTask.id)}
          onClose={() => {
            setEditingTaskId(null)
            setFocusPath(null)
          }}
        />
      ) : null}

      {scenesOpen && draft ? (
        <SceneManager
          scenes={scenes}
          tasks={tasks}
          onAdd={addScene}
          onRename={renameScene}
          onAccent={accentScene}
          onMove={moveScene}
          onDelete={deleteScene}
          onClose={() => setScenesOpen(false)}
        />
      ) : null}

      {jsonOpen && draft ? (
        <JsonDialog config={draft} onApply={applyJson} onClose={() => setJsonOpen(false)} />
      ) : null}

      {confirm === 'exit' ? (
        <ConfirmDialog
          title="离开编辑模式"
          message="当前有未保存的修改。保存并返回看板，或放弃这些修改？"
          confirmLabel="保存并返回"
          cancelLabel="继续编辑"
          onConfirm={() => {
            void save().then((ok) => {
              setConfirm(null)
              if (ok) onExit()
            })
          }}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {confirm === 'reload' ? (
        <ConfirmDialog
          title="重新读取配置"
          message="重新读取会放弃当前未保存的修改。确定继续吗？"
          confirmLabel="放弃并重新读取"
          danger
          onConfirm={() => {
            setConfirm(null)
            void load()
          }}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </div>
  )
}

function JsonDialog({
  config,
  onApply,
  onClose
}: {
  config: LauncherConfig
  onApply: (config: LauncherConfig) => void
  onClose: () => void
}): React.JSX.Element {
  const [text, setText] = useState(() => JSON.stringify(config, null, 2))
  const [error, setError] = useState<string | null>(null)
  const [issues, setIssues] = useState<ConfigIssue[]>([])

  const apply = (): void => {
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch (parseError) {
      setIssues([])
      setError(`JSON 解析失败：${parseError instanceof Error ? parseError.message : '格式错误'}`)
      return
    }

    const result = parseConfig(raw)
    if (!result.ok) {
      setIssues(result.issues)
      setError(formatIssues(result.issues))
      return
    }

    onApply(result.config)
  }

  return (
    <Modal
      title="以 JSON 编辑"
      subtitle="应用后只修改当前草稿，点击保存才会写入磁盘。支持粘贴 version 1 配置自动迁移。"
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="button-primary" onClick={apply}>
            应用到草稿
          </button>
        </>
      }
    >
      <textarea
        className="json-area"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setError(null)
          setIssues([])
        }}
        spellCheck={false}
        aria-label="配置 JSON"
      />
      {error ? (
        <div className="json-error" role="alert">
          {issues.length > 0 ? (
            <ul className="issue-list">
              {issues.map((issue, index) => (
                <li key={`${issue.path}-${index}`}>
                  <span className="issue-path">{issue.path}</span>
                  <span className="issue-text">{issue.message}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{error}</p>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
