import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react'
import type { ConfigIssue } from '../../../shared/types'

export function Modal({
  title,
  subtitle,
  wide,
  onClose,
  headExtra,
  footer,
  children
}: {
  title: string
  subtitle?: string
  wide?: boolean
  onClose: () => void
  headExtra?: ReactNode
  footer?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab') return

    const focusables = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => element.offsetParent !== null)
    if (focusables.length === 0) return

    const currentIndex = focusables.indexOf(document.activeElement as HTMLElement)
    const direction = event.shiftKey ? -1 : 1
    const nextIndex =
      currentIndex < 0 ? 0 : (currentIndex + direction + focusables.length) % focusables.length
    focusables[nextIndex]?.focus()
    event.preventDefault()
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className={`modal${wide ? ' modal--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <header className="modal-head">
          <div className="modal-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p className="modal-subtitle">{subtitle}</p> : null}
          </div>
          {headExtra}
          <button
            type="button"
            className="icon-button modal-close"
            onClick={onClose}
            aria-label="关闭"
          >
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = '确定',
  cancelLabel = '取消',
  danger,
  onConfirm,
  onCancel
}: {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="button-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'button-danger' : 'button-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-text">{message}</p>
    </Modal>
  )
}

export function Field({
  label,
  error,
  hint,
  children
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className={`field${error ? ' field--invalid' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  )
}

export function PathField({
  label,
  value,
  onChange,
  kind,
  fieldPath,
  placeholder,
  error,
  hint
}: {
  label: string
  value: string
  onChange: (value: string) => void
  kind: 'exe' | 'folder'
  fieldPath: string
  placeholder: string
  error?: string
  hint?: string
}): React.JSX.Element {
  const [picking, setPicking] = useState(false)

  const pick = async (): Promise<void> => {
    const launcher = window.launcher
    if (!launcher || picking) return
    setPicking(true)
    try {
      const result =
        kind === 'exe'
          ? await launcher.pickExecutable(value)
          : await launcher.pickFolder(value)
      if (!result.canceled && result.path) onChange(result.path)
    } finally {
      setPicking(false)
    }
  }

  return (
    <Field label={label} error={error} hint={hint}>
      <div className="path-row">
        <input
          className="text-input text-input--mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
          spellCheck={false}
          data-field-path={fieldPath}
        />
        <button
          type="button"
          className="button-ghost"
          onClick={() => void pick()}
          disabled={picking}
        >
          {picking ? '选择中' : '浏览…'}
        </button>
      </div>
    </Field>
  )
}

export function IssueList({
  issues,
  onSelect,
  title,
  variant = 'error'
}: {
  issues: ConfigIssue[]
  onSelect: (issue: ConfigIssue) => void
  title?: string
  variant?: 'error' | 'warning'
}): React.JSX.Element | null {
  if (issues.length === 0) return null

  return (
    <div className={`issue-panel issue-panel--${variant}`} role="alert">
      <div className="issue-panel-head">{title ?? `需要修正 ${issues.length} 处`}</div>
      <ul className="issue-list">
        {issues.map((issue, index) => (
          <li key={`${issue.path}-${issue.message}-${index}`}>
            <button type="button" className="issue-item" onClick={() => onSelect(issue)}>
              {issue.path ? <span className="issue-path">{issue.path}</span> : null}
              <span className="issue-text">{issue.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
