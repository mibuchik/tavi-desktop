import { createHash } from "node:crypto"
import { isAbsolute, parse, resolve } from "node:path"
import { isIP } from "node:net"
import type { PluginBundle, PluginFile, PluginServer, PluginVendor } from "./types.js"

export const maxFileBytes = 512 * 1024
export const maxBundleBytes = 8 * 1024 * 1024
export const maxFiles = 512
export const maxServers = 32
export const pin = /^[0-9a-f]{40}$/
export const repoPattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/
const hash = /^[0-9a-f]{64}$/
const digestOverhead = Buffer.byteLength('"digest":"' + "0".repeat(64) + '",')
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|constructor|prototype|__proto__)(?:\.|$)/i
const unsafeCharacters = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/
const secret = /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}|AKIA[A-Z0-9]{16}|xox[bpars]-[A-Za-z0-9-]{20,})\b|(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|authorization)[\s"']{0,8}[:=][\s"']{0,8}(?:bearer +)?[A-Za-z0-9_+\/.=-]{12,}|https?:\/\/[^\s\/:]+:[^\s\/]+@/i

export function check(condition: unknown, message = "Invalid plugin data. Review the source and try again."): asserts condition {
  if (!condition) throw new Error(message)
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

export function vendorName(value: unknown): value is PluginVendor {
  return value === "openai" || value === "claude"
}

export function safeName(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value) &&
    !reserved.test(value) && !secret.test(value)
}

export function pluginName(value: unknown): value is string {
  return safeName(value) && value === value.toLowerCase()
}

export function safeSegment(name: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}$/.test(name) && !name.endsWith(".") &&
    !reserved.test(name) && !secret.test(name)
}

export function safePath(path: string): boolean {
  const segments = path.split("/")
  return path.length <= 240 && segments.length <= 12 && segments.every(safeSegment)
}

/** A few pinned marketplace entries publish plugins under a GitHub metadata directory. */
export function catalogPath(path: string): boolean {
  return path.length <= 240 && safePath(path.replace(/^\.github\/plugins\//, ""))
}

export function promptName(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && value.split("/").every(safeName)
}

export function safeFile(path: string): boolean {
  if (!safePath(path)) return false
  const [kind, name, ...parts] = path.split("/")
  if (kind === "skills" && safeName(name)) {
    if (parts.length === 1 && parts[0] === "SKILL.md") return true
    return parts.length > 0 && /\.(?:md|txt)$/i.test(path) && !/\/SKILL\.md$/i.test(path)
  }
  return (kind === "commands" || kind === "agents") && path.endsWith(".md") &&
    promptName(path.slice(kind.length + 1, -3))
}

/** Keep display text on a single line. Never propagate a credential embedded in metadata. */
export function label(value: unknown, limit = 160): string {
  if (typeof value !== "string" || secret.test(value) || unsafeCharacters.test(value)) return ""
  return value.replace(/\s+/g, " ").trim().slice(0, limit).trim()
}

export function safeText(value: string): boolean {
  return !unsafeCharacters.test(value) && !secret.test(value) && !/!\s*`|```!/.test(value)
}

/** Syntactic screening only. The connecting host must check resolved addresses and redirects too. */
export function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 ||
    !/^https:\/\/[a-zA-Z0-9.-]+(?::443)?(?:\/[A-Za-z0-9_~./@+-]*)?(?:\?client=[A-Za-z0-9_-]{1,64})?$/.test(value) ||
    /\/\.{1,2}(?:\/|\?|$)/.test(value) || secret.test(value) ||
    /(?:\/|=)[a-zA-Z0-9_-]{40,}(?:\/|\?|$)/.test(value)) return false
  try {
    const { hostname } = new URL(value)
    const labels = hostname.split(".")
    return hostname.length <= 253 && !isIP(hostname) && labels.length > 1 &&
      labels.every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) &&
      /\.[a-z]{2,63}$/.test(hostname) &&
      !/(?:^|\.)(?:localhost|local|lan|home|internal|intranet|localdomain|onion|test|invalid|corp|arpa|nip\.io|sslip\.io)$/.test(hostname)
  } catch {
    return false
  }
}

