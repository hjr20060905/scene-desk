import { useState } from 'react'
import type { SceneConfig, TaskConfig } from '../../../shared/types'
import { ID_PATTERN, SCENE_ACCENTS, sceneAccent } from '../../../shared/config-schema'
import { uniqueId } from './draft'
import { Modal } from './ui'

export function SceneManager({
  scenes,
  tasks,
  onAdd,
  onRename,
  onAccent,
  onMove,
  onDelete,
  onClose
}: {
  scenes: SceneConfig[]
  tasks: TaskConfig[]
  onAdd: (scene: SceneConfig) => void
  onRename: (id: string, name: string) => void
  onAccent: (id: string, accent: string | undefined) => void
  onMove: (id: string, direction: -1 | 1) => void
  onDelete: (id: string) => void
  onClose: () => void
}): React.JSX.Element {
  const [newName, setNewName] = useState('')
  const [newId, setNewId] = useState(() =>
    uniqueId(
      'scene',
      new Set(scenes.map((scene) => scene.id))
    )
  )
  const [newAccent, setNewAccent] = useState<string | undefined>(undefined)

  const idTaken = scenes.some((scene) => scene.id === newId)
  const idValid = ID_PATTERN.test(newId)
  const canAdd = newName.trim() !== '' && idValid && !idTaken

  const addScene = (): void => {
    if (!canAdd) return
    const scene: SceneConfig = { id: newId, name: newName.trim() }
    if (newAccent) scene.accent = newAccent
    onAdd(scene)
    setNewName('')
    setNewAccent(undefined)
    setNewId(uniqueId('scene', new Set([...scenes.map((item) => item.id), newId])))
  }

  return (
    <Modal
      title="管理情景"
      subtitle="左侧分类；id 用于配置引用，创建后不可修改。"
      onClose={onClose}
      footer={
        <button type="button" className="button-primary" onClick={onClose}>
          完成
        </button>
      }
    >
      <div className="scene-manager">
        <ul className="scene-rows">
          {scenes.map((scene, index) => {
            const count = tasks.filter((task) => task.sceneId === scene.id).length
            const canDelete = count === 0 && scenes.length > 1
            return (
              <li key={scene.id} className="scene-row">
                <input
                  type="color"
                  className="scene-color"
                  value={sceneAccent(scene, index)}
                  onChange={(event) => onAccent(scene.id, event.target.value)}
                  aria-label={`${scene.name} 的颜色`}
                />
                <div className="scene-row-main">
                  <input
                    className="text-input"
                    value={scene.name}
                    onChange={(event) => onRename(scene.id, event.target.value)}
                    aria-label="情景名称"
                    data-field-path={`scenes[${index}].name`}
                  />
                  <div className="scene-row-meta">
                    <code>{scene.id}</code>
                    <span>{count} 个任务</span>
                    {scene.accent ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onAccent(scene.id, undefined)}
                      >
                        自动颜色
                      </button>
                    ) : (
                      <span className="scene-auto">自动颜色</span>
                    )}
                  </div>
                </div>
                <div className="action-tools">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => onMove(scene.id, -1)}
                    disabled={index === 0}
                    aria-label="上移情景"
                    title="上移"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => onMove(scene.id, 1)}
                    disabled={index === scenes.length - 1}
                    aria-label="下移情景"
                    title="下移"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-button icon-button--danger"
                    onClick={() => onDelete(scene.id)}
                    disabled={!canDelete}
                    aria-label="删除情景"
                    title={
                      count > 0
                        ? `先移动或删除该情景下的 ${count} 个任务`
                        : scenes.length <= 1
                          ? '至少保留一个情景'
                          : '删除'
                    }
                  >
                    ×
                  </button>
                </div>
              </li>
            )
          })}
        </ul>

        <div className="scene-add">
          <h3>新增情景</h3>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">名称</span>
              <input
                className="text-input"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addScene()
                }}
                placeholder="例如：学习"
                aria-label="新情景名称"
              />
            </label>
            <label className="field">
              <span className="field-label">
                id <span className="field-subtle">小写字母、数字、连字符</span>
              </span>
              <input
                className={`text-input text-input--mono${idValid ? '' : ' text-input--invalid'}`}
                value={newId}
                onChange={(event) => setNewId(event.target.value.trim())}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addScene()
                }}
                aria-label="新情景 id"
                spellCheck={false}
              />
              {idTaken ? (
                <p className="field-error">这个 id 已存在</p>
              ) : !idValid && newId !== '' ? (
                <p className="field-error">只能使用小写字母、数字和连字符</p>
              ) : null}
            </label>
          </div>
          <div className="scene-add-row">
            <div className="scene-color-picker" role="group" aria-label="新情景颜色">
              <button
                type="button"
                className={`color-chip${newAccent === undefined ? ' is-active' : ''}`}
                onClick={() => setNewAccent(undefined)}
                title="自动颜色"
              >
                自动
              </button>
              {SCENE_ACCENTS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-chip color-chip--swatch${newAccent === color ? ' is-active' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setNewAccent(color)}
                  aria-label={`使用颜色 ${color}`}
                />
              ))}
            </div>
            <button
              type="button"
              className="button-primary"
              onClick={addScene}
              disabled={!canAdd}
            >
              添加情景
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
