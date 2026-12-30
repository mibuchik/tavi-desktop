<p align="center">
  <img src="public/tavi.svg" alt="Tavi" width="106">
</p>

# Tavi Desktop

[Aperfold](https://aperfold.vercel.app) builds Tavi Desktop for Linux and Windows. Chat with local or remote models, preview artifacts, and use [Tavi Code](https://github.com/mibuchik/tavi-code) to work on a project from the same window.

## Installation

[Download a release](https://github.com/mibuchik/tavi-desktop/releases/latest) or [build the current source](#setup-and-build). Releases through v0.4.1 predate the redesign and retain their original names and branding. The installers below select the latest published release. They verify the downloaded binary against that release’s `SHA256SUMS.txt`.

| Platform | Available downloads |
| --- | --- |
| Linux x86_64, Wayland or X11 | AppImage or Debian package |
| Windows x64 | NSIS installer or portable ZIP |

### Linux

From a checkout of this repository, run the AppImage installer. You can pass a release tag as its first argument.

```bash
bash scripts/install-linux.sh
tavi-desktop
```

### Windows

From a checkout of this repository, run the installer in PowerShell.

```powershell
.\scripts\install-windows.ps1
```

To install manually, compare the file’s SHA-256 hash with `SHA256SUMS.txt` on the same release page. Use `sha256sum` on Linux or `Get-FileHash -Algorithm SHA256` in PowerShell. Windows builds are unsigned.

## Models and providers

Start [Tavi API](https://github.com/mibuchik/tavi-api) to use local models. The default address is `http://127.0.0.1:8787`. New installations look for the gateway key in `~/.config/tavi-api/personal.key`. You can change both under **Settings → API**.

| Model card and weights | Chat or Code command |
| --- | --- |
| [Thread 1](https://huggingface.co/Aperfold/Thread-1-73B-GGUF) | `/model thread` |
| [Dabl 1](https://huggingface.co/Aperfold/Dabl-1-GGUF) | `/model dabl` |
| [Fimno 1](https://huggingface.co/Aperfold/Fimno-1-9B-GGUF) | `/model fimno` |

Desktop reuses existing profiles, CLI sessions and model files in place. If a saved built-in model has been retired, Desktop selects Fimno 1 while keeping your message text, run history and third-party model choices.

For remote models, configure OpenAI, Anthropic, Gemini or a custom OpenAI-compatible endpoint in **Settings → API**. Code requires the `tavi` CLI. Set `TAVI_BIN` to its absolute path if it is installed outside `~/.local/bin`.

## Workspace controls

- **Ctrl+K** searches chats, code sessions, folders and actions. **Ctrl+B** toggles the sidebar. **Ctrl+N** starts a new conversation in the current chat or code workspace. On macOS, use Command instead of Ctrl.
- **Chat map** follows the selected conversation and its branches. Drag to pan, use the zoom controls or Ctrl+wheel, and move with the arrow keys. Home and End select the first and last stops on a branch. Enter opens the message. Escape returns to the current reading position.
- **Code** shows project files in a fan. Hover or focus a file for details, then click or press Enter to attach it. The timeline above the composer opens individual prompts, checkpoints, tool calls and results. Browsing history leaves the files alone. Use the explicit rollback action to restore a checkpoint.
- **Arena** can hide model names until you choose an answer. Continue the conversation with the selected response after the reveal.
- **Appearance** includes dark, light, graphite and system themes. Reduced motion follows the system preference and can also be enabled within the app. Drafts and attachments are kept in memory as you switch views.
- **Plugins** are under Store. Use `/plugins` to open the plugin catalog from Chat or Code. Use `/store` for individual skills.

Run `bun run test:workspace` on Linux to check keyboard controls, themes, reading position, file attachments, plugin previews and draft retention in an isolated Electron renderer. The test uses demo data and blocks remote requests.

## Features

- **Chat, Real `/compact` & Live Context Meter:** Streams reasoning and Markdown responses with per-message telemetry (`tok/s`, `TTFT`, token count, `Local/Cloud` indicator), **Fork from here** conversation branching, live context-window usage meter (`/status`), and real history compaction (`/compact`) that summarizes older turns to reclaim context tokens.
- **Local Arena (Compare 2 Models):** Send one prompt across two models side-by-side (auto-sequential on single GPU, parallel with cloud providers), inspect live `tok/s` & `TTFT`, and promote the winner into a full chat thread.
- **Models & Hardware Telemetry:** Live cross-platform GPU/VRAM & RAM monitor (`nvidia-smi` + Linux AMD sysfs), automatic hardware fit recommendations, zero-telemetry **Privacy Network Audit** log, and one-click GGUF downloads from Aperfold on Hugging Face with resume and SHA-256 verification. Thread 1 is based on the Qwen4-35B-A3B architecture and weights. Context limits describe configuration capacity. Retrieval quality and throughput depend on the actual input and runtime. Opening Models checks the full SHA-256 for current and previous releases. This can take time on first use. Existing installations keep working under their original filenames. Updates are saved alongside earlier releases. Only partial downloads tagged with the current SHA-256 can resume. Older untagged partials are left untouched.
- **Projects & Local RAG (BM25 + PDF):** Attach individual files or index entire local folders (`.md`, `.txt`, code, `.pdf` via pure-JS `unpdf` — zero Docker, zero native addons) with clickable `[file:Lstart-Lend]` / `[file · p.N]` citations.
- **Store** includes [Tavi Skills](https://github.com/mibuchik/tavi-skills) and plugin packages from the public OpenAI and Claude catalogs or a local folder. Review commands, agent prompts, skills, and MCP servers before enabling them. See the [plugin guide](docs/plugins.md) or [руководство на русском](docs/plugins.ru.md).
- **Artifacts:** Captures HTML, SVG, Mermaid, Markdown, and code. You can switch versions, view the source, copy it, or save it to a file. Mermaid previews render offline.
- **Code Workspace (AGENTS.md, Permissions, Checkpoints, Diff Review & Automations):**
  - **Project Memory (`AGENTS.md` + `/init`):** Auto-discovers repo `AGENTS.md` and global `~/.config/tavi/AGENTS.md`, provides a built-in editor modal, and scans repo manifests via `/init` to generate project instructions.
  - **Execution permissions** — `/permissions` selects Read-Only (plan agent and disabled Desktop shell), Workspace-Write, or Full-Auto. These controls guide the CLI and govern Desktop actions. The CLI retains the operating system user’s file and network access, including inside a Git worktree.
  - **Checkpoints and `/undo`** — before a run that allows edits, Tavi records a session-only checkpoint. After confirmation, rollback also reverts your own subsequent changes and removes new files in the captured scope. Keep a separate backup of work you want to retain.
    - Git snapshots retain the staged file manifest and working copies of dirty and untracked files. Changed HEAD or staging, unsupported Git metadata, incomplete reads and newly visible ignored paths block rollback before any restore. The index stays intact.
    - Plain folders cover regular, visible files to four subdirectories deep, excluding generated folders and hidden paths other than `.env.example`. Broad roots only consider the top level. Oversized, unreadable or unsupported entries and depth overflow disable rollback. The content budget is 250 files, 512 KiB per file and 16 MiB total. The manifest is bounded at 20,000 paths.
  - **Inline Diff Review & Base-Branch Diff:** Toggle between uncommitted changes and `git diff <base>...HEAD`, attach inline comments to specific diff lines, and batch-dispatch them to the agent to fix.
  - **Local Automations (`/automations`):** Schedule recurring local agent or shell checks with native approval dialogs, manual **Run Now**, and run history logs.
- **Quick Entry:** Launch `tavi-desktop --quick` for a floating prompt bar that hands off to a new chat. On Niri, add this binding to `~/.config/niri/config.kdl`:

  ```kdl
  binds {
      Alt+Space { spawn "tavi-desktop" "--quick"; }
  }
  ```

## Setup and build

Install Bun, then clone and build the app.

```bash
git clone https://github.com/mibuchik/tavi-desktop.git
cd tavi-desktop
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run build
bun run start
```

For a Linux application menu entry that launches the local build, run `bash scripts/install-desktop.sh`. Keep the checkout in place. The command is `tavi-desktop`.

## Security model

- Desktop stores the previous validated profile beside `state.json` in `state.json.bak`. Both contain private chat data. If the primary becomes unreadable, launch stops before opening a workspace or running automations. You can explicitly restore a validated backup in the startup dialog. The damaged original is retained as `state.json.damaged-*`. If no backup is available, check access permissions and recover the profile manually. Include backups and any archived copies when moving or deleting your profile.
- The main and Quick Entry windows use context isolation and Electron's renderer sandbox. Node integration and webviews are off. Privileged IPC requires the main window's top frame and exact app URL. Quick Entry can submit a prompt, close itself, and read its appearance and prompt defaults; it cannot read chat history, edit settings, or run commands. Browser permission requests are denied. The packaged windows cannot navigate to other files, and external HTTP(S) links from the main window open in the system browser.
- Workspace actions use the active folder selected through the native picker or previously approved by the app. Reads require regular files whose real paths stay inside that folder. Restores and skill installation reject symlink paths. The app's Git commands disable repository hooks, fsmonitor, external diff and text conversion helpers, and configured clean and smudge filters. Git views fall back to snapshots when the selected folder does not contain its own supported Git metadata directory. The native project-file and artifact-save dialogs can open or save files outside the active workspace.
- Shell commands need native confirmation each time. The Code agent needs approval for each workspace per main-window session. MCP servers do not start automatically; saving or reloading a server requires approval before launch. Approved commands, MCP servers, and the Code CLI run with your local user permissions. The workspace and Electron renderer checks do not sandbox those processes.
- Main-process API requests require HTTPS except for explicit `localhost`, `127.0.0.1`, and `[::1]` HTTP endpoints. They do not follow redirects. Stored external keys are bound to a provider, protocol, and origin. The first use of an older unbound key asks for approval. Changing origin or protocol requires a new key or clearing the saved key. A non-default gateway key file and destination must also be approved. Code receives only the selected external provider key in its child-process environment; the separately installed CLI and its provider libraries handle their own network requests. Use Code only with workspaces and CLI configurations you trust.
- HTML, SVG, and Mermaid previews run in an opaque-origin iframe with `sandbox="allow-scripts"`. A content security policy precedes artifact markup and blocks network connections, external resources, and nested frames. Electron blocks subframe document navigation other than the app's initial registered preview URL. Use **Source** to inspect an artifact without running its scripts.
- External keys use Electron safe storage when it has an OS keyring, or a local file restricted to the user otherwise. Treat approved providers as trust boundaries: they receive the chat, project, or Code context sent to their models.

See [SECURITY.md](SECURITY.md) for private reporting instructions.

## License

The desktop application is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`). The model cards above list the separate license terms for each set of weights.
