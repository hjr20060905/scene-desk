import { useState } from 'react'
import type {
  ChoiceAction,
  ChoiceOption,
  ChoiceOptionProgram,
  ClaudeAction,
  ConfigIssue,
  ProgramAction,
  TaskAction
} from '../../../shared/types'
import { actionLabel } from '../../../shared/config-schema'
import { convertChoiceOption, newChoiceOption, OPTION_TYPES, actionTypeLabel } from './draft'
import { Field, PathField } from './ui'

export function ActionEditor({
  action,
  index,
  pathPrefix,
  issues,
  canMoveUp,
  canMoveDown,
  canDuplicate,
  canDelete,
  onChange,
  onMove,
  onDuplicate,
  onDelete
}: {
  action: TaskAction
  index: number
  pathPrefix: string
  issues: ConfigIssue[]
  canMoveUp: boolean
  canMoveDown: boolean
  canDuplicate: boolean
  canDelete: boolean
  onChange: (action: TaskAction) => void
  onMove: (direction: -1 | 1) => void
  onDuplicate: () => void
  onDelete: () => void
}): React.JSX.Element {
  const summary = actionLabel(action) || '未填写'

  return (
    <section className="action-item">
      <header className="action-head">
        <span className="action-index">#{index + 1}</span>
        <span className="action-type">{actionTypeLabel(action.type)}</span>
        <span className="action-summary" title={summary}>
          {summary}
        </span>
        <div className="action-tools">
          <button
            type="button"
            className="icon-button"
            onClick={() => onMove(-1)}
            disabled={!canMoveUp}
            aria-label="上移动作"
            title="上移"
          >
            ↑
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onMove(1)}
            disabled={!canMoveDown}
            aria-label="下移动作"
            title="下移"
          >
            ↓
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onDuplicate}
            disabled={!canDuplicate}
            aria-label="复制动作"
            title={canDuplicate ? '复制' : '每张卡最多一个选择动作'}
          >
            ⧉
          </button>
          <button
            type="button"
            className="icon-button icon-button--danger"
            onClick={onDelete}
            disabled={!canDelete}
            aria-label="删除动作"
            title={canDelete ? '删除' : '任务至少需要一个动作'}
          >
            ×
          </button>
        </div>
      </header>
      <div className="action-body">
        {action.type === 'program' ? (
          <ProgramForm action={action} pathPrefix={pathPrefix} issues={issues} onChange={onChange} />
        ) : null}
        {action.type === 'url' ? (
          <Field label="网址" error={exact(issues, `${pathPrefix}.url`)} hint="只支持 http / https">
            <input
              className="text-input text-input--mono"
              value={action.url}
              onChange={(event) => onChange({ ...action, url: event.target.value })}
              placeholder="https://example.com/"
              aria-label="网址"
              spellCheck={false}
              data-field-path={`${pathPrefix}.url`}
            />
          </Field>
        ) : null}
        {action.type === 'folder' ? (
          <PathField
            label="文件夹路径"
            value={action.path}
            onChange={(path) => onChange({ ...action, path })}
            kind="folder"
            fieldPath={`${pathPrefix}.path`}
            placeholder="C:\Path\To\Folder"
            error={exact(issues, `${pathPrefix}.path`)}
            hint="绝对路径；不存在时仍可保存，运行时会提示找不到文件夹。"
          />
        ) : null}
        {action.type === 'claude' ? (
          <ClaudeForm action={action} pathPrefix={pathPrefix} issues={issues} onChange={onChange} />
        ) : null}
        {action.type === 'choice' ? (
          <ChoiceForm action={action} pathPrefix={pathPrefix} issues={issues} onChange={onChange} />
        ) : null}
      </div>
    </section>
  )
}

