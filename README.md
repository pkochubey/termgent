# Termgent

Termgent is a Windows terminal for working with coding agents and reviewing their changes. It runs Qwen Code, OpenAI Codex, Claude Code, GitHub Copilot CLI and Antigravity (`agy`) in terminal sessions. You can read a Git diff alongside an agent, comment on individual lines and send the whole review to the same chat.

![Termgent terminal with the Git review panel open](docs/screenshots/main-review.png)

## Review an agent’s changes

1. Open a terminal in your Git repository and start the agent. Select the pane containing its chat.
2. Click **Review** in the window header, press **Ctrl + Shift + R**, or run `tg review` from a shell. The panel shows staged, unstaged and untracked changes from the repository root, even when the pane is in a subdirectory.
3. Click the comment button beside an added, removed or context line. You can comment across files and close the panel while drafting. Termgent keeps drafts for each pane and working directory.
4. When the chat is ready for input, click **Request changes**. Termgent saves the current file state and sends the comments as one message with repository-relative paths, line numbers and code. If sending fails, the draft stays available.
5. After the agent replies, **Changes since review** shows the edits near each comment. Edits elsewhere appear below. The comparison uses the latest successfully sent review for that pane and folder. Taking the snapshot leaves your Git index and branch untouched.

Use **Working changes** to return to the full working diff. To remove the saved comparison for this pane and folder, open **Changes since review** and click **Clear comparison**. Your files, chat messages and unsent drafts are preserved.

## Workspaces and terminal sessions

Ctrl+click a source location such as `src/main/pty.ts:42` or `src/main/pty.ts:42:7` in terminal output to open a read-only preview. Termgent resolves relative paths from that pane’s current directory and highlights the referenced line and column. Absolute Windows paths work too. Quote paths containing spaces, for example `"src/my file.ts":42`. Press Esc to return to the terminal. The preview supports UTF-8 text files up to 2 MiB.

Workspaces group sessions in the sidebar. Each session can have two resizable terminal panes. In Windows Command Prompt, Termgent tracks the directory after `cd` separately for each pane. A new session in the active workspace inherits the focused pane’s directory unless you choose another folder. After an app restart, the shells reopen in their saved directories.

The sidebar shows one dot per session when a CLI reports activity through OSC 7501. Blue means the agent is working, yellow means it needs input or permission, and red means it reported an error. When both panes are idle or done, the dot disappears. A CLI that omits an event cannot display that state through this indicator. Older hooks can still call `tg status` or `tg session status` and receive `{}`.

The terminal uses xterm.js with WebGL rendering when available and node-pty with the bundled Windows ConPTY DLL. For Qwen Code, Termgent supplies a default of `ui.useTerminalBuffer: false` when no system defaults are configured.

## Run on Windows

Packaged downloads are on the project’s [GitHub Releases page](https://github.com/pkochubey/termgent/releases).

For a local build, use Windows, Git, and Node.js 22 with npm. Install the agent CLIs you want to run and make them available on `PATH`. From PowerShell:

```powershell
git clone https://github.com/pkochubey/termgent.git
cd termgent
npm.cmd ci
powershell -ExecutionPolicy Bypass -File .\build-release.ps1
```

Open **Termgent (Release)** on your desktop. The build script updates the same shortcut and the same executable, `release\win-unpacked\termgent.exe`, on each build. Close the running release before rebuilding, then use that shortcut for local checks.

## Companion CLI

Both `tg` and `termgent` are available inside Termgent sessions.

| Command | Action |
| --- | --- |
| `tg run qwen` | Start Qwen Code in the caller’s directory. Use `--cwd <dir>` to choose another folder. |
| `tg agents` | List agent launchers and local model availability. |
| `tg sessions` / `tg attach <id>` | List sessions or bring one to the front. |
| `tg session new` | Open a session in the caller’s directory. |
| `tg review [id]` | Toggle Review for the active or specified session. |
| `tg session split` | Toggle the split. Use `--ratio` to resize it or `--focus left` / `--focus right` to select a pane. |
| `tg session hud "Running tests"` | Display a message in the session. |
| `tg pick one two` | Show a picker and print the selected option. |
| `tg workspace list` / `tg workspace new <name>` | List or create workspaces. |
| `tg tree` | Print the workspace and session tree. |

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl + P | Open the command palette and session finder |
| Ctrl + D | Toggle split panes |
| Ctrl + Shift + R | Open or close Review |
| Ctrl + Tab | Switch between recently used sessions |
| Ctrl + Shift + T | Reopen the last closed session |
| Ctrl + Shift + I | Toggle developer tools |

## Project layout

| Location | Responsibility |
| --- | --- |
| `src/main/` | Electron lifecycle, ConPTY processes, activity events, workspace storage, Git diffs and review snapshots |
| `src/renderer/` | React interface, xterm.js terminals, line comments and review comparisons |
| `src/cli/` | Companion CLI and Windows launchers |
| `src/shared/` | Types and IPC channels used by the desktop app |
| `resources/qwen-defaults.json` | Qwen Code defaults shipped with the app |
| `tests/` | Regression tests for activity, directory reporting and review snapshots |

After building, run `node --test tests/*.test.cjs` to execute the tests against the compiled main-process code.

## Attribution and license

Termgent’s workspace and session management was inspired by [agterm](https://github.com/umputun/agterm) by umputun. Termgent is distributed under the [MIT License](LICENSE).
