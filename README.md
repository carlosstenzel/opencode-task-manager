# @carlosstenzel/opencode-task-manager

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-task-manager)

A GUI plugin for **OpenCode Desktop** (the Rust desktop app) that shows the agent's **native `todowrite` todos** in a side panel, with checkboxes, progress, status filters and a "go to origin" action that scrolls the timeline to the originating `todowrite` call.

The GUI part targets the current desktop plugin API (`plugin.toml` + CommonJS `init.js`, contract `1.21`). It is not the old Electron/SolidJS `@opencode/plugin/gui` bundle.

## Features

- Compact side panel: title, `N/M` progress chip and refresh button, a progress bar and a filter row (**All / Pending / In progress / Completed / Cancelled**).
- Each row shows a checkbox, a status chip (click to cycle `pending → in_progress → completed → cancelled`), the task text and a **Go to origin** button.
- Todos are **not** plugin state. They are derived like the app does: the input of the latest **completed** `todowrite` tool call in the session's message list, stopping before a revert boundary. Statuses: `pending`, `in_progress`, `completed`, `cancelled`.
- Clicking a checkbox (or a status chip) does **not** mutate server state directly. It sends a short instruction to the agent through the server prompt endpoint, asking it to call `todowrite` with that exact task at the new status and leave the other tasks untouched. A toast confirms the instruction was sent.
- **Go to origin** uses `Timeline.ScrollToMessage(sessionId, messageID, { highlight: true })` to switch to the session, page older history if needed, scroll to the originating message and pulse-highlight it. If the timeline cannot reach it, the plugin falls back to focusing the session tab and drafting/copying the `todowrite` reference.
- Side-panel `+` menu entry, panel-strip button, a `Tasks: N/M` row in the session location menu and a composer pill with progress plus a row that focuses the current task in the panel.
- Palette commands: `Task Manager: Open tasks panel`, `Task Manager: Refresh tasks` and `Task Manager: Mark next task done`.
- Semantic theme tokens only (`bg-base`, `surface-hover`, `status-success`, etc.); light/dark and RTL are handled by the host.
- English and Brazilian Portuguese locales (`gui/locales/en.json`, `gui/locales/pt.json`).

## Preview

Illustrative image with fictional tasks, message ids and project names (no real data):

![Task Manager hero banner](docs/images/task-manager-hero.jpeg)

## Requirements

- OpenCode Desktop with GUI plugin API contract `1.21` (or a newer `1.x` host).
- Native todos enabled in your OpenCode config:

```json
{
  "experimental": {
    "todo": true
  }
}
```

Without `experimental.todo: true` the agent is not given the `todowrite` tool, so the panel will be empty until some session produces a completed `todowrite` call. The plugin does not change your global config.

The plugin requests the `server-write` capability because changing a task sends a prompt to the agent (`POST /api/session/{id}/prompt`). The desktop app asks for confirmation the first time it runs the plugin and lists the requested capability.

## Installation

Install the package:

```sh
opencode plugin add @carlosstenzel/opencode-task-manager
```

Or install directly from GitHub:

```sh
opencode plugin add github:carlosstenzel/opencode-task-manager
```

The package exposes its GUI plugin folder as `./gui-experimental` → `gui/plugin.toml`; the desktop app loads `gui/init.js`, `gui/todos.js`, `gui/locales/` and `gui/icons/` directly. There is nothing to compile or bundle.

For local development, launch the desktop app with the plugin folder:

```sh
opencode-desktop --plugin-dir ./gui
```

You can also copy the `gui/` folder to `<data>/plugins/task-manager/` (Linux follows XDG; `~/Library/Application Support/rune-opencode` on macOS; `%APPDATA%\rune-opencode` on Windows). On first run, accept the **Enable plugin "Task Manager"?** trust prompt. `opencode-desktop --plugin-index` lists loaded plugins and their contributions.

The server entry (`src/index.ts`) is intentionally minimal: the native `todowrite` tool needs no server-side counterpart. The GUI part reads the tool calls already present in each session's message list.

## How "go to origin" works

`Timeline.ScrollToMessage` (available since contract 1.15) switches to the session when known, pages older history, scrolls the timeline to the message and highlights it when `{ highlight: true }` is passed. If the timeline reports it cannot reach the message, the plugin falls back to opening the session tab and either inserting a reference draft in the composer or copying the `todowrite` reference to the clipboard. Nothing is sent automatically.

## Development

```sh
npm install
npm test
npm run typecheck
npm pack --dry-run
```

There is no GUI build step: the desktop app loads the CommonJS source in `gui/` directly. Use `opencode-desktop --plugin-dir ./gui` (or `--plugin-hot` in a development build) to try changes. The plugin source is type-checked with `tsc --noEmit -p gui/tsconfig.json` against the contract declarations from `@opencode/plugin`.

## Publishing

Releases are tag-driven; do not run `npm publish` manually.

1. Choose a stable version greater than the current npm `latest`.
2. In a PR, run `npm version X.Y.Z --no-git-tag-version`, which updates `package.json` and `package-lock.json`; keep `gui/plugin.toml`'s `version` in sync. Merge only after CI passes.
3. Create and push tag `vX.Y.Z` for the merged commit.
4. The release workflow validates the tag with `scripts/verify-release-tag.mjs`, repeats all checks, publishes through OIDC, and creates the GitHub Release.
5. Verify the npm version/provenance and release notes.

### One-time npm Trusted Publisher setup

Configure the package's Trusted Publisher with these exact fields:

- Owner: `carlosstenzel`
- Repository: `opencode-task-manager`
- Workflow: `release.yml`
- Environment: none (leave empty)
- Allowed action: direct `npm publish`

No long-lived npm token is used. npm versions are immutable: a failed version must not be reused with different source. Complete the first publish within 2 days of registering the trusted publisher — npm expires a configuration that has not completed one.

`prepack` runs `typecheck` and `test` before packaging.

## License

MIT — see `LICENSE`.
