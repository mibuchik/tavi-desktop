import { createHash } from "node:crypto"
import type { PluginListing, PluginVendor } from "./types.js"
import { decode, parseJson, reader } from "./reader.js"
import type { Entry, Reader } from "./reader.js"
import { catalogPath, check, label, maxFileBytes, pin, pluginName, record, repoPattern, vendorName } from "./validation.js"

const sources = {
  openai: { repo: "openai/plugins", path: ".agents/plugins/marketplace.json" },
  claude: { repo: "anthropics/claude-plugins-official", path: ".claude-plugin/marketplace.json" },
} as const

interface Location {
  repo: string
  revision: string
  path: string
}

interface CatalogItem {
  listing: PluginListing
  target?: Location
  metadata: Record<string, unknown>
}

const catalogCache = new Map<PluginVendor, { expires: number; data: CatalogItem[] }>()

class SourceUnavailable extends Error {}

class RateLimit extends Error {
  readonly retryAt: number

  constructor(headers: Headers) {
    const now = Date.now()
    const reset = Number(headers.get("x-ratelimit-reset")) * 1000
    const after = Number(headers.get("retry-after")) * 1000
    const target = reset > now ? reset : now + after
    const known = target > now && target <= now + 86_400_000
    const when = known ? "after " + new Date(target).toISOString().slice(11, 19) + " UTC" : "later"
    super("GitHub request limit reached. Retry " + when + " or choose a local plugin folder.")
    this.retryAt = known ? target : now + 60_000
  }
}

let limited: RateLimit | undefined

interface FileInfo {
  path: string
  kind: Entry["kind"]
  size: number
  sha: string
}

const treeCache = new Map<string, FileInfo[]>()

/** Construct all URLs here. Never follow an upstream URL, redirect, plugin endpoint or Git helper. */
async function github(host: "api.github.com" | "raw.githubusercontent.com", path: string, limit: number,
  operation: AbortSignal, accept = "application/vnd.github+json"): Promise<Uint8Array> {
  if (host === "api.github.com" && limited) {
    if (Date.now() < limited.retryAt) throw limited
    limited = undefined
  }
  const signal = AbortSignal.any([operation, AbortSignal.timeout(15_000)])
  const url = "https://" + host + "/" + path
  const unreachable = (): never => {
    operation.throwIfAborted()
    throw new SourceUnavailable("Cannot reach the public GitHub plugin source. Check your connection or choose a local plugin.")
  }
  const response = await fetch(url, {
    credentials: "omit", redirect: "error", signal, headers: { "User-Agent": "Tavi-Plugin-Reader", Accept: accept },
  }).catch(unreachable)
  if (response.status !== 200 || response.redirected || !response.body) {
    await response.body?.cancel()
    if (host === "api.github.com" && (response.status === 429 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0"))) {
      limited = new RateLimit(response.headers)
      throw limited
    }
    if (response.status === 403 || response.status === 429) {
      throw new Error("GitHub access or rate limit reached. Retry later or choose a local plugin.")
    }
    const message = "GitHub returned HTTP " + response.status + ". Refresh the catalog or choose a local plugin."
    if (response.status === 408 || response.status >= 500) throw new SourceUnavailable(message)
    throw new Error(message)
  }
  const stream = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    check(Number(response.headers.get("content-length")) <= limit, "GitHub response is too large.")
    while (true) {
      const { done, value } = await stream.read().catch(unreachable)
      if (done) break
      length += value.byteLength
      check(length <= limit, "GitHub response is too large.")
      chunks.push(value)
    }
    return Buffer.concat(chunks, length)
  } finally {
    await stream.cancel().catch(() => undefined)
    stream.releaseLock()
  }
}

/** Retry transport failures only, using the same trusted commit and byte limit on both hosts. */
async function pinnedFile({ repo, revision, path }: Location, limit: number, signal: AbortSignal): Promise<Uint8Array> {
  try {
    return await github("raw.githubusercontent.com", repo + "/" + revision + "/" + path, limit, signal, "*/*")
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof SourceUnavailable)) throw error
    return github("api.github.com", "repos/" + repo + "/contents/" + path + "?ref=" + revision, limit, signal,
      "application/vnd.github.raw+json")
  }
}

