import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { userInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  actionLabel,
  isAbsoluteWindowsPath,
  parseConfig,
  validateConfig
} from '../src/shared/config-schema'
import { SEED_CONFIG } from '../src/shared/seed'
import type { ConfigIssue } from '../src/shared/types'

type MutableConfig = {
  version: number
  scenes: Array<Record<string, unknown>>
  tasks: Array<
    Record<string, unknown> & {
      actions: Array<Record<string, unknown>>
    }
  >
}

function baseConfig(): MutableConfig {
  return JSON.parse(JSON.stringify(SEED_CONFIG)) as MutableConfig
}

function hasIssue(issues: ConfigIssue[], path: string): boolean {
  return issues.some((issue) => issue.path === path)
}

describe('seed config', () => {
  it('is valid v2', () => {
    const result = validateConfig(SEED_CONFIG)
    expect(result.ok).toBe(true)
    expect(result.config?.version).toBe(2)
  })

  it('contains no personal drive or user paths', () => {
    const text = JSON.stringify(SEED_CONFIG).toLowerCase()
    expect(text).not.toContain('d:\\\\')
    expect(text).not.toContain('scene_desk')
    expect(text).not.toContain(`users\\\\${userInfo().username.toLowerCase()}`)
  })
})

describe('version handling', () => {
  it('migrates version 1 to version 2', () => {
    const config = baseConfig()
    config.version = 1
    const result = parseConfig(config)
    expect(result.ok).toBe(true)
    expect(result.config?.version).toBe(2)
  })

  it('rejects unknown versions', () => {
    const config = baseConfig()
    config.version = 3
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'version')).toBe(true)
  })

  it('rejects a missing version marker', () => {
    const config = baseConfig()
    delete (config as { version?: number }).version
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'version')).toBe(true)
  })
})

describe('scenes', () => {
  it('rejects duplicate scene ids', () => {
    const config = baseConfig()
    config.scenes.push({ id: 'study', name: '重复' })
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'scenes[3].id')).toBe(true)
  })

  it('rejects ids with illegal characters', () => {
    const config = baseConfig()
    config.scenes[0].id = 'Study Room'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'scenes[0].id')).toBe(true)
  })

  it('accepts and normalizes optional accents', () => {
    const config = baseConfig()
    config.scenes[0].accent = '#aabbcc'
    const result = validateConfig(config)
    expect(result.ok).toBe(true)
    expect(result.config?.scenes[0].accent).toBe('#aabbcc')
  })

  it('rejects malformed accents', () => {
    const config = baseConfig()
    config.scenes[0].accent = 'red'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'scenes[0].accent')).toBe(true)
  })

  it('rejects an empty scene list', () => {
    const config = baseConfig()
    config.scenes = []
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'scenes')).toBe(true)
  })
})

describe('tasks', () => {
  it('rejects duplicate task ids', () => {
    const config = baseConfig()
    config.tasks.push({ ...config.tasks[0] })
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[3].id')).toBe(true)
  })

  it('rejects duplicate shortcuts', () => {
    const config = baseConfig()
    config.tasks[1].shortcut = config.tasks[0].shortcut
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[1].shortcut')).toBe(true)
  })

  it('rejects shortcuts outside 1-9', () => {
    const config = baseConfig()
    config.tasks[0].shortcut = '0'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].shortcut')).toBe(true)
  })

  it('rejects tasks that reference a missing scene', () => {
    const config = baseConfig()
    config.tasks[0].sceneId = 'missing'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].sceneId')).toBe(true)
  })

  it('rejects a task without actions', () => {
    const config = baseConfig()
    config.tasks[0].actions = []
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions')).toBe(true)
  })

  it('rejects more than one choice action in a task', () => {
    const config = baseConfig()
    const choice = {
      type: 'choice',
      prompt: '选择',
      options: [
        { id: 'a', label: 'A', type: 'skip' },
        { id: 'b', label: 'B', type: 'skip' }
      ]
    }
    config.tasks[0].actions = [choice, choice]
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions')).toBe(true)
  })
})

