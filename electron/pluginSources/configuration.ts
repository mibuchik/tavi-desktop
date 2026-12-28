import type { PluginServer } from "./types.js"
import { validReadPath } from "./reader.js"
import type { Reader } from "./reader.js"
import { check, maxServers, record, safeName, validEndpoint, validStdio } from "./validation.js"

export interface Components {
  tree: Reader
  manifest: Record<string, unknown>
  portable: boolean
  warnings: Set<string>
}

export function componentPath(value: unknown): string {
  check(typeof value === "string" && value.startsWith("./"), "Plugin component paths must start with ./")
  const path = value.slice(2).replace(/\/$/, "")
  check(validReadPath(path), "Unsafe plugin component path.")
  return path
}

export function declarations(value: unknown): unknown[] {
  if (value === undefined) return []
  const values = Array.isArray(value) ? value : [value]
  check(values.length <= 32, "Too many plugin component declarations.")
  return values
}

async function configuration({ tree, manifest, portable, warnings }: Components, field: "mcpServers" | "apps") {
  const documents: Record<string, unknown>[] = []
  const seen = new Set<string>()
  const defaultPath = field === "apps" ? ".app.json" : portable ? "mcp.json" : ".mcp.json"

  function add(value: unknown) {
    check(record(value), "Invalid plugin configuration.")
    const map = Object.hasOwn(value, field) ? value[field] : value
    check(record(map), "Invalid plugin component map.")
    documents.push(map)
  }

  async function read(path: string) {
    if (seen.has(path)) return
    check(path.endsWith(".json"), "Plugin configuration must use a JSON file.")
    if (await tree.kind(path) !== "file") {
      warnings.add("A declared configuration file is missing. Check the original plugin package.")
      return
    }
    seen.add(path)
    add(await tree.json(path))
  }
  if ((!portable || field !== "apps") && await tree.kind(defaultPath)) await read(defaultPath)
  if (!portable || field === "apps") {
    for (const declaration of declarations(manifest[field])) {
      if (typeof declaration !== "string") add(declaration)
      else if (/^https?:\/\//i.test(declaration) || /\.(?:mcpb|dxt)$/i.test(declaration)) {
        warnings.add("External bundles are skipped. Import a local plugin with a JSON MCP configuration.")
      } else await read(componentPath(declaration))
    }
  }
  return documents
}

function normalizeServer(name: string, value: unknown, warnings: Set<string>): PluginServer | undefined {
  if (!record(value)) return
  const type = value.type ?? (value.url !== undefined ? "http" : "stdio")
  if (type === "stdio") {
    const args: unknown = value.args ?? []
    if (value.cwd !== undefined || value.env !== undefined || value.url !== undefined ||
      typeof value.command !== "string" || !Array.isArray(args) || !validStdio(value.command, args)) return
    warnings.add("Stdio launches a local process. Review its command and arguments before connecting.")
    if (["npx", "bunx", "uvx"].includes(value.command)) {
      warnings.add("A package runner can download and execute code on connection. The plugin revision does not pin the downloaded package.")
    }
    return { type, name, command: value.command, args: [...args] }
  }

  if (!(type === "http" || type === "streamable-http" || type === "sse") ||
    value.command !== undefined || !validEndpoint(value.url)) return
  const extension = record(value.extensions) ? value.extensions["com.openai"] : undefined
  const auth = record(extension) ? extension.auth : undefined
  if ((record(auth) && auth.type !== "none") ||
    Object.keys(value).some(k => /auth|headers|token|scopes|secret|^env$/i.test(k))) {
    warnings.add("Only the public MCP address is imported. Configure sign-in separately if required. Headers and credentials are excluded.")
  }
  if (type === "sse") warnings.add("This MCP server requires a client supporting the legacy SSE transport.")
  return { name, type: type === "sse" ? "sse" : "http", url: value.url }
}

export async function readConfiguration(input: Components): Promise<{ servers: PluginServer[]; apps: string[] }> {
  const { warnings, tree, manifest } = input
  const fields = new Map<string, unknown>()
  for (const map of await configuration(input, "mcpServers")) {
    for (const [name, value] of Object.entries(map)) {
      if (name === "$schema") continue
      if (!safeName(name)) {
        warnings.add("An MCP server with an unsupported name was skipped.")
        continue
      }
      fields.set(name, value)
      check(fields.size <= maxServers, "Too many MCP servers in one plugin.")
    }
  }
  const servers: PluginServer[] = []
  for (const [name, value] of fields) {
    const server = normalizeServer(name, value, warnings)
    if (server) servers.push(server)
    else warnings.add("Skipped MCP server " + name + ". Use a public HTTPS endpoint or a standalone stdio server without scripts, paths or secrets.")
  }

  const apps = new Set<string>()
  for (const map of await configuration(input, "apps")) {
    for (const [name, value] of Object.entries(map)) {
      if (name === "$schema") continue
      if (safeName(name) && record(value) && typeof value.id === "string" && value.id.length > 0) apps.add(name)
      else warnings.add("An unsupported registered app mapping was skipped.")
      check(apps.size <= 64, "Too many registered app mappings.")
    }
  }
  if (apps.size) warnings.add("ChatGPT app mappings are informational. Account access stays in ChatGPT. Use a separate compatible MCP server in Tavi.")
  if (manifest.hooks || await tree.kind("hooks") || await tree.kind("hooks.json")) {
    warnings.add("Lifecycle hooks are excluded and will not run.")
  }
  if (manifest.lspServers || await tree.kind(".lsp.json")) warnings.add("Language servers require a separate LSP configuration.")
  if (manifest.experimental || manifest.themes || manifest.outputStyles || manifest.workflows || manifest.monitors ||
    await tree.kind("workflows") || await tree.kind("monitors") || await tree.kind("output-styles")) {
    warnings.add("Vendor-specific workflows, styles, monitors and experimental settings are excluded.")
  }
  if (manifest.userConfig || manifest.dependencies) warnings.add("Check the original plugin for required settings or dependencies. These are not installed.")
  if (await tree.kind("scripts")) warnings.add("Bundled scripts are excluded. Some workflows may require separate setup.")
  return { servers, apps: [...apps] }
}
