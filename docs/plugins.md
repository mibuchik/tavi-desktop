# Plugins in Tavi Desktop

[Русская версия](plugins.ru.md)

Type `/plugins` in Chat or Code to open the plugin catalog directly. Use `/store` to open individual skills.

Open **Store → Plugins**. Choose **OpenAI** for the [public OpenAI packages](https://github.com/openai/plugins) or **Claude** for [Anthropic’s catalog](https://github.com/anthropics/claude-plugins-official). Search by product, category, or author. **Installed** works offline.

The **ChatGPT directory** link opens [ChatGPT](https://chatgpt.com/plugins) in your browser. Tavi displays app mappings for reference. Account access, OAuth grants and workspace entitlements stay with [ChatGPT and the connected app](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt). Some packages rely entirely on a hosted app and only support preview in Tavi.

## Install and review

1. Select a package or choose **From folder**. Pick the plugin root containing `plugin.json`, `.codex-plugin/plugin.json` or `.claude-plugin/plugin.json`. If you have an archive, extract it first and select the directory containing the manifest.
2. Check the publisher, source, compatibility notes, individual files and MCP commands or addresses. A catalog can include third-party repositories. The SHA-256 checksum identifies the normalized snapshot and does not certify the publisher.
3. Select **Install** and approve the native confirmation. Tavi stores the reviewed snapshot locally, disabled. Installing it does not launch a process or connect to a service.
4. Select **Enable** to make the commands and prompts available. MCP connections still require individual approval.

If GitHub limits access, use a local folder or retry after the displayed reset time. Entries without a supported source are marked **Preview only**. The browser demo uses examples in memory. File import and live servers are available in the desktop app.

## Use a command, skill or agent

Open the installed plugin, choose a file under **Bundled files**, then select **Chat** or **Code** to insert a command into the existing draft. You can also type `/` in the composer. Add your task and submit it. Review the target model and the source before approving the template.

| Component | Example | Where it works |
| --- | --- | --- |
| Command | `/claude-commit-commands:commit Summarize the staged changes` | Chat and Code |
| Agent prompt | `/local-claude-review:agent:editor Check the introduction` | Code |
| Skill | `/skill local-claude-review:inspect Review the API` | Code |

The last two examples assume a local Claude package named `review` containing `agents/editor.md` and `skills/inspect/SKILL.md`. Copy the actual identifier from the file preview. Local IDs start with `local-`. These names keep packages separate from built-in commands.

Tavi substitutes `$ARGUMENTS` as text or appends your task. The selected model receives the template for this request. The visible history keeps the slash command. Chat remains text-only. Code requires the local `tavi` CLI and a selected workspace. An agent file provides instructions for that run. It cannot change the model, grant tools or override workspace permissions.

## Connect an MCP server

1. Open an enabled plugin in **Installed**. Review the exact argument list or HTTPS address, then select **Connect** and confirm in the native dialog.
2. Pick a tool, inspect **Input schema**, and enter a JSON object, such as `{}` for a tool with no required arguments. Select **Review and call**. The next dialog shows the tool, destination and actual arguments. Approve only actions you intend.
3. Read or copy the result. Tavi never sends a tool result to a model automatically. **Disconnect** closes this connection. The connection also closes when the main window closes.

**Stdio** starts a local executable with your user permissions. It can read files, change data and access the network. Package runners such as `npx`, `bunx` and `uvx` may download and execute additional code. A catalog revision does not pin those downloads. The executable must already be available on your system. Use only sources you trust.

**Streamable HTTP** supports public HTTPS endpoints on port 443, with JSON or event-stream responses. Tavi rejects private addresses and redirects. It sends no browser cookies or imported credentials. Servers that require login, custom headers or the legacy SSE transport need separate setup outside this integration.

## Compatibility and storage

- The importer reads Markdown commands, agent prompts, skills, selected text references and supported MCP definitions. Script bundles, lifecycle hooks, shell expansion, vendor permission settings and automatic dependency installation are excluded. Review compatibility notes for omissions.
- The normalized preview is limited to 8 MiB, 512 files, 512 KiB per file and 32 MCP servers. Links and unsafe paths are rejected.
- Snapshots are stored under `$XDG_DATA_HOME/tavi-desktop/plugins/`. By default this is `~/.local/share/tavi-desktop/plugins/` on Linux and `%USERPROFILE%\.local\share\tavi-desktop\plugins\` on Windows. Existing installations keep their current profile directory. Only the Desktop copy changes. Your source files, manual MCP configuration and separately installed Tavi Code plugins remain independent.
- To update, refresh the catalog and reopen the package, or reselect the local folder. Review **Update** and confirm replacement. This stops its MCP connections and installs the new version disabled.
- To revoke access, open **Installed**, select the plugin and choose **Disable**. This removes shortcuts and closes its active connections. Choose **Remove** and confirm to delete the snapshot. Removing a plugin cannot undo past tool actions or remove packages downloaded by external executables.
