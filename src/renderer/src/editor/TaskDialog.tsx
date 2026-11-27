import { useEffect, useRef, useState } from 'react'
import type {
  ConfigIssue,
  SceneConfig,
  TaskAction,
  TaskConfig
} from '../../../shared/types'
import { ActionEditor } from './ActionEditor'
import { actionTypeLabel, newAction } from './draft'
import { ConfirmDialog, Field, Modal } from './ui'

export function TaskDialog({
  task,
  taskIndex,
  tasks,
  scenes,
  issues,
  focusPath,
  onChange,
  onDelete,
  onClose
}: {
  task: TaskConfig
  taskIndex: number
  tasks: TaskConfig[]
  scenes: SceneConfig[]
  issues: ConfigIssue[]
  focusPath: string | null
  onChange: (task: TaskConfig) => void
  onDelete: () => void
  onClose: () => void
}): React.JSX.Element {
  const bodyRef = useRef<HTMLDivElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!focusPath) return
    const target = bodyRef.current?.querySelector<HTMLElement>(
      `[data-field-path="${focusPath}"]`
    )
    if (!target) return
    target.scrollIntoView({ block: 'center' })
    target.focus()
  }, [focusPath])

  const prefix = `tasks[${taskIndex}]`
  const taskIssues = issues.filter(
    (issue) => issue.path === prefix || issue.path.startsWith(`${prefix}.`)
  )

  const shortcutOwner = task.shortcut
    ? tasks.find((item) => item.id !== task.id && item.shortcut === task.shortcut)
    : undefined

  const hasChoice = task.actions.some((action) => action.type === 'choice')
  const actionLimitReached = task.actions.length >= 20

  const updateAction = (index: number, action: TaskAction): void => {
    onChange({
      ...task,
      actions: task.actions.map((item, itemIndex) => (itemIndex === index ? action : item))
    })
  }

  const moveAction = (index: number, direction: -1 | 1): void => {
    const target = index + direction
    if (target < 0 || target >= task.actions.length) return
    const actions = [...task.actions]
    ;[actions[index], actions[target]] = [actions[target], actions[index]]
    onChange({ ...task, actions })
  }

  const duplicateAction = (index: number): void => {
    const source = task.actions[index]
    if (!source || source.type === 'choice' || actionLimitReached) return
    const copy = JSON.parse(JSON.stringify(source)) as TaskAction
    const actions = [...task.actions]
    actions.splice(index + 1, 0, copy)
    onChange({ ...task, actions })
  }

  const deleteAction = (index: number): void => {
    if (task.actions.length <= 1) return
    onChange({ ...task, actions: task.actions.filter((_, itemIndex) => itemIndex !== index) })
  }

  const addAction = (type: TaskAction['type']): void => {
    if (actionLimitReached) return
    if (type === 'choice' && hasChoice) return
    onChange({ ...task, actions: [...task.actions, newAction(type)] })
  }

  return (
    <>
      <Modal
        title={task.title.trim() === '' ? '未命名任务' : `编辑任务 · ${task.title}`}
        subtitle={`id：${task.id}`}
        wide
        onClose={onClose}
        footer={
          <>
            <button type="button" className="button-danger" onClick={() => setConfirmDelete(true)}>
              删除任务
            </button>
            <span className="modal-foot-spacer" />
            <button type="button" className="button-primary" onClick={onClose}>
              完成
            </button>
          </>
        }
      >
        <div ref={bodyRef} className="task-form">
          {taskIssues.length > 0 ? (
            <div className="task-issue-summary" role="alert">
              <strong>此任务有 {taskIssues.length} 处待修正</strong>
              <ul>
                {taskIssues.slice(0, 6).map((issue, index) => (
                  <li key={`${issue.path}-${index}`}>
                    <code>{issue.path.replace(`${prefix}.`, '') || prefix}</code>
                    <span>{issue.message}</span>
                  </li>
                ))}
                {taskIssues.length > 6 ? <li>还有 {taskIssues.length - 6} 处…</li> : null}
              </ul>
            </div>
          ) : null}

          <section className="form-section">
            <h3>基本信息</h3>
            <div className="form-grid">
              <Field label="标题" error={exact(issues, `${prefix}.title`)}>
                <input
                  className="text-input"
                  value={task.title}
                  onChange={(event) => onChange({ ...task, title: event.target.value })}
                  placeholder="例如：作业准备"
                  aria-label="任务标题"
                  data-field-path={`${prefix}.title`}
                />
              </Field>
              <Field label="所属情景" error={exact(issues, `${prefix}.sceneId`)}>
                <select
                  className="select-input"
                  value={task.sceneId}
                  onChange={(event) => onChange({ ...task, sceneId: event.target.value })}
                  aria-label="所属情景"
                  data-field-path={`${prefix}.sceneId`}
                >
                  {scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="分组（可选）" error={exact(issues, `${prefix}.group`)}>
                <input
                  className="text-input"
                  value={task.group ?? ''}
                  onChange={(event) =>
                    onChange({
                      ...task,
                      group: event.target.value.trim() === '' ? undefined : event.target.value
                    })
                  }
                  placeholder="例如：课程"
                  aria-label="任务分组"
                  data-field-path={`${prefix}.group`}
                />
              </Field>
              <Field
                label="快捷键"
                error={
                  exact(issues, `${prefix}.shortcut`) ??
                  (shortcutOwner ? `已被「${shortcutOwner.title}」使用` : undefined)
                }
                hint="数字 1–9；留空表示不设置快捷键。"
              >
                <select
                  className="select-input"
                  value={task.shortcut ?? ''}
                  onChange={(event) =>
                    onChange({
                      ...task,
                      shortcut: event.target.value === '' ? undefined : event.target.value
                    })
                  }
                  aria-label="任务快捷键"
                  data-field-path={`${prefix}.shortcut`}
                >
                  <option value="">无</option>
                  {Array.from({ length: 9 }, (_, index) => String(index + 1)).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="描述（可选）" error={exact(issues, `${prefix}.description`)}>
              <textarea
                className="textarea-input"
                rows={2}
                value={task.description ?? ''}
                onChange={(event) =>
                  onChange({
                    ...task,
                    description:
                      event.target.value.trim() === '' ? undefined : event.target.value
                  })
                }
                placeholder="一句话说明这张卡会做什么"
                aria-label="任务描述"
                data-field-path={`${prefix}.description`}
              />
            </Field>
          </section>

          <section className="form-section">
            <div className="section-head">
              <h3>动作链</h3>
              <span className="section-meta">{task.actions.length} 个动作，按顺序执行</span>
              <select
                className="select-input select-input--compact add-action-select"
                value=""
                onChange={(event) => {
                  const value = event.target.value as TaskAction['type'] | ''
                  if (value) addAction(value)
                }}
                disabled={actionLimitReached}
                aria-label="添加动作"
              >
                <option value="" disabled>
                  + 添加动作…
                </option>
                <option value="program">{actionTypeLabel('program')}</option>
                <option value="url">{actionTypeLabel('url')}</option>
                <option value="folder">{actionTypeLabel('folder')}</option>
                <option value="claude">{actionTypeLabel('claude')}</option>
                <option value="choice" disabled={hasChoice}>
                  {actionTypeLabel('choice')}
                  {hasChoice ? '（每张卡最多一个）' : ''}
                </option>
              </select>
            </div>
            <div className="action-list">
              {task.actions.map((action, index) => (
                <ActionEditor
                  key={`${index}-${action.type}`}
                  action={action}
                  index={index}
                  pathPrefix={`${prefix}.actions[${index}]`}
                  issues={issues}
                  canMoveUp={index > 0}
                  canMoveDown={index < task.actions.length - 1}
                  canDuplicate={action.type !== 'choice' && !actionLimitReached}
                  canDelete={task.actions.length > 1}
                  onChange={(next) => updateAction(index, next)}
                  onMove={(direction) => moveAction(index, direction)}
                  onDuplicate={() => duplicateAction(index)}
                  onDelete={() => deleteAction(index)}
                />
              ))}
            </div>
          </section>
        </div>
      </Modal>

      {confirmDelete ? (
        <ConfirmDialog
          title="删除任务"
          message={`确定删除「${task.title}」吗？删除后需要点击保存才会写入配置。`}
          confirmLabel="删除"
          danger
          onConfirm={() => {
            setConfirmDelete(false)
            onDelete()
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </>
  )
}

function exact(issues: ConfigIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message
}
