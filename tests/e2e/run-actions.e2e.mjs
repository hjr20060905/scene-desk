import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupWorkspace,
  closeApp,
  createWorkspace,
  installShellSpies,
  launchApp,
  readShellCalls,
  writeConfigFile
} from './helpers.mjs'

test('clicking a card runs the configured folder and URL actions', async () => {
  const workspace = createWorkspace()
  const folder = join(workspace.root, 'target-folder')
  mkdirSync(folder, { recursive: true })

  writeConfigFile(workspace.userData, {
    version: 2,
    scenes: [{ id: 'test', name: '测试' }],
    tasks: [
      {
        id: 'run-me',
        title: '运行测试卡',
        description: '文件夹 + 网址，不启动真实程序',
        sceneId: 'test',
        shortcut: '1',
        actions: [
          { type: 'folder', path: folder },
          { type: 'url', url: 'https://example.com/e2e' }
        ]
      }
    ]
  })

  const { app, page } = await launchApp(workspace.userData)
  try {
    await expect(page.locator('.task-card')).toHaveCount(1)
    await installShellSpies(app)

    await page.locator('.task-card').click()
    await expect(page.locator('.card-feedback')).toContainText('已完成 2 个动作')

    const calls = await readShellCalls(app)
    expect(calls).toEqual([
      { type: 'path', value: folder },
      { type: 'url', value: 'https://example.com/e2e' }
    ])
  } finally {
    await closeApp(app)
    cleanupWorkspace(workspace.root)
  }
})

test('choice task waits for a selection and skip continues the chain', async () => {
  const workspace = createWorkspace()
  const folder = join(workspace.root, 'after-choice')
  mkdirSync(folder, { recursive: true })

  writeConfigFile(workspace.userData, {
    version: 2,
    scenes: [{ id: 'test', name: '测试' }],
    tasks: [
      {
        id: 'choice-task',
        title: '选择测试卡',
        description: '跳过选择后继续执行文件夹动作',
        sceneId: 'test',
        actions: [
          {
            type: 'choice',
            prompt: '选择要打开的内容',
            options: [
              { id: 'skip', label: '跳过', type: 'skip' },
              { id: 'open-folder', label: '打开文件夹', type: 'folder', path: folder }
            ]
          },
          { type: 'folder', path: folder }
        ]
      }
    ]
  })

  const { app, page } = await launchApp(workspace.userData)
  try {
    await installShellSpies(app)
    await page.locator('.task-card').click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    expect((await readShellCalls(app)).length).toBe(0)

    await dialog.getByRole('button', { name: '跳过' }).click()
    await expect(page.locator('.card-feedback')).toContainText('已完成 2 个动作')

    const calls = await readShellCalls(app)
    expect(calls).toEqual([{ type: 'path', value: folder }])
  } finally {
    await closeApp(app)
    cleanupWorkspace(workspace.root)
  }
})