function ProgramForm({
  action,
  pathPrefix,
  issues,
  onChange
}: {
  action: ProgramAction
  pathPrefix: string
  issues: ConfigIssue[]
  onChange: (action: TaskAction) => void
}): React.JSX.Element {
  const hasAdvanced = action.args !== undefined || action.cwd !== undefined
  const advancedError = hasIssueUnder(issues, `${pathPrefix}.args`, `${pathPrefix}.cwd`)
  const [advancedOpen, setAdvancedOpen] = useState(hasAdvanced)
  const showAdvanced = advancedOpen || advancedError

  return (
    <>
      <PathField
        label="程序路径"
        value={action.path}
        onChange={(path) => onChange({ ...action, path })}
        kind="exe"
        fieldPath={`${pathPrefix}.path`}
        placeholder="C:\Path\To\App.exe"
        error={exact(issues, `${pathPrefix}.path`)}
        hint="只接受绝对路径的 .exe 文件；不存在时仍可保存，运行时会报错。"
      />
      <details
        className="advanced"
        open={showAdvanced}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
      >
        <summary>高级参数（参数 / 工作目录）</summary>
        <div className="advanced-body">
          <Field
            label="参数（每行一个）"
            error={prefix(issues, `${pathPrefix}.args`)}
            hint="不拼接 shell 命令，按数组原样传给程序。"
          >
            <textarea
              className="textarea-input textarea-input--mono"
              rows={3}
              value={action.args?.join('\n') ?? ''}
              onChange={(event) => {
                const args = event.target.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
                onChange({ ...action, args: args.length > 0 ? args : undefined })
              }}
              placeholder={`--profile\n"C:\\Path With Space"`}
              aria-label="程序参数"
              spellCheck={false}
              data-field-path={`${pathPrefix}.args`}
            />
          </Field>
          <PathField
            label="工作目录"
            value={action.cwd ?? ''}
            onChange={(cwd) => onChange({ ...action, cwd: cwd.trim() === '' ? undefined : cwd })}
            kind="folder"
            fieldPath={`${pathPrefix}.cwd`}
            placeholder="留空则使用程序所在目录"
            error={exact(issues, `${pathPrefix}.cwd`)}
          />
        </div>
      </details>
    </>
  )
}

function ClaudeForm({
  action,
  pathPrefix,
  issues,
  onChange
}: {
  action: ClaudeAction
  pathPrefix: string
  issues: ConfigIssue[]
  onChange: (action: TaskAction) => void
}): React.JSX.Element {
  return (
    <>
      <PathField
        label="项目目录"
        value={action.projectDir}
        onChange={(projectDir) => onChange({ ...action, projectDir })}
        kind="folder"
        fieldPath={`${pathPrefix}.projectDir`}
        placeholder="C:\Path\To\Project"
        error={exact(issues, `${pathPrefix}.projectDir`)}
        hint="目标机器需要安装 Claude Code，并保证 PATH 中能找到 claude.cmd 或 claude.exe。"
      />
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={action.openFolder ?? false}
          onChange={(event) =>
            onChange({ ...action, openFolder: event.target.checked ? true : undefined })
          }
          data-field-path={`${pathPrefix}.openFolder`}
        />
        <span>启动后打开该目录的资源管理器</span>
      </label>
    </>
  )
}

