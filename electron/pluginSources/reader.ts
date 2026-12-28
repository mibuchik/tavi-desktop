import { constants } from "node:fs"
import { lstat, open, opendir, realpath } from "node:fs/promises"
import { isAbsolute, join, parse, resolve } from "node:path"
import { check, maxFileBytes, safeSegment } from "./validation.js"

export interface Entry {
  name: string
  kind: "file" | "directory" | "special"
}

export interface Storage {
  list: (path: string) => Promise<Entry[]>
  bytes: (path: string) => Promise<Uint8Array>
}

const hidden = new Set([".codex-plugin", ".claude-plugin", ".app.json", ".mcp.json", ".lsp.json"])

export function validReadPath(path: string): boolean {
  const parts = path.split("/")
  return path.length <= 240 && parts.length <= 12 && parts.every(part =>
    (safeSegment(part) && part.toLowerCase() !== "node_modules") || hidden.has(part))
}

export function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    throw new Error("Plugin files must use UTF-8.")
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error("Invalid JSON in plugin metadata.")
  }
}

/** Only enumerate requested component directories. Do not crawl a checkout or a home folder. */
export function reader(storage: Storage, signal: AbortSignal) {
  const scanned = new Map<string, Promise<Map<string, Entry>>>()
  let nodes = 0
  let bytes = 0
  let files = 0

  async function directory(path: string): Promise<Map<string, Entry>> {
    signal.throwIfAborted()
    const seen = scanned.get(path)
    if (seen) return seen
    const listing = (async () => {
      if (path) check(await kind(path) === "directory", "Missing plugin component directory.")
      const result = new Map<string, Entry>()
      for (const entry of await storage.list(path)) {
        check(++nodes <= 12_000, "Plugin directory contains too many entries.")
        check(!result.has(entry.name), "Ambiguous plugin file.")
        result.set(entry.name, entry)
      }
      return result
    })()
    scanned.set(path, listing)
    return listing
  }

  async function kind(path: string): Promise<"file" | "directory" | undefined> {
    check(validReadPath(path), "Unsafe plugin component path.")
    const separator = path.lastIndexOf("/")
    const parent = separator === -1 ? "" : path.slice(0, separator)
    if (parent && await kind(parent) !== "directory") return undefined
    const found = (await directory(parent)).get(path.slice(separator + 1))
    check(found?.kind !== "special", "Plugin links, submodules and special files are not supported.")
    return found?.kind
  }

  async function list(path: string): Promise<Entry[]> {
    return [...(await directory(path)).values()].sort((a, b) => a.name < b.name ? -1 : a.name === b.name ? 0 : 1)
  }

  async function read(path: string): Promise<string> {
    signal.throwIfAborted()
    check(await kind(path) === "file", "Missing plugin file.")
    check(++files <= 576, "Plugin contains too many files.")
    const value = await storage.bytes(path)
    bytes += value.byteLength
    check(value.byteLength <= maxFileBytes && bytes <= 10 * 1024 * 1024, "Plugin source exceeds the download limit.")
    return decode(value)
  }

  async function json(path: string): Promise<unknown> {
    return parseJson(await read(path))
  }

  return { kind, list, read, json }
}

export type Reader = ReturnType<typeof reader>

export async function localReader(directory: string, signal: AbortSignal): Promise<{ root: string; tree: Reader }> {
  check(typeof directory === "string" && directory.length <= 4096 && isAbsolute(directory) &&
    !/[\x00-\x1f\x7f]/.test(directory) && !/^(?:\\\\|\/\/)/.test(directory), "Choose a local plugin folder.")
  const path = resolve(directory)
  check(path !== parse(path).root && (await lstat(path)).isDirectory(), "Choose a plugin folder, not a link.")
  const root = await realpath(path)
  check(root !== parse(root).root, "Choose a plugin folder.")
  const checked = async (relative: string) => {
    const absolute = join(root, relative)
    check(await realpath(absolute) === absolute, "Plugin links are not supported.")
    return absolute
  }

  const tree = reader({
    async list(relative) {
      const entries: Entry[] = []
      const folder = await opendir(await checked(relative))
      for await (const item of folder) {
        signal.throwIfAborted()
        check(entries.length < 4096, "Plugin folder contains too many files.")
        const kind = item.isDirectory() ? "directory" : item.isFile() ? "file" : "special"
        entries.push({ name: item.name, kind })
      }
      return entries
    },
    async bytes(relative) {
      const absolute = await checked(relative)
      const initial = await lstat(absolute)
      check(initial.isFile() && initial.nlink === 1 && initial.size <= maxFileBytes, "Unsafe or oversized plugin file.")
      const handle = await open(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
      try {
        const current = await handle.stat()
        check(current.isFile() && current.nlink === 1 && current.dev === initial.dev &&
          current.ino === initial.ino && current.size === initial.size, "Plugin file changed during preview.")
        await checked(relative)
        const buffer = Buffer.alloc(initial.size + 1)
        let offset = 0
        while (offset < buffer.length) {
          signal.throwIfAborted()
          const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
          if (!bytesRead) break
          offset += bytesRead
        }
        check(offset === initial.size, "Plugin file changed during preview.")
        return buffer.subarray(0, offset)
      } finally {
        await handle.close()
      }
    },
  }, signal)
  return { root, tree }
}