function targetOf(source: unknown, repo: string, revision: string): Location | undefined {
  const direct = typeof source === "string" ? source :
    record(source) && source.source === "local" ? source.path : undefined
  if (typeof direct === "string" && direct.startsWith("./") && catalogPath(direct.slice(2))) {
    return { repo, revision, path: direct.slice(2) }
  }
  // Third-party repositories are permitted only when attested and pinned by the official marketplace.
  if (!record(source) || typeof source.sha !== "string" || !pin.test(source.sha)) return
  let repository: string | undefined
  if (source.source === "github" && typeof source.repo === "string" && source.path === undefined) repository = source.repo
  if ((source.source === "url" || source.source === "git-subdir") && typeof source.url === "string") {
    repository = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?$/.exec(source.url)?.[1]
  }
  if (!repository || !repoPattern.test(repository) || repository.includes("..") || repository.endsWith("/.")) return
  const path = typeof source.path === "string" ? source.path.replace(/^\.\//, "") : ""
  if ((source.path !== undefined || source.source === "git-subdir") && !catalogPath(path)) return
  return { repo: repository, revision: source.sha, path }
}

function catalogItems(raw: unknown, vendor: PluginVendor, revision: string, readOnly?: string): CatalogItem[] {
  const { repo, path } = sources[vendor]
  check(readOnly ? revision === "" : pin.test(revision), "Invalid catalog revision.")
  check(record(raw) && Array.isArray(raw.plugins) && raw.plugins.length > 0 && raw.plugins.length <= 2500,
    "Invalid public plugin catalog.")
  const result: CatalogItem[] = []
  const names = new Set<string>()
  for (const entry of raw.plugins) {
    if (!record(entry) || !pluginName(entry.name)) continue
    check(!names.has(entry.name), "Ambiguous plugin in the official catalog.")
    names.add(entry.name)
    const policy = record(entry.policy) ? entry.policy.installation : undefined
    const available = policy === undefined || policy === "AVAILABLE" || policy === "INSTALLED_BY_DEFAULT"
    const target = available && !readOnly ? targetOf(entry.source, repo, revision) : undefined
    const ui = record(entry.interface) ? entry.interface : {}
    const listing: PluginListing = {
      vendor, name: entry.name, id: vendor + "-" + entry.name, revision,
      displayName: label(ui.displayName) || label(entry.displayName) || entry.name,
      description: label(entry.description, 2048) || label(ui.shortDescription, 2048),
      author: label(record(entry.author) ? entry.author.name : entry.author) || label(ui.developerName),
      version: label(entry.version, 96), category: label(entry.category, 100),
      source: target ? "https://github.com/" + target.repo + "/tree/" + target.revision +
        (target.path ? "/" + target.path : "") : "https://github.com/" + repo + "/blob/" + (revision || "main") + "/" + path,
    }
    if (target) result.push({ listing, target, metadata: entry })
    else {
      listing.unavailable = readOnly ?? (available ?
        "This source requires a command, an unpinned repository or another unsupported installer. Choose a reviewed local plugin folder." :
        "Installation is disabled in the official marketplace.")
      result.push({ listing, metadata: {} })
    }
  }
  check(result.length > 0, "The public marketplace contains no readable entries.")
  return result
}

/** Never construct a raw URL from a caller's revision. A GitHub fork commit can share its parent's namespace. */
export async function catalog(vendor: PluginVendor, signal: AbortSignal, refresh = false): Promise<CatalogItem[]> {
  check(vendorName(vendor), "Unknown plugin source.")
  signal.throwIfAborted()
  const cached = catalogCache.get(vendor)
  if (cached && (!refresh || !cached.data[0]?.listing.revision) && Date.now() < cached.expires) return cached.data
  const { repo, path } = sources[vendor]
  let head: string
  try {
    head = decode(await github("api.github.com", "repos/" + repo + "/commits/main", 1024 * 1024, signal,
      "application/vnd.github.sha")).trim()
  } catch (error) {
    if (!(error instanceof RateLimit)) throw error
    // Browse a public catalog during a quota window. No install target or revision can escape this branch.
    const publicList = await github("raw.githubusercontent.com", repo + "/main/" + path, 2 * 1024 * 1024, signal, "*/*")
    const data = catalogItems(parseJson(decode(publicList)), vendor, "", error.message)
    catalogCache.set(vendor, { expires: error.retryAt, data })
    return data
  }
  const hash = head.startsWith("{") ? parseJson(head) : head
  const revision = record(hash) ? hash.sha : hash
  check(typeof revision === "string" && pin.test(revision), "Invalid GitHub catalog revision.")
  const raw = await pinnedFile({ repo, revision, path }, 2 * 1024 * 1024, signal)
  const data = catalogItems(parseJson(decode(raw)), vendor, revision)
  catalogCache.set(vendor, { expires: Date.now() + 5 * 60_000, data })
  return data
}

async function remoteFiles(target: Location, signal: AbortSignal): Promise<FileInfo[]> {
  const key = target.repo + "@" + target.revision
  const cached = treeCache.get(key)
  if (cached) return cached
  const path = "repos/" + target.repo + "/git/trees/" + target.revision + "?recursive=1"
  const raw = parseJson(decode(await github("api.github.com", path, 8 * 1024 * 1024, signal)))
  check(record(raw) && raw.truncated === false && Array.isArray(raw.tree) && raw.tree.length <= 50_000,
    "Repository file list is incomplete or too large. Choose a local plugin folder.")
  const files: FileInfo[] = []
  for (const row of raw.tree) {
    check(record(row) && typeof row.path === "string" && typeof row.sha === "string" && pin.test(row.sha),
      "Invalid GitHub file list.")
    const regular = row.type === "blob" && (row.mode === "100644" || row.mode === "100755")
    const kind = regular ? "file" : row.type === "tree" && row.mode === "040000" ? "directory" : "special"
    const size = typeof row.size === "number" && Number.isSafeInteger(row.size) && row.size >= 0 ? row.size : -1
    files.push({ path: row.path, kind, size, sha: row.sha })
  }
  if (treeCache.size >= 4) {
    const first = treeCache.keys().next().value
    if (first) treeCache.delete(first)
  }
  treeCache.set(key, files)
  return files
}

export async function remoteReader(item: CatalogItem, signal: AbortSignal): Promise<Reader> {
  const { target } = item
  check(target, item.listing.unavailable ?? "Plugin source is unavailable.")
  const prefix = target.path ? target.path + "/" : ""
  const entries = new Map<string, Entry[]>()
  const files = new Map<string, FileInfo>()
  for (const file of await remoteFiles(target, signal)) {
    if (!file.path.startsWith(prefix)) continue
    const path = file.path.slice(prefix.length)
    const index = path.lastIndexOf("/")
    const parent = index < 0 ? "" : path.slice(0, index)
    const children = entries.get(parent) ?? []
    children.push({ name: path.slice(index + 1), kind: file.kind })
    entries.set(parent, children)
    if (file.kind === "file") files.set(path, file)
  }
  check(entries.has(""), "The plugin directory is missing. Refresh the catalog.")
  return reader({
    async list(path) {
      return entries.get(path) ?? []
    },
    async bytes(path) {
      const file = files.get(path)
      check(file && file.size >= 0 && file.size <= maxFileBytes, "Missing or oversized plugin file.")
      const raw = await pinnedFile({ ...target, path: file.path }, maxFileBytes, signal)
      const gitId = createHash("sha1").update("blob " + raw.length + "\0").update(raw).digest("hex")
      check(raw.length === file.size && gitId === file.sha, "Plugin file does not match its pinned GitHub revision.")
      return raw
    },
  }, signal)
}