describe('actions', () => {
  it('rejects relative program paths', () => {
    const config = baseConfig()
    config.tasks[2].actions[0].path = 'notepad.exe'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[2].actions[0].path')).toBe(true)
  })

  it('rejects non-exe programs', () => {
    const config = baseConfig()
    config.tasks[2].actions[0].path = 'C:\\Windows\\System32\\notepad.com'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[2].actions[0].path')).toBe(true)
  })

  it('rejects non-http urls', () => {
    const config = baseConfig()
    config.tasks[0].actions[0].url = 'file:///C:/Windows/win.ini'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions[0].url')).toBe(true)
  })

  it('rejects urls with credentials', () => {
    const config = baseConfig()
    config.tasks[0].actions[0].url = 'https://user:pass@example.com/'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions[0].url')).toBe(true)
  })

  it('rejects relative folder paths', () => {
    const config = baseConfig()
    config.tasks[1].actions[0].path = 'Public'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[1].actions[0].path')).toBe(true)
  })

  it('accepts claude openFolder and validates its type', () => {
    const config = baseConfig()
    config.tasks.push({
      id: 'claude-task',
      title: 'Claude',
      sceneId: 'dev',
      actions: [{ type: 'claude', projectDir: 'C:\\Users\\Public', openFolder: true }]
    })
    const ok = validateConfig(config)
    expect(ok.ok).toBe(true)

    const bad = baseConfig()
    bad.tasks.push({
      id: 'claude-task',
      title: 'Claude',
      sceneId: 'dev',
      actions: [{ type: 'claude', projectDir: 'C:\\Users\\Public', openFolder: 'yes' }]
    })
    const failed = validateConfig(bad)
    expect(failed.ok).toBe(false)
    expect(hasIssue(failed.issues, 'tasks[3].actions[0].openFolder')).toBe(true)
  })
})

describe('choice actions', () => {
  it('requires 2-9 options', () => {
    const config = baseConfig()
    config.tasks[0].actions = [
      {
        type: 'choice',
        prompt: '选择',
        options: [{ id: 'only', label: '唯一', type: 'skip' }]
      }
    ]
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions[0].options')).toBe(true)
  })

  it('rejects duplicate option ids', () => {
    const config = baseConfig()
    config.tasks[0].actions = [
      {
        type: 'choice',
        prompt: '选择',
        options: [
          { id: 'same', label: 'A', type: 'skip' },
          { id: 'same', label: 'B', type: 'skip' }
        ]
      }
    ]
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(hasIssue(result.issues, 'tasks[0].actions[0].options[1].id')).toBe(true)
  })

  it('accepts all four option types', () => {
    const config = baseConfig()
    config.tasks[0].actions = [
      {
        type: 'choice',
        prompt: '选择',
        options: [
          { id: 'program', label: '程序', type: 'program', path: 'C:\\Windows\\notepad.exe' },
          { id: 'folder', label: '文件夹', type: 'folder', path: 'C:\\Users\\Public' },
          {
            id: 'claude',
            label: 'Claude',
            type: 'claude',
            projectDir: 'C:\\Users\\Public',
            openFolder: true
          },
          { id: 'skip', label: '跳过', type: 'skip' }
        ]
      }
    ]
    const result = validateConfig(config)
    expect(result.ok).toBe(true)
  })
})

describe('examples', () => {
  const dir = fileURLToPath(new URL('../examples/', import.meta.url))
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'))

  it('ships at least one example', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  for (const name of files) {
    it(`${name} is a valid config`, () => {
      const raw: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      const result = parseConfig(raw)
      const detail = result.ok ? '' : JSON.stringify(result.issues)
      expect(result.ok, detail).toBe(true)
    })
  }
})

describe('issue reporting', () => {
  it('collects multiple problems instead of stopping at the first', () => {
    const config = baseConfig()
    config.tasks[0].shortcut = '0'
    config.tasks[1].actions[0].path = 'relative'
    config.tasks[2].actions[0].path = 'C:\\Windows\\System32\\notepad.com'
    const result = validateConfig(config)
    expect(result.ok).toBe(false)
    expect(result.issues.length).toBeGreaterThanOrEqual(3)
    expect(hasIssue(result.issues, 'tasks[0].shortcut')).toBe(true)
    expect(hasIssue(result.issues, 'tasks[1].actions[0].path')).toBe(true)
    expect(hasIssue(result.issues, 'tasks[2].actions[0].path')).toBe(true)
  })
})

describe('helpers', () => {
  it('recognizes windows absolute paths', () => {
    expect(isAbsoluteWindowsPath('C:\\Windows')).toBe(true)
    expect(isAbsoluteWindowsPath('d:/notes')).toBe(true)
    expect(isAbsoluteWindowsPath('\\\\server\\share')).toBe(true)
    expect(isAbsoluteWindowsPath('//server/share')).toBe(true)
    expect(isAbsoluteWindowsPath('C:\\')).toBe(true)
    expect(isAbsoluteWindowsPath('relative\\path')).toBe(false)
    expect(isAbsoluteWindowsPath('\\rooted')).toBe(false)
    expect(isAbsoluteWindowsPath('')).toBe(false)
  })

  it('labels actions for the dashboard', () => {
    expect(actionLabel({ type: 'program', path: 'C:\\Apps\\Obsidian.exe' })).toBe('Obsidian')
    expect(actionLabel({ type: 'folder', path: 'D:\\notes' })).toBe('notes')
    expect(actionLabel({ type: 'claude', projectDir: 'D:\\notes' })).toBe('Claude Code')
    expect(actionLabel({ type: 'url', url: 'https://example.com/a' })).toBe('example.com')
  })
})
