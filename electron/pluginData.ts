import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DesktopPlugin, PluginBundle } from "../src/lib/plugins";
import { validatePlugin } from "./pluginSources";
import { containedPath, lstatIfPresent, openContainedFile } from "./workspacePolicy";

export interface PluginRecord {
  bundle: PluginBundle;
  enabled: boolean;
}

export function pluginSummary({ bundle, enabled }: PluginRecord): DesktopPlugin {
  const { id, name, displayName, author, vendor, description, category, version,
    revision, source, digest, skills, commands, agents, servers } = bundle;
  return { id, name, displayName, author, vendor, description, category, version,
    revision, source, enabled, digest, skills, commands, agents, serverCount: servers.length };
}

const ID = /^(?:local-)?(?:openai|claude)-[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_RECORD_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;

/**
 * One atomic data file per snapshot. Never unpack files onto PATH, modify a vendor install,
 * or write a command to a globally loaded MCP configuration.
 */
export class PluginData {
  private records?: Map<string, PluginRecord>;
  private sizes = new Map<string, number>();

  constructor(private readonly root: string) {}

  private file(id: string): string {
    if (!ID.test(id)) throw new Error("Invalid plugin ID");
    return containedPath(this.root, `${id}.json`, { type: "file", allowMissing: true });
  }

  private read(id: string): { record: PluginRecord; size: number } | undefined {
    const file = this.file(id);
    if (!lstatIfPresent(file)) return;
    const fd = openContainedFile(this.root, file);
    try {
      const { size, nlink } = fs.fstatSync(fd);
      if (size > MAX_RECORD_BYTES || nlink !== 1) throw new Error("Invalid plugin file");
      const raw: unknown = JSON.parse(fs.readFileSync(fd, "utf8"));
      if (!raw || typeof raw !== "object" || !("bundle" in raw) ||
          !("enabled" in raw) || typeof raw.enabled !== "boolean") throw new Error("Invalid plugin data");
      const bundle = validatePlugin(raw.bundle);
      if (bundle.id !== id) throw new Error("Plugin ID mismatch");
      return { record: { enabled: raw.enabled, bundle }, size };
    } finally {
      fs.closeSync(fd);
    }
  }

  private index(): Map<string, PluginRecord> {
    if (this.records) return this.records;
    const records = new Map<string, PluginRecord>();
    if (lstatIfPresent(this.root)?.isDirectory() && fs.realpathSync(this.root) === this.root) {
      let bytes = 0;
      const files = fs.readdirSync(this.root, { withFileTypes: true });
      for (const file of files) {
        if (!file.isFile() || !file.name.endsWith(".json")) continue;
        const id = file.name.slice(0, -5);
        if (!ID.test(id)) continue;
        try {
          const entry = this.read(id);
          if (!entry || bytes + entry.size > MAX_TOTAL_BYTES) continue;
          records.set(id, entry.record);
          this.sizes.set(id, entry.size);
          bytes += entry.size;
        } catch {
          // Corrupt or redirected records must not become executable or hide valid siblings.
        }
      }
    }
    return this.records = records;
  }

  get(id: string): PluginRecord | undefined {
    return this.index().get(id);
  }

  all(): PluginRecord[] {
    return [...this.index().values()];
  }

  /** Recheck ownership after the user has responded to the native approval dialog. */
  replace(id: string, expected: PluginRecord | undefined, next?: PluginRecord): void {
    if (this.get(id) !== expected || (next && next.bundle.id !== id)) throw new Error("Plugin changed");
    if (!lstatIfPresent(this.root)) fs.mkdirSync(this.root, { mode: 0o700, recursive: true });
    const file = this.file(id);
    const disk = this.read(id)?.record;
    if (disk?.bundle.digest !== expected?.bundle.digest || disk?.enabled !== expected?.enabled) {
      throw new Error("Plugin on disk changed. Reopen Tavi Desktop to reload it.");
    }
    if (!next) {
      if (!expected) throw new Error("Plugin not installed");
      fs.unlinkSync(file);
      this.index().delete(id);
      this.sizes.delete(id);
      return;
    }
    const data = JSON.stringify(next) + "\n";
    const size = Buffer.byteLength(data);
    let total = size;
    for (const [key, used] of this.sizes) if (key !== id) total += used;
    if (size > MAX_RECORD_BYTES || total > MAX_TOTAL_BYTES) throw new Error("Plugin storage limit reached");
    const temp = path.join(this.root, `.${randomUUID()}.tmp`);
    fs.writeFileSync(temp, data, { flag: "wx", mode: 0o600 });
    try {
      fs.renameSync(temp, file);
    } catch (error) {
      fs.unlinkSync(temp);
      throw error;
    }
    this.index().set(id, next);
    this.sizes.set(id, size);
  }
}
