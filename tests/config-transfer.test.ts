import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { summarizeConfig, validateConfigImport } from '../src/shared/config-transfer'
import { SEED_CONFIG } from '../src/shared/seed'
import type { LauncherConfig } from '../src/shared/types'

type MutableConfig = {
  version: number
  scenes: Array<Record<string, unknown>>
  tasks: Array<
    Record<string, unknown> & {
      actions: Array<Record<string, unknown>>
    }
  >
}

function cloneConfig(): MutableConfig {
  return JSON.parse(JSON.stringify(SEED_CONFIG)) as MutableConfig
}

describe('config summary', () => {
  it('counts scenes, tasks, actions and unique paths in the seed config', () => {
    const summary = summarizeConfig(SEED_CONFIG)
    expect(summary.scenes).toBe(3)
    expect(summary.tasks).toBe(3)
    expect(summary.actions).toBe(3)
    expect(summary.choiceOptions).toBe(0)
    expect(summary.paths).toEqual([
      'C:\\Users\\Public',
      'C:\\Windows\\System32\\notepad.exe'
    ])
    expect(summary.sceneNames).toEqual(['学习', '开发', '娱乐'])
    expect(summary.taskTitles).toHaveLength(3)
  })

  it('counts choice options and de-duplicates paths', () => {
    const text = readFileSync(
      fileURLToPath(new URL('../examples/study.json', import.meta.url)),
      'utf8'
    )
    const study = JSON.parse(text) as LauncherConfig
    const summary = summarizeConfig(study)

    expect(summary.tasks).toBe(2)
    expect(summary.actions).toBe(7)
    expect(summary.choiceOptions).toBe(4)
    expect(summary.paths).toHaveLength(5)
    expect(summary.paths).toContain('C:\\Example\\Materials')
    expect(summary.paths).toContain('C:\\Example\\Physics')
    expect(new Set(summary.paths).size).toBe(summary.paths.length)
  })

  it('does not double-count a path used twice', () => {
    const config = JSON.parse(JSON.stringify(SEED_CONFIG)) as LauncherConfig
    config.tasks[0].actions.push({ type: 'folder', path: 'C:\\Users\\Public' })
    const summary = summarizeConfig(config)
    expect(summary.actions).toBe(4)
    expect(summary.paths).toEqual([
      'C:\\Users\\Public',
      'C:\\Windows\\System32\\notepad.exe'
    ])
  })
})

describe('config import validation', () => {
  it('migrates a version 1 config on import', () => {
    const raw = cloneConfig()
    raw.version = 1
    const result = validateConfigImport(raw)

    expect(result.ok).toBe(true)
    expect(result.config?.version).toBe(2)
    expect(result.summary?.tasks).toBe(3)
  })

  it('rejects unknown versions with issues', () => {
    const raw = cloneConfig()
    raw.version = 3
    const result = validateConfigImport(raw)

    expect(result.ok).toBe(false)
    expect(result.config).toBeNull()
    expect(result.summary).toBeNull()
    expect(result.issues.some((issue) => issue.path === 'version')).toBe(true)
  })

  it('rejects a non-object document', () => {
    const result = validateConfigImport(null)
    expect(result.ok).toBe(false)
    expect(result.issues.length).toBeGreaterThan(0)
  })

  it('rejects malformed actions and reports their paths', () => {
    const raw = cloneConfig()
    raw.tasks[1].actions[0].path = 'relative'
    const result = validateConfigImport(raw)

    expect(result.ok).toBe(false)
    expect(
      result.issues.some((issue) => issue.path === 'tasks[1].actions[0].path')
    ).toBe(true)
  })

  it('does not mutate imported input', () => {
    const raw = cloneConfig()
    raw.version = 1
    const before = JSON.stringify(raw)
    validateConfigImport(raw)
    expect(JSON.stringify(raw)).toBe(before)
  })
})