function ChoiceForm({
  action,
  pathPrefix,
  issues,
  onChange
}: {
  action: ChoiceAction
  pathPrefix: string
  issues: ConfigIssue[]
  onChange: (action: TaskAction) => void
}): React.JSX.Element {
  const maxOptions = 9
  const minOptions = 2

  const update = (patch: Partial<ChoiceAction>): void => onChange({ ...action, ...patch })

  const updateOption = (index: number, option: ChoiceOption): void => {
    update({ options: action.options.map((item, itemIndex) => (itemIndex === index ? option : item)) })
  }

  const moveOption = (index: number, direction: -1 | 1): void => {
    const target = index + direction
    if (target < 0 || target >= action.options.length) return
    const options = [...action.options]
    ;[options[index], options[target]] = [options[target], options[index]]
    update({ options })
  }

  const removeOption = (index: number): void => {
    if (action.options.length <= minOptions) return
    update({ options: action.options.filter((_, itemIndex) => itemIndex !== index) })
  }

  const addOption = (): void => {
    if (action.options.length >= maxOptions) return
    update({ options: [...action.options, newChoiceOption(action.options)] })
  }

  return (
    <>
      <Field label="提示语" error={exact(issues, `${pathPrefix}.prompt`)}>
        <input
          className="text-input"
          value={action.prompt}
          onChange={(event) => update({ prompt: event.target.value })}
          placeholder="选择要打开的内容"
          aria-label="选择提示语"
          data-field-path={`${pathPrefix}.prompt`}
        />
      </Field>
      <div className="option-block">
        <div className="option-block-head">
          <span className="field-label">选项</span>
          <span className="option-count">
            {action.options.length} / {maxOptions}
          </span>
          {prefix(issues, `${pathPrefix}.options`) ? (
            <span className="field-error">{prefix(issues, `${pathPrefix}.options`)}</span>
          ) : (
            <span className="field-hint">每个选项按顺序执行所选动作；取消选择会终止整个任务。</span>
          )}
        </div>
        <div className="option-list">
          {action.options.map((option, index) => (
            <OptionEditor
              key={option.id}
              option={option}
              index={index}
              pathPrefix={`${pathPrefix}.options[${index}]`}
              issues={issues}
              canMoveUp={index > 0}
              canMoveDown={index < action.options.length - 1}
              canDelete={action.options.length > minOptions}
              onChange={(next) => updateOption(index, next)}
              onMove={(direction) => moveOption(index, direction)}
              onDelete={() => removeOption(index)}
            />
          ))}
        </div>
        <button
          type="button"
          className="button-ghost option-add"
          onClick={addOption}
          disabled={action.options.length >= maxOptions}
        >
          + 添加选项
        </button>
      </div>
    </>
  )
}

function OptionEditor({
  option,
  index,
  pathPrefix,
  issues,
  canMoveUp,
  canMoveDown,
  canDelete,
  onChange,
  onMove,
  onDelete
}: {
  option: ChoiceOption
  index: number
  pathPrefix: string
  issues: ConfigIssue[]
  canMoveUp: boolean
  canMoveDown: boolean
  canDelete: boolean
  onChange: (option: ChoiceOption) => void
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
}): React.JSX.Element {
  return (
    <div className="option-item">
      <header className="option-head">
        <span className="option-index">选项 {index + 1}</span>
        <select
          className="select-input select-input--compact"
          value={option.type}
          onChange={(event) =>
            onChange(convertChoiceOption(option, event.target.value as ChoiceOption['type']))
          }
          aria-label={`选项 ${index + 1} 类型`}
        >
          {OPTION_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <span className="option-id" title="配置中的选项 id">
          {option.id}
        </span>
        <div className="action-tools">
          <button
            type="button"
            className="icon-button"
            onClick={() => onMove(-1)}
            disabled={!canMoveUp}
            aria-label="上移选项"
            title="上移"
          >
            ↑
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onMove(1)}
            disabled={!canMoveDown}
            aria-label="下移选项"
            title="下移"
          >
            ↓
          </button>
          <button
            type="button"
            className="icon-button icon-button--danger"
            onClick={onDelete}
            disabled={!canDelete}
            aria-label="删除选项"
            title={canDelete ? '删除' : '至少保留两个选项'}
          >
            ×
          </button>
        </div>
      </header>
      <div className="option-body">
        <div className="form-grid">
          <Field label="名称" error={exact(issues, `${pathPrefix}.label`)}>
            <input
              className="text-input"
              value={option.label}
              onChange={(event) => onChange({ ...option, label: event.target.value })}
              aria-label={`选项 ${index + 1} 名称`}
              data-field-path={`${pathPrefix}.label`}
            />
          </Field>
          <Field label="说明（可选）" error={exact(issues, `${pathPrefix}.description`)}>
            <input
              className="text-input"
              value={option.description ?? ''}
              onChange={(event) =>
                onChange({
                  ...option,
                  description: event.target.value.trim() === '' ? undefined : event.target.value
                })
              }
              aria-label={`选项 ${index + 1} 说明`}
              data-field-path={`${pathPrefix}.description`}
            />
          </Field>
        </div>
        {option.type === 'program' ? (
          <OptionProgramFields
            option={option}
            pathPrefix={pathPrefix}
            issues={issues}
            onChange={onChange}
          />
        ) : null}
        {option.type === 'folder' ? (
          <PathField
            label="文件夹路径"
            value={option.path}
            onChange={(path) => onChange({ ...option, path })}
            kind="folder"
            fieldPath={`${pathPrefix}.path`}
            placeholder="C:\Path\To\Folder"
            error={exact(issues, `${pathPrefix}.path`)}
          />
        ) : null}
        {option.type === 'claude' ? (
          <>
            <PathField
              label="项目目录"
              value={option.projectDir}
              onChange={(projectDir) => onChange({ ...option, projectDir })}
              kind="folder"
              fieldPath={`${pathPrefix}.projectDir`}
              placeholder="C:\Path\To\Project"
              error={exact(issues, `${pathPrefix}.projectDir`)}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={option.openFolder ?? false}
                onChange={(event) =>
                  onChange({ ...option, openFolder: event.target.checked ? true : undefined })
                }
                data-field-path={`${pathPrefix}.openFolder`}
              />
              <span>启动后打开该目录的资源管理器</span>
            </label>
          </>
        ) : null}
        {option.type === 'skip' ? (
          <p className="option-skip-hint">选中后跳过这一步，继续执行后续动作。</p>
        ) : null}
      </div>
    </div>
  )
}

