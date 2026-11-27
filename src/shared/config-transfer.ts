import { parseConfig } from './config-schema'
import type { ConfigIssue, ConfigSummary, LauncherConfig } from './types'

/**
 * Pure whole-config import helpers. `parseConfig` already migrates v1 → v2 and
 * enforces the full schema; this module only adds the preview summary.
 */

export type ConfigImportValidation = {
  ok: boolean
  config: LauncherConfig | null
  summary: ConfigSummary | null
  issues: ConfigIssue[]
}

export function validateConfigImport(raw: unknown): ConfigImportValidation {
  const result = parseConfig(raw)
  if (!result.ok) {
    return { ok: false, config: null, summary: null, issues: result.issues }
  }
  return {
    ok: true,
    config: result.config,
    summary: summarizeConfig(result.config),
    issues: []
  }
}

export function summarizeConfig(config: LauncherConfig): ConfigSummary {
  const paths = new Set<string>()
  let actions = 0
  let choiceOptions = 0

  for (const task of config.tasks) {
    actions += task.actions.length
    for (const action of task.actions) {
      if (action.type === 'program' || action.type === 'folder') {
        paths.add(action.path)
      } else if (action.type === 'claude') {
        paths.add(action.projectDir)
      } else if (action.type === 'choice') {
        choiceOptions += action.options.length
        for (const option of action.options) {
          if (option.type === 'program' || option.type === 'folder') {
            paths.add(option.path)
          } else if (option.type === 'claude') {
            paths.add(option.projectDir)
          }
        }
      }
    }
  }

  return {
    scenes: config.scenes.length,
    tasks: config.tasks.length,
    actions,
    choiceOptions,
    paths: [...paths],
    taskTitles: config.tasks.map((task) => task.title),
    sceneNames: config.scenes.map((scene) => scene.name)
  }
}
