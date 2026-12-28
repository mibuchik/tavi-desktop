import { declarations, readConfiguration } from "./configuration.js"
import { catalog, remoteReader } from "./github.js"
import { readPrompts } from "./prompts.js"
import { localReader } from "./reader.js"
import type { Reader } from "./reader.js"
import type { PluginBundle, PluginListing, PluginOptions, PluginSource, PluginVendor } from "./types.js"
import { check, digestPlugin, label, pin, pluginName, record, validatePlugin, vendorName } from "./validation.js"

function deadline(options: PluginOptions, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms)
  return options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
}

/** List an official public marketplace, including visibly unsupported installers. No plugin code is read. */
export async function listPlugins(vendor: PluginVendor, query = "", options: PluginOptions = {}): Promise<PluginListing[]> {
  check(typeof query === "string" && query.length <= 256, "Plugin search text must be at most 256 characters.")
  const words = query.toLowerCase().trim().split(/\s+/)
  const data = await catalog(vendor, deadline(options, 35_000), options.refresh)
  const result: PluginListing[] = []
  for (const { listing } of data) {
    const text = [listing.name, listing.displayName, listing.description, listing.author, listing.category].join(" ").toLowerCase()
    if (words.every(word => text.includes(word))) result.push({ ...listing })
  }
  return result
}

async function manifestData(tree: Reader, requested: PluginVendor | undefined, entry?: Record<string, unknown>) {
  const portable = requested !== "claude" && await tree.kind("plugin.json") === "file"
  const codexPath = ".codex-plugin/plugin.json"
  const claudePath = ".claude-plugin/plugin.json"
  const vendor = requested ?? (portable || await tree.kind(codexPath) === "file" ? "openai" : "claude")
  const path = portable ? "plugin.json" : vendor === "claude" ? claudePath : codexPath
  const file = await tree.kind(path) === "file"
  check(file || (vendor === "claude" && entry),
    "Choose the plugin folder containing plugin.json, .codex-plugin/plugin.json or .claude-plugin/plugin.json.")
  const raw: unknown = file ? await tree.json(path) : entry
  check(record(raw) && pluginName(raw.name), "Plugin manifest requires a safe lowercase name.")
  const manifest = { ...raw }
  if (portable) {
    const extension = record(raw.extensions) ? raw.extensions["com.openai"] : undefined
    const overlay = record(extension) ? extension : await tree.kind(codexPath) === "file" ? await tree.json(codexPath) : {}
    check(record(overlay), "Invalid OpenAI plugin extension.")
    // The portable name, skills/ and mcp.json always win over compatibility settings.
    for (const field of ["interface", "apps", "hooks"]) {
      if (Object.hasOwn(overlay, field)) manifest[field] = overlay[field]
      else delete manifest[field]
    }
  }
  if (entry && vendor === "claude" && file) {
    // A package manifest owns its server declarations. Marketplace entries can add prompt paths.
    for (const field of ["skills", "commands", "agents", "hooks", "themes", "outputStyles"]) {
      if (!Object.hasOwn(entry, field)) continue
      check(entry.strict !== false, "Conflicting components in the Claude marketplace and plugin manifest.")
      if (field === "skills" || field === "commands" || field === "agents") {
        manifest[field] = [...declarations(manifest[field]), ...declarations(entry[field])]
      } else manifest[field] = true
    }
    if (entry.lspServers) manifest.lspServers = true
    for (const field of ["displayName", "author", "description"]) {
      if (Object.hasOwn(entry, field)) manifest[field] = entry[field]
    }
  }
  return { vendor, portable, manifest, declaredName: raw.name }
}

async function normalize(tree: Reader, source: string, vendor: PluginVendor | undefined,
  listing?: PluginListing, entry?: Record<string, unknown>): Promise<PluginBundle> {
  const data = await manifestData(tree, vendor, entry)
  const { manifest, portable } = data
  const name = listing?.name ?? data.declaredName
  const warnings = new Set<string>()
  if (data.declaredName !== name) warnings.add("The package name differs from its catalog entry. Verify the source before enabling it.")
  if (listing && !source.startsWith("https://github.com/openai/plugins/tree/") &&
    !source.startsWith("https://github.com/anthropics/claude-plugins-official/tree/")) {
    warnings.add("This catalog entry points to a third-party repository. Verify its publisher and pinned source.")
  }
  const components = { tree, manifest, portable, warnings }
  const configuration = await readConfiguration(components)
  const prompts = await readPrompts(components, name)
  if (!configuration.servers.length && !prompts.files.length) {
    warnings.add("No compatible MCP servers, skills, commands or agents were found. Review this plugin in its original client.")
  }
  const ui = record(manifest.interface) ? manifest.interface : {}
  const bundle: PluginBundle = {
    id: listing?.id ?? "local-" + data.vendor + "-" + name,
    name, vendor: data.vendor, source, revision: listing?.revision ?? "", digest: "",
    displayName: label(ui.displayName) || label(manifest.displayName) || listing?.displayName || name,
    description: label(manifest.description, 2048) || label(ui.shortDescription, 2048) || listing?.description || "",
    category: label(ui.category, 100) || label(manifest.category, 100) || listing?.category || "",
    author: label(record(manifest.author) ? manifest.author.name : manifest.author) ||
      label(ui.developerName) || listing?.author || "",
    version: label(manifest.version, 96) || listing?.version || "",
    ...prompts, ...configuration, warnings: [...warnings],
  }
  if (!listing) bundle.revision = digestPlugin(bundle)
  bundle.digest = digestPlugin(bundle)
  return validatePlugin(bundle)
}

/** Build a bounded in-memory preview. No installation, account access, package managers or tool calls. */
export async function readPlugin(source: PluginSource, options: PluginOptions = {}): Promise<PluginBundle> {
  const controller = new AbortController()
  const signal = AbortSignal.any([deadline(options, 120_000), controller.signal])
  try {
    signal.throwIfAborted()
    check(record(source) && (source.vendor === undefined || vendorName(source.vendor)), "Invalid plugin source.")
    if ("directory" in source) {
      check(typeof source.directory === "string" && !("name" in source) && !("revision" in source), "Choose one plugin source.")
      const { root, tree } = await localReader(source.directory, signal)
      return await normalize(tree, root, source.vendor)
    }
    check(vendorName(source.vendor) && pluginName(source.name) &&
      (source.revision === undefined || (typeof source.revision === "string" && pin.test(source.revision))),
    "Invalid public plugin name or revision.")
    const data = await catalog(source.vendor, signal, options.refresh)
    const item = data.find(candidate => candidate.listing.name === source.name)
    check(item, "Plugin is not in the official marketplace. Refresh the catalog.")
    check(item.target, item.listing.unavailable ?? "Plugin source is unavailable.")
    check(!source.revision || source.revision === item.listing.revision, "The catalog changed. Refresh it and review the new version.")
    const tree = await remoteReader(item, signal)
    return await normalize(tree, item.listing.source, source.vendor, item.listing, item.metadata)
  } finally {
    controller.abort()
  }
}
