import type { LauncherConfig } from './types'

/**
 * Generic first-run example. It must never contain personal paths or programs
 * that only exist on the author's machine: only Windows built-ins and
 * example.com.
 */
export const SEED_CONFIG: LauncherConfig = {
  version: 2,
  scenes: [
    { id: 'study', name: '学习', accent: '#5F7391' },
    { id: 'dev', name: '开发', accent: '#146B5A' },
    { id: 'entertainment', name: '娱乐', accent: '#A75D67' }
  ],
  tasks: [
    {
      id: 'example-course-site',
      title: '示例：打开课程网站',
      description: '在编辑器里换成你的课程或常用网站',
      sceneId: 'study',
      group: '示例',
      shortcut: '1',
      actions: [{ type: 'url', url: 'https://example.com/' }]
    },
    {
      id: 'example-project-folder',
      title: '示例：打开项目文件夹',
      description: '在编辑器里换成你的项目目录',
      sceneId: 'dev',
      group: '示例',
      shortcut: '2',
      actions: [{ type: 'folder', path: 'C:\\Users\\Public' }]
    },
    {
      id: 'example-notepad',
      title: '示例：打开记事本',
      description: '系统自带程序，演示 program 动作',
      sceneId: 'entertainment',
      group: '示例',
      shortcut: '3',
      actions: [{ type: 'program', path: 'C:\\Windows\\System32\\notepad.exe' }]
    }
  ]
}