const packageSpec = /^(?:@[A-Za-z0-9_-]+\/)?[A-Za-z0-9][A-Za-z0-9_.-]*(?:@(?:[A-Za-z0-9_.-]+)|==[0-9][0-9a-zA-Z.-]*)?$/
const plainArg = /^(?:--?[a-zA-Z][a-zA-Z0-9_-]*|[a-zA-Z0-9][a-zA-Z0-9_.-]*)$/
const blockedArg = /(?:secret|passw|credential|token|api[_-]?key|auth|^--?(?:eval|config|from|exec|env|command|script|require|import|shell|registry|package|prefix|plugin|loader|input|output|file|path|cwd|[ecpr])$)/i

/** No shell, paths, script runtimes, environment expansion, opaque flags or secret-bearing args. */
export function validStdio(command: unknown, args: unknown): args is string[] {
  if (typeof command !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(command) ||
    reserved.test(command) || secret.test(command) || !Array.isArray(args) || args.length > 24 ||
    !Array.from<unknown>(args).every(a => typeof a === "string" && a.length <= 120 && !secret.test(a) &&
      !a.includes("..") && !blockedArg.test(a) && !/\.(?:ps1|bat|cmd|sh|py|vbs|mjs|cjs|js|ts)$/i.test(a))) return false
  if (command === "npx" || command === "bunx" || command === "uvx") {
    const offset = command !== "uvx" && (args[0] === "-y" || args[0] === "--yes") ? 1 : 0
    const spec: unknown = args[offset]
    if (typeof spec !== "string" || !packageSpec.test(spec)) return false
    return args.slice(offset + 1).every((arg: string) => plainArg.test(arg))
  }
  return /(?:^|[-_.])(?:mcp|server)(?:[-_.]|$)/i.test(command) &&
    !/\.(?:cmd|bat|ps1|sh|py|js|mjs|cjs|vbs)$/i.test(command) &&
    args.every((arg: string) => plainArg.test(arg))
}

function exact(value: unknown, fields: string[]): asserts value is Record<string, unknown> {
  check(record(value) && Object.keys(value).length === fields.length &&
    fields.every(field => Object.hasOwn(value, field)), "Unexpected plugin data fields.")
}

function unique(values: string[]): void {
  check(values.length === new Set(values.map(v => v.toLowerCase())).size, "Duplicate plugin name or file.")
}

function strings(value: unknown, test: (s: string) => boolean, limit = maxFiles): string[] {
  check(Array.isArray(value) && value.length <= limit)
  const output: string[] = []
  for (const item of value) {
    check(typeof item === "string" && test(item))
    output.push(item)
  }
  unique(output)
  return output
}

function validateServer(value: unknown): PluginServer {
  check(record(value) && safeName(value.name))
  if (value.type === "stdio") {
    exact(value, ["name", "type", "command", "args"])
    check(typeof value.command === "string" && Array.isArray(value.args) && validStdio(value.command, value.args))
    return { name: value.name, type: "stdio", command: value.command, args: [...value.args] }
  }
  exact(value, ["name", "type", "url"])
  check((value.type === "http" || value.type === "sse") && validEndpoint(value.url))
  return { name: value.name, type: value.type, url: value.url }
}

function validateFile(value: unknown): PluginFile {
  exact(value, ["path", "content"])
  check(typeof value.path === "string" && safeFile(value.path) && typeof value.content === "string" &&
    Buffer.byteLength(value.content) <= maxFileBytes && safeText(value.content), "Unsafe plugin file.")
  return { path: value.path, content: value.content }
}

