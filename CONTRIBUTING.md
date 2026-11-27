# 参与 Scene Desk

Scene Desk 是一个 Windows 桌面启动器：把重复的多步准备动作保存成一张任务卡，点击一次按顺序执行。感谢你愿意参与。

## 先读边界

以下内容是项目定位，不是待办事项：

- 只支持 `program` / `url` / `folder` / `claude` / `choice` 五种动作；
- 不做脚本、Shell、插件、动作 SDK；
- 不做 macOS / Linux 支持；
- 不做云同步、账号、在线卡片市场；
- 不做遥测、埋点、远程配置；
- 不做搜索优先的启动器形态。

新增功能如果越过以上边界，维护者会关闭 PR；这是为了保持安全边界和可维护性。

## 开发环境

- Windows 10/11
- Node.js 22.12+（推荐 24）
- npm

```bash
npm install
npm run dev            # 开发窗口
npm run dev:isolated   # 使用 .test-data/userdata，不碰真实配置
npm test               # 单元测试
npm run test:e2e       # 构建后用 Playwright 跑 Electron E2E
npm run typecheck
npm run lint
npm run build
```

## 隔离测试

```bash
npm run dev:isolated                      # 开发模式，userData = .test-data/userdata
npm run build && npm run start:isolated   # 构建版
```

- 隔离目录 `.test-data/userdata` 已加入 `.gitignore`，删除即可重置；首次启动会写入通用种子配置。
- 主进程支持 `SCENE_DESK_USER_DATA=<绝对路径>` 覆盖 userData，覆盖发生在单实例锁之前，可并行运行多个隔离实例。
- 同一个 userData 同时只允许一个实例（单实例锁）。

手动验收导入 / 导出时：启动隔离实例，**配置… → 导出…** 首次会要求选择默认备份文件夹；用 `examples/study.json` 预览并导入时，应显示路径与缺失警告；导入后 `tasks.json` 整体替换且 `backups/` 新增备份；导入 v1 文件应写回 v2；非法文件显示错误且不写盘；**恢复…** 回到 3 张种子卡。整个导入过程不应执行任何动作。

## E2E

```bash
npm run test:e2e
```

先构建 `out/`，再由 Playwright 驱动构建版。每个测试在系统临时目录创建独立 userData，替换原生文件对话框并记录 `shell.openExternal` / `shell.openPath` 调用，不启动真实用户程序。测试文件在 `tests/e2e/*.e2e.mjs`，配置见 `playwright.config.ts`；CI 在 Windows runner 上运行同一套测试。

## 打包验收

```bash
npm run build:win
```

产物在 `dist/`：

```text
scene-desk-<version>-setup.exe     NSIS 安装包
scene-desk-<version>-portable.zip  便携 ZIP
win-unpacked\                      解包目录，用于快速冒烟
```

- 用 `SCENE_DESK_USER_DATA` 指向临时目录启动 `dist\win-unpacked\scene-desk.exe`，确认种子配置、配置菜单和退出正常；便携 ZIP 解压后同样检查。
- 安装 / 卸载建议在干净虚拟机或测试 Windows 用户中验证。若本机装有旧版（相同 appId），安装会覆盖旧版的注册信息与快捷方式，不要直接在含旧版的机器上做安装 / 卸载试验。
- 测试默认 userData 时可把 `APPDATA` 指向空目录，避免读写真实的 `%APPDATA%\Scene Desk`。

## 代码结构

```text
src/shared/          # 类型、纯校验、IPC 通道、种子配置（不依赖 Electron/Node）
src/main/            # 主进程：配置存储、动作执行、窗口与 IPC
src/preload/         # 受限的 window.launcher API
src/renderer/        # React 看板与编辑器
tests/               # 纯逻辑单元测试（Vitest）
tests/e2e/           # Playwright Electron 端到端测试
assets/screenshots/  # README 截图（由 npm run screenshots 生成）
examples/            # 通用示例配置
```

约定：

- 配置校验只能写在 `src/shared/config-schema.ts`，渲染进程和主进程共用同一套规则。
- 渲染进程不得接触文件系统、命令或任意路径执行；所有系统操作在主进程完成。
- 新增 IPC 必须校验发送方是主窗口，并在主进程重新校验参数。
- 配置写入必须经过 `src/main/config-store.ts` 的原子写入与备份逻辑。

## 提交

- 每个 PR 只做一件事，附上动机和验证方式。
- 新增或修改配置校验时，必须补 `tests/` 下的单元测试。
- 修改 UI 时保持现有视觉语言：明亮工作台、4px 圆角、左侧情景色条、等宽路径字体。
- 提交前本地跑通：`npm run typecheck && npm run lint && npm test && npm run test:e2e`。
- 修改导入 / 导出、编辑器或动作执行时，优先在 `tests/e2e/` 补一条覆盖真实用户路径的测试。

## 配置示例与迁移

应用内提供整份配置的导出与导入（导入前校验、预览、自动备份），以及恢复示例配置。单张卡片配方分享不在计划内。

提交配置示例时请：

- 删除个人用户名、盘符路径或替换为示例路径；
- 只使用五类动作；
- 说明适用场景和所需程序；
- 不附带程序文件、脚本或压缩包。

## 报告问题

使用 Issue 模板，附上：

- Windows 版本、Scene Desk 版本（安装包或开发构建）；
- 复现步骤与预期/实际结果；
- 删除了个人信息的 `tasks.json` 相关片段；
- 错误提示或截图。

## 安全

- 不要提交 `.env`、密钥、个人配置。
- 不要在配置里放来源不明的 exe 路径；导入他人配置前先审查预览中的全部路径。
