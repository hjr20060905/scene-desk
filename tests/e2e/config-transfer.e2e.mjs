import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  backupFiles,
  cleanupWorkspace,
  closeApp,
  createWorkspace,
  installShellSpies,
  launchApp,
  readConfigFile,
  readShellCalls,
  readUserConfig,
  stubFileDialogs
} from './helpers.mjs'

const importedConfig = {
  version: 2,
  scenes: [{ id: 'imported', name: '导入情景', accent: '#5F7391' }],
  tasks: [
    {
      id: 'imported-task',
      title: '导入的测试卡',
      description: '来自 E2E 测试',
      sceneId: 'imported',
      group: '测试',
      shortcut: '9',
      actions: [
        { type: 'folder', path: 'C:\\Example\\Missing' },
        { type: 'url', url: 'https://example.com/imported' }
      ]
    }
  ]
}

const v1Config = {
  version: 1,
  scenes: [{ id: 'legacy', name: '旧版' }],
  tasks: [
    {
      id: 'legacy-task',
      title: 'v1 迁移卡',
      sceneId: 'legacy',
      actions: [{ type: 'folder', path: 'C:\\Users\\Public' }]
    }
  ]
}

const invalidConfig = {
  version: 2,
  scenes: [{ id: 'bad', name: '坏配置' }],
  tasks: [{ id: 'bad-task', title: '', sceneId: 'bad', actions: [] }]
}

test('export, import preview/apply, restore, v1 migration and invalid files', async () => {
  const workspace = createWorkspace()
  const { app, page } = await launchApp(workspace.userData)

  try {
    const importPath = join(workspace.files, 'imported.json')
    const v1Path = join(workspace.files, 'v1.json')
    const invalidPath = join(workspace.files, 'invalid.json')
    const exportPath = join(workspace.backups, 'exported.json')
    const secondBackupDir = join(workspace.root, 'backups-2')
    mkdirSync(secondBackupDir, { recursive: true })
    writeFileSync(importPath, JSON.stringify(importedConfig, null, 2))
    writeFileSync(v1Path, JSON.stringify(v1Config, null, 2))
    writeFileSync(invalidPath, JSON.stringify(invalidConfig, null, 2))

    await expect(page.locator('.task-card')).toHaveCount(3)

    // --- export: first export asks for the default backup folder ------------
    await stubFileDialogs(app, { open: workspace.backups, save: exportPath })
    await page.getByRole('button', { name: '配置…' }).click()
    await expect(page.locator('.config-menu')).toBeVisible()
    await page.getByRole('button', { name: '导出…' }).click()
    await expect(page.locator('.toast--ok')).toContainText('已导出配置')
    expect(existsSync(exportPath)).toBe(true)

    const exported = readConfigFile(exportPath)
    expect(exported.version).toBe(2)
    expect(exported.tasks).toHaveLength(3)

    const preferencesPath = join(workspace.userData, 'preferences.json')
    const preferences = JSON.parse(readFileSync(preferencesPath, 'utf8'))
    expect(preferences.backupDir).toBe(workspace.backups)

    await page.getByRole('button', { name: '配置…' }).click()
    await expect(page.getByText(workspace.backups, { exact: true })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()

    // --- change the default folder from the menu ----------------------------
    await stubFileDialogs(app, { open: secondBackupDir })
    await page.getByRole('button', { name: '配置…' }).click()
    await page.getByRole('button', { name: '选择…' }).click()
    await expect(page.getByText(secondBackupDir, { exact: true })).toBeVisible()
    expect(JSON.parse(readFileSync(preferencesPath, 'utf8')).backupDir).toBe(secondBackupDir)
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()

    // --- import preview: file name, titles and full paths -------------------
    await stubFileDialogs(app, { open: importPath })
    await page.getByRole('button', { name: '配置…' }).click()
    await page.getByRole('button', { name: '选择文件…' }).click()
    await expect(page.locator('.summary-grid')).toBeVisible()
    await expect(page.getByText('导入的测试卡').first()).toBeVisible()
    await expect(page.getByText('C:\\Example\\Missing').first()).toBeVisible()
    await expect(page.locator('.preview-warnings')).toHaveCount(1)

    // Import only parses JSON: no shell launch may happen during preview or
    // apply. Folder/URL actions are the observable surface here.
    await installShellSpies(app)
    await page.getByRole('button', { name: '替换并导入' }).click()
    await expect(page.locator('.summary-grid')).toHaveCount(0)
    await expect(page.locator('.task-card')).toHaveCount(1)
    await expect(page.getByText('导入的测试卡').first()).toBeVisible()
    expect((await readShellCalls(app)).length).toBe(0)

    const configPath = join(workspace.userData, 'tasks.json')
    const onDisk = readUserConfig(workspace.userData)
    expect(onDisk.scenes[0].id).toBe('imported')
    expect(readConfigFile(configPath).version).toBe(2)
    expect(backupFiles(workspace.userData).length).toBeGreaterThanOrEqual(1)

    // --- restore seed -------------------------------------------------------
    const backupsBeforeRestore = backupFiles(workspace.userData).length
    await page.getByRole('button', { name: '配置…' }).click()
    await page.getByRole('button', { name: '恢复…' }).click()
    await page.getByRole('button', { name: '恢复示例' }).click()
    await expect(page.locator('.task-card')).toHaveCount(3)
    expect(backupFiles(workspace.userData).length).toBeGreaterThan(backupsBeforeRestore)
    expect((await readShellCalls(app)).length).toBe(0)

    // --- v1 import is migrated to v2 on disk --------------------------------
    await stubFileDialogs(app, { open: v1Path })
    await page.getByRole('button', { name: '配置…' }).click()
    await page.getByRole('button', { name: '选择文件…' }).click()
    await expect(page.getByText('v1 迁移卡').first()).toBeVisible()
    await page.getByRole('button', { name: '替换并导入' }).click()
    await expect(page.locator('.summary-grid')).toHaveCount(0)
    expect(readUserConfig(workspace.userData).version).toBe(2)
    expect(readUserConfig(workspace.userData).tasks[0].title).toBe('v1 迁移卡')

    // --- invalid import shows an error and never writes ---------------------
    const beforeInvalid = readFileSync(configPath, 'utf8')
    await stubFileDialogs(app, { open: invalidPath })
    await page.getByRole('button', { name: '配置…' }).click()
    await page.getByRole('button', { name: '选择文件…' }).click()
    await expect(page.locator('.toast--error')).toBeVisible()
    expect(readFileSync(configPath, 'utf8')).toBe(beforeInvalid)

    // --- editor still opens -------------------------------------------------
    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await expect(page.locator('.mode-badge')).toBeVisible()
  } finally {
    await closeApp(app)
    cleanupWorkspace(workspace.root)
  }
})
