import type { ConfigImportPreviewResult } from '../../shared/types'
import { Modal } from './editor/ui'

export function ConfigMenuDialog({
  configPath,
  backupDir,
  backupBusy,
  onImport,
  onExport,
  onChooseBackupFolder,
  onRestore,
  onOpenFolder,
  onClose
}: {
  configPath?: string
  backupDir?: string
  backupBusy?: boolean
  onImport: () => void
  onExport: () => void
  onChooseBackupFolder: () => void
  onRestore: () => void
  onOpenFolder: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <Modal
      title="配置管理"
      subtitle={configPath || '配置目录'}
      onClose={onClose}
    >
      <div className="config-menu">
        <ConfigAction
          title="导出整份配置"
          description="把当前磁盘上的 v2 配置保存为 JSON，可用于备份或迁移到另一台电脑。"
          actionLabel="导出…"
          onClick={onExport}
        />
        <ConfigAction
          title="导入整份配置"
          description="先校验并预览，再整体替换当前配置；写入前会自动备份现有配置，不会运行任何动作。"
          actionLabel="选择文件…"
          onClick={onImport}
        />
        <ConfigAction
          title="默认备份文件夹"
          description="导出和导入会默认打开这里；首次导出时会提示选择。"
          actionLabel={backupBusy ? '选择中…' : '选择…'}
          disabled={backupBusy}
          meta={backupDir || '系统文档文件夹'}
          onClick={onChooseBackupFolder}
        />
        <ConfigAction
          title="恢复示例配置"
          description="用通用种子配置替换当前内容（3 个情景、3 张示例卡）。操作前自动备份。"
          actionLabel="恢复…"
          danger
          onClick={onRestore}
        />
        <ConfigAction
          title="打开配置文件夹"
          description="查看 tasks.json 和 backups/ 备份目录。"
          actionLabel="打开"
          onClick={onOpenFolder}
        />
      </div>
    </Modal>
  )
}

function ConfigAction({
  title,
  description,
  actionLabel,
  meta,
  danger,
  disabled,
  onClick
}: {
  title: string
  description: string
  actionLabel: string
  meta?: string
  danger?: boolean
  disabled?: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <section className="config-action">
      <div className="config-action-text">
        <h3>{title}</h3>
        <p>{description}</p>
        {meta ? <code className="config-path">{meta}</code> : null}
      </div>
      <button
        type="button"
        className={danger ? 'button-danger' : 'button-ghost'}
        onClick={onClick}
        disabled={disabled}
      >
        {actionLabel}
      </button>
    </section>
  )
}

export function ConfigImportDialog({
  preview,
  applying,
  error,
  onApply,
  onClose
}: {
  preview: ConfigImportPreviewResult
  applying: boolean
  error: string | null
  onApply: () => void
  onClose: () => void
}): React.JSX.Element | null {
  const summary = preview.summary
  if (!preview.ok || !summary) return null

  return (
    <Modal
      title="导入整份配置"
      subtitle={preview.fileName ?? 'JSON 配置'}
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button-ghost" onClick={onClose} disabled={applying}>
            取消
          </button>
          <button
            type="button"
            className="button-primary"
            onClick={onApply}
            disabled={applying}
          >
            {applying ? '导入中…' : '替换并导入'}
          </button>
        </>
      }
    >
      <p className="import-note">
        导入会整体替换当前配置，并在写入前自动备份现有配置。导入只读取 JSON，不会运行任何动作。
      </p>

      <div className="summary-grid">
        <SummaryStat value={summary.scenes} label="情景" />
        <SummaryStat value={summary.tasks} label="任务卡" />
        <SummaryStat value={summary.actions} label="动作" />
        <SummaryStat value={summary.paths.length} label="路径" />
      </div>

      <div className="preview-columns">
        <section className="preview-section">
          <h4>情景（{summary.scenes}）</h4>
          <ul className="preview-list">
            {summary.sceneNames.map((name, index) => (
              <li key={`${name}-${index}`}>{name}</li>
            ))}
          </ul>
        </section>
        <section className="preview-section">
          <h4>任务卡（{summary.tasks}）</h4>
          <ul className="preview-list">
            {summary.taskTitles.map((title, index) => (
              <li key={`${title}-${index}`}>{title}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="preview-section">
        <h4>
          全部路径（{summary.paths.length}
          {summary.choiceOptions > 0 ? `，另有 ${summary.choiceOptions} 个选择项` : ''}）
        </h4>
        {summary.paths.length > 0 ? (
          <ul className="preview-list preview-list--mono">
            {summary.paths.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        ) : (
          <p className="preview-empty">这份配置没有程序或文件夹路径。</p>
        )}
      </section>

      {preview.warnings.length > 0 ? (
        <section className="preview-warnings" role="status">
          <h4>{preview.warnings.length} 个路径当前不存在（只警告，不阻止导入）</h4>
          <ul>
            {preview.warnings.map((warning, index) => (
              <li key={`${warning.path}-${index}`}>
                <code>{warning.path}</code>
                <span>{warning.message}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {error ? (
        <div className="json-error" role="alert">
          <p>{error}</p>
        </div>
      ) : null}
    </Modal>
  )
}

function SummaryStat({ value, label }: { value: number; label: string }): React.JSX.Element {
  return (
    <div className="summary-stat">
      <span className="summary-value">{value}</span>
      <span className="summary-label">{label}</span>
    </div>
  )
}