function checkSource(source: string, revision: string, local: boolean): boolean {
  if (local) return hash.test(revision) && isAbsolute(source) && source === resolve(source) &&
    parse(source).root !== source && !/^(?:\\\\|\/\/)/.test(source) && !/[\x00-\x1f]/.test(source) && !unsafeCharacters.test(source)
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/tree\/([a-f0-9]{40})(?:\/(.+))?$/.exec(source)
  return pin.test(revision) && !!match?.[1] && repoPattern.test(match[1]) &&
    !match[1].includes("..") && !match[1].endsWith("/.") && (!match[3] || catalogPath(match[3]))
}

function metadata(value: unknown, max: number): string {
  check(typeof value === "string" && label(value, max) === value)
  return value
}

/** Fingerprint for preview comparison and corruption checks. It is not a publisher signature. */
export function digestPlugin(bundle: PluginBundle): string {
  const serialized = JSON.stringify({ ...bundle, digest: undefined }, (_key, value: unknown) =>
    record(value) ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value)
  check(Buffer.byteLength(serialized) + digestOverhead <= maxBundleBytes, "Plugin preview exceeds the 8 MiB limit.")
  return createHash("sha256").update(serialized).digest("hex")
}

/** Revalidate a bounded JSON snapshot from disk. Reject extra fields and all inconsistent indexes. */
export function validatePlugin(value: unknown): PluginBundle {
  exact(value, ["id", "vendor", "name", "displayName", "description", "category", "author", "version",
    "revision", "source", "digest", "servers", "skills", "commands", "agents", "files", "apps", "warnings"])
  check(vendorName(value.vendor) && pluginName(value.name) && typeof value.id === "string" &&
    typeof value.source === "string" && value.source.length <= 4096 && typeof value.revision === "string" &&
    typeof value.digest === "string" && hash.test(value.digest))
  const local = value.id.startsWith("local-")
  check(value.id === (local ? "local-" : "") + value.vendor + "-" + value.name &&
    checkSource(value.source, value.revision, local), "Invalid plugin origin.")
  check(Array.isArray(value.servers) && value.servers.length <= maxServers &&
    Array.isArray(value.files) && value.files.length <= maxFiles)
  const servers: PluginServer[] = value.servers.map(validateServer)
  unique(servers.map(s => s.name))
  const files: PluginFile[] = []
  let bytes = 0
  for (const raw of value.files) {
    const file = validateFile(raw)
    bytes += Buffer.byteLength(file.content)
    check(bytes <= maxBundleBytes, "Plugin preview exceeds the 8 MiB limit.")
    files.push(file)
  }
  unique(files.map(f => f.path))
  const skills = strings(value.skills, safeName)
  const commands = strings(value.commands, promptName)
  const agents = strings(value.agents, promptName)
  const expected = new Set([...skills.map(s => "skills/" + s + "/SKILL.md"),
    ...commands.map(s => "commands/" + s + ".md"), ...agents.map(s => "agents/" + s + ".md")])
  for (const file of files) {
    if (expected.delete(file.path)) continue
    const [kind, name] = file.path.split("/")
    check(kind === "skills" && !!name && skills.includes(name), "Unindexed plugin file.")
  }
  check(expected.size === 0, "Missing indexed plugin file.")
  const bundle: PluginBundle = {
    id: value.id, vendor: value.vendor, name: value.name,
    displayName: metadata(value.displayName, 160), description: metadata(value.description, 2048),
    category: metadata(value.category, 100), author: metadata(value.author, 160), version: metadata(value.version, 96),
    source: value.source, revision: value.revision, digest: value.digest,
    servers, skills, commands, agents, files, apps: strings(value.apps, safeName, 64),
    warnings: strings(value.warnings, s => s.length > 0 && label(s, 512) === s, 100),
  }
  check(bundle.digest === digestPlugin(bundle) && (!local || bundle.revision === digestPlugin({ ...bundle, revision: "" })),
    "Plugin preview changed. Review the plugin again.")
  return bundle
}
