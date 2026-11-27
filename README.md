# Scene Desk

[English](README.en.md)

**把重复的多步准备动作，保存成一张可复用的任务卡。**

Scene Desk 是一个 Windows 桌面启动器，核心是**动作链**：一张卡不是某个程序的快捷方式，而是一串按顺序执行的步骤——启动程序、打开文件夹、打开课程网站、在项目目录启动 Claude Code。点一次，整套准备动作依次完成；某一步失败不会中断后续步骤，最后给出逐项结果。

![Scene Desk 看板](assets/screenshots/dashboard.png)

## 下载

仅支持 Windows 10/11。从 [GitHub Releases](https://github.com/hjr20060905/scene-desk/releases) 下载最新版本：

- `scene-desk-0.2.0-setup.exe`：NSIS 安装包，按用户安装，带开始菜单 / 桌面快捷方式和卸载程序；
- `scene-desk-0.2.0-portable.zip`：便携版，解压到任意目录后运行 `scene-desk.exe`；
- `SHA256SUMS`：两个下载文件的 SHA-256 校验和。

当前构建未签名，首次运行可能触发 SmartScreen，见常见问题。

## 不是搜索启动器

Scene Desk 不对标 Raycast、Flow Launcher 或 ueli：没有搜索框，也没有插件生态。产品单元是可视化的**情景 → 任务卡 → 动作链**。如果你有固定的“模式切换”（学习、实验、开发、娱乐），卡片本身就是产品。

## 能做什么

- 左侧**情景**分类：学习、开发、娱乐，以及你自己添加的情景。
- **任务卡**按顺序执行一条动作链。
- 动作类型有意保持固定：
  - `program`：启动绝对路径的 `.exe`（高级字段：`args`、`cwd`）
  - `url`：打开 `http` / `https` 网址
  - `folder`：在资源管理器中打开绝对路径文件夹
  - `claude`：在项目目录启动 Claude Code，可选同时打开该文件夹
  - `choice`：在应用内弹出选择，再执行所选程序 / 文件夹 / Claude Code / 跳过
- **部分成功**：逐项汇总每个动作的结果，不在第一个失败处停下。
- **应用内编辑**：情景、任务卡、动作链、选择项、快捷键和颜色都能可视化编辑。
- **配置安全**：版本号与迁移、保存前校验、原子写入、自动备份上一版。
- **JSON 模式**：保留高级用户直接编辑整份配置的入口。

![任务编辑器](assets/screenshots/task-editor.png)

## 当前状态

**0.2.0 是首个公开版本**，基于可用的 0.1.4 个人版。应用内编辑器、整份配置导入 / 导出、安装包、便携 ZIP、E2E 测试和发布自动化均已完成。下一步是收集真实用户反馈。

仅支持 Windows 10/11。v1 不计划支持 macOS / Linux。

## 开发

要求：Windows 10/11、Node.js 22.12+（推荐 24）、npm。

```bash
npm install
npm run dev          # 开发窗口
npm test             # 配置校验与整份导入单元测试
npm run test:e2e     # 先构建，再用 Playwright 驱动 Electron 跑 E2E
npm run typecheck
npm run lint
npm run build
npm run screenshots  # 用构建版重新生成 README 截图
```

开发时想避开真实的 `%APPDATA%\Scene Desk` 配置：

```bash
npm run dev:isolated   # userData 改到 .test-data/userdata
```

隔离配置目录会自动创建且不提交，测试命令与打包验收见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

构建安装包：

```bash
npm run build:win
```

产物在 `dist/`：NSIS 安装包和便携 ZIP。

## 使用编辑器

![编辑器总览](assets/screenshots/editor.png)

1. 看板右上角点击 **编辑**。
2. **管理情景…**：新增、重命名、排序、改颜色、删除。仍有任务的情景不能删除。
3. 新增或编辑任务卡：标题、所属情景、分组、快捷键（`1`–`9`）、描述。
4. 编辑动作链：添加动作、上移 / 下移、复制、删除；每张卡最多一个 `choice` 动作。
5. **保存**（或 `Ctrl+S`）会校验整份配置、原子写入并备份上一版；非法草稿不会写盘。
6. 保存后，不存在的路径以警告列出，但不会阻止保存——移动硬盘、稍后创建的目录都可能是合法场景。

带着未保存修改离开编辑模式会先确认；编辑模式里有未保存修改时关闭窗口也会提示。

如果某个情景没有任务卡，或导入了一份空配置，看板会显示一个简短的引导面板，而不是空白页：

![空状态引导](assets/screenshots/empty-state.png)

## 导入与导出

看板右上角 **配置…** 提供整份配置的生命周期操作：

- **导出整份配置**：把磁盘上的 v2 配置保存为 JSON，可用于备份或迁移到另一台电脑；
- **导入整份配置**：先校验并预览（情景数、任务数、动作数、全部路径与缺失路径），确认后整体替换当前配置；写入前自动备份旧配置；
- **默认备份文件夹**：首次导出时提示选择一个本地文件夹，之后导出 / 导入默认打开它；可随时在“配置管理”里修改；
- **恢复示例配置**：用通用种子示例覆盖，操作前同样自动备份；
- **打开配置文件夹**：查看 `tasks.json` 与 `backups/`。

![配置管理](assets/screenshots/config-menu.png)

导入预览会显示情景 / 任务卡 / 动作数量、文件中的全部路径，以及当前不存在的路径。确认之前不会写入任何内容，写入前还会自动备份旧配置。

![导入预览](assets/screenshots/config-import.png)

导入只解析 JSON，不会执行任何动作。单张卡片分享不在计划内。

## 配置

配置文件位置：

```text
%APPDATA%\Scene Desk\tasks.json
```

旧的 `version: 1` 配置在读取时自动迁移到 `version: 2`，首次保存后写回 v2。每次保存前会把上一版复制到 `%APPDATA%\Scene Desk\backups\`，最多保留最近 5 份。

```json
{
  "version": 2,
  "scenes": [{ "id": "study", "name": "学习", "accent": "#5F7391" }],
  "tasks": [
    {
      "id": "homework",
      "title": "作业准备",
      "description": "笔记 + 资料 + Claude Code + 课程网站",
      "sceneId": "study",
      "group": "课程",
      "shortcut": "1",
      "actions": [
        { "type": "program", "path": "C:\\Program Files\\Obsidian\\Obsidian.exe" },
        { "type": "folder", "path": "C:\\Example\\Notes" },
        {
          "type": "choice",
          "prompt": "选择要打开的学习资料",
          "options": [
            {
              "id": "materials",
              "label": "学习资料",
              "type": "folder",
              "path": "C:\\Example\\Materials"
            },
            { "id": "skip", "label": "跳过", "type": "skip" }
          ]
        },
        { "type": "claude", "projectDir": "C:\\Example\\Notes", "openFolder": true },
        { "type": "url", "url": "https://example.com/course" }
      ]
    }
  ]
}
```

编辑器与主进程共同执行的规则：

- id 只使用小写字母、数字和连字符；id 与快捷键不能重复；
- 程序必须是绝对路径的 `.exe`；文件夹和项目目录必须是绝对路径；
- 网址只允许 `http` / `https`，不能带用户名或密码；
- `choice` 需要 2–9 个选项；每张卡最多一个；不支持嵌套；
- 每张卡至少一个动作；配置至少一个情景。

通用示例见 [`examples/`](examples/)。

## 安全边界

- 所有系统操作都在 Electron 主进程完成。
- 渲染进程固定为 `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`；禁止导航、新窗口、webview 和权限请求。
- preload 只暴露受限的 `window.launcher` 业务 API。
- 页面只提交结构化配置和任务 id；主进程每次运行前重新读取并校验配置。
- 程序使用参数数组和 `shell: false` 启动，从不拼接 shell 命令字符串。
- `choice` 只回传配置中声明的选项 id，由主进程解析。
- 不做脚本、Shell 命令、插件、远程动作、遥测或网络请求。

Scene Desk 只启动你配置的东西。配置文件可以在电脑之间复制；导入他人配置前，请在预览里审查全部程序与文件夹路径。导入只读取 JSON，不会自动运行任何动作。

## 常见问题

**SmartScreen / 杀毒软件提示。** 当前构建未签名，首次运行安装包或便携版可能触发 SmartScreen（选择“更多信息”→“仍要运行”）。部分杀毒软件会拦未签名的 NSIS 安装包，可以改用便携 ZIP。代码签名可能会在项目稳定后考虑。

**程序需要管理员权限。** 当 Windows 拒绝启动要求提升权限的 `.exe` 时，Scene Desk 会回退到系统 Shell 以触发 UAC；但只对没有 `args` / `cwd` 的动作生效，因为 Shell 回退无法传参。

**Claude Code 卡片。** 目标机器需要安装 Claude Code，并保证 `PATH` 中能找到 `claude.cmd` / `claude.exe`。Scene Desk 用固定的 `wt.exe` + `cmd.exe /k claude` 启动 Windows Terminal，Terminal 不可用时回退到普通命令提示符。

**Windows Terminal。** 只有 `claude` 动作会用到它；没有安装 Windows Terminal 时会自动回退到 `cmd.exe`，不需要额外配置。

**配置和备份在哪里？卸载会删除吗？** 配置在 `%APPDATA%\Scene Desk\tasks.json`，自动备份在 `%APPDATA%\Scene Desk\backups\`。卸载应用不会删除这个文件夹，之后重新安装仍可继续使用原有卡片。大改配置前可以先用 **配置… → 导出…** 另存一份。

**导入别人的配置安全吗？** 导入本身只解析 JSON，不会运行任何内容；预览会列出全部程序和文件夹路径，应用前请逐项检查。导入后点击卡片才会启动这些路径，因此请像对待任何可执行配置一样审查陌生来源。

**界面是中文。** v1 中文优先；英文界面后续再评估，英文入口见 [README.en.md](README.en.md)。

## 路线图

- **M2（已完成）**：整份配置导入 / 导出（校验、预览、导入前自动备份）、恢复示例配置。
- **M3（已完成）**：安装包与便携 ZIP、README 截图与空状态引导、Playwright E2E、CI 与 tag 触发的发布 workflow、公开 0.2.0 版本。
- **下一步**：找 5–10 个 Windows 用户试用（首次使用、长动作链、备份 / 恢复、SmartScreen / 杀毒提示），再决定 0.3.0 范围。

明确不做：脚本 / Shell 动作、插件或动作 SDK、单张卡片配方分享、macOS / Linux、云同步 / 账号、在线卡片市场、遥测、搜索优先的启动器形态。

## 参与

见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。欢迎提交配置示例、改进建议与问题报告；请勿附带 exe 或脚本。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
