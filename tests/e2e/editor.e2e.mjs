import { expect, test } from '@playwright/test'
import {
  cleanupWorkspace,
  closeApp,
  createWorkspace,
  launchApp,
  writeConfigFile
} from './helpers.mjs'

test('editor saves a card change and it survives a restart', async () => {
  const workspace = createWorkspace()
  const first = await launchApp(workspace.userData)
  let app = first.app
  let page = first.page

  try {
    await expect(page.locator('.task-card')).toHaveCount(3)

    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await expect(page.locator('.mode-badge')).toBeVisible()

    await page.locator('.edit-card-body').first().click()
    const dialog = page.getByRole('dialog')
    const titleInput = dialog.getByLabel('任务标题')
    await expect(titleInput).toBeVisible()
    await titleInput.fill('E2E 修改的标题')
    await dialog.getByRole('button', { name: '完成' }).click()

    await page.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('.editor-notice')).toContainText('已保存')

    await closeApp(app)
    const second = await launchApp(workspace.userData)
    app = second.app
    page = second.page

    await expect(page.getByText('E2E 修改的标题').first()).toBeVisible()
    await expect(page.locator('.task-card')).toHaveCount(3)
  } finally {
    await closeApp(app)
    cleanupWorkspace(workspace.root)
  }
})

test('an empty config shows the onboarding panel and opens the editor', async () => {
  const workspace = createWorkspace()
  writeConfigFile(workspace.userData, {
    version: 2,
    scenes: [{ id: 'study', name: '学习', accent: '#5F7391' }],
    tasks: []
  })

  const { app, page } = await launchApp(workspace.userData)
  try {
    const empty = page.locator('.empty-state')
    await expect(empty).toBeVisible()
    await expect(empty).toContainText('打开编辑器')
    await expect(empty).toContainText('配置管理')

    await empty.getByRole('button', { name: '打开编辑器' }).click()
    await expect(page.locator('.mode-badge')).toBeVisible()
  } finally {
    await closeApp(app)
    cleanupWorkspace(workspace.root)
  }
})
