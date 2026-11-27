import { _electron as electron } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Regenerates the screenshots used by README.md / README.en.md.
 *
 * Uses a fixed, neutral demo userData under C:\Users\Public so no personal
 * path appears in the shots. Run `npm run build` first.
 */

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const imagesDir = join(repoRoot, 'assets', 'screenshots')
const demoRoot = 'C:\\Users\\Public\\SceneDeskDemo'
const marker = join(demoRoot, '.scene-desk-screenshots-demo')
const userData = join(demoRoot, 'userdata')
const backups = join(demoRoot, 'backups')

if (existsSync(demoRoot)) {
  if (readFileSafe(marker) !== 'scene-desk-screenshots') {
    throw new Error(
      `${demoRoot} already exists and was not created by this script. Move it away before regenerating screenshots.`
    )
  }
  rmSync(demoRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
mkdirSync(userData, { recursive: true })
mkdirSync(backups, { recursive: true })
writeFileSync(marker, 'scene-desk-screenshots', 'utf8')
writeFileSync(
  join(userData, 'preferences.json'),
  `${JSON.stringify({ backupDir: backups }, null, 2)}\n`,
  'utf8'
)
mkdirSync(imagesDir, { recursive: true })

const app = await electron.launch({
  executablePath: join(repoRoot, 'node_modules', 'electron', 'dist', 'electron.exe'),
  cwd: repoRoot,
  args: [join(repoRoot, 'out', 'main', 'index.js')],
  env: { ...process.env, SCENE_DESK_USER_DATA: userData }
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('.app-header')
  await page.waitForSelector('.task-card')

  await page.screenshot({ path: join(imagesDir, 'dashboard.png') })

  await page.getByRole('button', { name: '配置…' }).click()
  await page.locator('.config-menu').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(imagesDir, 'config-menu.png') })

  const studyConfig = join(repoRoot, 'examples', 'study.json')
  await app.evaluate(
    ({ dialog }, target) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] })
    },
    studyConfig
  )
  await page.getByRole('button', { name: '选择文件…' }).click()
  await page.locator('.summary-grid').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(imagesDir, 'config-import.png') })
  await page.getByRole('button', { name: '取消', exact: true }).click()

  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await page.locator('.mode-badge').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(imagesDir, 'editor.png') })

  await page
    .locator('.edit-card')
    .filter({ hasText: '打开记事本' })
    .locator('.edit-card-body')
    .click()
  await page.getByRole('dialog').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(imagesDir, 'task-editor.png') })
  await page.getByRole('button', { name: '完成', exact: true }).click()

  await page.getByRole('button', { name: '返回看板', exact: true }).click()
  await page.locator('.task-card').first().waitFor()

  writeFileSync(
    join(userData, 'tasks.json'),
    `${JSON.stringify(
      {
        version: 2,
        scenes: [{ id: 'study', name: '学习', accent: '#5F7391' }],
        tasks: []
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.locator('.empty-state').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(imagesDir, 'empty-state.png') })

  console.log('Screenshots written to assets/screenshots/')
} finally {
  await app.close()
  rmSync(demoRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

function readFileSafe(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}