function OptionProgramFields({
  option,
  pathPrefix,
  issues,
  onChange
}: {
  option: ChoiceOptionProgram
  pathPrefix: string
  issues: ConfigIssue[]
  onChange: (option: ChoiceOption) => void
}): React.JSX.Element {
  const hasAdvanced = option.args !== undefined || option.cwd !== undefined
  const advancedError = hasIssueUnder(issues, `${pathPrefix}.args`, `${pathPrefix}.cwd`)
  const [advancedOpen, setAdvancedOpen] = useState(hasAdvanced)
  const showAdvanced = advancedOpen || advancedError

  return (
    <>
      <PathField
        label="程序路径"
        value={option.path}
        onChange={(path) => onChange({ ...option, path })}
        kind="exe"
        fieldPath={`${pathPrefix}.path`}
        placeholder="C:\Path\To\App.exe"
        error={exact(issues, `${pathPrefix}.path`)}
      />
      <details
        className="advanced"
        open={showAdvanced}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
      >
        <summary>高级参数（参数 / 工作目录）</summary>
        <div className="advanced-body">
          <Field label="参数（每行一个）" error={prefix(issues, `${pathPrefix}.args`)}>
            <textarea
              className="textarea-input textarea-input--mono"
              rows={3}
              value={option.args?.join('\n') ?? ''}
              onChange={(event) => {
                const args = event.target.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
                onChange({ ...option, args: args.length > 0 ? args : undefined })
              }}
              aria-label="选项程序参数"
              spellCheck={false}
              data-field-path={`${pathPrefix}.args`}
            />
          </Field>
          <PathField
            label="工作目录"
            value={option.cwd ?? ''}
            onChange={(cwd) => onChange({ ...option, cwd: cwd.trim() === '' ? undefined : cwd })}
            kind="folder"
            fieldPath={`${pathPrefix}.cwd`}
            placeholder="留空则使用程序所在目录"
            error={exact(issues, `${pathPrefix}.cwd`)}
          />
        </div>
      </details>
    </>
  )
}

function exact(issues: ConfigIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message
}

function prefix(issues: ConfigIssue[], path: string): string | undefined {
  return issues.find(
    (issue) =>
      issue.path === path ||
      issue.path.startsWith(`${path}.`) ||
      issue.path.startsWith(`${path}[`)
  )?.message
}

function hasIssueUnder(issues: ConfigIssue[], ...paths: string[]): boolean {
  return issues.some((issue) =>
    paths.some(
      (path) =>
        issue.path === path ||
        issue.path.startsWith(`${path}.`) ||
        issue.path.startsWith(`${path}[`)
    )
  )
}
