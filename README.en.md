# Scene Desk

[中文](README.md)

**Turn repeated multi-step setup into a single reusable task card.**

Scene Desk is a Windows-only desktop launcher built around **action chains**. A card is not a shortcut to one program — it is an ordered sequence: open a program, open a folder, open a course website, start Claude Code in a project. Click once, and the whole setup runs. When part of the chain fails, the rest still runs and you get a per-step summary.

![Scene Desk dashboard](assets/screenshots/dashboard.png)

## Download

Windows 10/11 only. Get the latest build from [GitHub Releases](https://github.com/hjr20060905/scene-desk/releases):

- `scene-desk-0.2.0-setup.exe` — NSIS installer, per-user install with Start Menu / desktop shortcuts and an uninstaller;
- `scene-desk-0.2.0-portable.zip` — portable build; extract it anywhere and run `scene-desk.exe`;
- `SHA256SUMS` — SHA-256 checksums for both downloads.

Builds are not code-signed yet, so SmartScreen may warn on first launch. See the FAQ.

## Not another search launcher

Scene Desk is deliberately not Raycast, Flow Launcher or ueli. There is no search box and no plugin ecosystem. The product unit is a visual **scene → task card → action chain** structure. If you have fixed "modes" of work — study, lab, development, gaming — the cards are the point.

## What it does

- **Scenes** in the left rail group cards: study, development, entertainment, and anything you add.
- **Task cards** run a chain of actions in order.
- **Actions** are intentionally limited to five types:
  - `program` — launch an absolute `.exe` path (advanced: `args`, `cwd`)
  - `url` — open an `http` / `https` URL
  - `folder` — open an absolute folder in Explorer
  - `claude` — start Claude Code in a project directory, optionally open the folder
  - `choice` — ask inside the app, then run the chosen program / folder / Claude Code / skip
- **Partial success** is reported per step instead of stopping at the first failure.
- **Everything is editable in the app**: scenes, cards, action chains, choices, shortcuts and colors.
- **Config safety**: schema versioning, validation before save, atomic writes, and automatic backups of the previous version.
- **JSON mode** remains available for advanced editing.

![Task editor](assets/screenshots/task-editor.png)

## Status

**0.2.0 is the first public release**, built on the working 0.1.4 personal build. The in-app editor, whole-config import/export, installer, portable ZIP, E2E tests and release automation are all in place. The next step is collecting feedback from real users.

Windows 10/11 only. There is no macOS or Linux support and none is planned for v1.

## Development

Requirements: Windows 10/11, Node.js 22.12+ (24 recommended), npm.

```bash
npm install
npm run dev        # development window
npm test           # schema and config-transfer unit tests
npm run test:e2e   # builds the app, then runs Playwright Electron E2E tests
npm run typecheck
npm run lint
npm run build
npm run screenshots  # rebuild README images from the built app
```

To develop without touching your real `%APPDATA%\Scene Desk` config:

```bash
npm run dev:isolated   # uses .test-data/userdata instead
```

The isolated profile is created automatically and is gitignored. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the isolated profile and test commands.

Build installers with:

```bash
npm run build:win
```

Artifacts in `dist/`: an NSIS installer and a portable ZIP.

## Using the editor

![Editor overview](assets/screenshots/editor.png)

1. Click **编辑** in the top-right corner of the dashboard.
2. Manage scenes with **管理情景…** — add, rename, reorder, recolor, delete. A scene that still has cards cannot be deleted.
3. Add or edit cards. Each card has a title, scene, optional group, shortcut (`1`–`9`) and description.
4. Build the action chain: add actions, reorder them, duplicate them, edit each type's form. Each card can contain at most one `choice` action.
5. **保存** (or `Ctrl+S`) validates the whole config, writes it atomically and backs up the previous file. Invalid drafts never reach disk.
6. Paths that do not exist are shown as warnings after saving; they are allowed so removable drives and folders created later still work.

Leaving the editor with unsaved changes asks first. Closing the window while the editor is dirty also warns before discarding.

If a scene has no cards, or you import an empty config, the dashboard shows a short onboarding panel instead of a blank page:

![Empty state](assets/screenshots/empty-state.png)

## Import and export

**配置…** in the top-right corner of the dashboard handles the whole config:

- **导出整份配置** — save the v2 config on disk as JSON for backup or moving to another machine;
- **导入整份配置** — validate and preview first (scenes, cards, actions, every path, missing-path warnings), then replace the whole config; the previous file is backed up automatically;
- **默认备份文件夹** — the first export asks for a local folder; later import/export dialogs open there. Change it any time in the config menu;
- **恢复示例配置** — replace the config with the generic seed example, also after an automatic backup;
- **打开配置文件夹** — open `tasks.json` and the `backups/` folder.

![Config management](assets/screenshots/config-menu.png)

The import preview shows scene/card/action counts, every path in the file and any paths that do not exist right now. Nothing is written until you confirm, and the previous config is backed up first.

![Import preview](assets/screenshots/config-import.png)

Import only parses JSON and never runs an action. Single-card recipe sharing is not planned.

## Configuration

The config lives at:

```text
%APPDATA%\Scene Desk\tasks.json
```

Old `version: 1` files are migrated to `version: 2` in memory on read; the first save writes v2. Previous versions are copied to `%APPDATA%\Scene Desk\backups\` before each save, and the newest five are kept.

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

Rules enforced by both the editor and the main process:

- ids use lowercase letters, digits and hyphens; ids and shortcuts are unique;
- program paths must be absolute `.exe` paths; folder and project paths must be absolute;
- URLs must be `http` / `https` with no embedded username or password;
- a choice has 2–9 options; each card has at most one choice; choices cannot nest;
- each card has at least one action; a config has at least one scene.

Example configs live in [`examples/`](examples/).

## Security model

- All system operations happen in the Electron main process.
- The renderer runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; navigation, new windows, webviews and permission requests are blocked.
- The preload exposes only a small `window.launcher` business API.
- The renderer submits structured config and task ids only. The main process re-reads and re-validates the config before every run.
- Programs are spawned with an argument array and `shell: false` — never through a shell command string.
- `choice` returns only a declared option id; the main process resolves it against the validated config.
- No scripts, shell commands, plugins, remote actions, telemetry or network calls.

Scene Desk only launches what you configure. Config files can be copied between machines; always review every program and folder path in the import preview before applying someone else's config. Import only parses JSON and never runs an action.

## FAQ

**Windows SmartScreen / antivirus warnings.** Builds are not code-signed yet. SmartScreen may warn the first time you run the installer or the portable exe ("More info" → "Run anyway"). Antivirus products sometimes flag unsigned NSIS installers; the portable ZIP is a fallback. Code signing may come later.

**A program needs administrator rights.** When Windows refuses to launch an `.exe` that requires elevation, Scene Desk falls back to the Windows shell so the UAC prompt appears — but only for actions without `args` / `cwd`, because the shell fallback cannot pass them.

**Claude Code cards.** The target machine needs Claude Code installed and `claude.cmd` / `claude.exe` on `PATH`. Scene Desk opens Windows Terminal (`wt.exe`) with a fixed `cmd.exe /k claude` command and falls back to a plain command prompt if Windows Terminal is unavailable.

**Windows Terminal.** Only `claude` actions use it. If Windows Terminal is missing, Scene Desk falls back to `cmd.exe`; no extra configuration is needed.

**Where is my config, and what does uninstalling remove?** The config is `%APPDATA%\Scene Desk\tasks.json`; automatic backups are in `%APPDATA%\Scene Desk\backups\`. Uninstalling the app does not delete this folder, so a later reinstall keeps your cards. Use **配置… → 导出…** for an extra copy before big changes.

**Is someone else's config safe to import?** Import itself only parses JSON and runs nothing. The preview lists every program and folder path, so review it before applying. Running a card afterwards will launch exactly those paths — treat configs from strangers like any other executable configuration.

**The UI is Chinese.** The interface is Chinese-first for v1. An English UI is a possible follow-up; the primary README is the Chinese [`README.md`](README.md), and this file is its English translation.

## Roadmap

- **M2 (done)** — whole-config import/export with validation, preview and automatic pre-import backup; restore example config.
- **M3 (done)** — installer and portable ZIP, README screenshots and empty-state onboarding, Playwright E2E, CI and tag-driven release workflow, public 0.2.0 release.
- **Next** — collect feedback from 5–10 Windows users (first run, long action chains, backup/restore, SmartScreen/antivirus) and decide the 0.3.0 scope.

Explicit non-goals: script/shell actions, plugins or an action SDK, single-card recipe sharing, macOS/Linux, cloud sync/accounts, an online card marketplace, telemetry, and a search-first launcher UI.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Config examples, improvement ideas and bug reports are welcome. Please do not attach executables or scripts.

## License

MIT — see [`LICENSE`](LICENSE).
