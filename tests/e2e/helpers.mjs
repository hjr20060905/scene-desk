import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from '@playwright/test'
import electronPath from 'electron'

export const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const mainPath = join(repoRoot, 'out', 'main', 'index.js')

/**
 * Creates an isolated workspace under the OS temp directory:
 *   <root>/userdata   SCENE_DESK_USER_DATA for the app
 *   <root>/files      import fixtures
 *   <root>/backups    export destination / default backup folder
 */
export function createWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'scene-desk-e2e-'))
  const workspace = {
    root,
    userData: join(root, 'userdata'),
    files: join(root, 'files'),
    backups: join(root, 'backups')
  }
  for (const dir of [workspace.userData, workspace.files, workspace.backups]) {
    mkdirSync(dir, { recursive: true })
  }
  return workspace
}

export function cleanupWorkspace(root) {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  } catch (error) {
    console.warn(`[e2e] could not remove ${root}:`, error)
  }
}

export async function launchApp(userData) {
  const app = await electron.launch({
    executablePath: electronPath,
    cwd: repoRoot,
    args: [mainPath],
    env: { ...process.env, SCENE_DESK_USER_DATA: userData },
    timeout: 60_000
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.app-header', { timeout: 30_000 })
  return { app, page }
}

export async function closeApp(app) {
  if (!app) return
  try {
    await app.close()
  } catch (error) {
    console.warn('[e2e] app close failed:', error)
  }
}

/** Replaces the native file dialogs used by import/export. */
export async function stubFileDialogs(app, { open, save } = {}) {
  await app.evaluate(
    ({ dialog }, stubs) => {
      if (stubs.open) {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [stubs.open] })
      }
      if (stubs.save) {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: stubs.save })
      }
    },
    { open, save }
  )
}

/**
 * Records shell launches instead of opening URLs/folders. Program actions use
 * child_process and are not exercised by the E2E suite.
 */
export async function installShellSpies(app) {
  await app.evaluate(({ shell }) => {
    globalThis.__sceneDeskShellCalls = []
    shell.openExternal = async (url) => {
      globalThis.__sceneDeskShellCalls.push({ type: 'url', value: String(url) })
    }
    shell.openPath = async (target) => {
      globalThis.__sceneDeskShellCalls.push({ type: 'path', value: String(target) })
      return ''
    }
  })
}

export async function readShellCalls(app) {
  return app.evaluate(() => globalThis.__sceneDeskShellCalls ?? [])
}

export function writeConfigFile(userData, config) {
  writeFileSync(join(userData, 'tasks.json'), `${JSON.stringify(config, null, 2)}\n`, 'utf8')
}

export function readConfigFile(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function readUserConfig(userData) {
  return readConfigFile(join(userData, 'tasks.json'))
}

export function backupFiles(userData) {
  try {
    return readdirSync(join(userData, 'backups')).filter((name) => name.endsWith('.json'))
  } catch {
    return []
  }
}
